"""
Prepares the notes of the tar: single strokes out of the Persian Tar Sample Pack of the Berklee
Intersectional Soundbox Archive (credits in README.md). Every note starts right at the pick, is as loud
as the others and rings out into silence.

The pack writes its three open strings an octave higher than they sound, so the pitch is measured here
and not taken from the names: they are C4, G3 and C3, the usual "do sol do" of a tar.

Usage: python cut.py <folder with the recordings> <public/strings>    (needs ffmpeg)
Prints the pitches for src/components/sound/strings.js.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt

RATE = 44100
# name: recording, where to look for the stroke, seconds it may ring
NOTES = {
    "c3-soft": ("c3soft.wav", 0.0, 2.4),  # Down Motion (C3, Piano), its first stroke
    "c3": ("c3strong.wav", 0.0, 2.6),  # Forte (C3)
    "c3-open": ("c4.wav", 0.0, 2.4),  # String #03
    "g3": ("g4.wav", 0.0, 2.2),  # String #02
    "c4": ("c5.wav", 0.0, 2.6),  # String #01
    "eb4": ("eb4.wav", 0.0, 1.7),  # Down Motion (Eb4)
    "ab4": ("ab4.wav", 0.0, 2.1),  # Forte (Ab4)
    "db5": ("db5.wav", 0.0, 1.8),  # Forte (Db5)
}


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def pitch(x):
    s = x[int(0.12 * RATE) : int(0.9 * RATE)]
    spectrum = np.sqrt(np.abs(np.fft.rfft(s * np.hanning(len(s)), 1 << 19)))
    hertz = np.fft.rfftfreq(1 << 19, 1 / RATE)
    # the tone whose overtones carry the most
    tones = np.arange(100, 700, 0.1)
    return tones[np.argmax(sum(np.interp(tones * k, hertz, spectrum) / k**0.3 for k in range(1, 13)))]


folder, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for name, (source, at, long) in NOTES.items():
    x = read(folder / source)[int(at * RATE) : int((at + long + 0.4) * RATE)]
    x = sosfiltfilt(butter(2, 85, "highpass", fs=RATE, output="sos"), x)  # the hum of the room
    loud = np.abs(x[: int(0.4 * RATE)])
    first = max(int(np.argmax(loud > 0.12 * loud.max())) - int(0.002 * RATE), 0)
    x = x[first : first + int(long * RATE)]
    t = np.arange(len(x)) / RATE
    end = t[-1]
    x *= np.clip(t / 0.001, 0, 1) * np.clip((end - t) / (0.5 * end), 0, 1) ** 1.5
    # one hand, one strength: the same loudness in the first third of a second, whatever the peak
    x *= 0.16 / np.sqrt((x[: RATE // 3] ** 2).mean())
    over = np.abs(x).max()
    if over > 0.95:
        x = np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + 0.35 * np.tanh((np.abs(x) - 0.6) / 0.35)), x)  # only the tip of the pick
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "72k", out / f"{name}.mp3"],
        input=x.astype(np.float32).tobytes(),
    )
    print(f"{name:8s} {pitch(x):6.1f} Hz  {len(x) / RATE:.2f} s  peak {over:.2f}  {(out / f'{name}.mp3').stat().st_size} bytes")
