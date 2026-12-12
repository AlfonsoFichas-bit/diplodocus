# AGENTS.md

## Especificación de diseño intocable: adelanto de subtítulos en exportación

Este proyecto tiene una decisión de diseño **congelada**. No debe modificarse,
eliminarse ni "mejorarse" sin una instrucción explícita del usuario.

### Regla

Al exportar video, los subtítulos (.SRT / .VTT) se adelantan **20 ms**
(dos centésimas de segundo). La vista previa **no** se desplaza: el adelanto
existe únicamente en la exportación.

### Por qué 20 ms

- La exportación nativa quema los subtítulos con FFmpeg/libass en formato ASS.
- ASS solo resuelve centésimas de segundo; 20 ms son dos centésimas y producen
  un adelanto representable y perceptible.
- Un adelanto menor (por ejemplo 1 ms) se redondearía a cero y normalmente no
  tendría efecto.

### Dónde vive

- `src-tauri/src/ass_generator.rs` → `EXPORT_SUBTITLE_LEAD_SEC = 0.020`
  (exportación nativa FFmpeg).
- `src/utils/exportTiming.ts` → `EXPORT_SUBTITLE_LEAD_SEC = 0.02`
  (fallback MediaRecorder). Ambos valores deben coincidir.
- El adelanto se suma al offset del usuario y se aplica al cue completo
  (aparición y desaparición), evitando solapamientos entre cues consecutivos.

### Invariantes

1. El adelanto solo se aplica durante la exportación.
2. La vista previa y el offset ajustable por el usuario no cambian.
3. Los dos valores (Rust y TypeScript) deben permanecer sincronizados en 20 ms.
4. Los tests que verifican este comportamiento no deben eliminarse ni relajarse.

Cualquier cambio en estos puntos requiere autorización explícita del usuario.
