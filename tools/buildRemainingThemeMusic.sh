#!/usr/bin/env bash

set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
theme_ids=(guangzhou paris egypt new-zealand atoll-lagoon coral-cove red-rock-canyon)

swift "$project_root/tools/generateRemainingThemeMusic.swift" "${theme_ids[@]}"

for theme_id in "${theme_ids[@]}"; do
  candidate="$project_root/public/audio/themes/$theme_id/day-candidate.wav"
  target="$project_root/public/audio/themes/$theme_id/day.mp3"
  duration="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$candidate")"
  trimmed_duration="$(awk "BEGIN { printf \"%.3f\", $duration - 1.8 }")"
  fade_start="$(awk "BEGIN { printf \"%.3f\", $duration - 2.6 }")"
  ffmpeg -y -loglevel error \
    -i "$candidate" \
    -t "$trimmed_duration" \
    -af "loudnorm=I=-19:TP=-2:LRA=9,afade=t=in:st=0:d=0.35,afade=t=out:st=$fade_start:d=0.8" \
    -codec:a libmp3lame -q:a 3 \
    "$target"
  rm "$candidate"
  printf 'Built %s\n' "$target"
done
