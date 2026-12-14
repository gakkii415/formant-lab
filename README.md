# formant-lab
合成音声のピッチとフォルマントを変更し、スペクトログラムと推定周波数を比較できるWebアプリ

## 使い方

「A → B」で原音と加工音を続けて再生します。「フォルマントのみ」を選び、倍率を変えて B を再生すると、ピッチをほぼ保ったまま響きの違いを試せます。

スペクトログラムを押すか母音を選ぶと、同じ時点の基本周波数 F0 とフォルマント F1〜F3 を比較できます。いずれも音声波形を解析した推定値です。WAV には音声、CSV には 10 ms ごとの数値と加工条件が入ります。

## ローカル実行

リポジトリのルートで `python3 -m http.server 3000` を実行し、ブラウザで `http://localhost:3000/` を開きます。サーバーは静的ファイルを配信し、音声処理はすべてブラウザ内で行います。

- `audio/original.wav` は 24 kHz の合成音声です。`audio/parameters.bin` には同じ音声の合成パラメーターを収録しています。両者は対で扱います。
- `dsp.js` は WORLD の WebAssembly モジュールを呼び出し、音声を再合成します。
- `analysis.js` は原音と加工後の PCM 波形を独立に解析します。
- 音声の出典、推定方法、ライセンスは画面下部に記載しています。

## 音声合成モジュールの再ビルド

通常の利用には不要です。再ビルドする場合は Zig 0.13.0 と pyworld 0.3.5 のソース配布物を用意し、次の Bash コマンドを実行します。WORLD の著作権表示とライセンスは index.html に含まれています。

```bash
src=pyworld-0.3.5/lib/World/src
zig cc -lc -target wasm32-wasi -mexec-model=reactor -O3 -s \
  -fno-exceptions -fno-rtti -I"$src" "$src"/{common,fft,matlabfunctions,synthesis}.cpp \
  audio/synth.cpp -Wl,--export=render -Wl,--export=addr -o audio/voice.wasm
```
