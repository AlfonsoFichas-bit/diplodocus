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

fn hex_to_ass_bgr(hex: &str) -> String {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        let r = &clean[0..2];
        let g = &clean[2..4];
        let b = &clean[4..6];
        return format!("&H00{}{}{}", b.to_uppercase(), g.to_uppercase(), r.to_uppercase());
    }
    "&H00FFFFFF".to_string()
}

fn format_ass_time(sec: f64) -> String {
    let s = sec.max(0.0);
    let total_cs = (s * 100.0).round() as u64;
    let cs = total_cs % 100;
    let total_secs = total_cs / 100;
    let secs = total_secs % 60;
    let total_mins = total_secs / 60;
    let mins = total_mins % 60;
    let hours = total_mins / 60;
    format!("{hours}:{mins:02}:{secs:02}.{cs:02}")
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
    let margin_lr = ((cfg.width as f64 * 0.07).round() as i32).max(20);

    let mut out = String::new();
    out.push_str("[Script Info]\n");
    out.push_str("ScriptType: v4.00+\n");
    out.push_str(&format!("PlayResX: {}\n", cfg.width));
    out.push_str(&format!("PlayResY: {}\n", cfg.height));
    out.push_str("WrapStyle: 0\n");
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
    out.push_str("Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n");

    for cue in cues {
        let start = cue.start - cfg.offset;
        let end = cue.end - cfg.offset;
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
