"""Cuts "Convergence" by Scott Buckley (CC BY 4.0) to the length of the promo video. Its beat is 90 per minute and its harmony repeats every 20 beats.
Usage: python promo/music.py ffmpeg Convergence.mp3 promo/public/audio/convergence.wav
"""
import subprocess
import sys

import numpy as np

RATE = 48000
PHRASE = 20 * 60 / 90  # seconds
TEAR = (18.5 * 80 / 30, 20 * 80 / 30)  # the duct is torn between these two moments of the video: the music sounds far away

ffmpeg, source, target = sys.argv[1:]
raw = subprocess.run([ffmpeg, "-v", "error", "-i", source, "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
music = np.frombuffer(raw, "<f4").reshape(-1, 2)
at = lambda seconds: round(seconds * RATE)

# Phrases 5 to 9 as they are, then the last phrase with its own ending. They meet on the same chord.
join, blend = 5 * PHRASE, 0.12
first = music[at(4 * PHRASE):at(9 * PHRASE + blend)].copy()
last = music[at(15 * PHRASE - blend):].copy()
ramp = np.linspace(0, np.pi / 2, at(2 * blend))[:, None]
out = np.zeros((at(join - blend) + len(last), 2))
out[:len(first)] += first
out[at(join - blend):at(join + blend)] *= np.cos(ramp)
last[:len(ramp)] *= np.sin(ramp)
out[at(join - blend):] += last

# A soft low-pass, done as four one-pole filters in the frequency domain.
spectrum = np.fft.rfft(out, axis=0)
hz = np.fft.rfftfreq(len(out), 1 / RATE)[:, None]
far = np.fft.irfft(spectrum / (1 + 1j * hz / 420) ** 4, len(out), axis=0) * 0.9
t = np.arange(len(out)) / RATE
share = (np.clip((t - TEAR[0]) / 0.06, 0, 1) * np.clip((TEAR[1] - t) / 0.9 + 1, 0, 1))[:, None]
out = out * (1 - share) + far * share

# The quiet opening is lifted a little, so it can be heard on a phone.
out *= np.interp(t, [0, 2 * PHRASE, 3 * PHRASE], [1.9, 1.5, 1.0])[:, None]
out *= np.clip(t / 0.4, 0, 1)[:, None]
out *= 0.89 / np.abs(out).max()
subprocess.run([ffmpeg, "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-c:a", "pcm_s16le", target], input=out.astype("<f4").tobytes(), check=True)
loud = lambda a, b: 20 * np.log10(np.sqrt((out[at(a):at(b)] ** 2).mean()) + 1e-9)
print(f"{len(out) / RATE:.2f} s; loudness per phrase:", [round(loud(k * PHRASE, (k + 1) * PHRASE), 1) for k in range(6)], "around the join:", round(loud(join - 1, join), 1), round(loud(join, join + 1), 1))
