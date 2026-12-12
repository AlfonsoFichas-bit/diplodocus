<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="branding/digital/horizontal/diplodocus-horizontal-white.svg" />
    <source media="(prefers-color-scheme: light)" srcset="branding/source/diplodocus-horizontal-color.svg" />
    <img alt="Diplodocus — Overlay Studio 1:1" src="branding/source/diplodocus-horizontal-color.svg" width="420" />
  </picture>
</p>

<p align="center">
  <strong>Overlay Studio 1:1 — Animador Musical y Lyric Video en 720p / 1080p / 4K</strong>
</p>

---

**Diplodocus** es una aplicación de escritorio construida con **Tauri v2**, **React**, **TypeScript** y **Tailwind CSS**, diseñada para generar overlays musicales animados y *lyric videos* sincronizados con precisión de cuadro mediante un motor nativo en **Rust + FFmpeg**.

## Características principales

- **Anillo de progreso orbital:** Anillo circular con rotación continua, radio/grosor configurables, fondo circular opcional para el logo y ubicación en esquina **Superior Izquierda** o **Inferior Derecha**.
- **Detección automática de BPM:** Analiza la canción cargada (`web-audio-beat-detector`) para calcular la velocidad de rotación del anillo según la cadencia musical elegida (con ajuste rápido `÷2` / `×2` o modo manual).
- **Letras sincronizadas (`.SRT` / `.VTT`):** Soporte de subtítulos con ajuste de tipografía, color, tamaño, posición vertical, offset de tiempo, mayúsculas, sombra, borde y animaciones (`fade`, `fade-zoom`, `fade-slide`, `none`).
- **Fondos flexibles:** Color sólido (incluyendo Chroma Verde/Azul), imagen o video en bucle con desenfoque/oscurecimiento, y **Modo Alfa (Transparente)** para superponer en editores de video u OBS.
- **Exportación nativa en Rust + FFmpeg:**
  - Renderizado determinista sin desfase de audio ni cortes iniciales.
  - Detección automática de aceleración por hardware (`h264_nvenc`, `h264_amf`, `h264_qsv`) con respaldo en `libx264` para **MP4**, y **WebM VP9/VP8** (`yuva420p`) para transparencia alfa.
  - Vista previa interactiva ligera en tiempo real durante la edición.

## Requisitos

- [Bun](https://bun.sh/) (`>= 1.x`)
- [Rust](https://www.rust-lang.org/) y requisitos de [Tauri v2](https://v2.tauri.app/start/prerequisites/)
- [FFmpeg](https://ffmpeg.org/) disponible en `PATH` (para exportación nativa MP4/WebM; fuera de Tauri o sin FFmpeg usa `MediaRecorder` como respaldo)

### Dependencias de audio en Linux (GStreamer)

Si al ejecutar el AppImage en la terminal aparecen avisos sobre `appsink` o `autoaudiosink`, instala los plugins de GStreamer del sistema.

**Ubuntu / Debian:**

```bash
sudo apt update
sudo apt install gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-tools
```

**Arch Linux:**

```bash
sudo pacman -S gst-plugins-base gst-plugins-good
```

Después verifica que GStreamer encuentre ambos elementos:

```bash
gst-inspect-1.0 appsink
gst-inspect-1.0 autoaudiosink
```

`appsink` viene en los plugins base y `autoaudiosink`, en los plugins good. En Ubuntu, usa el comando de `apt`, no el de `pacman`. Cierra y vuelve a ejecutar el AppImage después de instalar los paquetes.

Si los avisos persisten aunque `gst-inspect-1.0` sí encuentre los elementos, es posible que el AppImage no esté detectando los plugins del sistema.

## Desarrollo y comandos

```bash
# Instalar dependencias
bun install

# Ejecutar la aplicación de escritorio en desarrollo
bun run tauri dev

# Ejecutar pruebas unitarias
bun test

# Compilar frontend (TypeScript + Vite)
bun run build

# Generar instalador / ejecutable de producción
bun run tauri build
```

## Snap (Linux)

El `.snap` se define en `snap/snapcraft.yaml` (base `core24`, confinement `strict`, `amd64`). En Ubuntu 24.04:

```bash
snapcraft pack --destructive-mode
# o con LXD/multipass en otros Linux:
snapcraft pack
# o construcción remota en Launchpad (descarga el .snap resultante):
snapcraft remote-build --launchpad-accept-public-upload
```

Para publicar en la Snap Store y demás detalles del empaquetado, consulta [`snap/README.md`](snap/README.md).

## Estructura del proyecto

```text
diplodocus/
├── src/                  # Interfaz React, vista previa Canvas, audio y hooks
├── src-tauri/            # Backend Rust (Tauri, renderizador nativo, ASS y FFmpeg)
├── tests/                # Pruebas unitarias con bun:test
├── public/               # Favicons de la aplicación
└── branding/             # Kit de identidad visual (SVGs maestros, variantes y guía)
```

Consulta [branding/README-brand-guidelines.md](branding/README-brand-guidelines.md) para ver la paleta de colores, áreas de respeto y uso del logotipo.
