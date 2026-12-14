const el = (id) => document.getElementById(id),
  all = (q) => [...document.querySelectorAll(q)];
function failure(e) {
  el("error").textContent =
    "処理できませんでした。通信環境を確認し、最新のブラウザでページを再読み込みしてください。 " +
    (e.message || e);
}
window.onerror = (m) => failure(m);
window.onunhandledrejection = (e) => failure(e.reason);
async function loadAudio(name) {
  const response = await fetch("audio/" + name);
  if (!response.ok) throw new Error(name + " (" + response.status + ")");
  return new Uint8Array(await response.arrayBuffer());
}
async function init() {
  const [wav, wasm, params] = await Promise.all(
    ["original.wav", "voice.wasm", "parameters.bin"].map(loadAudio),
  );
  const original = new Int16Array(wav.buffer, 44);
  const synth = engine(wasm, params);
  let A = analyze(original),
    B,
    processed,
    selected = 131,
    p = 13,
    r = 1.16,
    timer,
    ac,
    playing,
    animation,
    src;
  const plus = (x) => (x > 0 ? "+" + x : String(x));
  el("waves").innerHTML = Array.from(
    { length: 18 },
    (_, j) =>
      '<path fill="none" stroke="currentColor" d="M-10 ' +
      (114 + 2 * j) +
      " Q 42 " +
      (-16 + 6 * j) +
      " 74 " +
      (56 + 2 * j) +
      " T 150 " +
      (20 - 3 * j) +
      '"/>',
  ).join("");
  all(".axis").forEach(
    (a) =>
      (a.innerHTML = [4, 3, 2, 1, 0]
        .map(
          (v) =>
            '<span style="top:' +
            (100 - (v / 4.5) * 100) +
            '%">' +
            (v ? v + "000" : "0 Hz") +
            "</span>",
        )
        .join("")),
  );
  el("help").onclick = () => el("guide").showModal();
  el("close").onclick = () => el("guide").close();
  document.querySelector(".ticks").innerHTML = Array.from(
    { length: 7 },
    (_, i) =>
      '<span style="left:' + (i / 6.5) * 100 + '%">' + i / 2 + "s</span>",
  ).join("");
  let stops = [
    [20, 21, 46],
    [42, 38, 88],
    [78, 55, 143],
    [159, 73, 165],
    [239, 102, 111],
    [255, 165, 94],
    [255, 245, 178],
  ];
  let lut = Array.from({ length: 256 }, (_, i) => {
    let v = (i / 255) * 5.999,
      k = Math.floor(v);
    return stops[k].map((x, j) =>
      Math.round(x + (v - k) * (stops[k + 1][j] - x)),
    );
  });
  function spect(canvas, rows) {
    let w = (canvas.width = 1300),
      h = (canvas.height = 315),
      c = canvas.getContext("2d"),
      img = c.createImageData(w, h),
      data = img.data;
    for (let x = 0; x < w; x++) {
      let t = (x * 325) / w,
        k = Math.floor(t),
        a = rows[k].spec,
        b = rows[k + 1].spec;
      for (let y = 0; y < h; y++) {
        let z = ((h - y) * 192) / h,
          q = Math.floor(z),
          v = z - q,
          u = t - k;
        let db =
          (1 - u) * (a[q] * (1 - v) + a[q + 1] * v) +
          u * (b[q] * (1 - v) + b[q + 1] * v);
        let rgb =
            lut[Math.max(0, Math.min(255, Math.round(((db + 51) * 255) / 67)))],
          j = (y * w + x) * 4;
        data[j] = rgb[0];
        data[j + 1] = rgb[1];
        data[j + 2] = rgb[2];
        data[j + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
    c.strokeStyle = "#ffffff30";
    c.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      let y = h - (i * h) / 4.5;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }
    c.fillStyle = "#fff";
    c.strokeStyle = "#131333bb";
    c.lineWidth = 1.6;
    rows.forEach(({ vals }, i) => {
      if (i % 2) return;
      for (let j = 1; j <= 3; j++)
        if (vals[j]) {
          c.beginPath();
          c.arc((i * w) / 325, h * (1 - vals[j] / 4500), 3.35, 0, Math.PI * 2);
          c.stroke();
          c.fill();
        }
    });
  }
  let ctx = el("plot").getContext("2d"),
    width,
    height;
  function resize() {
    let cn = ctx.canvas,
      ratio = Math.max(1, window.devicePixelRatio);
    width = cn.clientWidth;
    height = cn.clientHeight;
    cn.width = width * ratio;
    cn.height = height * ratio;
    ctx.scale(ratio, ratio);
    if (B) display(selected);
  }
  function plot(i) {
    let c = ctx,
      w = width - 63,
      h = height - 36,
      X = (hz) => 40 + (hz / 4500) * w,
      Y = (db) => 9 - (h * db) / 50;
    c.clearRect(0, 0, width, height);
    c.font = "11px sans-serif";
    c.fillStyle = "#666a81";
    c.textAlign = "right";
    c.lineWidth = 1;
    c.strokeStyle = "#e6e7f1";
    for (let j = 0; j <= 50; j += 10) {
      let y = Y(-j);
      c.beginPath();
      c.moveTo(40, y);
      c.lineTo(w + 40, y);
      c.stroke();
      c.fillText(j ? -j : "0 dB", 34, y + 4);
    }
    c.textAlign = "center";
    for (let j = 0; j <= 4500; j += width < 550 ? 1000 : 500) {
      let x = X(j);
      c.fillText(
        (j === 4000 && width < 550) || j === 4500 ? j + " Hz" : j,
        x,
        h + 28,
      );
    }
    c.save();
    c.beginPath();
    c.rect(39, 3, w + 2, h + 7);
    c.clip();
    for (let [rows, color] of [
      [A, "#087970"],
      [B, "#744ce0"],
    ]) {
      let { curve, vals } = rows[i];
      if (!vals[0]) continue;
      c.strokeStyle = color;
      c.lineWidth = 2.3;
      c.beginPath();
      for (let k = 0; k <= 192; k++)
        c.lineTo(X((k * 12000) / 512), Y(curve[k]));
      c.stroke();
      for (let hz of vals.slice(1))
        if (hz) {
          let x = X(hz),
            y = Y(curve[Math.round((hz * 512) / 12000)]);
          c.fillStyle = color;
          c.beginPath();
          c.arc(x, y, 4.5, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = "white";
          c.lineWidth = 1.25;
          c.stroke();
        }
    }
    c.restore();
    if (!A[i].vals[0] && !B[i].vals[0])
      c.fillText("有声音を選んでください", width / 2, height / 2);
  }
  const cells = all("tbody tr").map((tr) =>
    Array.from({ length: 4 }, () => tr.insertCell()),
  );
  function slider(input) {
    input.style.setProperty(
      "--v",
      ((+input.value - input.min) / (input.max - input.min)) * 100 + "%",
    );
  }
  function display(i) {
    let seek = el("seek");
    seek.value = i;
    slider(seek);
    seek.setAttribute("aria-valuetext", (i / 100).toFixed(2) + " 秒");
    all(".line").forEach((d) => (d.style.left = (i / 325) * 100 + "%"));
    all(".jump").forEach((b) =>
      b.setAttribute("aria-pressed", i === +b.dataset.t),
    );
    el("now").textContent = (i / 100).toFixed(2);
    el("stamp").textContent = (i / 100).toFixed(2) + " 秒";
    for (let j = 0; j < 4; j++) {
      let a = A[i].vals[j],
        b = B[i].vals[j];
      cells[0][j].textContent = a ? Math.round(a) : "—";
      cells[1][j].textContent = b ? Math.round(b) : "—";
      cells[2][j].textContent =
        a && b ? plus(+((b / a - 1) * 100).toFixed(1)) + "%" : "—";
    }
    plot(i);
  }
  function stop() {
    if (src) {
      src.onended = null;
      src.stop();
      src.disconnect();
      src = null;
    }
    cancelAnimationFrame(animation);
    el("captionA").classList.remove("active");
    el("captionB").classList.remove("active");
    all(".play").forEach((b) => {
      b.classList.remove("on");
      b.setAttribute("aria-pressed", "false");
    });
    playing = null;
    if (B) display(selected);
  }
  function choose(i) {
    stop();
    selected = Math.max(0, Math.min(325, Math.round(i)));
    display(selected);
  }
  all(".track").forEach((t) => {
    function go(e) {
      let rect = t.getBoundingClientRect();
      choose(((e.clientX - rect.left) / rect.width) * 325);
    }
    t.onpointerdown = (e) => {
      t.setPointerCapture(e.pointerId);
      go(e);
    };
    t.onpointermove = (e) => {
      if (t.hasPointerCapture(e.pointerId)) go(e);
    };
  });
  el("seek").oninput = (e) => choose(+e.target.value);
  all(".jump").forEach((b) => (b.onclick = () => choose(+b.dataset.t)));
  function play(id) {
    if (playing === id) return stop();
    stop();
    playing = id;
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    ac.resume();
    let samples =
        id === "both"
          ? [original, processed]
          : [id === "playA" ? original : processed],
      gap = 8400;
    let buf = ac.createBuffer(1, samples.length === 1 ? N : N * 2 + gap, rate);
    samples.forEach((pcm, j) =>
      buf.copyToChannel(
        Float32Array.from(pcm, (x) => x / 32768),
        0,
        j * (N + gap),
      ),
    );
    src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    src.onended = stop;
    let t = ac.currentTime;
    src.start(t);
    el(id).classList.add("on");
    el(id).setAttribute("aria-pressed", "true");
    let last = -1;
    function step() {
      let s = ac.currentTime - t,
        idx = Math.min(325, Math.round((s % (duration + gap / rate)) * 100));
      if (idx !== last) {
        display((last = idx));
        el("captionA").classList.toggle(
          "active",
          id === "playA" || (id === "both" && s < duration),
        );
        el("captionB").classList.toggle(
          "active",
          id === "playB" || (id === "both" && s >= duration + gap / rate),
        );
      }
      animation = requestAnimationFrame(step);
    }
    step();
  }
  all(".play").forEach((b) => (b.onclick = () => play(b.id)));
  function controls() {
    stop();
    clearTimeout(timer);
    p = +el("pitch").value;
    r = +el("form").value;
    slider(el("pitch"));
    slider(el("form"));
    el("po").textContent = plus(p) + " 半音";
    el("fo").textContent = r.toFixed(2) + " 倍";
    all("[data-set]").forEach((b) =>
      b.setAttribute("aria-pressed", b.dataset.set === p + "," + r),
    );
    el("status").classList.add("busy");
    el("status").textContent = "再計算中";
    for (let k of ["save", "playB", "both", "csv"]) el(k).disabled = true;
    timer = setTimeout(update, 110);
  }
  function update() {
    processed = p === 0 && r === 1 ? original : synth(p, r);
    B = processed === original ? A : analyze(processed, 2 ** (p / 12));
    spect(el("sb"), B);
    el("description").textContent =
      "フォルマント " + r.toFixed(2) + " 倍　ピッチ " + plus(p) + " 半音";
    display(selected);
    el("status").classList.remove("busy");
    el("status").textContent = "再生できます";
    document.querySelector(".grid").inert = false;
    for (let k of ["save", "playB", "both", "csv"]) el(k).disabled = false;
  }
  for (let id of ["pitch", "form"]) el(id).oninput = controls;
  all("[data-set]").forEach(
    (b) =>
      (b.onclick = () => {
        [el("pitch").value, el("form").value] = b.dataset.set.split(",");
        controls();
      }),
  );
  function csv() {
    let lines = [
      "time_s,A_F0_Hz,A_F1_Hz,A_F2_Hz,A_F3_Hz,B_F0_Hz,B_F1_Hz,B_F2_Hz,B_F3_Hz,pitch_semitones,formant_ratio",
    ];
    A.forEach((a, k) =>
      lines.push(
        [
          (k / 100).toFixed(2),
          ...[...a.vals, ...B[k].vals].map((x) => (x ? x.toFixed(2) : "")),
          p,
          r.toFixed(2),
        ].join(","),
      ),
    );
    return lines.join("\r\n");
  }
  function save(name, data, mime) {
    let a = document.createElement("a");
    a.download = name;
    a.href = URL.createObjectURL(new Blob([data], { type: mime }));
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const nameFor = () => "neko_F" + r.toFixed(2) + "_P" + p;
  el("orig").onclick = () => save("neko_male.wav", wave(original), "audio/wav");
  el("save").onclick = () =>
    save(nameFor() + ".wav", wave(processed), "audio/wav");
  el("csv").onclick = () =>
    save(nameFor() + ".csv", csv(), "text/csv;charset=utf-8");
  window.onresize = resize;
  resize();
  spect(el("sa"), A);
  controls();
}
init().catch((error) => {
  el("status").textContent = "読込エラー";
  failure(error);
});
