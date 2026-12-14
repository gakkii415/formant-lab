const rate = 24000,
  N = 78000,
  duration = N / rate,
  nf = 651,
  nb = 1025;
function engine(wasm, data) {
  const m = new WebAssembly.Instance(new WebAssembly.Module(wasm), {
    wasi_snapshot_preview1: {
      random_get() {
        return 1;
      },
    },
  }).exports;
  m._initialize();
  let ptr = [0, 1, 2, 3].map((i) => m.addr(i));
  let view = (n, len) => new Float64Array(m.memory.buffer, ptr[n], len);
  view(0, nf).set(new Float32Array(data.buffer, 0, nf));
  let env = view(1, nf * nb),
    ap = view(2, nf * nb),
    raw = new DataView(data.buffer);
  for (let i = 0; i < nf; i++)
    for (let j = 0; j < nb; j++) {
      let l = i * nb + j;
      env[l] = 10 ** ((data[nf * 4 + l] / 2 - 104) / 10);
      let k = nf * (4 + nb) + 2 * (i * 65 + (j >> 4)),
        v = raw.getUint16(k, true);
      if (j % 16) v += ((raw.getUint16(k + 2, true) - v) * (j % 16)) / 16;
      ap[l] = Math.min(0.999999999999, v / 65535);
    }
  return (pitch, ratio) => {
    m.render(nf, N, 2 ** (pitch / 12), ratio);
    let y = view(3, N),
      peak = 0;
    for (let v of y) peak = Math.max(peak, Math.abs(v));
    return Int16Array.from(y, (x) => Math.round((x * 28508) / peak));
  };
}
function wave(pcm) {
  let b = new ArrayBuffer(44 + pcm.length * 2),
    d = new DataView(b);
  function str(i, s) {
    for (let c of s) d.setUint8(i++, c.charCodeAt(0));
  }
  function a(i, x) {
    d.setUint32(i, x, true);
  }
  function h(i, x) {
    d.setUint16(i, x, true);
  }
  str(0, "RIFF");
  a(4, b.byteLength - 8);
  str(8, "WAVEfmt ");
  a(16, 16);
  h(20, 1);
  h(22, 1);
  a(24, rate);
  a(28, rate * 2);
  h(32, 2);
  h(34, 16);
  str(36, "data");
  a(40, pcm.length * 2);
  new Int16Array(b, 44).set(pcm);
  return b;
}
