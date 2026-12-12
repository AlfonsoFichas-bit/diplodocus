# Publicar Diplodocus en Snapcraft

Esta carpeta contiene el empaquetado **snap** de Diplodocus (Tauri v2 + React).

## Contenido

- `snapcraft.yaml` — definición del snap (base `core24`, confinement `strict`, solo `amd64`).
- `gui/icon.png` — ícono de la aplicación (512×512).
- `gui/diplodocus.desktop` — lanzador de escritorio (Snapcraft lo copia a `meta/gui/`).

## Cómo está definido el snap

- La extensión **gnome** provee el runtime GTK/GNOME y los plugs de escritorio
  (`desktop`, `wayland`, `x11`, `opengl`, `gsettings`, …).
- Una sola parte (`plugin: nil`, `source: .`) que en `override-build`:
  1. Aprovisiona Rust ≥ 1.85 (el del sistema o rustup local al build). Se usa
     `plugin: nil` y no el plugin `rust` porque Launchpad no puede instalar el
     build-snap `rustup` que ese plugin solicita.
  2. Instala Bun si falta y construye el frontend (`bun install --frozen-lockfile && bun run build`).
  3. Compila el backend con `cargo build --release` (el frontend queda embebido por Tauri).
  4. Instala el binario en `usr/bin/diplodocus` y las fuentes de estudio en
     `lib/diplodocus/fonts` (donde Tauri busca el `resource_dir` en Linux).
- Los `stage-packages` van en un part separado (`runtime`), no junto al binario:
  extraerlos en el mismo install hacía que el binario no llegara a `prime/`.
- `stage-packages` (Ubuntu 24.04/core24):
  - `libwebkit2gtk-4.1-0` + `libjavascriptcoregtk-4.1-0` (WebView de Tauri v2; en noble ya no existe la serie `4.0`).
  - `ffmpeg` para la exportación nativa MP4/WebM (se añade `$SNAP/usr/bin` al `PATH`).
  - `gstreamer1.0-plugins-base/-good/-bad` y `gstreamer1.0-tools` para audio/video dentro del WebView (`appsink`, `autoaudiosink`, …).
- Plugs explícitos mínimos: `audio-playback` y `home`. Sin `network`: la app no necesita Internet.

## Requisitos para construir

El snap se construye sobre **Ubuntu 24.04 (core24)**. Opciones:

1. **Host Ubuntu 24.04:** `snapcraft pack --destructive-mode`
2. **Cualquier Linux con multipass/LXD:** `snapcraft pack` (usa una VM/contenedor Ubuntu 24.04)
3. **Construcción remota de Launchpad:** `snapcraft remote-build`

Instalar snapcraft:

```bash
sudo snap install snapcraft --classic
```

Hace falta red la primera vez: Bun (si no está en el host), las dependencias npm
y los crates de Rust se descargan durante el build.

## Construir el .snap localmente

Desde la raíz del proyecto:

```bash
snapcraft pack --destructive-mode   # en Ubuntu 24.04
# o simplemente:
snapcraft pack                      # con LXD/multipass
```

Esto genera un archivo como `diplodocus_0.1.0_amd64.snap`.

Para instalarlo y probarlo localmente:

```bash
sudo snap install diplodocus_*.snap --dangerous
diplodocus
```

## Publicar en la Snap Store

1. Iniciar sesión en la Snap Store:

   ```bash
   snapcraft login
   snapcraft whoami
   ```

2. Registrar el nombre del paquete (si aún no está registrado):

   ```bash
   snapcraft register diplodocus
   ```

3. Subir el snap y liberarlo directamente en un canal:

   ```bash
   snapcraft upload --release=stable diplodocus_*.snap
   ```

   La tienda ejecuta una revisión automática; si encuentra errores, corrígelos,
   reconstruye y vuelve a subir hasta que pase.

   Para probar primero en `edge` y promover después:

   ```bash
   snapcraft upload diplodocus_*.snap --release=edge
   snapcraft release diplodocus <revisión> stable
   ```

## Próximos pasos tras el primer release

- Añadir capturas y descripción completa en el dashboard de Snapcraft.
- Mantener sincronizada la versión de `snapcraft.yaml` con `package.json` y `Cargo.toml`.
- Cuando se quiera soporte `arm64`, añadir la plataforma `arm64` y construir con `snapcraft remote-build`.
