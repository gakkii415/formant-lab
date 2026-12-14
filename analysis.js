// 24 kHz -> 12 kHz, 61-tap lowpass
const fir = Float64Array.from({ length: 61 }, (_, i) => {
  let t = i - 30;
  return (
    (t ? Math.sin(0.455 * Math.PI * t) / (Math.PI * t) : 0.455) *
    (0.54 + 0.46 * Math.cos((Math.PI * t) / 30))
  );
});
const fftN = 512,
  cos = new Float64Array(fftN),
  sin = cos.slice();
for (let i = 0; i < fftN; i++) {
  cos[i] = Math.cos((i * Math.PI) / 256);
  sin[i] = -Math.sin((i * Math.PI) / 256);
}
function power(x) {
  const re = new Float64Array(fftN),
    im = re.slice();
  for (let i = 0, j = 0; i < fftN; i++) {
    re[j] = x[i] || 0;
    let k = 256;
    while (j & k) {
      j ^= k;
      k >>= 1;
    }
    j ^= k;
  }
  for (let h = 1; h < 512; h *= 2)
    for (let i = 0; i < 512; i += h * 2)
      for (let j = 0; j < h; j++) {
        let u = i + j,
          v = u + h,
          t = (j * 256) / h;
        let a = re[v] * cos[t] - im[v] * sin[t],
          b = im[v] * cos[t] + re[v] * sin[t];
        re[v] = re[u] - a;
        re[u] += a;
        im[v] = im[u] - b;
        im[u] += b;
      }
  for (let i = 0; i <= 256; i++)
    re[i] = 10 * Math.log10(1e-16 + re[i] * re[i] + im[i] * im[i]);
  return re.subarray(0, 257);
}
function subbin(arr, i) {
  let a = arr[i - 1],
    b = arr[i],
    c = arr[i + 1];
  return i + (0.5 * (a - c)) / (a + c - 2 * b || 1);
}
function pitchAt(x, i, mult) {
  // normalized cross-correlation of two centered blocks
  let c = new Float64Array(245),
    h = 150;
  for (let k = 22; k < c.length; k++) {
    let off = i - h - (k >> 1),
      num = 0,
      aa = 0,
      bb = 0;
    for (let j = off; j < off + 2 * h; j++) {
      let a = x[j],
        b = x[j + k];
      num += a * b;
      aa += a * a;
      bb += b * b;
    }
    c[k] = num / (Math.sqrt(aa * bb) + 1e-12);
  }
  let best = 0.41,
    index = 0;
  for (
    let j = Math.max(23, Math.ceil(12000 / (165 * mult)));
    j < Math.min(244, 12000 / (49 * mult));
    j++
  ) {
    let score = c[j] - 0.032 * Math.log2(j / 24);
    if (c[j] > c[j - 1] && c[j] >= c[j + 1] && score > best) {
      best = score;
      index = j;
    }
  }
  return index ? 12000 / subbin(c, index) : 0;
}
const win = Float64Array.from({ length: 480 }, (_, i) =>
  Math.exp(-0.5 * ((i - 240) / 87) ** 2),
);
function lpc(x, i, order = 12) {
  let b = new Float64Array(480),
    f = b.slice(),
    a = new Float64Array(order + 1);
  a[0] = 1;
  for (let j = 0; j < 480; j++) {
    let k = i + j - 240;
    b[j] = f[j] = (x[k] - 0.97 * x[k - 1]) * win[j];
  }
  for (let k = 1; k <= order; k++) {
    let top = 0,
      bottom = 0;
    for (let j = k; j < 480; j++) {
      top += f[j] * b[j - 1];
      bottom += f[j] ** 2 + b[j - 1] ** 2;
    }
    let r = (-2 * top) / (bottom + 1e-20);
    for (let j = 479; j >= k; j--) {
      let t = f[j];
      f[j] += r * b[j - 1];
      b[j] = b[j - 1] + r * t;
    }
    let old = a.slice();
    for (let j = 1; j <= k; j++) a[j] += r * old[k - j];
  }
  const curve = power(a);
  let min = Math.min(...curve);
  for (let j = 0; j <= 256; j++) curve[j] = min - curve[j];
  let peaks = [];
  for (let j = 7; j < 196; j++)
    if (curve[j] > curve[j - 1] && curve[j] >= curve[j + 1]) {
      let hz = (subbin(curve, j) * 12000) / 512;
      if (hz < 135 || hz > 4500) continue;
      peaks.push(hz);
    }
  return { curve, peaks };
}
function analyze(pcm, mult = 1) {
  let x = new Float64Array(N / 2 + 1024);
  for (let i = 30; i < N - 30; i += 2) {
    let y = 0;
    for (let j = -30; j <= 30; j++) y += fir[j + 30] * pcm[i + j];
    x[i / 2 + 512] = y / 32768;
  }
  let frames = [],
    hw = Float64Array.from(
      { length: 192 },
      (_, j) => 0.5 - 0.5 * Math.cos((j * Math.PI) / 96),
    );
  for (let k = 0; k <= 325; k++) {
    let i = k * 120 + 512,
      e = 0,
      segment = new Float64Array(192);
    for (let j = 0; j < 192; j++) {
      let u = x[i + j - 96];
      e += u * u;
      segment[j] = (u - 0.96 * x[i + j - 97]) * hw[j];
    }
    let f0 = e / 192 > 1e-5 ? pitchAt(x, i, mult) : 0;
    let { curve, peaks } = lpc(x, i);
    let vals = [f0, 0, 0, 0];
    if (f0) {
      for (let m = 0; m < 3; m++) {
        let q = peaks[m];
        if (q < [140, 650, 1500][m] || q > [1250, 3200, 4450][m] || !q) break;
        vals[m + 1] = q;
      }
    }
    frames.push({ vals, spec: power(segment), curve, peaks });
  }
  return frames;
}
