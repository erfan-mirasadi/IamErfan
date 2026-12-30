"""
Prepares the notes of the setar: single strokes out of an improvisation by Alireza Farrokhzadi (credits in
README.md), taken where one string rings alone. The hiss of the room is taken away, every note starts right
at the fingernail and is as loud as the others. Where the player goes on too early for a note to ring out,
its own overtones carry it on, each one dying away as fast as it did in the recording.

Usage: python setar.py <256120.mp3> <public/strings/setar>    (needs ffmpeg)
Prints the pitches for src/components/sound/strings.js.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, find_peaks, istft, sosfiltfilt, stft

RATE = 44100
# name: seconds in the recording, how long it rings alone there, how long it rings here, how high it is about
NOTES = {
    "b2": (44.51, 0.42, 1.9, 122),
    "a3": (36.19, 1.20, 1.9, 217),
    "b3": (34.20, 0.43, 1.6, 245),
    "b3-up": (31.10, 0.87, 1.6, 245),
    "cis4": (90.66, 0.31, 1.5, 275),
    "e4": (49.00, 0.22, 1.4, 326),
    "fis4": (131.51, 0.31, 1.3, 371),
    "gis4": (119.04, 0.32, 1.3, 405),
    "a4": (112.30, 0.29, 1.3, 437),
    "b4": (73.50, 0.55, 1.2, 495),
}
QUIET = (0.15, 1.1)  # seconds in which nobody plays: what the room sounds like


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def clean(x, room):
    """Takes the hiss away: every moment and every pitch keeps the part that is louder than the room."""
    noise = np.sqrt((np.abs(stft(room, RATE, nperseg=2048)[2]) ** 2).mean(1, keepdims=True))
    _, _, now = stft(x, RATE, nperseg=2048, noverlap=1536)
    much = np.interp(np.arange(len(noise)) * RATE / 2048, [150, 400], [1.0, 2.2])[:, None]  # careful with the deep tones
    keep = np.clip(1 - (much * noise / (np.abs(now) + 1e-12)) ** 2, 0.06, 1)
    keep = (np.roll(keep, 1, 1) + keep + np.roll(keep, -1, 1)) / 3
    return istft(now * keep, RATE, nperseg=2048, noverlap=1536)[1][: len(x)]


def pitch(x, about):
    s = x[int(0.03 * RATE) : int(0.6 * RATE)]
    spectrum = np.sqrt(np.abs(np.fft.rfft(s * np.hanning(len(s)), 1 << 19)))
    hertz = np.fft.rfftfreq(1 << 19, 1 / RATE)
    tones = np.arange(about * 0.95, about * 1.05, 0.05)
    return tones[np.argmax(sum(np.interp(tones * k, hertz, spectrum) / k**0.3 for k in range(1, 11)))]


def carry_on(x, long):
    """The note goes on after its last sample, made of the overtones one hears at its end."""
    width = min(int(0.2 * RATE), len(x) // 2)
    window = np.hanning(width)
    size = 1 << 18
    late, early = (np.fft.rfft(x[len(x) - width - back : len(x) - back] * window, size) for back in (0, width // 2))
    hertz = np.fft.rfftfreq(size, 1 / RATE)
    loud = np.abs(late)
    peaks, _ = find_peaks(loud, height=loud.max() * 0.004, distance=int(18 / hertz[1]))
    peaks = [p for p in peaks[np.argsort(-loud[peaks])][:48] if 85 < hertz[p] < 9000]
    t = np.arange(-int(0.05 * RATE), int((long + 0.1) * RATE) - len(x)) / RATE  # from a little before the end
    middle = width / 2 / RATE  # the window looks at this moment before the end
    tail = np.zeros_like(t)
    for p in peaks:
        gone = np.log(np.abs(early[p]) / loud[p] + 1e-9) / (width / 2 / RATE)  # how fast it dies away
        dies = np.clip(gone, 1.6 + hertz[p] / 900, 16)
        # the phase in the middle of the window, seen from its first sample
        phase = np.angle(late[p]) + 2 * np.pi * hertz[p] * middle
        tail += 2 * loud[p] / window.sum() * np.exp(-dies * (t + middle)) * np.cos(2 * np.pi * hertz[p] * (t + middle) + phase)
    over = int(0.05 * RATE)
    fade = np.linspace(0, 1, over)
    x = np.concatenate([x, np.zeros(len(tail) - over)])
    x[len(x) - len(tail) : len(x) - len(tail) + over] *= 1 - fade
    tail[:over] *= fade
    x[len(x) - len(tail) :] += tail
    return x


source, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
whole = sosfiltfilt(butter(2, 75, "highpass", fs=RATE, output="sos"), read(source))
room = whole[int(QUIET[0] * RATE) : int(QUIET[1] * RATE)]
for name, (at, alone, long, about) in NOTES.items():
    x = clean(whole[int((at - 0.1) * RATE) : int((at + alone) * RATE)], room)
    # the nail leaves the string where the high tones jump up
    high = np.abs(sosfiltfilt(butter(2, 1500, "highpass", fs=RATE, output="sos"), x))
    near = high[int(0.04 * RATE) : int(0.2 * RATE)]
    first = int(0.04 * RATE) + int(np.argmax(near > 0.25 * near.max())) - int(0.002 * RATE)
    x = x[first:]
    if len(x) < long * RATE:
        x = carry_on(x, long)
    x = x[: int(long * RATE)]
    t = np.arange(len(x)) / RATE
    x *= np.clip(t / 0.001, 0, 1) * np.clip((t[-1] - t) / (0.5 * t[-1]), 0, 1) ** 1.5
    x *= 0.16 / np.sqrt((x[: RATE // 3] ** 2).mean())
    over = np.abs(x).max()
    if over > 0.95:
        x = np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + 0.35 * np.tanh((np.abs(x) - 0.6) / 0.35)), x)  # only the tip of the nail
    target = out / f"{name}.mp3"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "64k", target],
        input=x.astype(np.float32).tobytes(),
    )
    parts = [20 * np.log10(np.sqrt((x[int(a * RATE) : int((a + 0.1) * RATE)] ** 2).mean()) + 1e-9) for a in (0, 0.2, 0.4, 0.7, 1.0)]
    print(f"{name:6s} {pitch(x, about):6.1f} Hz  {long:.1f} s  peak {over:.2f}  {target.stat().st_size} bytes  loudness {' '.join(f'{p:.0f}' for p in parts)}")
