#!/bin/sh
# Гром для грозы «Авиа боя» (Mark 2026-12-04: скачал и просил внедрить) из «THUNDER / Rain low frequencies 4-CHANNEL» by BlueDelta,
# freesound.org/s/367222 (CC0): 4 канала → стерео (перед + зад), две нарезки по огибающей записи:
#   thunder_near - удар с треском (19,3 с) и перекаты до 46 с; thunder_far - низкий далёкий раскат 9-19,3 с.
#   sh tools/airdef-sounds/thunder.sh <исходный .wav>
set -e
SRC="$1"; OUT="$(dirname "$0")/../../games/airdef/sounds"
cut() { # $1 имя, $2 начало, $3 длина, $4 нарастание, $5 затухание
  ffmpeg -loglevel error -y -ss "$2" -t "$3" -i "$SRC" -af "pan=stereo|c0=0.5*c0+0.5*c2|c1=0.5*c1+0.5*c3,highpass=f=25,afade=t=in:d=$4,afade=t=out:st=$(echo "$3 - $5" | bc):d=$5,loudnorm=I=-16:TP=-1.5:LRA=20" -ar 44100 -c:a libmp3lame -b:a 160k "$OUT/$1.mp3"
  ls -la "$OUT/$1.mp3"
}
cut thunder_near 19.3 27 0.02 7
cut thunder_far 9.0 10.5 0.6 2.5
