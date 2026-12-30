# Prepares the sound of the third promo video: python sound.py full.wav promo/public/audio/drama.wav
# full.wav is the sound of the clip the owner chose (44.1 kHz stereo). It is not in the repository.
# From 34.1 s the clip has a sound of its own app, so ours stops before it, and the last hit rings out in an echo.
import sys, wave
import numpy as np

STOP, LENGTH = 34.085, 37.6  # seconds
w = wave.open(sys.argv[1])
rate = w.getframerate()
assert w.getnchannels() == 2 and rate == 44100
x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, 2) / 32768
stop = int(STOP * rate)
out = np.zeros((int(LENGTH * rate), 2))
out[:stop] = x[:stop]
fade = int(0.09 * rate)
out[stop - fade:stop] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None]

# the echo of the last 1.6 seconds: noise that dies away, a little different left and right
n = int(3.4 * rate)
t = np.arange(n) / rate
rng = np.random.default_rng(1)
dry = out[stop - int(1.65 * rate):stop]
size = 2 ** int(np.ceil(np.log2(len(dry) + n)))
for c in range(2):
    noise = rng.standard_normal(n) * np.exp(-t / 0.75)
    dull = np.convolve(noise, np.ones(12) / 12, 'same')
    wet = np.fft.irfft(np.fft.rfft(dry[:, c], size) * np.fft.rfft(dull, size), size)
    wet *= 0.16 / np.sqrt((wet[len(dry) - 4000:len(dry) + 4000] ** 2).mean())
    start = stop - len(dry)
    length = min(size, len(out) - start)
    swell = np.clip((np.arange(length) - len(dry) + 0.35 * rate) / (0.35 * rate), 0, 1)
    out[start:start + length, c] += wet[:length] * swell
out[-rate:] *= np.cos(np.linspace(0, np.pi / 2, rate))[:, None] ** 2
out *= 0.93 / max(0.93, np.abs(out).max())
o = wave.open(sys.argv[2], 'wb')
o.setparams((2, 2, rate, 0, 'NONE', ''))
o.writeframes((out * 32767).astype(np.int16).tobytes())
for a in np.arange(33.5, LENGTH, 0.25):
    print(f'{a:.2f}:{np.sqrt((out[int(a * rate):int((a + 0.25) * rate)] ** 2).mean()):.3f}', end=' ')
