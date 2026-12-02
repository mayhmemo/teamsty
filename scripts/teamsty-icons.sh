#!/usr/bin/env bash
# Regenerates build/icons/*.png from build/teamsty-icon.svg (ImageMagick).
set -euo pipefail
cd "$(dirname "$0")/.."
for size in 16 24 32 48 64 96 128 256 512 1024; do
  convert -background none -density 384 build/teamsty-icon.svg -resize "${size}x${size}" "build/icons/${size}x${size}.png"
done
