#!/usr/bin/env bash
# Retain the raster thumbnails at their existing URLs. Live headers use
# mycelial-mark-header.svg, which is maintained separately.
set -eu
cd "$(dirname "$0")/../assets/brand"
magick mycelial-mark.png -resize '256x256>' -strip -define png:compression-level=9 PNG32:mycelial-mark-256.png
# Original 3x phone asset for the 60.5px slot.
magick mycelial-mark.png -resize '192x192>' -strip -quality 89 -define webp:alpha-quality=45 -define webp:method=6 mycelial-mark-192.webp
