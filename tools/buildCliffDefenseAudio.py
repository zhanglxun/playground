"""Build the cliff-fortress defense samples from the CC0 originals.

Source: art/cliff-fortress/audio-candidates/qubodup-naval/ — Iwan Gabovitch (qubodup),
"Tiny Naval Battle Sounds Set" v2, CC0 1.0 (https://opengameart.org/content/tiny-naval-battle-sounds-set).

Processing only (no third-party material added): mono downmix, peak normalise, trim trailing
silence, short end fade, MP3 128 kbps for one-shots; the ship loop is cross-faded into a seamless
loop and written as 16-bit WAV (MP3 padding would put a gap in the loop).

Usage (from repo root):  python3 -I tools/buildCliffDefenseAudio.py
Requires numpy and ffmpeg (libmp3lame).
"""
import os
import subprocess
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art', 'cliff-fortress', 'audio-candidates', 'qubodup-naval')
OUT = os.path.join(ROOT, 'public', 'audio', 'effects', 'cliff-defense')

ONE_SHOTS = {
    'gun-heavy': 'GunShotGverb.ogg',
    'metal-explosion': 'ExplosionMetal.ogg',
    # 8 个水面爆炸里 04/05/07/08 与 03/06 各是同一条录音的处理版（波形相关 0.79–0.94），
    # 只取互相最不像的四条。
    'water-blast-1': 'WaterSurfaceExplosion01.ogg',
    'water-blast-2': 'WaterSurfaceExplosion02.ogg',
    'water-blast-3': 'WaterSurfaceExplosion04.ogg',
    'water-blast-4': 'WaterSurfaceExplosion06.ogg',
}
LOOPS = {'mothership-loop': 'BattleShipMovementAmbient.ogg'}


def decode(path, sr):
    raw = subprocess.run(
        ['ffmpeg', '-v', 'quiet', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'],
        capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def trim_tail(x, sr, floor_db=-60.0):
    peak = np.abs(x).max()
    win = int(sr * 0.01)
    n = len(x) // win
    env = np.sqrt((x[:n * win].reshape(n, win) ** 2).mean(axis=1))
    loud = np.where(env > peak * 10 ** (floor_db / 20))[0]
    end = min(len(x), (loud[-1] + 2) * win) if len(loud) else len(x)
    x = x[:end].copy()
    fade = min(len(x), int(sr * 0.02))
    x[-fade:] *= np.linspace(1, 0, fade)
    return x


def write_pcm(x, sr, path, codec_args):
    pcm = np.clip(x, -1, 1).astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-',
                    *codec_args, path], input=pcm, check=True)


def seamless(x, sr, fade_s):
    xf = int(fade_s * sr)
    n = len(x) - xf
    out = x[:n].copy()
    t = np.arange(xf) / xf
    out[:xf] = x[:xf] * np.sin(t * np.pi / 2) + x[n:n + xf] * np.cos(t * np.pi / 2)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, file in ONE_SHOTS.items():
        x = decode(os.path.join(SRC, file), 44100)
        x = trim_tail(x / np.abs(x).max() * 10 ** (-1 / 20), 44100)
        write_pcm(x, 44100, os.path.join(OUT, f'{name}.mp3'), ['-c:a', 'libmp3lame', '-b:a', '128k'])
        print(f'{name}.mp3  {len(x) / 44100:.2f}s')
    for name, file in LOOPS.items():
        x = decode(os.path.join(SRC, file), 22050)
        x = seamless(x, 22050, 0.6)
        x = x / np.abs(x).max() * 10 ** (-3 / 20)
        write_pcm(x, 22050, os.path.join(OUT, f'{name}.wav'), ['-c:a', 'pcm_s16le'])
        print(f'{name}.wav  {len(x) / 22050:.2f}s (seamless)')


if __name__ == '__main__':
    sys.exit(main())
