#!/usr/bin/env bash

set -euo pipefail

project_root="$(cd "$(dirname "$0")/.." && pwd)"
audio_root="$project_root/public/audio"

make_effect() {
  local filename="$1"
  local expression="$2"
  local duration="$3"
  ffmpeg -y -loglevel error \
    -f lavfi -i "aevalsrc=exprs='$expression|$expression':s=44100:d=$duration" \
    -af "afade=t=out:st=$(awk "BEGIN { print $duration - 0.08 }"):d=0.08" \
    -codec:a libmp3lame -q:a 5 "$audio_root/effects/$filename.mp3"
}

make_effect coin '0.16*sin(2*PI*(720+560*t)*t)*exp(-7*t)' 0.45
make_effect build-complete '0.13*(sin(2*PI*330*t)+0.7*sin(2*PI*495*t))*exp(-5*t)' 0.65
make_effect mission-complete '0.11*(sin(2*PI*523.25*t)+0.8*sin(2*PI*659.25*t)+0.7*sin(2*PI*783.99*t))*exp(-2.6*t)' 1.10

printf 'Generated demo audio in %s\n' "$audio_root"
