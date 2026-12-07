#!/usr/bin/env bash
# Codifica el video de fondo del hero del Home (home/HeroBackdrop.tsx) desde su clip IA.
#
#   bash encode-hero.sh                   → out/hero-loop.v1.mp4 y .webm, out/hero-loop-poster.v1.webp y .jpg
#   bash encode-hero.sh hero-loop.v2      → con otro nombre (contenido nuevo = nombre nuevo: ver README)
#   bash encode-hero.sh hero-loop.v2 "eq=brightness=0.04:saturation=0.9"   → con un filtro de gradación
#
# Rutas: variables de entorno opcionales, como en config.mjs (relativas, a la carpeta desde donde se corre):
#   RS_FFMPEG      ffmpeg con libx264, libvpx-vp9 y libwebp · si falta: el que encuentra config.mjs
#                  (imageio-ffmpeg de un Python de %LOCALAPPDATA%), y si no, `ffmpeg` del PATH
#   RS_CLIPS_DIR   carpeta de los clips IA · default ./clips junto a este script (en .gitignore)
#   RS_HERO_CLIP   clip de origen · default $RS_CLIPS_DIR/hero.mp4
#   RS_OUT_DIR     carpeta de salida · default ./out junto a este script (en .gitignore)
#
# El clip llega con 241 cuadros a 24 fps y el último igual al primero: quedan 240 (10.0 s), así la vuelta
# no repite cuadro. Sale a 1280×720 y sin audio. El póster es el primer cuadro (= el último).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE="${1:-hero-loop.v1}"
GRADE="${2:-}"
CLIPS="${RS_CLIPS_DIR:-$HERE/clips}"
SRC="${RS_HERO_CLIP:-$CLIPS/hero.mp4}"
OUT="${RS_OUT_DIR:-$HERE/out}"

if [ -n "${RS_FFMPEG:-}" ]; then
  FF="$RS_FFMPEG"
else
  # La misma búsqueda que render.mjs y assemble.mjs. Si node o config.mjs fallan, el ffmpeg del PATH.
  FF="$(node -e 'import(require("node:url").pathToFileURL(process.argv[1]).href).then((c) => console.log(c.FFMPEG), () => console.log("ffmpeg"))' "$HERE/config.mjs" 2>/dev/null || echo ffmpeg)"
  FF="${FF//\\//}" # en Windows, config.mjs devuelve la ruta con barras invertidas
fi

if [ ! -f "$SRC" ]; then
  echo "No encuentro el clip del hero: $SRC (README, \"Clips IA\"; o definir RS_HERO_CLIP)" >&2
  exit 1
fi
mkdir -p "$OUT"

# hero-loop.v1 → póster hero-loop-poster.v1 (los nombres que usa website/src/home/media.ts).
NAME="${BASE%.v[0-9]*}"
POSTER="$NAME-poster${BASE#"$NAME"}"

VF="trim=end_frame=240,setpts=PTS-STARTPTS,scale=1280:720:flags=lanczos${GRADE:+,$GRADE}"
PASS="$(mktemp -d)"
trap 'rm -rf "$PASS"' EXIT

# MP4 H.264 High, sin audio, faststart. CRF 26 con maxrate: no pasa de ~1.5 MB en 10 s.
"$FF" -hide_banner -loglevel error -y -i "$SRC" -vf "$VF,format=yuv420p" -an -c:v libx264 -profile:v high \
  -preset slow -crf 26 -maxrate 1200k -bufsize 2400k -g 48 -movflags +faststart "$OUT/$BASE.mp4"
# WebM VP9 en dos pasadas, sin audio. El registro de la primera pasada va a una carpeta temporal.
VP9=(-an -c:v libvpx-vp9 -b:v 0 -crf 36 -row-mt 1 -deadline good -cpu-used 2 -passlogfile "$PASS/vp9")
"$FF" -hide_banner -loglevel error -y -i "$SRC" -vf "$VF,format=yuv420p" "${VP9[@]}" -pass 1 -f null -
"$FF" -hide_banner -loglevel error -y -i "$SRC" -vf "$VF,format=yuv420p" "${VP9[@]}" -pass 2 "$OUT/$BASE.webm"
# Póster: 1280×720, WebP y JPEG de respaldo (el sitio usa el WebP).
"$FF" -hide_banner -loglevel error -y -i "$SRC" -vf "$VF" -frames:v 1 -c:v libwebp -quality 78 "$OUT/$POSTER.webp"
"$FF" -hide_banner -loglevel error -y -i "$SRC" -vf "$VF" -frames:v 1 -q:v 4 "$OUT/$POSTER.jpg"

ls -l "$OUT/$BASE.mp4" "$OUT/$BASE.webm" "$OUT/$POSTER.webp" "$OUT/$POSTER.jpg"
