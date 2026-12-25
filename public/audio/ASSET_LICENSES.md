# Audio asset register

| Files | Source | Author | License / use |
| --- | --- | --- | --- |
| `themes/*/day.mp3` (15 themes, all except whale-isle) | Original scores and sample-free synthesis by `tools/music/<theme>.py` with the shared `tools/music/kit.py` | Project-generated compositions | Created for this project; no third-party recordings, samples or sound banks; no third-party attribution required. Replaced the earlier macOS General MIDI renders on 2026-12-25 |
| `effects/fishing-{cast,catch-common,catch-uncommon,catch-rare,nibble-small,nibble-medium,nibble-large}.wav` | Original sample-free synthesis using `tools/generateFishingEffects.py` | Project-generated | Created for this project; no third-party recordings or samples |
| `effects/fishing-water-{catch,struggle,thrash}.wav` | Mixkit Sound Effects: "Swimming in calm water" (1308, two excerpts), "Fish moving in water" (2921); trimmed and converted to mono wav from the preview mp3 | Mixkit Sound Effects Free License (https://mixkit.co/license/#sfxFree) | Free for commercial use without attribution per Mixkit; the files must not be redistributed on their own. Licence text could not be fetched automatically — confirm before public release |
| `effects/cliff-defense/{gun-heavy,metal-explosion,water-blast-1..4}.mp3`, `effects/cliff-defense/mothership-loop.wav` | Iwan Gabovitch (qubodup), "Tiny Naval Battle Sounds Set" **version 2** — https://opengameart.org/content/tiny-naval-battle-sounds-set (originals kept in `art/cliff-fortress/audio-candidates/qubodup-naval/` with the author's README). Processed by `tools/buildCliffDefenseAudio.py`: mono downmix, peak normalise, tail trim; the ship ambience cross-faded into a seamless loop. Source files used: GunShotGverb, ExplosionMetal, WaterSurfaceExplosion01/02/04/06, BattleShipMovementAmbient | Iwan Gabovitch, made from US-military and other public-domain recordings (per author README) | CC0 1.0 — public-domain dedication; commercial use and redistribution in the game allowed, no attribution required. Version 1's ExplosionMetal had a copyright doubt; the author replaced it in v2 (based on freesound.org/people/qubodup/sounds/67474), which is the version used here |
| `themes/whale-isle/{sleep,sail,fog,star,bloom,fly}.mp3`, `effects/whale/*.mp3` | Original score and sample-free synthesis by `tools/generateWhaleIsleMusic.py` | Project-generated composition and effects | Created for this project; no third-party recordings, samples or sound banks; no third-party attribution required |
| `effects/*.mp3` (top level only) | Generated locally by `tools/generateDemoAudio.sh` from sine waves | Project-generated | Internal prototype; may be replaced without attribution |

The short effects are prototypes for validating playback, volume controls and event hooks.
All theme and parade music is original and sample-free; details follow.

## 主题配乐（15 首）

`themes/*/day.mp3` except whale-isle: 48 kHz stereo MP3 at 128 kbps, 96–113 seconds, about −19 LUFS.
Notes and reverb wrap around the loop. Rebuild one with `python3 tools/music/<theme>.py`, verify with
`python3 tools/music/check.py <theme>` (Python/numpy and ffmpeg). Keys, tempi, motifs and forms are
recorded in `docs/design/specs/主题配乐-编曲总览.md`.

## 鲸屿 · 六个版本

`themes/whale-isle/*.mp3`: one score in six arrangements, each 32 bars, 4/4, quarter = 80 BPM,
D mixolydian, 96.000 seconds; 48 kHz stereo MP3 at 128 kbps. All share length, tempo and harmony
so the game can cross-fade between them on the same beat. Rebuild with Python/numpy and ffmpeg.
Details are recorded in `docs/design/specs/鲸屿-主题音乐.md`.

## 花间环游 · 花车巡游

`parade/flower-fairy-march.mp3` is an original project-generated instrumental score,
created by `tools/generateParadeMusic.py` using additive synthesis. It contains no
third-party samples, sound banks, vocals, or melody from “It's a Small World”.
32 bars, 4/4, 116 BPM, 66.207 seconds of musical content; stereo MP3 at 128 kbps.
Reverb tails wrap into the start for looping. The generator requires Python/numpy
and ffmpeg; the game only loads the resulting MP3.

## 崖岛海防 · 战斗音效

All other cliff-fortress defense sounds are synthesised at runtime in the browser
(`src/themes/cliffFortress/defense/audio/defenseSounds.ts`, designs in `defenseVoices.ts`):
no third-party recordings or samples beyond the CC0 qubodup files listed above.
