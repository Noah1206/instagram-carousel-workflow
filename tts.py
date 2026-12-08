#!/usr/bin/env python
# Supertonic 3 음성 합성 (이 컴퓨터 안에서만 돈다 — 인터넷·요금 없음). make.mjs가 부른다.
# 사용: .venv-tts/bin/python tts.py <목소리 F1~F5|M1~M5> <빠르기 0.7~2.0> <out1.wav> <문장1> [<out2.wav> <문장2> …]
# 출력: 한 줄에 하나씩 "길이(초)<TAB>파일". 모델을 한 번만 올리도록 문장을 한꺼번에 넘긴다.
import os, sys, zlib

os.environ["ORT_DISABLE_TELEMETRY"] = "1"
import numpy as np
import onnxruntime

getattr(onnxruntime, "disable_telemetry_events", lambda: None)()
from supertonic import TTS

ROOT = os.path.dirname(os.path.abspath(__file__))
voice, speed, rest = sys.argv[1], float(sys.argv[2]), sys.argv[3:]
tts = TTS(model="supertonic-3", model_dir=os.path.join(ROOT, "models/supertonic-3"), auto_download=False)
style = tts.get_voice_style(voice)
for out, text in zip(rest[::2], rest[1::2]):
    np.random.seed(zlib.crc32(text.encode()))  # 합성에 난수가 들어간다 → 같은 문장은 언제나 같은 소리·같은 길이
    wav, dur = tts.synthesize(text, voice_style=style, total_steps=8, speed=speed, lang="ko")
    tts.save_audio(wav, out)
    print(f"{float(dur[0]):.3f}\t{out}", flush=True)
