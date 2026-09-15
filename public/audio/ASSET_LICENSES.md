# Audio asset register

| Files | Source | Author | License / use |
| --- | --- | --- | --- |
| `themes/sydney/day.mp3` | Original MIDI arrangement rendered with the macOS General MIDI sound bank by `tools/buildSydneyTheme.sh` | Project-generated arrangement | Internal candidate; confirm sound-bank distribution terms or replace before public release |
| Remaining `themes/*/day.mp3` (including `themes/coral-cove/day.mp3` and `themes/red-rock-canyon/day.mp3`) | Original theme-specific MIDI arrangements rendered by `tools/buildRemainingThemeMusic.sh` | Project-generated arrangements | Internal candidates; confirm sound-bank distribution terms or replace before public release |
| `effects/*.mp3` | Generated locally by `tools/generateDemoAudio.sh` from sine waves | Project-generated | Internal prototype; may be replaced without attribution |

These files are deliberately simple prototypes for validating playback, volume controls and event hooks. They are not intended to be the final soundtrack.

## 花间环游 · 花车巡游

`parade/flower-fairy-march.mp3` is an original project-generated instrumental score,
created by `tools/generateParadeMusic.py` using additive synthesis. It contains no
third-party samples, sound banks, vocals, or melody from “It's a Small World”.
32 bars, 4/4, 116 BPM, 66.207 seconds of musical content; stereo MP3 at 128 kbps.
Reverb tails wrap into the start for looping. The generator requires Python/numpy
and ffmpeg; the game only loads the resulting MP3.
