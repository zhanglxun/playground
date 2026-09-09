"""Original score: 花间环游. No samples or existing-song melody.
Run: python3 tools/generateParadeMusic.py (requires numpy and ffmpeg).
32 bars, 4/4, 116 BPM. Circular synthesis/reverb preserves tails at the loop seam.
"""
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np

RATE = 44100
BEAT = 60 / 116
BEATS_PER_BAR = 4
LENGTH = round(32 * BEATS_PER_BAR * BEAT * RATE)
audio = np.zeros((LENGTH, 2), dtype=np.float64)
# Four four-bar phrases: statement, answer, a lift an octave up, then a return to
# the tonic. Validate bar lengths before synthesis to avoid gaps or overlaps.
MELODY = [
    [(74, .5), (78, .5), (81, 1), (81, 1), (79, 1)],
    [(78, 1), (76, 1), (74, 2)],
    [(76, .5), (79, .5), (83, 1), (83, 1), (81, 1)],
    [(79, 2), (78, 2)],
    [(81, 1), (83, .5), (85, .5), (86, 1), (83, 1)],
    [(81, 1), (79, 1), (78, 2)],
    [(76, .5), (78, .5), (79, 1), (81, 1), (83, 1)],
    [(81, 2), (0, 2)],
    [(86, 1), (85, .5), (83, .5), (81, 1), (83, 1)],
    [(85, 2), (81, 2)],
    [(83, 1), (81, .5), (79, .5), (78, 1), (79, 1)],
    [(81, 3), (0, 1)],
    [(74, .5), (78, .5), (81, 1), (86, 1), (83, 1)],
    [(81, 1), (79, 1), (78, 1), (76, 1)],
    [(74, 1), (76, 1), (78, 1), (79, 1)],
    [(78, 2), (74, 2)],
]
CHORDS = [(50, 54, 57), (50, 54, 57), (43, 47, 50), (50, 54, 57),
          (45, 49, 52), (50, 54, 57), (43, 47, 50), (45, 49, 52),
          (50, 54, 57), (45, 49, 52), (52, 55, 59), (45, 49, 52),
          (50, 54, 57), (43, 47, 50), (45, 49, 52), (50, 54, 57)]

if len(MELODY) != len(CHORDS) or len(MELODY) != 16:
    raise ValueError('Expected 16 melody bars with matching chords')
for bar, notes in enumerate(MELODY, 1):
    if any(not 0 <= key <= 127 or duration <= 0 for key, duration in notes):
        raise ValueError(f'Invalid note or duration in bar {bar}')
    if abs(sum(duration for _, duration in notes) - BEATS_PER_BAR) > 1e-9:
        raise ValueError(f'Bar {bar} must total {BEATS_PER_BAR} beats')

def note(key, beat, duration, gain, pan=0, voice='bell'):
    if not key:
        return
    seconds = duration * BEAT
    t = np.arange(round((seconds + .5) * RATE)) / RATE
    f = 440 * 2 ** ((key - 69) / 12)
    attack = 1 - np.exp(-t * (160 if voice == 'bell' else 35))
    release = np.exp(-np.maximum(t - seconds, 0) * 13)
    if voice == 'bell':
        tone = np.sin(2*np.pi*f*t) + .28*np.sin(2*np.pi*f*2*t)*np.exp(-t*5) + .10*np.sin(2*np.pi*f*3*t)*np.exp(-t*8)
        envelope = attack * np.exp(-t*2.1) * release
    elif voice == 'flute':
        phase = 2*np.pi*f*t + .012*np.sin(2*np.pi*4.8*t)
        tone = np.sin(phase) + .12*np.sin(phase*2)
        envelope = attack * release * .8
    else:
        tone = np.sin(2*np.pi*f*t) + .18*np.sin(2*np.pi*f*2*t)
        envelope = attack * np.exp(-t*3) * release
    signal = gain * tone * envelope
    indices = (round(beat * BEAT * RATE) + np.arange(len(t))) % LENGTH
    audio[indices, 0] += signal * np.sqrt((1-pan)/2)
    audio[indices, 1] += signal * np.sqrt((1+pan)/2)

for bar in range(32):
    beat = bar * BEATS_PER_BAR
    offset = 0
    for key, duration in MELODY[bar % 16]:
        note(key, beat+offset, duration*.88, .15, -.12)
        if bar >= 16:
            note(key-12 if key else 0, beat+offset, duration*.85, .065, .28, 'flute')
        offset += duration
    chord = CHORDS[bar % 16]
    note(chord[0]-12, beat, .9, .18, 0, 'bass')
    # March, not waltz: bass on 1 and 3, answering chords on the weak beats.
    note(chord[0]-12, beat+2, .9, .15, 0, 'bass')
    for pulse in (1, 3):
        for key in chord:
            note(key+12, beat+pulse, .55, .038, -.3 if pulse == 1 else .3)
    for pulse, key in enumerate(chord):
        note(key+24, beat+pulse+.5, .45, .022, .5)

# Short stereo room, with wrap-around tails rather than silence/fade at each repeat.
dry = audio.copy()
for delay, gain in [(.113, .15), (.229, .10), (.367, .065)]:
    audio += np.roll(dry[:, ::-1], round(delay*RATE), axis=0) * gain
audio *= .85 / np.max(np.abs(audio))
output = Path(__file__).resolve().parents[1] / 'public/audio/parade/flower-fairy-march.mp3'
with tempfile.TemporaryDirectory() as temp:
    wav = Path(temp) / 'parade.wav'
    with wave.open(str(wav), 'wb') as file:
        file.setnchannels(2)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes((audio*32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-codec:a', 'libmp3lame', '-b:a', '128k', str(output)], check=True)
print(f'{output}: {LENGTH/RATE:.3f}s; peak {np.max(np.abs(audio)):.3f}')
