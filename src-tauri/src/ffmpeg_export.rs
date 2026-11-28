use crate::ass_generator::{generate_ass_subtitles, AssLyricsConfig, LyricCue};
use crate::native_overlay::{NativeOverlayRenderer, OverlayRenderSettings};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static DETECTED_H264_ENCODER: OnceLock<&'static str> = OnceLock::new();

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

fn find_ffmpeg_executable() -> Option<PathBuf> {
    let mut candidates = vec![PathBuf::from("ffmpeg")];

    #[cfg(target_os = "windows")]
    {
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            let winget_link = PathBuf::from(local_app_data)
                .join("Microsoft")
                .join("WinGet")
                .join("Links")
                .join("ffmpeg.exe");
            candidates.push(winget_link);
        }
        candidates.push(PathBuf::from(r"C:\ffmpeg\bin\ffmpeg.exe"));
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
                return Some(candidate);
            }
        }
    }
    None
}

fn detect_best_h264_encoder(ffmpeg: &Path) -> &'static str {
    *DETECTED_H264_ENCODER.get_or_init(|| {
        for encoder in ["h264_nvenc", "h264_amf", "h264_qsv"] {
            let mut cmd = Command::new(ffmpeg);
            cmd.args([
                "-y",
                "-f",
                "lavfi",
                "-i",
                "color=c=black:s=256x256:d=0.04",
                "-frames:v",
                "1",
                "-c:v",
                encoder,
                "-f",
                "null",
                "-",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

            #[cfg(target_os = "windows")]
            cmd.creation_flags(CREATE_NO_WINDOW);

            if let Ok(status) = cmd.status() {
                if status.success() {
                    return encoder;
                }
            }
        }
        "libx264"
    })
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

#[tauri::command]
pub fn save_temp_file(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let ext = request
        .headers()
        .get("x-file-ext")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("bin")
        .to_string();

    let bytes = match request.body() {
        tauri::ipc::InvokeBody::Raw(data) => data.as_slice(),
        _ => return Err("Se esperaba archivo en formato binario.".into()),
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
    let temp_path = std::env::temp_dir().join(format!("diplodocus_asset_{stamp}.{final_ext}"));

    let mut file =
        File::create(&temp_path).map_err(|e| format!("Error creando archivo temporal: {e}"))?;
    file.write_all(bytes)
        .map_err(|e| format!("Error escribiendo archivo temporal: {e}"))?;

    Ok(temp_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn start_native_export(
    app: AppHandle,
    state: State<'_, FfmpegExportState>,
    config: NativeExportConfig,
) -> Result<String, String> {
    let ffmpeg = find_ffmpeg_executable()
        .ok_or_else(|| "No se encontró FFmpeg instalado en el sistema.".to_string())?;

    {
        let guard = state
            .0
            .lock()
            .map_err(|_| "Error de bloqueo en estado de exportación.".to_string())?;
        if guard.is_some() {
            return Err("Ya hay una exportación en curso.".into());
        }
    }

    let logo_bytes = if let Some(ref lp) = config.logo_path {
        fs::read(lp).unwrap_or_else(|_| config.default_logo_svg.as_bytes().to_vec())
    } else {
        config.default_logo_svg.as_bytes().to_vec()
    };

    let renderer = NativeOverlayRenderer::new(
        config.overlay.clone(),
        &logo_bytes,
        &config.custom_font_paths,
    )?;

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
    fs::create_dir_all(&job_dir)
        .map_err(|e| format!("No se pudo crear directorio temporal del trabajo: {e}"))?;

    let has_lyrics = config.lyrics_enabled && !config.lyrics_cues.is_empty();
    let mut has_custom_fonts_dir = false;
    if has_lyrics {
        let ass_content = generate_ass_subtitles(&config.lyrics_cues, &config.lyrics_config);
        fs::write(job_dir.join("lyrics.ass"), ass_content)
            .map_err(|e| format!("No se pudo escribir lyrics.ass: {e}"))?;

        if !config.custom_font_paths.is_empty() {
            let fonts_dir = job_dir.join("fonts");
            if fs::create_dir_all(&fonts_dir).is_ok() {
                for (idx, fp) in config.custom_font_paths.iter().enumerate() {
                    let src_path = Path::new(fp);
                    if src_path.exists() {
                        let ext = src_path
                            .extension()
                            .and_then(|e| e.to_str())
                            .unwrap_or("ttf");
                        let _ = fs::copy(src_path, fonts_dir.join(format!("font_{idx}.{ext}")));
                        has_custom_fonts_dir = true;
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

    // Input 0: Fondo
    let has_media_bg = (config.bg_mode == "image" || config.bg_mode == "video")
        && config
            .bg_media_path
            .as_ref()
            .is_some_and(|p| Path::new(p).exists());

    if config.bg_mode == "transparent" {
        cmd.args([
            "-f",
            "lavfi",
            "-i",
            &format!("color=c=black@0.0:s={w}x{h}:r={fps}:d={duration_sec:.3},format=rgba"),
        ]);
    } else if config.bg_mode == "image" && has_media_bg {
        let bg_p = config.bg_media_path.as_ref().unwrap();
        cmd.args(["-loop", "1", "-t", &format!("{duration_sec:.3}"), "-i", bg_p]);
    } else if config.bg_mode == "video" && has_media_bg {
        let bg_p = config.bg_media_path.as_ref().unwrap();
        cmd.args([
            "-stream_loop",
            "-1",
            "-t",
            &format!("{duration_sec:.3}"),
            "-an",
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
            &format!("color=c=0x{color_val}:s={w}x{h}:r={fps}:d={duration_sec:.3}"),
        ]);
    }

    // Input 1: Bloque overlay nativo desde pipe:0
    cmd.args([
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-s",
        &format!("{}x{}", renderer.region.width, renderer.region.height),
        "-r",
        &fps.to_string(),
        "-i",
        "pipe:0",
    ]);

    // Input 2 (opcional): Audio original
    let audio_path = config
        .audio_path
        .as_ref()
        .filter(|p| Path::new(p).exists())
        .cloned();
    if let Some(ref ap) = audio_path {
        cmd.args(["-i", ap]);
    }

    // Filter complex: escalar/recortar/blur/darken fondo -> overlay -> subtítulos ASS
    let mut bg_chain = Vec::new();
    if has_media_bg {
        bg_chain.push(format!(
            "fps={fps},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1"
        ));
        if config.bg_blur > 0.0 {
            let sigma = (config.bg_blur * res_scale).max(0.5);
            bg_chain.push(format!("gblur=sigma={sigma:.2}"));
        }
        if config.bg_darken > 0.0 {
            bg_chain.push(format!(
                "drawbox=x=0:y=0:w=iw:h=ih:color=black@{:.3}:t=fill",
                config.bg_darken.clamp(0.0, 1.0)
            ));
        }
    } else {
        bg_chain.push("null".to_string());
    }

    let bg_filter_str = bg_chain.join(",");
    let ov_x = renderer.region.x;
    let ov_y = renderer.region.y;

    let filter_complex = if has_lyrics {
        let ass_filter = if has_custom_fonts_dir {
            "ass=lyrics.ass:fontsdir=fonts"
        } else {
            "ass=lyrics.ass"
        };
        format!(
            "[0:v]{bg_filter_str}[bg];[bg][1:v]overlay={ov_x}:{ov_y}:format=auto:shortest=1[ov];[ov]{ass_filter}[vout]"
        )
    } else {
        format!(
            "[0:v]{bg_filter_str}[bg];[bg][1:v]overlay={ov_x}:{ov_y}:format=auto:shortest=1[vout]"
        )
    };

    cmd.args(["-filter_complex", &filter_complex, "-map", "[vout]"]);
    if audio_path.is_some() {
        cmd.args(["-map", "2:a:0"]);
    }

    let used_encoder: String;
    match config.format.as_str() {
        "mp4" => {
            let encoder = detect_best_h264_encoder(&ffmpeg);
            used_encoder = encoder.to_string();
            cmd.args(["-c:v", encoder]);
            match encoder {
                "h264_nvenc" => {
                    cmd.args(["-preset", "p4", "-tune", "hq"]);
                }
                "h264_amf" => {
                    cmd.args(["-quality", "speed"]);
                }
                "h264_qsv" => {
                    cmd.args(["-preset", "veryfast"]);
                }
                _ => {
                    cmd.args(["-preset", "veryfast"]);
                }
            }
            cmd.args([
                "-pix_fmt",
                "yuv420p",
                "-b:v",
                &config.bitrate.to_string(),
                "-movflags",
                "+faststart",
            ]);
            if audio_path.is_some() {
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
                "realtime",
                "-cpu-used",
                "5",
                "-threads",
                "0",
            ]);
            if audio_path.is_some() {
                cmd.args(["-c:a", "libopus", "-b:a", "192k", "-shortest"]);
            }
        }
        _ => {
            used_encoder = "libvpx-vp9".to_string();
            let pix_fmt = if transparent { "yuva420p" } else { "yuv420p" };
            cmd.args([
                "-c:v",
                "libvpx-vp9",
                "-pix_fmt",
                pix_fmt,
                "-b:v",
                &config.bitrate.to_string(),
                "-deadline",
                "realtime",
                "-cpu-used",
                "5",
                "-row-mt",
                "1",
                "-threads",
                "0",
            ]);
            if audio_path.is_some() {
                cmd.args(["-c:a", "libopus", "-b:a", "192k", "-shortest"]);
            }
        }
    }

    cmd.args(["-progress", "pipe:1", "-nostats"])
        .arg(&output_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("No se pudo iniciar FFmpeg: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "No se pudo abrir stdin de FFmpeg.".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "No se pudo abrir stdout de FFmpeg.".to_string())?;

    let cancel_flag = Arc::new(AtomicBool::new(false));
    let stop_flag = Arc::new(AtomicBool::new(false));
    let child_arc = Arc::new(Mutex::new(child));

    {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "Error de bloqueo en estado de exportación.".to_string())?;
        *guard = Some(ActiveNativeJob {
            cancel_flag: Arc::clone(&cancel_flag),
            stop_flag: Arc::clone(&stop_flag),
            child: Arc::clone(&child_arc),
            output_path: output_path.clone(),
        });
    }

    // Hilo de progreso leyendo -progress pipe:1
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

    // Hilo principal de renderizado nativo -> stdin FFmpeg
    let app_done = app;
    let total_frames = ((duration_sec * fps as f64).round() as u64).max(1);
    let out_path_clone = output_path;
    let bg_media_cleanup = config.bg_media_path;
    let audio_cleanup = config.audio_path;
    let logo_cleanup = config.logo_path;
    let fonts_cleanup = config.custom_font_paths;

    thread::spawn(move || {
        let mut frame_buf = Vec::new();
        for frame in 0..total_frames {
            if cancel_flag.load(Ordering::Relaxed) || stop_flag.load(Ordering::Relaxed) {
                break;
            }
            let t = frame as f64 / fps as f64;
            let prog = (t / duration_sec).clamp(0.0, 1.0);
            renderer.render_frame_rgba(t, prog, &mut frame_buf);
            if stdin.write_all(&frame_buf).is_err() {
                break;
            }
        }
        let _ = stdin.flush();
        drop(stdin);

        let status = {
            if let Ok(mut ch) = child_arc.lock() {
                ch.wait().ok()
            } else {
                None
            }
        };

        let was_cancelled = cancel_flag.load(Ordering::Relaxed);
        if was_cancelled {
            let _ = fs::remove_file(&out_path_clone);
        }

        // Limpiar temporales del trabajo
        let _ = fs::remove_dir_all(&job_dir);
        for opt_p in [bg_media_cleanup, audio_cleanup, logo_cleanup] {
            if let Some(p) = opt_p {
                let _ = fs::remove_file(p);
            }
        }
        for fp in fonts_cleanup {
            let _ = fs::remove_file(fp);
        }

        // Liberar estado activo
        if let Ok(mut st) = app_done.state::<FfmpegExportState>().0.lock() {
            *st = None;
        }

        let success = !was_cancelled && status.is_some_and(|s| s.success());
        let error = if !was_cancelled && !success {
            Some("FFmpeg finalizó con un error durante la codificación.".to_string())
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
pub fn stop_native_export(state: State<'_, FfmpegExportState>, cancel: bool) -> Result<(), String> {
    let guard = state
        .0
        .lock()
        .map_err(|_| "Error de bloqueo en estado de exportación.".to_string())?;
    if let Some(ref job) = *guard {
        if cancel {
            job.cancel_flag.store(true, Ordering::Relaxed);
            if let Ok(mut ch) = job.child.lock() {
                let _ = ch.kill();
            }
            let _ = fs::remove_file(&job.output_path);
        } else {
            job.stop_flag.store(true, Ordering::Relaxed);
        }
    }
    Ok(())
}
