# Audio asset register

| Files | Source | Author | License / use |
| --- | --- | --- | --- |
| `themes/sydney/day.mp3` | Original MIDI arrangement rendered with the macOS General MIDI sound bank by `tools/buildSydneyTheme.sh` | Project-generated arrangement | Internal candidate; confirm sound-bank distribution terms or replace before public release |
| Other existing `themes/*/day.mp3` (excluding `themes/sydney/day.mp3`, `themes/jade-peak/day.mp3` and `themes/coral-archipelago/day.mp3`) | Original theme-specific MIDI arrangements rendered by `tools/buildRemainingThemeMusic.sh` | Project-generated arrangements | Internal candidates; confirm sound-bank distribution terms or replace before public release |
| `themes/jade-peak/day.mp3` | Original score and sample-free synthesis by `tools/generateJadePeakMusic.py` | Project-generated composition | Created for this project; no third-party recordings, samples or sound banks; no third-party attribution required |
| `themes/coral-archipelago/day.mp3` | Original score and sample-free synthesis by `tools/generateCoralArchipelagoMusic.py` | Project-generated composition | Created for this project; no third-party recordings, samples or sound banks; no third-party attribution required |
| `effects/fishing-{cast,catch-common,catch-uncommon,catch-rare,nibble-small,nibble-medium,nibble-large}.wav` | Original sample-free synthesis using `tools/generateFishingEffects.py` | Project-generated | Created for this project; no third-party recordings or samples |
| `effects/fishing-water-{catch,struggle,thrash}.wav` | Mixkit Sound Effects: "Swimming in calm water" (1308, two excerpts), "Fish moving in water" (2921); trimmed and converted to mono wav from the preview mp3 | Mixkit Sound Effects Free License (https://mixkit.co/license/#sfxFree) | Free for commercial use without attribution per Mixkit; the files must not be redistributed on their own. Licence text could not be fetched automatically — confirm before public release |
| `effects/*.mp3` | Generated locally by `tools/generateDemoAudio.sh` from sine waves | Project-generated | Internal prototype; may be replaced without attribution |

The General MIDI tracks and short effects are prototypes for validating playback,
volume controls and event hooks. The Jade Peak and parade scores are separate
original, sample-free arrangements; their design and generation details follow.

## 翡翠孤峰 · 山岚碧潮

`themes/jade-peak/day.mp3`: 48 bars, 6/8, dotted-quarter = 68 BPM, D major,
84.706 seconds of musical content; 48 kHz stereo MP3 at 160 kbps. Circular note
releases and reverb preserve tails across the loop. Fixed gain matches the existing
approximately −19 LUFS music target. Rebuild with Python/numpy and ffmpeg.
Musical identity and integration are recorded in `docs/design/specs/翡翠孤峰-主题音乐.md`.

## 珊瑚群岛 · 扬帆潮声

`themes/coral-archipelago/day.mp3`: 36 bars, 4/4 with a light swing, quarter = 100 BPM,
G major with a bright flat seventh, 86.400 seconds of musical content; 48 kHz stereo MP3 at
160 kbps. Circular note releases and reverb preserve tails across the loop. Fixed gain matches
the existing approximately −19 LUFS music target. Rebuild with Python/numpy and ffmpeg.
Musical identity and integration are recorded in `docs/design/specs/珊瑚群岛-主题音乐.md`.

## 花间环游 · 花车巡游

`parade/flower-fairy-march.mp3` is an original project-generated instrumental score,
created by `tools/generateParadeMusic.py` using additive synthesis. It contains no
third-party samples, sound banks, vocals, or melody from “It's a Small World”.
32 bars, 4/4, 116 BPM, 66.207 seconds of musical content; stereo MP3 at 128 kbps.
Reverb tails wrap into the start for looping. The generator requires Python/numpy
and ffmpeg; the game only loads the resulting MP3.
