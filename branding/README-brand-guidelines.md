# Diplodocus — Guía de Identidad Visual (Compacta)

## 1. El logotipo
- **Idea**: El anillo de progreso orbital se eleva de forma continua para formar el cuello y la cabeza del diplodocus alrededor de un núcleo rítmico central.
- **Versiones maestras** (`branding/source/`):
  - `diplodocus-symbol-color.svg` — Símbolo principal
  - `diplodocus-symbol-small.svg` — Corte optimizado para tamaños pequeños (`16–32 px`)
  - `diplodocus-horizontal-color.svg` — Lockup horizontal (principal)
  - `diplodocus-stacked-color.svg` — Lockup vertical / apilado
  - `diplodocus-wordmark-color.svg` — Solo wordmark vectorizado
  - `diplodocus-app-icon-tile.svg` — Ícono de aplicación sobre tile oscuro
- **Variantes digitales** (`branding/digital/`): SVG y PNG transparentes en versión color, negro, blanco y monocromo (`#6366F1`), además del set web/PWA en `branding/digital/symbol/`.

## 2. Área de respeto (Clear space)
Mantener un margen mínimo libre alrededor de todo el logotipo equivalente a **1 × diámetro del núcleo central** (`48` unidades en el maestro de `256×256`). Este margen escala proporcionalmente con el tamaño del logo.

## 3. Tamaños mínimos
| Versión | Pantalla | Impresión |
|---|---|---|
| Lockup horizontal | `110 px` de ancho | `30 mm` de ancho |
| Símbolo / Ícono | `16 px` (usar variante `-favicon` / `-small`) | `6 mm` |

## 4. Paleta de color
| Nombre | HEX | RGB | Uso |
|---|---|---|---|
| **Índigo Studio** | `#6366F1` | `99, 102, 241` | Silueta orbital del símbolo y acento principal de UI |
| **Cian Beat** | `#22D3EE` | `34, 211, 238` | Núcleo central rítmico y detalles de estado |
| **Tinta Estudio** | `#0F172A` | `15, 23, 42` | Wordmark sobre fondos claros |
| **Fondo Tile** | `#12151E` | `18, 21, 30` | Contenedor de ícono de escritorio / modo oscuro |

**Combinaciones aprobadas**: color completo sobre blanco o gris muy claro · versión blanca (`-white`) o blanco + cian sobre `#12151E` / `#0A0C10` · versión negra (`-black`) sobre papel o fondos claros.

## 5. Tipografía
- El wordmark **diplodocus** está construido 100% con trazos geométricos vectoriales (sin `<text>` ni dependencia de fuentes instaladas).
- Para interfaz y titulares de producto se usa **Inter** y **Montserrat** (`400–800`), con respaldo `system-ui, sans-serif`.

## 6. Usos no permitidos
No estirar ni aplastar · no cambiar colores fuera de la paleta · no rotar el símbolo · no añadir sombras, bordes o degradados sobre el maestro plano · no separar o reescalar las piezas de un lockup · no reescribir el wordmark con una fuente genérica.

## 7. Notas de entrega
- Todos los maestros SVG están libres de `<text>`, `<image>` y filtros.
- Nota: No se garantiza disponibilidad legal de marca; se recomienda realizar una búsqueda de registro de marca antes de uso comercial.
