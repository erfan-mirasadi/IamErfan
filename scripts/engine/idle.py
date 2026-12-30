"""
Prepares the sound of the car in the yard: a 1978 Trans Am that idles, seconds 18 to 30 of the recording the
README names. It stays the recording it is: no filter, no other speed, no other order. Only two things
happen to it. The microphone walks closer to the car, so its loudness is held level, slowly. And the end goes
over into the beginning, at the one moment where both engines are in the same turn, so that one does not
hear it come round.

Usage: python idle.py <recording.mp3> <public/sounds/idle.mp3>    (needs ffmpeg)
Prints the numbers for src/components/sound/engine.js.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 44100
BEGINS = (18.0, 19.6)  # seconds in the recording: the loop begins somewhere in here
ENDS = (28.9, 30.2)  # and ends in here
SEAM = 0.2  # seconds in which the end goes over into the beginning
LEVEL = 2.0  # seconds: the loudness is only led slower than this, the beat of the engine stays
SMALL = ["-ar", "32000", "-b:a", "48k"]  # half as large as 96k: above 14 kHz there is nothing in the recording
AROUND = 0.25  # seconds of the loop once more before and after it: mp3 needs some air


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


x = read(sys.argv[1])
before = 16 * RATE
x = x[before : 32 * RATE]
window = np.hanning(int(LEVEL * RATE))
loud = np.sqrt(np.convolve(x**2, window, "same") / np.convolve(np.ones_like(x), window, "same"))
middle = np.median(loud[2 * RATE : 14 * RATE])
x *= middle / loud

seam = int(SEAM * RATE)
at = lambda second: int(second * RATE) - before
tail = x[at(ENDS[0]) - seam : at(ENDS[1])]
power = np.convolve(tail**2, np.ones(seam), "valid")
bands = np.array([20, 60, 150, 400, 1200, 4000, 12000])


def colour(piece):
    """How much of it is deep and how much is bright, in dB."""
    heard = np.abs(np.fft.rfft(piece * np.hanning(len(piece)))) ** 2
    edges = (bands * len(piece) / RATE).astype(int)
    return 10 * np.log10([heard[a:b].sum() for a, b in zip(edges, edges[1:])])


best = (-9,)
size = 2 ** int(np.ceil(np.log2(len(tail) + seam)))
heard = np.fft.rfft(tail, size)
for start in range(at(BEGINS[0]), at(BEGINS[1]), 64):
    head = x[start : start + seam]
    alike = np.fft.irfft(heard * np.conj(np.fft.rfft(head, size)), size)[: len(power)] / np.sqrt(power * (head**2).sum())
    for lies in np.argsort(-alike)[:3]:
        away = np.abs(colour(tail[lies : lies + seam]) - colour(head)).mean()
        fit = alike[lies] - 0.03 * away
        if fit > best[0]:
            best = (fit, float(alike[lies]), float(away), start, at(ENDS[0]) - seam + int(lies))
_, alike, away, start, lies = best

t = np.linspace(0, 1, seam)
comes, goes = np.sin(t * np.pi / 2) ** 2, np.cos(t * np.pi / 2) ** 2
over = (x[lies : lies + seam] * goes + x[start : start + seam] * comes) / np.sqrt(goes**2 + comes**2 + 2 * goes * comes * alike)
loop = np.concatenate([over, x[start + seam : lies]])
around = int(AROUND * RATE)
sound = np.concatenate([loop[-around:], loop, loop[:around]])
peak = np.abs(sound).max()
if peak > 0.95:
    sound *= 0.95 / peak
target = Path(sys.argv[2])
target.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(
    ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", *SMALL, target],
    input=sound.astype(np.float32).tobytes(),
)
# mp3 is never the same twice: of all places to come round, the one where both rounds are closest
made = read(target)
apart = made[len(loop) : len(loop) + 2 * around] - made[: 2 * around]
bend = np.abs(apart) + 4 * np.abs(np.gradient(apart)) + 8 * np.abs(np.gradient(np.gradient(apart)))  # no step, no corner
begins = 2000 + int(np.argmin(bend[2000 : 2 * around - 2000]))
print(
    f"seconds {(start + before) / RATE:.2f} to {(lies + before) / RATE:.2f}, loop {len(loop) / RATE:.6f} s, begins at {begins / RATE:.6f} s; "
    f"the seam: alike {alike:.2f}, colour {away:.1f} dB apart; peak {peak:.2f}; {target.stat().st_size} bytes"
)
