use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricCue {
    pub start: f64,
    pub end: f64,
    pub lines: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssLyricsConfig {
    pub width: u32,
    pub height: u32,
    pub font_family: String,
    pub color: String,
    pub size: f64,
    pub pos_y: f64,
    pub anim: String,
    pub fade_dur: f64,
    pub offset: f64,
    pub uppercase: bool,
    pub shadow: bool,
    pub stroke: bool,
    pub stroke_width: f64,
}

/// Adelanto fijo aplicado a los subtítulos **solo al exportar**.
///
/// ASS solo resuelve centésimas de segundo, por lo que se adelantan dos
/// centésimas (20 ms) de forma representable y perceptible.
///
/// ESPECIFICACIÓN DE DISEÑO: no modificar ni eliminar este valor sin instrucción
/// explícita del usuario. Ver `AGENTS.md`.
pub const EXPORT_SUBTITLE_LEAD_SEC: f64 = 0.020;

fn hex_to_ass_bgr(hex: &str) -> String {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        let r = &clean[0..2];
        let g = &clean[2..4];
        let b = &clean[4..6];
        return format!(
            "&H00{}{}{}",
            b.to_uppercase(),
            g.to_uppercase(),
            r.to_uppercase()
        );
    }
    "&H00FFFFFF".to_string()
}

fn secs_to_centiseconds(sec: f64) -> u64 {
    (sec.max(0.0) * 100.0).round() as u64
}

fn format_ass_centiseconds(total_cs: u64) -> String {
    let cs = total_cs % 100;
    let total_secs = total_cs / 100;
    let secs = total_secs % 60;
    let total_mins = total_secs / 60;
    let mins = total_mins % 60;
    let hours = total_mins / 60;
    format!("{hours}:{mins:02}:{secs:02}.{cs:02}")
}

fn format_ass_time(sec: f64) -> String {
    format_ass_centiseconds(secs_to_centiseconds(sec))
}

fn escape_ass_text(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace('{', "\\{")
        .replace('}', "\\}")
}

pub fn generate_ass_subtitles(cues: &[LyricCue], cfg: &AssLyricsConfig) -> String {
    let res_scale = cfg.width as f64 / 1920.0;
    let font_size = (cfg.size * res_scale).round().max(12.0) as u32;
    let bold = if matches!(
        cfg.font_family.as_str(),
        "Montserrat" | "Oswald" | "Inter"
    ) {
        "-1"
    } else {
        "0"
    };
    let primary_color = hex_to_ass_bgr(&cfg.color);
    let outline_width = if cfg.stroke {
        (cfg.stroke_width * 0.5 * res_scale).max(0.8)
    } else {
        0.0
    };
    let shadow_depth = if cfg.shadow {
        (3.5 * res_scale).max(1.5)
    } else {
        0.0
    };

    let cx = (cfg.width as f64 / 2.0).round() as i32;
    let cy = (cfg.height as f64 * cfg.pos_y).round() as i32;
    // Margen lateral de 7% por lado = 86% de ancho útil (paridad 1:1 con maxWidth = width * 0.86 en Canvas)
    let margin_lr = ((cfg.width as f64 * 0.07).round() as i32).max(20);

    let mut out = String::new();
    out.push_str("[Script Info]\n");
    out.push_str("ScriptType: v4.00+\n");
    out.push_str(&format!("PlayResX: {}\n", cfg.width));
    out.push_str(&format!("PlayResY: {}\n", cfg.height));
    // WrapStyle: 1 = ajuste greedy al final de línea igual que el algoritmo de Canvas 2D
    out.push_str("WrapStyle: 1\n");
    out.push_str("ScaledBorderAndShadow: yes\n\n");

    let safe_font = if cfg.font_family == "system-ui" {
        "Segoe UI".to_string()
    } else {
        cfg.font_family.replace(',', "")
    };

    out.push_str("[V4+ Styles]\n");
    out.push_str("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n");
    out.push_str(&format!(
        "Style: Default,{},{},{},&H00FFFFFF,&H26000000,&H38000000,{},0,0,0,100,100,0,0,1,{:.2},{:.2},5,{},{},0,1\n\n",
        safe_font,
        font_size,
        primary_color,
        bold,
        outline_width,
        shadow_depth,
        margin_lr,
        margin_lr
    ));

    out.push_str("[Events]\n");
    out.push_str(
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n",
    );

    // El adelanto de exportación se suma al offset del usuario (positivo = antes).
    let effective_offset = cfg.offset + EXPORT_SUBTITLE_LEAD_SEC;

    for cue in cues {
        let start = cue.start - effective_offset;
        let end = cue.end - effective_offset;
        if end <= 0.0 || end <= start {
            continue;
        }
        let clipped_start = start.max(0.0);
        let dur_sec = (end - clipped_start).max(0.05);
        let fade_sec = if cfg.anim == "none" {
            0.0
        } else {
            cfg.fade_dur.min(dur_sec / 2.0)
        };
        let fade_ms = (fade_sec * 1000.0).round() as u32;
        let dur_ms = (dur_sec * 1000.0).round() as u32;

        let joined_lines = cue
            .lines
            .iter()
            .map(|l| {
                let txt = if cfg.uppercase {
                    l.to_uppercase()
                } else {
                    l.clone()
                };
                escape_ass_text(&txt)
            })
            .collect::<Vec<_>>()
            .join("\\N");

        if joined_lines.is_empty() {
            continue;
        }

        // En fade-slide dividimos el evento en 2 tramos exactos en centésimas de segundo ([Start, Split) y [Split, End))
        // para reproducir tanto el deslizamiento de entrada (+26px -> 0) como el de salida (0 -> -18px), igual que Canvas 2D.
        if cfg.anim == "fade-slide" && fade_ms > 0 {
            let start_cs = secs_to_centiseconds(clipped_start);
            let end_cs = secs_to_centiseconds(end);
            let fade_cs = ((fade_sec * 100.0).round() as u64).max(1);
            if end_cs > start_cs + fade_cs {
                let split_cs = end_cs - fade_cs;
                let dy_in = (26.0 * res_scale).round() as i32;
                let dy_out = (18.0 * res_scale).round() as i32;
                let out_ms = ((end_cs - split_cs) * 10) as u32;

                let tag_in = format!(
                    "{{\\fad({fade_ms},0)\\move({cx},{},{cx},{cy},0,{fade_ms})}}",
                    cy + dy_in
                );
                let tag_out = format!(
                    "{{\\fad(0,{out_ms})\\move({cx},{cy},{cx},{},0,{out_ms})}}",
                    cy - dy_out
                );

                out.push_str(&format!(
                    "Dialogue: 0,{},{},Default,,0,0,0,,{}{}\n",
                    format_ass_centiseconds(start_cs),
                    format_ass_centiseconds(split_cs),
                    tag_in,
                    joined_lines
                ));
                out.push_str(&format!(
                    "Dialogue: 0,{},{},Default,,0,0,0,,{}{}\n",
                    format_ass_centiseconds(split_cs),
                    format_ass_centiseconds(end_cs),
                    tag_out,
                    joined_lines
                ));
                continue;
            }
        }

        let anim_tag = match cfg.anim.as_str() {
            "none" => format!("{{\\pos({cx},{cy})}}"),
            "fade-zoom" => {
                let out_start = dur_ms.saturating_sub(fade_ms);
                format!(
                    "{{\\pos({cx},{cy})\\fad({fade_ms},{fade_ms})\\fscx92\\fscy92\\t(0,{fade_ms},\\fscx100\\fscy100)\\t({out_start},{dur_ms},\\fscx96\\fscy96)}}"
                )
            }
            "fade-slide" => {
                let dy = (26.0 * res_scale).round() as i32;
                format!(
                    "{{\\fad({fade_ms},{fade_ms})\\move({cx},{},{cx},{cy},0,{fade_ms})}}",
                    cy + dy
                )
            }
            _ => format!("{{\\pos({cx},{cy})\\fad({fade_ms},{fade_ms})}}"),
        };

        out.push_str(&format!(
            "Dialogue: 0,{},{},Default,,0,0,0,,{}{}\n",
            format_ass_time(clipped_start),
            format_ass_time(end),
            anim_tag,
            joined_lines
        ));
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_config() -> AssLyricsConfig {
        AssLyricsConfig {
            width: 1920,
            height: 1080,
            font_family: "Permanent Marker".to_string(),
            color: "#38bdf8".to_string(),
            size: 76.0,
            pos_y: 0.5,
            anim: "fade".to_string(),
            fade_dur: 0.25,
            offset: 0.0,
            uppercase: true,
            shadow: true,
            stroke: true,
            stroke_width: 6.0,
        }
    }

    #[test]
    fn converts_hex_rgb_to_ass_bgr() {
        assert_eq!(hex_to_ass_bgr("#ff8800"), "&H000088FF");
        assert_eq!(hex_to_ass_bgr("38bdf8"), "&H00F8BD38");
        assert_eq!(hex_to_ass_bgr("invalid"), "&H00FFFFFF");
    }

    #[test]
    fn formats_ass_timestamps_accurately() {
        assert_eq!(format_ass_time(0.0), "0:00:00.00");
        assert_eq!(format_ass_time(83.45), "0:01:23.45");
        assert_eq!(format_ass_time(3661.09), "1:01:01.09");
        assert_eq!(format_ass_time(-4.0), "0:00:00.00");
    }

    #[test]
    fn escapes_ass_override_braces_and_backslashes() {
        assert_eq!(escape_ass_text(r"Hello {world} \ test"), r"Hello \{world\} \\ test");
    }

    #[test]
    fn applies_positive_offset_and_splits_fade_slide_enter_and_exit() {
        let mut cfg = sample_config();
        cfg.anim = "fade-slide".to_string();
        cfg.offset = 0.5;
        let cues = vec![LyricCue {
            start: 2.0,
            end: 5.0,
            lines: vec!["First line".into(), "Second {tag}".into()],
        }];

        let ass = generate_ass_subtitles(&cues, &cfg);
        assert!(ass.contains("WrapStyle: 1"));
        // start = 2.00 - 0.52 = 1.48, end = 5.00 - 0.52 = 4.48, fade = 0.25 -> split = 4.23
        assert!(ass.contains("Dialogue: 0,0:00:01.48,0:00:04.23,Default,,0,0,0,,{\\fad(250,0)\\move(960,566,960,540,0,250)}FIRST LINE\\NSECOND \\{TAG\\}"));
        assert!(ass.contains("Dialogue: 0,0:00:04.23,0:00:04.48,Default,,0,0,0,,{\\fad(0,250)\\move(960,540,960,522,0,250)}FIRST LINE\\NSECOND \\{TAG\\}"));
    }

    #[test]
    fn advances_export_cues_by_two_ass_centiseconds() {
        let mut cfg = sample_config();
        cfg.offset = 0.0;
        let cues = vec![LyricCue {
            start: 2.0,
            end: 5.0,
            lines: vec!["Lead".into()],
        }];

        let ass = generate_ass_subtitles(&cues, &cfg);
        // 20 ms = dos centésimas ASS: aparece y desaparece exactamente 20 ms antes.
        assert!(ass.contains("Dialogue: 0,0:00:01.98,0:00:04.98,Default,,0,0,0,,{\\pos(960,540)\\fad(250,250)}LEAD"));
    }
}
