"""
Prepares the sound of the car in the yard: an old V8 that idles, five steady seconds out of a recording
made at its tailpipe (credits in README.md). The seconds are put together again in another order, always
from one turn of the engine to the same moment of another turn, so that the loop has no seam and one does
not hear it come round.

Usage: python idle.py <49988.mp3> <public/sounds/idle.mp3>    (needs ffmpeg)
Prints the numbers for src/components/sound/engine.js.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt

RATE = 44100
STEADY = (26.9, 32.0)  # seconds in the recording: nobody touches the throttle
LONG = 11.0  # seconds of the loop
PIECES = (0.55, 1.15)  # seconds: how long a piece may be
SEAM = 0.03  # seconds two pieces lie over each other
SLOWER = 0.9  # it was still a little fast from the last push on the throttle
AROUND = 0.25  # seconds of the loop once more before and after it: mp3 needs some air
TRIES = 12  # so many orders are tried, the one with the best seams stays


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def band(x, low, high=None):
    kind = "bandpass" if high else "highpass"
    return sosfiltfilt(butter(2, [low, high] if high else low, kind, fs=RATE, output="sos"), x)


x = read(Path(sys.argv[1]))[int(STEADY[0] * RATE) : int(STEADY[1] * RATE)]
x = band(x, 32)
# the same loudness all the way through, slower than the engine itself beats
loud = np.sqrt(np.convolve(x**2, np.hanning(RATE) / np.hanning(RATE).sum(), "same") / np.convolve(np.ones_like(x), np.hanning(RATE) / np.hanning(RATE).sum(), "same"))
x /= loud / loud.mean()
# a phone cannot play the deep half of it: the crackle above gets a little stronger
x += 1.1 * band(x, 220, 1600) + 0.5 * band(x, 1600, 5000)

seam = int(SEAM * RATE)
fade = np.sin(np.linspace(0, np.pi / 2, seam)) ** 2


def follow(end, avoid, random):
    """Where in the recording it goes on like the last moments of what is there."""
    starts = np.arange(0, len(x) - int(PIECES[1] * RATE) - seam, 24)
    pieces = np.stack([x[at : at + seam] for at in starts])
    alike = pieces @ end / (np.linalg.norm(pieces, axis=1) * np.linalg.norm(end) + 1e-9)
    for used in avoid:
        alike[np.abs(starts - used) < 0.35 * RATE] -= 0.5  # not again what one has just heard
    at = random.choice(np.argsort(-alike)[:6])
    return int(starts[at]), float(alike[at])


def order(seed):
    """One loop, and how well the worst of its seams fits."""
    random = np.random.default_rng(seed)
    out, used, fits = x[: int(1.0 * RATE)].copy(), [0], []
    while len(out) < LONG * RATE:
        at, fit = follow(out[-seam:], used[-3:], random)
        long = int(random.uniform(*PIECES) * RATE)
        out[-seam:] = out[-seam:] * (1 - fade) + x[at : at + seam] * fade
        out = np.concatenate([out, x[at + seam : at + long]])
        used.append(at + long)
        fits.append(fit)
    # and the end goes over into the beginning
    ends = np.arange(len(out) - int(0.5 * RATE), len(out), 8)
    alike = [np.dot(out[e - seam : e], out[:seam]) / (np.linalg.norm(out[e - seam : e]) * np.linalg.norm(out[:seam])) for e in ends]
    end = int(ends[np.argmax(alike)])
    loop = out[: end - seam].copy()
    loop[:seam] = out[end - seam : end] * (1 - fade) + out[:seam] * fade
    return min(*fits, max(alike)), loop


fit, loop = max((order(seed) for seed in range(TRIES)), key=lambda it: it[0])

# slower
turns = np.arange(int(len(loop) / SLOWER)) * SLOWER
loop = np.interp(turns, np.arange(len(loop) + 1), np.append(loop, loop[0]))
loop *= 0.16 / np.sqrt((loop**2).mean())
around = int(AROUND * RATE)
sound = np.concatenate([loop[-around:], loop, loop[:around]])
over = np.abs(sound).max()
if over > 0.95:
    sound = np.where(np.abs(sound) > 0.6, np.sign(sound) * (0.6 + 0.35 * np.tanh((np.abs(sound) - 0.6) / 0.35)), sound)
target = Path(sys.argv[2])
target.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(
    ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "48k", target],
    input=sound.astype(np.float32).tobytes(),
)
print(f"loop {len(loop) / RATE:.4f} s, begins at {AROUND} s; worst seam {fit:.2f}; peak {over:.2f}; {target.stat().st_size} bytes")
