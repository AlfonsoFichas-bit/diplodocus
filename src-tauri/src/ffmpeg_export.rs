use crate::ass_generator::{generate_ass_subtitles, AssLyricsConfig, LyricCue};
use crate::error::{AppError, AppResult};
use crate::font_manager::resolve_bundled_font_paths;
use crate::native_overlay::{NativeOverlayRenderer, OverlayRenderSettings};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::thread;
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static CACHED_FFMPEG_PATH: OnceLock<PathBuf> = OnceLock::new();
static DETECTED_H264_ENCODERS: OnceLock<Mutex<HashMap<(u32, u32), &'static str>>> = OnceLock::new();

const TEMP_ASSET_PREFIX: &str = "diplodocus_asset_";
const MAX_TEXT_FILE_BYTES: u64 = 10 * 1024 * 1024; // 10 MB para .SRT / .VTT

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeExportConfig {
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub bitrate: u64,
    pub format: String,
    pub output_name: String,
    pub duration_sec: f64,
    pub bg_mode: String,
    pub bg_color: String,
    pub bg_darken: f64,
    pub bg_blur: f64,
    pub bg_media_path: Option<String>,
    pub audio_path: Option<String>,
    pub logo_path: Option<String>,
    pub custom_font_paths: Vec<String>,
    /// Lista explícita de rutas temporales creadas con `save_temp_file` (fallback navegador).
    /// Las rutas originales seleccionadas con el diálogo nativo jamás se eliminan.
    #[serde(default)]
    pub temp_paths_to_cleanup: Vec<String>,
    pub default_logo_svg: String,
    pub overlay: OverlayRenderSettings,
    pub lyrics_enabled: bool,
    pub lyrics_cues: Vec<LyricCue>,
    pub lyrics_config: AssLyricsConfig,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportProgressEvent {
    pub progress: f64,
    pub current_time: f64,
    pub duration: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportFinishedEvent {
    pub success: bool,
    pub cancelled: bool,
    pub output_path: Option<String>,
    pub error: Option<String>,
}

struct ActiveNativeJob {
    cancel_flag: Arc<AtomicBool>,
    stop_flag: Arc<AtomicBool>,
    child: Arc<Mutex<Child>>,
    output_path: PathBuf,
}

pub struct FfmpegExportState(Mutex<Option<ActiveNativeJob>>);

impl Default for FfmpegExportState {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}

/// Verifica estrictamente que una ruta pertenezca a `temp_dir` y haya sido creada por `save_temp_file`,
/// garantizando que nunca se pueda eliminar por accidente un archivo original del usuario.
fn is_managed_temp_file(path_str: &str) -> bool {
    let path = Path::new(path_str);
    let temp_dir = std::env::temp_dir();
    let matches_prefix = path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|name| name.starts_with(TEMP_ASSET_PREFIX));
    matches_prefix && path.starts_with(&temp_dir)
}

fn remove_managed_temp_files(paths: &[String]) {
    for p in paths {
        if is_managed_temp_file(p) {
            let _ = fs::remove_file(p);
        }
    }
}

fn find_ffmpeg_executable() -> Option<PathBuf> {
    if let Some(cached) = CACHED_FFMPEG_PATH.get() {
        return Some(cached.clone());
    }

    let mut candidates = vec![PathBuf::from("ffmpeg")];

    #[cfg(target_os = "windows")]
    {
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            candidates.push(
                PathBuf::from(local_app_data)
                    .join("Microsoft")
                    .join("WinGet")
                    .join("Links")
                    .join("ffmpeg.exe"),
            );
        }
        candidates.push(PathBuf::from(r"C:\ProgramData\chocolatey\bin\ffmpeg.exe"));
        candidates.push(PathBuf::from(r"C:\ffmpeg\bin\ffmpeg.exe"));
    }

    #[cfg(target_os = "macos")]
    {
        candidates.push(PathBuf::from("/opt/homebrew/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/local/bin/ffmpeg"));
        candidates.push(PathBuf::from("/opt/local/bin/ffmpeg"));
    }

    #[cfg(target_os = "linux")]
    {
        candidates.push(PathBuf::from("/usr/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/local/bin/ffmpeg"));
        candidates.push(PathBuf::from("/snap/bin/ffmpeg"));
    }

    for candidate in candidates {
        let mut cmd = Command::new(&candidate);
        cmd.arg("-version")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        if let Ok(status) = cmd.status() {
            if status.success() {
                let _ = CACHED_FFMPEG_PATH.set(candidate.clone());
                return Some(candidate);
            }
        }
    }
    None
}

fn h264_hardware_candidates() -> &'static [&'static str] {
    #[cfg(target_os = "macos")]
    {
        &["h264_videotoolbox"]
    }
    #[cfg(target_os = "windows")]
    {
        &["h264_nvenc", "h264_amf", "h264_qsv"]
    }
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        &["h264_nvenc", "h264_vaapi", "h264_qsv"]
    }
}

fn append_h264_encoder_args(cmd: &mut Command, encoder: &str, bitrate: u64) {
    let maxrate = bitrate.saturating_mul(5) / 4;
    let bufsize = bitrate.saturating_mul(2);

    cmd.args(["-c:v", encoder]);
    match encoder {
        "h264_nvenc" => {
            cmd.args([
                "-preset",
                "p4",
                "-tune",
                "hq",
                "-b:v",
                &bitrate.to_string(),
                "-maxrate",
                &maxrate.to_string(),
                "-bufsize",
                &bufsize.to_string(),
            ]);
        }
        "h264_videotoolbox" => {
            cmd.args(["-b:v", &bitrate.to_string(), "-allow_sw", "1"]);
        }
        "h264_amf" => {
            cmd.args([
                "-quality",
                "balanced",
                "-b:v",
                &bitrate.to_string(),
                "-maxrate",
                &maxrate.to_string(),
            ]);
        }
        "h264_qsv" => {
            cmd.args([
                "-preset",
                "veryfast",
                "-b:v",
                &bitrate.to_string(),
                "-maxrate",
                &maxrate.to_string(),
            ]);
        }
        "h264_vaapi" => {
            cmd.args(["-b:v", &bitrate.to_string()]);
        }
        _ => {
            cmd.args([
                "-preset",
                "veryfast",
                "-crf",
                "18",
                "-maxrate",
                &maxrate.to_string(),
                "-bufsize",
                &bufsize.to_string(),
            ]);
        }
    }
    cmd.args(["-pix_fmt", "yuv420p"]);
}

fn detect_best_h264_encoder(ffmpeg: &Path, width: u32, height: u32, bitrate: u64) -> &'static str {
    let cache = DETECTED_H264_ENCODERS.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(&enc) = guard.get(&(width, height)) {
            return enc;
        }
    }

    let mut chosen: &'static str = "libx264";
    let probe_input = format!("color=c=black:s={width}x{height}:d=0.04");

    for &encoder in h264_hardware_candidates() {
        let mut cmd = Command::new(ffmpeg);
        cmd.args(["-y", "-f", "lavfi", "-i", &probe_input, "-frames:v", "1"]);
        append_h264_encoder_args(&mut cmd, encoder, bitrate);
        cmd.args(["-f", "null", "-"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        if let Ok(status) = cmd.status() {
            if status.success() {
                chosen = encoder;
                break;
            }
        }
    }

    if let Ok(mut guard) = cache.lock() {
        guard.insert((width, height), chosen);
    }
    chosen
}

fn unique_output_path(dir: &Path, base_name: &str, ext: &str) -> PathBuf {
    let initial = dir.join(format!("{base_name}.{ext}"));
    if !initial.exists() {
        return initial;
    }
    for idx in 1..=999 {
        let candidate = dir.join(format!("{base_name}_({idx}).{ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!(
        "{base_name}_{}.{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        ext
    ))
}

#[tauri::command]
pub fn check_ffmpeg() -> bool {
    find_ffmpeg_executable().is_some()
}

/// Lee un archivo de texto local (.SRT / .VTT) directamente desde su ruta nativa.
#[tauri::command]
pub fn read_text_file(path: String) -> AppResult<String> {
    let meta = fs::metadata(&path)?;
    if meta.len() > MAX_TEXT_FILE_BYTES {
        return Err(AppError::InvalidInput(
            "El archivo de subtítulos supera el tamaño máximo permitido (10 MB).".into(),
        ));
    }
    Ok(fs::read_to_string(&path)?)
}

/// Limpia de forma segura archivos temporales creados con `save_temp_file` si falla una validación previa.
#[tauri::command]
pub fn cleanup_temp_files(paths: Vec<String>) {
    remove_managed_temp_files(&paths);
}

#[tauri::command]
pub fn save_temp_file(request: tauri::ipc::Request<'_>) -> AppResult<String> {
    let ext = request
        .headers()
        .get("x-file-ext")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("bin")
        .to_string();

    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(data) => data.as_slice(),
        _ => {
            return Err(AppError::InvalidInput(
                "Se esperaba archivo en formato binario.".into(),
            ));
        }
    };

    let safe_ext: String = ext
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(8)
        .collect();
    let final_ext = if safe_ext.is_empty() {
        "bin".to_string()
    } else {
        safe_ext
    };

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let temp_path = std::env::temp_dir().join(format!("{TEMP_ASSET_PREFIX}{stamp}.{final_ext}"));

    let mut file = File::create(&temp_path)?;
    file.write_all(bytes)?;

    Ok(temp_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn start_native_export(
    app: AppHandle,
    state: State<'_, FfmpegExportState>,
    config: NativeExportConfig,
) -> AppResult<String> {
    let ffmpeg = find_ffmpeg_executable().ok_or(AppError::FfmpegNotFound)?;

    {
        let guard = state.0.lock().map_err(|_| AppError::StatePoisoned)?;
        if guard.is_some() {
            return Err(AppError::ExportAlreadyRunning);
        }
    }

    // Combinar fuentes de estudio empaquetadas + fuentes personalizadas cargadas por el usuario
    let bundled_fonts = resolve_bundled_font_paths(&app);
    let mut all_font_paths: Vec<String> = bundled_fonts
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    for cf in &config.custom_font_paths {
        if !all_font_paths.contains(cf) {
            all_font_paths.push(cf.clone());
        }
    }

    let logo_bytes = if !config.overlay.show_logo {
        Vec::new()
    } else if let Some(ref lp) = config.logo_path {
        fs::read(lp).unwrap_or_else(|_| config.default_logo_svg.as_bytes().to_vec())
    } else {
        config.default_logo_svg.as_bytes().to_vec()
    };

    let mut renderer =
        NativeOverlayRenderer::new(config.overlay.clone(), &logo_bytes, &all_font_paths)?;

    let ext = if config.format == "mp4" { "mp4" } else { "webm" };
    let download_dir = app
        .path()
        .download_dir()
        .unwrap_or_else(|_| std::env::temp_dir());
    let _ = fs::create_dir_all(&download_dir);

    let safe_base: String = config
        .output_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let final_base = if safe_base.is_empty() {
        "diplodocus_export".to_string()
    } else {
        safe_base
    };
    let output_path = unique_output_path(&download_dir, &final_base, ext);

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let job_dir = std::env::temp_dir().join(format!("diplodocus_job_{stamp}"));
    fs::create_dir_all(&job_dir)?;

    if let Err(err) = renderer.save_static_overlay_png(&job_dir.join("static_overlay.png")) {
        let _ = fs::remove_dir_all(&job_dir);
        return Err(err);
    }

    let has_lyrics = config.lyrics_enabled && !config.lyrics_cues.is_empty();
    let mut has_fonts_dir = false;
    if has_lyrics {
        let ass_content = generate_ass_subtitles(&config.lyrics_cues, &config.lyrics_config);
        if let Err(e) = fs::write(job_dir.join("lyrics.ass"), ass_content) {
            let _ = fs::remove_dir_all(&job_dir);
            return Err(AppError::Io(e));
        }

        if !all_font_paths.is_empty() {
            let fonts_dir = job_dir.join("fonts");
            if fs::create_dir_all(&fonts_dir).is_ok() {
                for (idx, fp) in all_font_paths.iter().enumerate() {
                    let src_path = Path::new(fp);
                    if src_path.exists() {
                        let ext = src_path
                            .extension()
                            .and_then(|e| e.to_str())
                            .unwrap_or("ttf");
                        if fs::copy(src_path, fonts_dir.join(format!("font_{idx}.{ext}"))).is_ok() {
                            has_fonts_dir = true;
                        }
                    }
                }
            }
        }
    }

    let duration_sec = config.duration_sec.max(0.1);
    let transparent = config.bg_mode == "transparent";
    let w = config.width;
    let h = config.height;
    let fps = config.fps.max(1);
    let res_scale = w as f64 / 1920.0;

    let mut cmd = Command::new(&ffmpeg);
    cmd.current_dir(&job_dir).arg("-y");

    let has_image_bg = config.bg_mode == "image"
        && config
            .bg_media_path
            .as_ref()
            .is_some_and(|p| Path::new(p).exists());
    let has_video_bg = config.bg_mode == "video"
        && config
            .bg_media_path
            .as_ref()
            .is_some_and(|p| Path::new(p).exists());

    if transparent {
        cmd.args([
            "-f",
            "lavfi",
            "-i",
            &format!("color=c=black@0.0:s={w}x{h}:r=1:d=1,format=rgba"),
        ]);
    } else if has_image_bg {
        let bg_p = config.bg_media_path.as_ref().unwrap();
        cmd.args(["-i", bg_p]);
    } else if has_video_bg {
        let bg_p = config.bg_media_path.as_ref().unwrap();
        cmd.args([
            "-stream_loop",
            "-1",
            "-t",
            &format!("{duration_sec:.3}"),
            "-i",
            bg_p,
        ]);
    } else {
        let hex = config.bg_color.trim().trim_start_matches('#');
        let color_val = if hex.len() == 6 { hex } else { "12141a" };
        cmd.args([
            "-f",
            "lavfi",
            "-i",
            &format!("color=c=0x{color_val}:s={w}x{h}:r=1:d=1"),
        ]);
    }

    cmd.args(["-i", "static_overlay.png"]);

    cmd.args([
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        &format!(
            "{}x{}",
            renderer.ring_region.width, renderer.ring_region.height
        ),
        "-r",
        &fps.to_string(),
        "-i",
        "pipe:0",
    ]);

    let mut next_input_idx: u32 = 3;
    let mut audio_input_idx: Option<u32> = None;
    let audio_path = config
        .audio_path
        .as_ref()
        .filter(|p| Path::new(p).exists())
        .cloned();
    if let Some(ref ap) = audio_path {
        cmd.args(["-i", ap]);
        audio_input_idx = Some(next_input_idx);
        next_input_idx += 1;
    }
    let _ = next_input_idx;

    let mut media_filters = Vec::new();
    if has_image_bg || has_video_bg {
        if has_video_bg {
            media_filters.push(format!("fps={fps}"));
        }
        media_filters.push(format!(
            "scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1"
        ));
        if config.bg_blur > 0.0 {
            let sigma = (config.bg_blur * res_scale).max(0.5);
            media_filters.push(format!("gblur=sigma={sigma:.2}"));
        }
        if config.bg_darken > 0.0 {
            media_filters.push(format!(
                "drawbox=x=0:y=0:w=iw:h=ih:color=black@{:.3}:t=fill",
                config.bg_darken.clamp(0.0, 1.0)
            ));
        }
    } else {
        media_filters.push("null".to_string());
    }
    let bg_prep_str = media_filters.join(",");

    let st_x = renderer.static_region.x;
    let st_y = renderer.static_region.y;
    let ring_x = renderer.ring_region.x;
    let ring_y = renderer.ring_region.y;
    let ov_fmt = if transparent { "rgb" } else { "auto" };

    let base_and_ring = if has_video_bg {
        format!(
            "[0:v]{bg_prep_str}[bg];[bg][1:v]overlay={st_x}:{st_y}:format={ov_fmt}[bgst];[bgst][2:v]overlay={ring_x}:{ring_y}:format={ov_fmt}:shortest=1"
        )
    } else {
        format!(
            "[0:v]{bg_prep_str}[bg0];[bg0][1:v]overlay={st_x}:{st_y}:format={ov_fmt},trim=end_frame=1,loop=loop=-1:size=1:start=0,settb=1/{fps},setpts=N[bgst];[bgst][2:v]overlay={ring_x}:{ring_y}:format={ov_fmt}:shortest=1"
        )
    };

    let filter_complex = if has_lyrics {
        let ass_filter = if has_fonts_dir {
            "ass=lyrics.ass:fontsdir=fonts"
        } else {
            "ass=lyrics.ass"
        };
        format!("{base_and_ring}[ov];[ov]{ass_filter}[vout]")
    } else {
        format!("{base_and_ring}[vout]")
    };

    cmd.args(["-filter_complex", &filter_complex, "-map", "[vout]"]);
    if let Some(a_idx) = audio_input_idx {
        cmd.args(["-map", &format!("{a_idx}:a:0?")]);
    } else {
        cmd.arg("-an");
    }

    let used_encoder: String;
    match config.format.as_str() {
        "mp4" => {
            let encoder = detect_best_h264_encoder(&ffmpeg, w, h, config.bitrate);
            used_encoder = encoder.to_string();
            append_h264_encoder_args(&mut cmd, encoder, config.bitrate);
            cmd.args(["-movflags", "+faststart"]);
            if audio_input_idx.is_some() {
                cmd.args(["-c:a", "aac", "-b:a", "192k", "-shortest"]);
            }
        }
        "webm_vp8" => {
            used_encoder = "libvpx".to_string();
            let pix_fmt = if transparent { "yuva420p" } else { "yuv420p" };
            cmd.args([
                "-c:v",
                "libvpx",
                "-pix_fmt",
                pix_fmt,
                "-b:v",
                &config.bitrate.to_string(),
                "-deadline",
                "good",
                "-cpu-used",
                "4",
                "-threads",
                "0",
            ]);
            if audio_input_idx.is_some() {
                cmd.args(["-c:a", "libopus", "-b:a", "192k", "-shortest"]);
            }
        }
        _ => {
            used_encoder = "libvpx-vp9".to_string();
            let pix_fmt = if transparent { "yuva420p" } else { "yuv420p" };
            let maxrate = config.bitrate.saturating_mul(5) / 4;
            let bufsize = config.bitrate.saturating_mul(2);
            cmd.args([
                "-c:v",
                "libvpx-vp9",
                "-pix_fmt",
                pix_fmt,
                "-b:v",
                &config.bitrate.to_string(),
                "-crf",
                "24",
                "-maxrate",
                &maxrate.to_string(),
                "-bufsize",
                &bufsize.to_string(),
                "-deadline",
                "good",
                "-cpu-used",
                "4",
                "-row-mt",
                "1",
                "-tile-columns",
                "2",
                "-frame-parallel",
                "1",
                "-threads",
                "0",
            ]);
            if audio_input_idx.is_some() {
                cmd.args(["-c:a", "libopus", "-b:a", "192k", "-shortest"]);
            }
        }
    }

    cmd.args(["-progress", "pipe:1", "-nostats"])
        .arg(&output_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            let _ = fs::remove_dir_all(&job_dir);
            return Err(AppError::Encoding(format!(
                "No se pudo iniciar FFmpeg: {e}"
            )));
        }
    };

    let stdin = match child.stdin.take() {
        Some(s) => s,
        None => {
            let _ = child.kill();
            let _ = fs::remove_dir_all(&job_dir);
            return Err(AppError::Encoding(
                "No se pudo abrir stdin de FFmpeg.".into(),
            ));
        }
    };
    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => {
            let _ = child.kill();
            let _ = fs::remove_dir_all(&job_dir);
            return Err(AppError::Encoding(
                "No se pudo abrir stdout de FFmpeg.".into(),
            ));
        }
    };
    let stderr = child.stderr.take();

    let cancel_flag = Arc::new(AtomicBool::new(false));
    let stop_flag = Arc::new(AtomicBool::new(false));
    let child_arc = Arc::new(Mutex::new(child));

    {
        let mut guard = state.0.lock().map_err(|_| AppError::StatePoisoned)?;
        *guard = Some(ActiveNativeJob {
            cancel_flag: Arc::clone(&cancel_flag),
            stop_flag: Arc::clone(&stop_flag),
            child: Arc::clone(&child_arc),
            output_path: output_path.clone(),
        });
    }

    let stderr_handle = thread::spawn(move || -> String {
        let Some(err_pipe) = stderr else {
            return String::new();
        };
        let reader = BufReader::new(err_pipe);
        let mut tail: VecDeque<String> = VecDeque::with_capacity(16);
        for line in reader.lines().map_while(Result::ok) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            // Ignorar mensajes informativos de carga de fuentes de libass para no ocultar errores reales
            if trimmed.contains("Loading font file")
                || trimmed.contains("Using font provider")
                || trimmed.contains("Added subtitle file")
            {
                continue;
            }
            if tail.len() >= 15 {
                tail.pop_front();
            }
            tail.push_back(trimmed.to_string());
        }
        tail.into_iter().collect::<Vec<_>>().join(" | ")
    });

    let app_prog = app.clone();
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            if let Some(val) = line.strip_prefix("out_time_us=") {
                if let Ok(us) = val.trim().parse::<f64>() {
                    let cur = (us / 1_000_000.0).max(0.0);
                    let pct = (cur / duration_sec).clamp(0.0, 1.0);
                    let _ = app_prog.emit(
                        "export-progress",
                        ExportProgressEvent {
                            progress: pct,
                            current_time: cur,
                            duration: duration_sec,
                        },
                    );
                }
            }
        }
    });

    let total_frames = ((duration_sec * fps as f64).round() as u64).max(1);
    let frame_bytes = renderer.ring_frame_byte_len().max(16);
    let (frame_tx, frame_rx) = mpsc::sync_channel::<Vec<u8>>(4);
    let (recycle_tx, recycle_rx) = mpsc::channel::<Vec<u8>>();
    for _ in 0..5 {
        let _ = recycle_tx.send(Vec::with_capacity(frame_bytes));
    }

    let cancel_prod = Arc::clone(&cancel_flag);
    let stop_prod = Arc::clone(&stop_flag);
    thread::spawn(move || {
        for frame in 0..total_frames {
            if cancel_prod.load(Ordering::SeqCst) || stop_prod.load(Ordering::SeqCst) {
                break;
            }
            let mut buf = recycle_rx
                .try_recv()
                .unwrap_or_else(|_| Vec::with_capacity(frame_bytes));
            let t = frame as f64 / fps as f64;
            let prog = (t / duration_sec).clamp(0.0, 1.0);
            renderer.render_ring_frame_rgba(t, prog, &mut buf);
            if frame_tx.send(buf).is_err() {
                break;
            }
        }
    });

    let app_done = app;
    let out_path_clone = output_path;
    let temp_cleanup = config.temp_paths_to_cleanup;

    thread::spawn(move || {
        {
            let mut writer = BufWriter::with_capacity(frame_bytes.saturating_mul(2), stdin);
            while let Ok(buf) = frame_rx.recv() {
                if writer.write_all(&buf).is_err() {
                    break;
                }
                let _ = recycle_tx.send(buf);
            }
            let _ = writer.flush();
        }

        let status = {
            if let Ok(mut ch) = child_arc.lock() {
                ch.wait().ok()
            } else {
                None
            }
        };

        let stderr_summary = stderr_handle.join().unwrap_or_default();
        let was_cancelled = cancel_flag.load(Ordering::SeqCst);
        if was_cancelled {
            let _ = fs::remove_file(&out_path_clone);
        }

        let _ = fs::remove_dir_all(&job_dir);
        remove_managed_temp_files(&temp_cleanup);

        if let Ok(mut st) = app_done.state::<FfmpegExportState>().0.lock() {
            *st = None;
        }

        let success = !was_cancelled && status.is_some_and(|s| s.success());
        let error = if !was_cancelled && !success {
            if stderr_summary.is_empty() {
                Some("FFmpeg finalizó con un error durante la codificación.".to_string())
            } else {
                Some(format!("Error de FFmpeg: {stderr_summary}"))
            }
        } else {
            None
        };

        let _ = app_done.emit(
            "export-finished",
            ExportFinishedEvent {
                success,
                cancelled: was_cancelled,
                output_path: if success {
                    Some(out_path_clone.to_string_lossy().to_string())
                } else {
                    None
                },
                error,
            },
        );
    });

    Ok(used_encoder)
}

#[tauri::command]
pub fn stop_native_export(state: State<'_, FfmpegExportState>, cancel: bool) -> AppResult<()> {
    let guard = state.0.lock().map_err(|_| AppError::StatePoisoned)?;
    if let Some(ref job) = *guard {
        if cancel {
            job.cancel_flag.store(true, Ordering::SeqCst);
            if let Ok(mut ch) = job.child.lock() {
                let _ = ch.kill();
            }
            let _ = fs::remove_file(&job.output_path);
        } else {
            job.stop_flag.store(true, Ordering::SeqCst);
        }
    }
    Ok(())
}
