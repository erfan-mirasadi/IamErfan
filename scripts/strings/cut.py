"""
Cuts single notes of a real tar and a real setar out of two free recordings (see README.md) and
makes them clean: the hiss of the room goes, the string rings out into silence.

Usage: python cut.py <folder with tar.mp3 and setar.mp3> <public/strings>    (needs ffmpeg)
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, istft, sosfiltfilt, stft

RATE = 44100
# name: recording, where the pick hits, seconds, seconds of quiet room to learn the hiss from
NOTES = {
    "tar": ("tar.mp3", 0.045, 3.4, None),
    "setar-low": ("setar.mp3", 36.10, 1.9, (32.80, 32.95)),
    "setar-mid": ("setar.mp3", 31.078, 1.8, (32.80, 32.95)),
    "setar-high": ("setar.mp3", 108.26, 0.95, (32.80, 32.95)),
}


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def without_hiss(x, hiss):
    _, _, room = stft(hiss, RATE, nperseg=1024, noverlap=768)
    level = np.sqrt((np.abs(room) ** 2).mean(1, keepdims=True))
    _, _, z = stft(x, RATE, nperseg=1024, noverlap=768)
    power = np.abs(z) ** 2
    keep = np.maximum(1 - (1.8 * level) ** 2 / np.maximum(power, 1e-12), 0.02) ** 0.5
    return istft(z * keep, RATE, nperseg=1024, noverlap=768)[1][: len(x)]


folder, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for name, (source, at, long, quiet) in NOTES.items():
    whole = read(folder / source)
    x = whole[int(at * RATE) : int((at + long + 0.3) * RATE)].copy()
    if quiet:
        x = without_hiss(x, whole[int(quiet[0] * RATE) : int(quiet[1] * RATE)])
    x = sosfiltfilt(butter(2, 75, "highpass", fs=RATE, output="sos"), x)
    # start right at the pick
    loud = np.abs(x[: int(0.4 * RATE)])
    first = max(int(np.argmax(loud > 0.12 * loud.max())) - int(0.0025 * RATE), 0)
    x = x[first : first + int(long * RATE) - first]
    t = np.arange(len(x)) / RATE
    end = t[-1]
    x *= np.clip(t / 0.002, 0, 1) * np.clip((end - t) / (0.45 * end), 0, 1) ** 1.5
    x *= 0.89 / np.abs(x).max()
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "80k", out / f"{name}.mp3"],
        input=x.astype(np.float32).tobytes(),
    )
    s = x[int(0.12 * RATE) : int(0.9 * RATE)]
    spectrum = np.abs(np.fft.rfft(s * np.hanning(len(s)), 1 << 19))
    hertz = np.fft.rfftfreq(1 << 19, 1 / RATE)
    # the pitch: the tone whose overtones carry the most
    tones = np.arange(180, 520, 0.1)
    best = max(tones, key=lambda f: sum(np.interp(f * k, hertz, spectrum) / k**0.4 for k in range(1, 8)) * (f / 200) ** 0.1)
    print(f"{name:11s} {best:6.1f} Hz  {len(x) / RATE:.2f} s  {(out / f'{name}.mp3').stat().st_size} bytes")
