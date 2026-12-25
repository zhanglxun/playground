"""主题配乐的客观检查：python3 tools/music/check.py <主题 id 或 mp3 路径>...

只量得出响度、接缝、频段、宽度和起伏，量不出好不好听；好听要人来听。
带 ✗ 的必须修；其余数字和鲸屿「启航」那一行对着看。
"""
from pathlib import Path
import re
import subprocess
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RATE = 48000
BANDS = ((30, 120), (120, 400), (400, 1500), (1500, 5000), (5000, 14000))


def report(name):
    path = Path(name) if name.endswith('.mp3') else ROOT / f'public/audio/themes/{name}/day.mp3'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(float)
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(path), '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                         capture_output=True, text=True, check=True).stderr
    log = log[log.rfind('Summary'):]
    lufs, lra, peak = (float(re.search(p, log).group(1)) for p in (r'I:\s+(-?[\d.]+) LUFS', r'LRA:\s+([\d.]+)', r'Peak:\s+(-?[\d.]+)'))
    seconds, size = len(x) / RATE, path.stat().st_size
    step = np.abs(np.diff(x, axis=0))
    seam = float(np.max(np.abs(x[0] - x[-1]) / (np.percentile(step, 99.5, axis=0) + 1e-9)))
    spectrum = np.abs(np.fft.rfft(x.mean(axis=1))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    power = np.array([spectrum[(f >= a) & (f < b)].sum() for a, b in BANDS])
    bands = 10 * np.log10(power / power.sum() + 1e-12)
    mid, side = x.sum(axis=1), x[:, 0] - x[:, 1]
    width = 10 * np.log10((side ** 2).mean() / (mid ** 2).mean() + 1e-12)
    window = x[:len(x) // RATE * RATE].reshape(-1, RATE, 2)
    level = 20 * np.log10(np.sqrt((window ** 2).mean(axis=(1, 2))) + 1e-9)
    problems = []
    for bad, text in ((not 80 <= seconds <= 125, '时长应在 80–125 秒'), (size > 2_200_000 or size < 1_000_000, '体积应在 1–2.2 MB'),
                      (abs(lufs + 19) > .8, '响度应为 -19±0.8 LUFS'), (peak > -1.5, '真峰值应低于 -1.5 dBTP'),
                      (seam > 1, '循环接缝有跳变'), (level.min() < level.max() - 24, '中间有近乎静音的空洞'),
                      (width < -20, '几乎是单声道'), (bands[4] > -14, '高频过亮，会刺耳'), (bands[0] > -2.5, '低频太多，会糊')):
        if bad:
            problems.append(text)
    print(f'{"✗" if problems else "✓"} {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}: {seconds:.2f}s {size // 1024}KB  {lufs:.1f} LUFS  '
          f'起伏 {lra:.1f} LU  峰值 {peak:.1f}  接缝 {seam:.2f}  宽度 {width:.1f}dB  '
          f'频段(低→高) {" ".join(f"{b:.0f}" for b in bands)}' + ''.join(f'\n    ✗ {p}' for p in problems))
    return not problems


if __name__ == '__main__':
    results = [report(name) for name in sys.argv[1:]]
    sys.exit(0 if all(results) else 1)
