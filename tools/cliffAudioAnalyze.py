"""崖岛海防音效的客观测量（峰值、RMS、>-40 dB 时长、频谱重心与分带能量）。

usage: python3 -I tools/cliffAudioAnalyze.py <目录或文件...>   需要 numpy 与 ffmpeg。
测量只说明电平与频谱，不能代替人耳听评。
"""
import sys, os, json, subprocess
import numpy as np


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', '48000', '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)
    return x, 48000


def metrics(path):
    x, sr = load(path)
    m = x.mean(axis=1)
    peak = float(np.abs(x).max()) + 1e-12
    win = int(sr * 0.01)
    n = len(m) // win
    env = np.sqrt((m[:n * win].reshape(n, win) ** 2).mean(axis=1)) + 1e-9
    env_db = 20 * np.log10(env / env.max())
    active = np.where(env_db > -40)[0]
    start = active[0] * 0.01 if len(active) else 0
    dur = (active[-1] - active[0] + 1) * 0.01 if len(active) else 0
    seg = m[int(start * sr): int((start + max(dur, 0.01)) * sr)]
    spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))) ** 2
    f = np.fft.rfftfreq(len(seg), 1 / sr)
    tot = spec.sum() + 1e-12
    centroid = float((spec * f).sum() / tot)
    bands = {k: round(float(spec[(f >= lo) & (f < hi)].sum() / tot) * 100, 1)
             for k, (lo, hi) in {'<150': (0, 150), '150-600': (150, 600), '600-2k': (600, 2000),
                                 '2k-6k': (2000, 6000), '>6k': (6000, 24000)}.items()}
    # onsets: rises of >6 dB within 20 ms in active region
    d = np.diff(env_db)
    onsets = int(((d[:-1] > 3) & (np.roll(d, -1)[:-1] <= 3)).sum())
    # pulse separation: max dip between peaks within active region (dB)
    a = env_db[active[0]:active[-1] + 1] if len(active) else env_db
    rms = float(np.sqrt((seg ** 2).mean()) + 1e-12)
    return {
        'file': os.path.basename(path), 'peak_dBFS': round(20 * np.log10(peak), 1),
        'rms_dBFS': round(20 * np.log10(rms), 1), 'crest_dB': round(20 * np.log10(peak / rms), 1),
        'dur_s(>-40dB)': round(dur, 2), 'centroid_Hz': round(centroid), 'bands_%': bands,
        'onsets': onsets, 'pan_LR_dB': round(float(20 * np.log10((np.abs(x[:, 0]).max() + 1e-9) / (np.abs(x[:, 1]).max() + 1e-9))), 1),
        'env_10ms_dB': [int(v) for v in a[:60:3]],
    }


paths = []
for p in sys.argv[1:]:
    paths += [os.path.join(p, f) for f in sorted(os.listdir(p))] if os.path.isdir(p) else [p]
for p in paths:
    if p.endswith(('.wav', '.ogg', '.mp3')):
        print(json.dumps(metrics(p), ensure_ascii=False))
