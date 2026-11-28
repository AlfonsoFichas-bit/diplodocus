use cosmic_text::{
    Attrs, Buffer, Color as TextColor, Family, FontSystem, Metrics, Shaping, SwashCache, Weight,
};
use serde::Deserialize;
use std::f32::consts::PI;
use tiny_skia::{
    Color, FillRule, FilterQuality, LineCap, Paint, PathBuilder, Pixmap, Stroke, Transform,
};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayRenderSettings {
    pub width: u32,
    pub height: u32,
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

pub struct OverlayRegion {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

pub struct NativeOverlayRenderer {
    settings: OverlayRenderSettings,
    res_scale: f32,
    total_scale: f32,
    r: f32,
    line_w: f32,
    local_cx: f32,
    local_cy: f32,
    local_text_x: f32,
    is_right_aligned: bool,
    pub region: OverlayRegion,
    static_base: Pixmap,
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
            // Convertir straight RGBA -> premultiplied RGBA para tiny-skia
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
    // Aproximación de centrado vertical medio sobre la línea
    let start_y = center_y - px_size * 0.58;

    let pix_w = pixmap.width() as i32;
    let pix_h = pixmap.height() as i32;
    let pix_data = pixmap.data_mut();

    let mut render_pass = |ox: f32, oy: f32, color: TextColor| {
        buffer.draw(
            font_system,
            swash_cache,
            color,
            |x, y, w, h, c| {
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
            },
        );
    };

    if shadow {
        let shadow_col = TextColor::rgba(0, 0, 0, 150);
        render_pass(0.0, shadow_offset_y.max(1.5), shadow_col);
    }

    let main_col = TextColor::rgba(rgb.0, rgb.1, rgb.2, 255);
    render_pass(0.0, 0.0, main_col);
}

fn build_arc_path(cx: f32, cy: f32, r: f32, start_rad: f32, sweep_rad: f32) -> Option<tiny_skia::Path> {
    let clamped_sweep = sweep_rad.clamp(0.0, 2.0 * PI);
    if clamped_sweep <= 0.0005 {
        return None;
    }

    // Dividir en segmentos <= 90 grados para máxima precisión de Bézier cúbica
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
    ) -> Result<Self, String> {
        let res_scale = settings.width as f32 / 1920.0;
        let total_scale = res_scale * settings.overlay_scale as f32;

        let r = settings.ring_radius as f32 * total_scale;
        let line_w = settings.ring_width as f32 * total_scale;
        let outer_offset_x = settings.margin_x as f32 * res_scale + r + line_w / 2.0;
        let outer_offset_y = settings.margin_y as f32 * res_scale + r + line_w / 2.0;
        let gap_px = settings.text_gap as f32 * total_scale;

        let is_right_aligned = settings.overlay_corner == "bottom-right";
        let (cx, cy, text_x) = if is_right_aligned {
            let cx = settings.width as f32 - outer_offset_x;
            let cy = settings.height as f32 - outer_offset_y;
            (cx, cy, cx - r - line_w / 2.0 - gap_px)
        } else {
            let cx = outer_offset_x;
            let cy = outer_offset_y;
            (cx, cy, cx + r + line_w / 2.0 + gap_px)
        };

        let mut font_system = FontSystem::new();
        for font_path in custom_font_paths {
            let _ = font_system.db_mut().load_font_file(font_path);
        }
        let mut swash_cache = SwashCache::new();

        let title_px = settings.title_size as f32 * total_scale;
        let artist_px = settings.artist_size as f32 * total_scale;
        let title_w = measure_text_width(
            &mut font_system,
            &settings.title,
            &settings.font_family,
            title_px,
            Weight::BOLD,
        );
        let artist_w = measure_text_width(
            &mut font_system,
            &settings.artist,
            &settings.font_family,
            artist_px,
            Weight::NORMAL,
        );
        let max_text_w = title_w.max(artist_w);

        let pad = (24.0 * total_scale).ceil();
        let ring_outer = r + line_w / 2.0;

        let (raw_left, raw_right) = if is_right_aligned {
            let text_left = if max_text_w > 0.0 {
                text_x - max_text_w - pad
            } else {
                cx - ring_outer - pad
            };
            (text_left, cx + ring_outer + pad)
        } else {
            let text_right = if max_text_w > 0.0 {
                text_x + max_text_w + pad
            } else {
                cx + ring_outer + pad
            };
            (cx - ring_outer - pad, text_right)
        };

        let text_half_h = (title_px + artist_px + 16.0 * total_scale) / 2.0;
        let half_h = ring_outer.max(text_half_h) + pad;
        let raw_top = cy - half_h;
        let raw_bottom = cy + half_h;

        // Clamp al lienzo y asegurar dimensiones pares para FFmpeg
        let x0 = raw_left.floor().max(0.0) as u32;
        let y0 = raw_top.floor().max(0.0) as u32;
        let x1 = raw_right.ceil().min(settings.width as f32) as u32;
        let y1 = raw_bottom.ceil().min(settings.height as f32) as u32;

        let mut box_w = x1.saturating_sub(x0).max(2);
        let mut box_h = y1.saturating_sub(y0).max(2);
        if box_w % 2 != 0 && x0 + box_w < settings.width {
            box_w += 1;
        } else if box_w % 2 != 0 && box_w > 2 {
            box_w -= 1;
        }
        if box_h % 2 != 0 && y0 + box_h < settings.height {
            box_h += 1;
        } else if box_h % 2 != 0 && box_h > 2 {
            box_h -= 1;
        }

        let local_cx = cx - x0 as f32;
        let local_cy = cy - y0 as f32;
        let local_text_x = text_x - x0 as f32;

        let mut static_base = Pixmap::new(box_w, box_h)
            .ok_or_else(|| "No se pudo crear buffer de overlay nativo.".to_string())?;

        // 1. Fondo circular detrás del logo
        if settings.logo_circle_bg {
            let inner_r = (r * settings.logo_circle_radius_scale as f32).max(4.0);
            if let Some(circle_path) = PathBuilder::from_circle(local_cx, local_cy, inner_r) {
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

        // 2. Logo central
        let max_logo_box = (r * 2.0) * settings.logo_scale as f32;
        if let Some(logo_pix) = decode_logo_pixmap(logo_bytes, max_logo_box) {
            let lx = (local_cx - logo_pix.width() as f32 / 2.0).round();
            let ly = (local_cy - logo_pix.height() as f32 / 2.0).round();
            static_base.draw_pixmap(
                lx as i32,
                ly as i32,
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

        // 3. Anillo guía tenue (track)
        if settings.track_opacity > 0.0 {
            if let Some(track_path) = PathBuilder::from_circle(local_cx, local_cy, r) {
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
                static_base.stroke_path(&track_path, &paint, &stroke, Transform::identity(), None);
            }
        }

        // 4. Título y Artista
        let rgb = parse_hex_rgb(&settings.text_color);
        let line_spacing = 8.0 * total_scale;
        let has_title = !settings.title.trim().is_empty();
        let has_artist = !settings.artist.trim().is_empty();
        let shadow_off = 2.0 * total_scale;

        if has_title && has_artist {
            let total_h = title_px + artist_px + line_spacing;
            let title_y = local_cy - total_h / 2.0 + title_px / 2.0;
            let artist_y = local_cy + total_h / 2.0 - artist_px / 2.0;

            draw_text_line(
                &mut static_base,
                &mut font_system,
                &mut swash_cache,
                &settings.title,
                &settings.font_family,
                title_px,
                Weight::BOLD,
                local_text_x,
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
                local_text_x,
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
                local_text_x,
                local_cy,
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
                local_text_x,
                local_cy,
                is_right_aligned,
                rgb,
                1.0,
                settings.text_shadow,
                shadow_off,
            );
        }

        Ok(Self {
            settings,
            res_scale,
            total_scale,
            r,
            line_w,
            local_cx,
            local_cy,
            local_text_x,
            is_right_aligned,
            region: OverlayRegion {
                x: x0,
                y: y0,
                width: box_w,
                height: box_h,
            },
            static_base,
        })
    }

    pub fn render_frame_rgba(&self, time_sec: f64, progress: f64, out_buf: &mut Vec<u8>) {
        let _ = (self.res_scale, self.local_text_x, self.is_right_aligned);
        let mut frame = self.static_base.clone();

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
                self.local_cx,
                self.local_cy,
                self.r,
                start_angle,
                sweep_angle,
            ) {
                let cap = if self.settings.ring_cap == "butt" {
                    LineCap::Butt
                } else {
                    LineCap::Round
                };

                if self.settings.ring_shadow {
                    let mut shadow_paint = Paint::default();
                    shadow_paint.set_color(Color::from_rgba(0.0, 0.0, 0.0, 0.35).unwrap());
                    shadow_paint.anti_alias = true;
                    let shadow_stroke = Stroke {
                        width: self.line_w + 2.5 * self.total_scale,
                        line_cap: cap,
                        ..Stroke::default()
                    };
                    frame.stroke_path(
                        &arc_path,
                        &shadow_paint,
                        &shadow_stroke,
                        Transform::identity(),
                        None,
                    );
                }

                let mut paint = Paint::default();
                paint.set_color(parse_hex_color(&self.settings.ring_color, 1.0));
                paint.anti_alias = true;
                let stroke = Stroke {
                    width: self.line_w,
                    line_cap: cap,
                    ..Stroke::default()
                };
                frame.stroke_path(&arc_path, &paint, &stroke, Transform::identity(), None);
            }
        }

        // Convertir premultiplied RGBA -> straight RGBA para FFmpeg
        let src = frame.data();
        out_buf.resize(src.len(), 0);
        for (s, d) in src.chunks_exact(4).zip(out_buf.chunks_exact_mut(4)) {
            let a = s[3];
            if a == 0 {
                d[0] = 0;
                d[1] = 0;
                d[2] = 0;
                d[3] = 0;
            } else if a == 255 {
                d[0] = s[0];
                d[1] = s[1];
                d[2] = s[2];
                d[3] = 255;
            } else {
                let inv = 255.0 / a as f32;
                d[0] = ((s[0] as f32 * inv).round() as u16).min(255) as u8;
                d[1] = ((s[1] as f32 * inv).round() as u16).min(255) as u8;
                d[2] = ((s[2] as f32 * inv).round() as u16).min(255) as u8;
                d[3] = a;
            }
        }
    }
}
