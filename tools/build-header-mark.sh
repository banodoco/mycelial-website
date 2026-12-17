#!/usr/bin/env bash
# Generate the shared web thumbnail for the homepage, static and ownership
# headers. Keep the master for other uses. The largest slot is 60.5 CSS px,
# so a single 256 px PNG covers 4x and can be reused across pages.
set -eu
cd "$(dirname "$0")/../assets/brand"
magick mycelial-mark.png -resize '256x256>' -strip -define png:compression-level=9 PNG32:mycelial-mark-256.png
# Prioritised landing mark, sized for a 3x phone at the 60.5px slot.
magick mycelial-mark.png -resize '192x192>' -strip -quality 89 -define webp:alpha-quality=45 -define webp:method=6 mycelial-mark-192.webp
