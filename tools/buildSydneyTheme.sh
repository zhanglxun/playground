#!/usr/bin/env bash

set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
candidate="$project_root/public/audio/themes/sydney/day-candidate.wav"
target="$project_root/public/audio/themes/sydney/day.mp3"

swift "$project_root/tools/generateSydneyTheme.swift"
ffmpeg -y -loglevel error \
  -i "$candidate" \
  -t 84 \
  -af "loudnorm=I=-19:TP=-2:LRA=9,afade=t=in:st=0:d=0.4,afade=t=out:st=83.2:d=0.8" \
  -codec:a libmp3lame -q:a 3 \
  "$target"
rm "$candidate"

printf 'Built %s\n' "$target"

