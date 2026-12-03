# Дождь для кабины «Авиа боя» (Mark 2026-12-04: скачал и просил внедрить): «Car Rain Interior» by nick121087, freesound.org/s/342461 (CC0) -
# дождь по лобовому стеклу изнутри салона. Ровный кусок 50-66 с, бесшовная петля: последние 1,5 с наплывом в начало (равная мощность),
# срез ниже 80 Гц (гул салона), стерео 32 кГц 16 бит → games/airdef/sounds/rain_loop.wav
#   /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 tools/airdef-sounds/rain.py <исходный .wav>
import sys, os, subprocess, tempfile, wave
import numpy as np
SRC = sys.argv[1]; SR = 32000; T0, L, X = 50.0, 16.0, 1.5
OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../games/airdef/sounds/rain_loop.wav'))
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', str(T0), '-t', str(L + X), '-i', SRC, '-af', 'highpass=f=80', '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'], check=True, capture_output=True).stdout
x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
n, m = int(L * SR), int(X * SR); assert len(x) >= n + m
out = x[:n].copy(); t = np.linspace(0, 1, m)[:, None]
out[:m] = x[:m] * np.sin(t * np.pi / 2) + x[n:n + m] * np.cos(t * np.pi / 2)  # начало петли вплывает из продолжения её конца
out *= 10 ** (-3 / 20) / np.abs(out).max()  # пик -3 дБ
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(out, -1, 1) * 32767).astype('<i2').tobytes())
print(OUT, os.path.getsize(OUT) // 1024, 'КБ')
