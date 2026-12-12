use crate::error::{AppError, AppResult};
use cosmic_text::{
    Attrs, Buffer, Color as TextColor, Family, FontSystem, Metrics, Shaping, SwashCache, Weight,
};
use serde::Deserialize;
use std::f32::consts::PI;
use std::path::Path;
use tiny_skia::{
    Color, FillRule, FilterQuality, LineCap, Paint, PathBuilder, Pixmap, Stroke, Transform,
};

/// Tabla LUT en punto fijo (Q16) evaluada en tiempo de compilación para convertir
/// premultiplied RGBA -> straight RGBA sin divisiones en coma flotante por píxel.
const fn build_unpremul_lut() -> [u32; 256] {
    let mut lut = [0u32; 256];
    let mut a = 1usize;
    while a < 255 {
        lut[a] = ((255u32 << 16) + (a as u32 / 2)) / a as u32;
        a += 1;
    }
    lut[255] = 1 << 16;
    lut
}

const UNPREMUL_LUT: [u32; 256] = build_unpremul_lut();

fn unpremultiply_rgba_into(src: &[u8], out_buf: &mut Vec<u8>) {
    out_buf.resize(src.len(), 0);
    for (s, d) in src.chunks_exact(4).zip(out_buf.chunks_exact_mut(4)) {
        let a = s[3];
        if a == 0 {
            d.copy_from_slice(&[0, 0, 0, 0]);
        } else if a == 255 {
            d[0] = s[0];
            d[1] = s[1];
            d[2] = s[2];
            d[3] = 255;
        } else {
            let factor = UNPREMUL_LUT[a as usize];
            d[0] = (((s[0] as u32 * factor + 32768) >> 16).min(255)) as u8;
            d[1] = (((s[1] as u32 * factor + 32768) >> 16).min(255)) as u8;
            d[2] = (((s[2] as u32 * factor + 32768) >> 16).min(255)) as u8;
            d[3] = a;
        }
    }
}

/// Genera una silueta de sombra difuminada (3 pasadas de box-blur 1D separable ~= Gaussiano)
/// a partir del canal alfa del logo para igualar `ctx.shadowBlur = 10 * totalScale` del Canvas 2D.
fn build_logo_shadow_pixmap(logo: &Pixmap, blur_radius: usize, shadow_alpha: f32) -> Option<(Pixmap, i32)> {
    let r = blur_radius.clamp(1, 48);
    let pad = (r * 3) as u32;
    let sw = logo.width() + pad * 2;
    let sh = logo.height() + pad * 2;
    let len = (sw * sh) as usize;

    let mut alpha_a = vec![0u8; len];
    let mut alpha_b = vec![0u8; len];
    let src_data = logo.data();
    let lw = logo.width();
    let lh = logo.height();

    for y in 0..lh {
        for x in 0..lw {
            let src_a = src_data[((y * lw + x) * 4 + 3) as usize];
            alpha_a[((y + pad) * sw + (x + pad)) as usize] = src_a;
        }
    }

    let w_usize = sw as usize;
    let h_usize = sh as usize;
    let diam = (r * 2 + 1) as u32;

    for _ in 0..3 {
        // Pasada horizontal
        for y in 0..h_usize {
            let row = y * w_usize;
            let mut sum: u32 = 0;
            for ix in 0..=r {
                sum += alpha_a[row + ix.min(w_usize - 1)] as u32;
            }
            sum += (alpha_a[row] as u32) * (r as u32);
            for x in 0..w_usize {
                alpha_b[row + x] = ((sum + diam / 2) / diam) as u8;
                let left_idx = x.saturating_sub(r);
                let right_idx = (x + r + 1).min(w_usize - 1);
                sum = sum + (alpha_a[row + right_idx] as u32) - (alpha_a[row + left_idx] as u32);
            }
        }
        // Pasada vertical
        for x in 0..w_usize {
            let mut sum: u32 = 0;
            for iy in 0..=r {
                sum += alpha_b[iy.min(h_usize - 1) * w_usize + x] as u32;
            }
            sum += (alpha_b[x] as u32) * (r as u32);
            for y in 0..h_usize {
                alpha_a[y * w_usize + x] = ((sum + diam / 2) / diam) as u8;
                let top_idx = y.saturating_sub(r);
                let bot_idx = (y + r + 1).min(h_usize - 1);
                sum = sum + (alpha_b[bot_idx * w_usize + x] as u32)
                    - (alpha_b[top_idx * w_usize + x] as u32);
            }
        }
    }

    let mut shadow_pix = Pixmap::new(sw, sh)?;
    let dst = shadow_pix.data_mut();
    let clamped_opacity = shadow_alpha.clamp(0.0, 1.0);
    for (i, &a) in alpha_a.iter().enumerate() {
        if a > 0 {
            // Color negro premultiplicado: R=0, G=0, B=0, A = a * shadow_alpha
            dst[i * 4 + 3] = ((a as f32 * clamped_opacity).round() as u16).min(255) as u8;
        }
    }
    Some((shadow_pix, pad as i32))
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayRenderSettings {
    pub width: u32,
    pub height: u32,
    #[serde(default = "default_true")]
    pub show_logo: bool,
    #[serde(default = "default_true")]
    pub show_ring: bool,
    #[serde(default = "default_true")]
    pub show_song_info: bool,
    pub overlay_corner: String,
    pub margin_x: f64,
    pub margin_y: f64,
    pub overlay_scale: f64,

    pub logo_scale: f64,
    pub logo_circle_bg: bool,
    pub logo_circle_color: String,
    pub logo_circle_opacity: f64,
    pub logo_circle_radius_scale: f64,

    pub ring_rotate_enabled: bool,
    pub ring_rotate_speed: f64,
    pub ring_rotate_dir: f64,
    pub ring_start_angle: f64,
    pub ring_radius: f64,
    pub ring_width: f64,
    pub ring_color: String,
    pub ring_cap: String,
    pub track_opacity: f64,
    pub ring_shadow: bool,

    pub title: String,
    pub artist: String,
    pub font_family: String,
    pub text_color: String,
    pub title_size: f64,
    pub artist_size: f64,
    pub text_gap: f64,
    pub text_shadow: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OverlayRegion {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

pub struct NativeOverlayRenderer {
    settings: OverlayRenderSettings,
    total_scale: f32,
    r: f32,
    line_w: f32,
    ring_local_cx: f32,
    ring_local_cy: f32,
    /// Región estática completa (círculo, logo, pista guía, título y artista) guardada como PNG único.
    pub static_region: OverlayRegion,
    /// Región estrictamente acotada al anillo animado enviada por `pipe:0` (`rawvideo`).
    pub ring_region: OverlayRegion,
    static_rgba: Vec<u8>,
    ring_work_pixmap: Pixmap,
    ring_paint: Paint<'static>,
    shadow_paint: Paint<'static>,
    cap: LineCap,
}

fn clamp_even_region(
    raw_left: f32,
    raw_top: f32,
    raw_right: f32,
    raw_bottom: f32,
    canvas_w: u32,
    canvas_h: u32,
) -> OverlayRegion {
    let x0 = raw_left.floor().max(0.0).min(canvas_w.saturating_sub(2) as f32) as u32;
    let y0 = raw_top.floor().max(0.0).min(canvas_h.saturating_sub(2) as f32) as u32;
    let x1 = raw_right.ceil().min(canvas_w as f32).max((x0 + 2) as f32) as u32;
    let y1 = raw_bottom.ceil().min(canvas_h as f32).max((y0 + 2) as f32) as u32;

    let mut box_w = x1.saturating_sub(x0).max(2);
    let mut box_h = y1.saturating_sub(y0).max(2);

    if box_w % 2 != 0 && x0 + box_w < canvas_w {
        box_w += 1;
    } else if box_w % 2 != 0 && box_w > 2 {
        box_w -= 1;
    }
    if box_h % 2 != 0 && y0 + box_h < canvas_h {
        box_h += 1;
    } else if box_h % 2 != 0 && box_h > 2 {
        box_h -= 1;
    }

    OverlayRegion {
        x: x0,
        y: y0,
        width: box_w,
        height: box_h,
    }
}

fn parse_hex_color(hex: &str, alpha: f32) -> Color {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        let r = u8::from_str_radix(&clean[0..2], 16).unwrap_or(255) as f32 / 255.0;
        let g = u8::from_str_radix(&clean[2..4], 16).unwrap_or(255) as f32 / 255.0;
        let b = u8::from_str_radix(&clean[4..6], 16).unwrap_or(255) as f32 / 255.0;
        return Color::from_rgba(r, g, b, alpha.clamp(0.0, 1.0)).unwrap_or(Color::WHITE);
    }
    Color::from_rgba(1.0, 1.0, 1.0, alpha.clamp(0.0, 1.0)).unwrap_or(Color::WHITE)
}

fn parse_hex_rgb(hex: &str) -> (u8, u8, u8) {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        let r = u8::from_str_radix(&clean[0..2], 16).unwrap_or(255);
        let g = u8::from_str_radix(&clean[2..4], 16).unwrap_or(255);
        let b = u8::from_str_radix(&clean[4..6], 16).unwrap_or(255);
        return (r, g, b);
    }
    (255, 255, 255)
}

fn decode_logo_pixmap(logo_bytes: &[u8], max_box: f32) -> Option<Pixmap> {
    if logo_bytes.is_empty() {
        return None;
    }

    let trimmed = String::from_utf8_lossy(&logo_bytes[..logo_bytes.len().min(512)]);
    if trimmed.contains("<svg") || trimmed.contains("<?xml") {
        let opt = resvg::usvg::Options::default();
        if let Ok(tree) = resvg::usvg::Tree::from_data(logo_bytes, &opt) {
            let size = tree.size();
            let sw = size.width().max(1.0);
            let sh = size.height().max(1.0);
            let fit = (max_box / sw).min(max_box / sh);
            let out_w = (sw * fit).round().max(1.0) as u32;
            let out_h = (sh * fit).round().max(1.0) as u32;
            if let Some(mut pix) = Pixmap::new(out_w, out_h) {
                let sx = out_w as f32 / sw;
                let sy = out_h as f32 / sh;
                resvg::render(&tree, Transform::from_scale(sx, sy), &mut pix.as_mut());
                return Some(pix);
            }
        }
    }

    if let Ok(dyn_img) = image::load_from_memory(logo_bytes) {
        let rgba = dyn_img.to_rgba8();
        let (iw, ih) = rgba.dimensions();
        if iw == 0 || ih == 0 {
            return None;
        }
        let fit = (max_box / iw as f32).min(max_box / ih as f32);
        let out_w = (iw as f32 * fit).round().max(1.0) as u32;
        let out_h = (ih as f32 * fit).round().max(1.0) as u32;
        let resized = image::imageops::resize(
            &rgba,
            out_w,
            out_h,
            image::imageops::FilterType::Lanczos3,
        );
        if let Some(mut pix) = Pixmap::new(out_w, out_h) {
            let dst = pix.data_mut();
            for (src_px, dst_px) in resized.pixels().zip(dst.chunks_exact_mut(4)) {
                let a = src_px[3] as f32 / 255.0;
                dst_px[0] = ((src_px[0] as f32 * a).round() as u8).min(src_px[3]);
                dst_px[1] = ((src_px[1] as f32 * a).round() as u8).min(src_px[3]);
                dst_px[2] = ((src_px[2] as f32 * a).round() as u8).min(src_px[3]);
                dst_px[3] = src_px[3];
            }
            return Some(pix);
        }
    }

    None
}

fn measure_text_width(
    font_system: &mut FontSystem,
    text: &str,
    font_family: &str,
    px_size: f32,
    weight: Weight,
) -> f32 {
    if text.trim().is_empty() {
        return 0.0;
    }
    let mut buffer = Buffer::new(font_system, Metrics::new(px_size, px_size * 1.2));
    buffer.set_size(font_system, Some(4000.0), Some(px_size * 2.0));
    let family = match font_family {
        "system-ui" => Family::SansSerif,
        other => Family::Name(other),
    };
    let attrs = Attrs::new().family(family).weight(weight);
    buffer.set_text(font_system, text, &attrs, Shaping::Advanced);
    buffer.shape_until_scroll(font_system, false);

    let mut max_w: f32 = 0.0;
    for run in buffer.layout_runs() {
        max_w = max_w.max(run.line_w);
    }
    max_w
}

#[allow(clippy::too_many_arguments)]
fn draw_text_line(
    pixmap: &mut Pixmap,
    font_system: &mut FontSystem,
    swash_cache: &mut SwashCache,
    text: &str,
    font_family: &str,
    px_size: f32,
    weight: Weight,
    anchor_x: f32,
    center_y: f32,
    right_aligned: bool,
    rgb: (u8, u8, u8),
    alpha: f32,
    shadow: bool,
    shadow_offset_y: f32,
) {
    if text.trim().is_empty() {
        return;
    }

    let mut buffer = Buffer::new(font_system, Metrics::new(px_size, px_size * 1.2));
    buffer.set_size(font_system, Some(4000.0), Some(px_size * 2.0));
    let family = match font_family {
        "system-ui" => Family::SansSerif,
        other => Family::Name(other),
    };
    let attrs = Attrs::new().family(family).weight(weight);
    buffer.set_text(font_system, text, &attrs, Shaping::Advanced);
    buffer.shape_until_scroll(font_system, false);

    let line_w = buffer
        .layout_runs()
        .map(|r| r.line_w)
        .fold(0.0_f32, f32::max);
    let start_x = if right_aligned {
        anchor_x - line_w
    } else {
        anchor_x
    };
    let start_y = center_y - px_size * 0.58;

    let pix_w = pixmap.width() as i32;
    let pix_h = pixmap.height() as i32;
    let pix_data = pixmap.data_mut();

    let mut render_pass = |ox: f32, oy: f32, color: TextColor| {
        buffer.draw(font_system, swash_cache, color, |x, y, w, h, c| {
            if w != 1 || h != 1 || c.a() == 0 {
                return;
            }
            let px = x + (start_x + ox).round() as i32;
            let py = y + (start_y + oy).round() as i32;
            if px < 0 || py < 0 || px >= pix_w || py >= pix_h {
                return;
            }
            let idx = ((py * pix_w + px) * 4) as usize;
            let sa = (c.a() as f32 / 255.0) * alpha;
            let sr = (c.r() as f32 / 255.0) * sa;
            let sg = (c.g() as f32 / 255.0) * sa;
            let sb = (c.b() as f32 / 255.0) * sa;

            let da = pix_data[idx + 3] as f32 / 255.0;
            let dr = pix_data[idx] as f32 / 255.0;
            let dg = pix_data[idx + 1] as f32 / 255.0;
            let db = pix_data[idx + 2] as f32 / 255.0;

            let inv = 1.0 - sa;
            pix_data[idx] = ((sr + dr * inv).clamp(0.0, 1.0) * 255.0).round() as u8;
            pix_data[idx + 1] = ((sg + dg * inv).clamp(0.0, 1.0) * 255.0).round() as u8;
            pix_data[idx + 2] = ((sb + db * inv).clamp(0.0, 1.0) * 255.0).round() as u8;
            pix_data[idx + 3] = ((sa + da * inv).clamp(0.0, 1.0) * 255.0).round() as u8;
        });
    };

    if shadow {
        let shadow_col = TextColor::rgba(0, 0, 0, 150);
        render_pass(0.0, shadow_offset_y.max(1.5), shadow_col);
    }

    let main_col = TextColor::rgba(rgb.0, rgb.1, rgb.2, 255);
    render_pass(0.0, 0.0, main_col);
}

fn build_arc_path(
    cx: f32,
    cy: f32,
    r: f32,
    start_rad: f32,
    sweep_rad: f32,
) -> Option<tiny_skia::Path> {
    let clamped_sweep = sweep_rad.clamp(0.0, 2.0 * PI);
    if clamped_sweep <= 0.0005 {
        return None;
    }

    let segments = ((clamped_sweep / (PI / 2.0)).ceil() as usize).max(1);
    let step = clamped_sweep / segments as f32;

    let mut pb = PathBuilder::new();
    let mut angle = start_rad;
    pb.move_to(cx + r * angle.cos(), cy + r * angle.sin());

    for _ in 0..segments {
        let next_angle = angle + step;
        let half = step / 2.0;
        let k = (4.0 / 3.0) * (1.0 - half.cos()) / half.sin().max(1e-6);

        let x0 = cx + r * angle.cos();
        let y0 = cy + r * angle.sin();
        let x3 = cx + r * next_angle.cos();
        let y3 = cy + r * next_angle.sin();

        let x1 = x0 - k * r * angle.sin();
        let y1 = y0 + k * r * angle.cos();
        let x2 = x3 + k * r * next_angle.sin();
        let y2 = y3 - k * r * next_angle.cos();

        pb.cubic_to(x1, y1, x2, y2, x3, y3);
        angle = next_angle;
    }

    pb.finish()
}

impl NativeOverlayRenderer {
    pub fn new(
        settings: OverlayRenderSettings,
        logo_bytes: &[u8],
        custom_font_paths: &[String],
    ) -> AppResult<Self> {
        let res_scale = settings.width as f32 / 1920.0;
        let total_scale = res_scale * settings.overlay_scale as f32;
        let has_badge = settings.show_logo || settings.show_ring;

        let r = settings.ring_radius as f32 * total_scale;
        let line_w = settings.ring_width as f32 * total_scale;
        let gap_px = settings.text_gap as f32 * total_scale;

        let title_px = settings.title_size as f32 * total_scale;
        let artist_px = settings.artist_size as f32 * total_scale;
        let line_spacing = 8.0 * total_scale;
        let has_title = settings.show_song_info && !settings.title.trim().is_empty();
        let has_artist = settings.show_song_info && !settings.artist.trim().is_empty();
        let has_text = has_title || has_artist;

        let text_half_h = if has_title && has_artist {
            (title_px + artist_px + line_spacing) / 2.0
        } else if has_title {
            title_px / 2.0
        } else if has_artist {
            artist_px / 2.0
        } else {
            0.0
        };

        let is_right_aligned = settings.overlay_corner == "bottom-right";
        let (cx, cy, text_x) = if !has_badge {
            let margin_x_px = settings.margin_x as f32 * res_scale;
            let margin_y_px = settings.margin_y as f32 * res_scale;
            if is_right_aligned {
                let tx = settings.width as f32 - margin_x_px;
                let cy = settings.height as f32 - margin_y_px - text_half_h;
                (tx, cy, tx)
            } else {
                let tx = margin_x_px;
                let cy = margin_y_px + text_half_h;
                (tx, cy, tx)
            }
        } else {
            let badge_half_stroke = if settings.show_ring { line_w / 2.0 } else { 0.0 };
            let outer_offset_x = settings.margin_x as f32 * res_scale + r + badge_half_stroke;
            let outer_offset_y = settings.margin_y as f32 * res_scale + r + badge_half_stroke;
            if is_right_aligned {
                let cx = settings.width as f32 - outer_offset_x;
                let cy = settings.height as f32 - outer_offset_y;
                (cx, cy, cx - r - badge_half_stroke - gap_px)
            } else {
                let cx = outer_offset_x;
                let cy = outer_offset_y;
                (cx, cy, cx + r + badge_half_stroke + gap_px)
            }
        };

        let mut font_system = FontSystem::new();
        for font_path in custom_font_paths {
            let _ = font_system.db_mut().load_font_file(font_path);
        }
        let mut swash_cache = SwashCache::new();

        let title_w = if has_title {
            measure_text_width(
                &mut font_system,
                &settings.title,
                &settings.font_family,
                title_px,
                Weight::BOLD,
            )
        } else {
            0.0
        };
        let artist_w = if has_artist {
            measure_text_width(
                &mut font_system,
                &settings.artist,
                &settings.font_family,
                artist_px,
                Weight::NORMAL,
            )
        } else {
            0.0
        };
        let max_text_w = title_w.max(artist_w);

        let pad = (24.0 * total_scale).ceil();
        let has_static_track = settings.show_ring && settings.track_opacity > 0.0;
        let has_any_static = settings.show_logo || has_static_track || has_text;

        let static_region = if !has_any_static {
            OverlayRegion {
                x: 0,
                y: 0,
                width: 2,
                height: 2,
            }
        } else if !has_badge {
            let (raw_left, raw_right) = if is_right_aligned {
                (text_x - max_text_w - pad, text_x + pad)
            } else {
                (text_x - pad, text_x + max_text_w + pad)
            };
            let half_h = (text_half_h + 8.0 * total_scale) + pad;
            clamp_even_region(
                raw_left,
                cy - half_h,
                raw_right,
                cy + half_h,
                settings.width,
                settings.height,
            )
        } else {
            let badge_outer = r + if settings.show_ring { line_w / 2.0 } else { 0.0 };
            let (raw_left, raw_right) = if is_right_aligned {
                let text_left = if has_text && max_text_w > 0.0 {
                    text_x - max_text_w - pad
                } else {
                    cx - badge_outer - pad
                };
                (text_left, cx + badge_outer + pad)
            } else {
                let text_right = if has_text && max_text_w > 0.0 {
                    text_x + max_text_w + pad
                } else {
                    cx + badge_outer + pad
                };
                (cx - badge_outer - pad, text_right)
            };
            let text_box_half_h = if has_text {
                text_half_h + 8.0 * total_scale
            } else {
                0.0
            };
            let half_h = badge_outer.max(text_box_half_h) + pad;
            clamp_even_region(
                raw_left,
                cy - half_h,
                raw_right,
                cy + half_h,
                settings.width,
                settings.height,
            )
        };

        // Región estricta únicamente para el anillo dinámico (reduce ~75-85% el área de pipe:0).
        // Si el anillo está oculto, se usa una región 2x2 transparente mínima para conservar el clock/stop de FFmpeg.
        let ring_region = if settings.show_ring {
            let ring_pad = ((line_w + 3.0 * total_scale) / 2.0 + 6.0 * total_scale)
                .ceil()
                .max(6.0);
            let ring_half = r + ring_pad;
            clamp_even_region(
                cx - ring_half,
                cy - ring_half,
                cx + ring_half,
                cy + ring_half,
                settings.width,
                settings.height,
            )
        } else {
            OverlayRegion {
                x: 0,
                y: 0,
                width: 2,
                height: 2,
            }
        };

        let static_cx = cx - static_region.x as f32;
        let static_cy = cy - static_region.y as f32;
        let static_text_x = text_x - static_region.x as f32;

        let mut static_base = Pixmap::new(static_region.width, static_region.height)
            .ok_or_else(|| AppError::Render("No se pudo crear buffer estático del overlay.".into()))?;

        // 1. Fondo circular detrás del logo
        if settings.show_logo && settings.logo_circle_bg {
            let inner_r = (r * settings.logo_circle_radius_scale as f32).max(4.0);
            if let Some(circle_path) = PathBuilder::from_circle(static_cx, static_cy, inner_r) {
                let mut paint = Paint::default();
                paint.set_color(parse_hex_color(
                    &settings.logo_circle_color,
                    settings.logo_circle_opacity as f32,
                ));
                paint.anti_alias = true;
                static_base.fill_path(
                    &circle_path,
                    &paint,
                    FillRule::Winding,
                    Transform::identity(),
                    None,
                );
            }
        }

        // 2. Logo central (con sombra difuminada suave cuando text_shadow && !logo_circle_bg, igual que Canvas 2D)
        if settings.show_logo {
            let max_logo_box = (r * 2.0) * settings.logo_scale as f32;
            if let Some(logo_pix) = decode_logo_pixmap(logo_bytes, max_logo_box) {
                let lx = (static_cx - logo_pix.width() as f32 / 2.0).round() as i32;
                let ly = (static_cy - logo_pix.height() as f32 / 2.0).round() as i32;

                if settings.text_shadow && !settings.logo_circle_bg {
                    let blur_r = (3.5 * total_scale).round().max(1.0) as usize;
                    let offset_y = (2.0 * total_scale).round() as i32;
                    if let Some((shadow_pix, pad_px)) =
                        build_logo_shadow_pixmap(&logo_pix, blur_r, 0.45)
                    {
                        static_base.draw_pixmap(
                            lx - pad_px,
                            ly - pad_px + offset_y,
                            shadow_pix.as_ref(),
                            &tiny_skia::PixmapPaint {
                                opacity: 1.0,
                                blend_mode: tiny_skia::BlendMode::SourceOver,
                                quality: FilterQuality::Bilinear,
                            },
                            Transform::identity(),
                            None,
                        );
                    }
                }

                static_base.draw_pixmap(
                    lx,
                    ly,
                    logo_pix.as_ref(),
                    &tiny_skia::PixmapPaint {
                        opacity: 1.0,
                        blend_mode: tiny_skia::BlendMode::SourceOver,
                        quality: FilterQuality::Bicubic,
                    },
                    Transform::identity(),
                    None,
                );
            }
        }

        // 3. Anillo guía tenue (track)
        if has_static_track {
            if let Some(track_path) = PathBuilder::from_circle(static_cx, static_cy, r) {
                let mut paint = Paint::default();
                paint.set_color(parse_hex_color(
                    &settings.ring_color,
                    settings.track_opacity as f32,
                ));
                paint.anti_alias = true;
                let stroke = Stroke {
                    width: line_w,
                    ..Stroke::default()
                };
                static_base.stroke_path(
                    &track_path,
                    &paint,
                    &stroke,
                    Transform::identity(),
                    None,
                );
            }
        }

        // 4. Título y Artista
        let rgb = parse_hex_rgb(&settings.text_color);
        let shadow_off = 2.0 * total_scale;

        if has_title && has_artist {
            let total_h = title_px + artist_px + line_spacing;
            let title_y = static_cy - total_h / 2.0 + title_px / 2.0;
            let artist_y = static_cy + total_h / 2.0 - artist_px / 2.0;

            draw_text_line(
                &mut static_base,
                &mut font_system,
                &mut swash_cache,
                &settings.title,
                &settings.font_family,
                title_px,
                Weight::BOLD,
                static_text_x,
                title_y,
                is_right_aligned,
                rgb,
                1.0,
                settings.text_shadow,
                shadow_off,
            );

            draw_text_line(
                &mut static_base,
                &mut font_system,
                &mut swash_cache,
                &settings.artist,
                &settings.font_family,
                artist_px,
                Weight::NORMAL,
                static_text_x,
                artist_y,
                is_right_aligned,
                rgb,
                0.92,
                settings.text_shadow,
                shadow_off,
            );
        } else if has_title {
            draw_text_line(
                &mut static_base,
                &mut font_system,
                &mut swash_cache,
                &settings.title,
                &settings.font_family,
                title_px,
                Weight::BOLD,
                static_text_x,
                static_cy,
                is_right_aligned,
                rgb,
                1.0,
                settings.text_shadow,
                shadow_off,
            );
        } else if has_artist {
            draw_text_line(
                &mut static_base,
                &mut font_system,
                &mut swash_cache,
                &settings.artist,
                &settings.font_family,
                artist_px,
                Weight::NORMAL,
                static_text_x,
                static_cy,
                is_right_aligned,
                rgb,
                1.0,
                settings.text_shadow,
                shadow_off,
            );
        }

        let mut static_rgba = Vec::with_capacity(static_base.data().len());
        unpremultiply_rgba_into(static_base.data(), &mut static_rgba);

        let ring_work_pixmap = Pixmap::new(ring_region.width, ring_region.height)
            .ok_or_else(|| AppError::Render("No se pudo crear buffer dinámico del anillo.".into()))?;

        let mut ring_paint = Paint::default();
        ring_paint.set_color(parse_hex_color(&settings.ring_color, 1.0));
        ring_paint.anti_alias = true;

        let mut shadow_paint = Paint::default();
        shadow_paint.set_color(Color::from_rgba(0.0, 0.0, 0.0, 0.35).unwrap_or(Color::BLACK));
        shadow_paint.anti_alias = true;

        let cap = if settings.ring_cap == "butt" {
            LineCap::Butt
        } else {
            LineCap::Round
        };

        Ok(Self {
            ring_local_cx: cx - ring_region.x as f32,
            ring_local_cy: cy - ring_region.y as f32,
            settings,
            total_scale,
            r,
            line_w,
            static_region,
            ring_region,
            static_rgba,
            ring_work_pixmap,
            ring_paint,
            shadow_paint,
            cap,
        })
    }

    /// Guarda la capa estática (logo, círculo, track, título y artista) una sola vez como PNG RGBA.
    pub fn save_static_overlay_png(&self, path: &Path) -> AppResult<()> {
        let img = image::RgbaImage::from_raw(
            self.static_region.width,
            self.static_region.height,
            self.static_rgba.clone(),
        )
        .ok_or_else(|| AppError::Render("Dimensiones inválidas al construir PNG estático.".into()))?;

        img.save(path)
            .map_err(|e| AppError::Render(format!("No se pudo guardar static_overlay.png: {e}")))
    }

    pub fn ring_frame_byte_len(&self) -> usize {
        (self.ring_region.width as usize) * (self.ring_region.height as usize) * 4
    }

    /// Renderiza únicamente el arco animado del anillo reutilizando `ring_work_pixmap`
    /// (cero asignaciones de memoria por frame) y des-premultiplicando con LUT entera.
    pub fn render_ring_frame_rgba(&mut self, time_sec: f64, progress: f64, out_buf: &mut Vec<u8>) {
        if !self.settings.show_ring {
            let byte_len = self.ring_frame_byte_len();
            out_buf.resize(byte_len, 0);
            out_buf.fill(0);
            return;
        }

        self.ring_work_pixmap.fill(Color::TRANSPARENT);

        let clamped_progress = progress.clamp(0.0, 1.0) as f32;
        if clamped_progress > 0.0005 {
            let base_rad = (self.settings.ring_start_angle as f32) * PI / 180.0;
            let orbit_rad = if self.settings.ring_rotate_enabled {
                ((time_sec * self.settings.ring_rotate_speed * self.settings.ring_rotate_dir)
                    as f32)
                    * PI
                    / 180.0
            } else {
                0.0
            };

            let start_angle = base_rad + orbit_rad;
            let sweep_angle = clamped_progress * 2.0 * PI;

            if let Some(arc_path) = build_arc_path(
                self.ring_local_cx,
                self.ring_local_cy,
                self.r,
                start_angle,
                sweep_angle,
            ) {
                if self.settings.ring_shadow {
                    let shadow_stroke = Stroke {
                        width: self.line_w + 2.5 * self.total_scale,
                        line_cap: self.cap,
                        ..Stroke::default()
                    };
                    self.ring_work_pixmap.stroke_path(
                        &arc_path,
                        &self.shadow_paint,
                        &shadow_stroke,
                        Transform::identity(),
                        None,
                    );
                }

                let stroke = Stroke {
                    width: self.line_w,
                    line_cap: self.cap,
                    ..Stroke::default()
                };
                self.ring_work_pixmap.stroke_path(
                    &arc_path,
                    &self.ring_paint,
                    &stroke,
                    Transform::identity(),
                    None,
                );
            }
        }

        unpremultiply_rgba_into(self.ring_work_pixmap.data(), out_buf);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_region_to_even_dimensions_within_canvas() {
        let reg = clamp_even_region(-15.3, -8.1, 211.2, 199.4, 1920, 1080);
        assert_eq!(reg.x, 0);
        assert_eq!(reg.y, 0);
        assert_eq!(reg.width % 2, 0);
        assert_eq!(reg.height % 2, 0);

        let br = clamp_even_region(1701.1, 881.2, 1950.0, 1105.0, 1920, 1080);
        assert!(br.x + br.width <= 1920);
        assert!(br.y + br.height <= 1080);
        assert_eq!(br.width % 2, 0);
        assert_eq!(br.height % 2, 0);
    }

    #[test]
    fn unpremultiply_lut_restores_straight_rgba_accurately() {
        // R=200 con A=128 -> premultiplied = 100
        let premul = vec![0, 0, 0, 0, 100, 50, 25, 128, 220, 180, 90, 255];
        let mut out = Vec::new();
        unpremultiply_rgba_into(&premul, &mut out);

        assert_eq!(&out[0..4], &[0, 0, 0, 0]);
        assert!((out[4] as i32 - 199).abs() <= 1);
        assert!((out[5] as i32 - 100).abs() <= 1);
        assert!((out[6] as i32 - 50).abs() <= 1);
        assert_eq!(out[7], 128);
        assert_eq!(&out[8..12], &[220, 180, 90, 255]);
    }

    fn sample_settings() -> OverlayRenderSettings {
        OverlayRenderSettings {
            width: 1920,
            height: 1080,
            show_logo: true,
            show_ring: true,
            show_song_info: true,
            overlay_corner: "top-left".into(),
            margin_x: 48.0,
            margin_y: 42.0,
            overlay_scale: 1.0,
            logo_scale: 0.68,
            logo_circle_bg: false,
            logo_circle_color: "#ffffff".into(),
            logo_circle_opacity: 1.0,
            logo_circle_radius_scale: 0.88,
            ring_rotate_enabled: true,
            ring_rotate_speed: 18.0,
            ring_rotate_dir: 1.0,
            ring_start_angle: -90.0,
            ring_radius: 88.0,
            ring_width: 4.5,
            ring_color: "#ffffff".into(),
            ring_cap: "round".into(),
            track_opacity: 0.2,
            ring_shadow: true,
            title: "Dirty Pleasures (feat. Jake Shears)".into(),
            artist: "Purple Disco Machine".into(),
            font_family: "system-ui".into(),
            text_color: "#ffffff".into(),
            title_size: 40.0,
            artist_size: 30.0,
            text_gap: 28.0,
            text_shadow: true,
        }
    }

    #[test]
    fn ring_region_is_smaller_than_full_static_overlay_with_text() {
        let settings = sample_settings();
        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="white"/></svg>"#;
        let mut renderer = NativeOverlayRenderer::new(settings, svg, &[]).unwrap();

        assert_eq!(renderer.ring_region.width % 2, 0);
        assert_eq!(renderer.ring_region.height % 2, 0);
        assert!(renderer.ring_region.width <= renderer.static_region.width);

        let mut buf = Vec::new();
        renderer.render_ring_frame_rgba(1.5, 0.5, &mut buf);
        assert_eq!(buf.len(), renderer.ring_frame_byte_len());
    }

    #[test]
    fn hides_all_overlay_elements_into_minimal_transparent_regions() {
        let mut settings = sample_settings();
        settings.show_logo = false;
        settings.show_ring = false;
        settings.show_song_info = false;

        let mut renderer = NativeOverlayRenderer::new(settings, &[], &[]).unwrap();
        assert_eq!(renderer.static_region, OverlayRegion { x: 0, y: 0, width: 2, height: 2 });
        assert_eq!(renderer.ring_region, OverlayRegion { x: 0, y: 0, width: 2, height: 2 });
        assert!(renderer.static_rgba.iter().all(|&b| b == 0));

        let mut buf = Vec::new();
        renderer.render_ring_frame_rgba(2.0, 0.5, &mut buf);
        assert_eq!(buf.len(), 16);
        assert!(buf.iter().all(|&b| b == 0));
    }

    #[test]
    fn song_info_only_anchors_near_corner_without_badge_gap() {
        let mut settings = sample_settings();
        settings.show_logo = false;
        settings.show_ring = false;
        settings.show_song_info = true;

        let renderer = NativeOverlayRenderer::new(settings, &[], &[]).unwrap();
        assert_eq!(renderer.ring_region, OverlayRegion { x: 0, y: 0, width: 2, height: 2 });
        assert!(renderer.static_region.x <= 48);
        assert!(renderer.static_region.width > 2);
    }
}
