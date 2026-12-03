#!/usr/bin/env bash
# Regenerates the Teamsty icons (ImageMagick):
# - build/icons/*.png (app icon) from build/teamsty-icon.svg;
# - app/teamsty/assets/icons/ (tray and window icon, read by the tray-icons
#   hook): the colored icon, and monochrome dark/light versions made from
#   build/teamsty-tray-mono.svg with build/teamsty-tray-mono-holes.svg cut out.
set -euo pipefail
cd "$(dirname "$0")/.."
render() { convert -background none -density 384 "$1" -resize "$2x$2" "$3"; }

for size in 16 24 32 48 64 96 128 256 512 1024; do
  render build/teamsty-icon.svg "$size" "build/icons/${size}x${size}.png"
done

out=app/teamsty/assets/icons
mkdir -p "$out"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for size in 16 96; do
  render build/teamsty-icon.svg "$size" "$out/icon-${size}x${size}.png"
  render build/teamsty-tray-mono.svg "$size" "$tmp/shape.png"
  render build/teamsty-tray-mono-holes.svg "$size" "$tmp/holes.png"
  composite -compose DstOut "$tmp/holes.png" "$tmp/shape.png" "$tmp/mono.png"
  convert "$tmp/mono.png" -fill black -colorize 100 "$out/icon-monochrome-dark-${size}x${size}.png"
  convert "$tmp/mono.png" -fill white -colorize 100 "$out/icon-monochrome-light-${size}x${size}.png"
done
