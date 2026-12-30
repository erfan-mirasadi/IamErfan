"""
Prepares what the tar and the setar play: one piece each, played by a real player from the first stroke to
the last one ringing out (credits in README.md). The tar is a Segah of 21 seconds from the Persian Tar
Sample Pack of Berklee, the setar a passage out of an improvisation by Alireza Farrokhzadi, up to a long
rest. The hiss of its room is made quieter. Nothing else is touched: no note is moved, tuned or added.

Usage: python pieces.py <segah of Berklee> <256120.mp3> <public/strings>    (needs ffmpeg)
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, istft, sosfiltfilt, stft

RATE = 44100
LOUD = 0.125  # how loud both are on average, while somebody plays
TAR = (0.40, 21.57)  # seconds in the recording, from the first stroke
SETAR = (10.96, 27.55)
QUIET = (0.15, 1.1)  # nobody plays there: what the room sounds like
RINGS = 1.6  # seconds over which the last stroke disappears


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def quieter_room(x, room):
    """What is not louder than the room itself goes down by 14 dB. Gentle, so that a string may die away in it."""
    noise = np.sqrt((np.abs(stft(room, RATE, nperseg=2048)[2]) ** 2).mean(1, keepdims=True))
    _, _, now = stft(x, RATE, nperseg=2048, noverlap=1536)
    keep = np.clip(1 - (1.8 * noise / (np.abs(now) + 1e-12)) ** 2, 0.2, 1)
    keep = (np.roll(keep, 1, 1) + 2 * keep + np.roll(keep, -1, 1)) / 4
    return istft(now * keep, RATE, nperseg=2048, noverlap=1536)[1][: len(x)]


def write(name, x):
    t = np.arange(len(x)) / RATE
    x = x * np.clip(t / 0.004, 0, 1) * np.clip((t[-1] - t) / RINGS, 0, 1) ** 1.5
    parts = np.array([np.sqrt((x[i : i + RATE // 4] ** 2).mean()) for i in range(0, len(x) - RATE // 4, RATE // 4)])
    x = x * LOUD / np.sqrt((parts[parts > parts.max() * 0.1] ** 2).mean())
    over = np.abs(x).max()
    x = np.where(np.abs(x) > 0.7, np.sign(x) * (0.7 + 0.25 * np.tanh((np.abs(x) - 0.7) / 0.25)), x)  # only the tips of single strokes
    target = Path(sys.argv[3]) / f"{name}.mp3"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "72k", target],
        input=x.astype(np.float32).tobytes(),
    )
    print(f"{name}: {len(x) / RATE:.1f} s, peak {over:.2f}, {target.stat().st_size} bytes")


write("tar", read(sys.argv[1])[int(TAR[0] * RATE) : int(TAR[1] * RATE)])
setar = sosfiltfilt(butter(2, 70, "highpass", fs=RATE, output="sos"), read(sys.argv[2]))
room = setar[int(QUIET[0] * RATE) : int(QUIET[1] * RATE)]
write("setar", quieter_room(setar[int(SETAR[0] * RATE) : int(SETAR[1] * RATE)], room))
