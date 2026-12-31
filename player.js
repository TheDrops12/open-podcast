// =====================================================================
//  Mezclador en vivo: reproduce las capas sincronizadas (Web Audio)
//  y las mezcla con las perillas sin volver a procesar nada.
//  La fórmula de mezcla es la misma que usa el servidor al exportar
//  (app/engine.py → mix_stems / remove_gain).
// =====================================================================
const STEMS = ["voice", "enh", "rec", "noise", "music"];  // rec (voz reconstruida) es opcional

const Engine = {
  ctx: null, buf: {}, power: {}, gains: {}, bus: null, post: null, comp: null, master: null,
  sources: [], playing: false, offset: 0, startedAt: 0, duration: 0,
  mode: "mix", mix: { rebuild: 1, noise: 0.9, music: 1, enhance: 1 }, defaultMix: { rebuild: 1, noise: 0.9, music: 1, enhance: 1 },
  baseMix: { rebuild: 1, noise: 0.9, music: 1, enhance: 1 },  // la de fábrica; defaultMix es la sugerida para este audio
  stems: [], meta: null, jobId: null, loudness: -16, rangeDb: 45, listeners: [],
  cuts: [], levelOn: false, curve: null,  // tramos que se saltan y nivelado entre voces (static/editor.js)

  init() {
    if (this.ctx) return;
    const c = this.ctx = new AudioContext({ sampleRate: 48000 });
    this.bus = c.createGain();
    // compresión suave (como al exportar) + limitador para que la vista previa no sature
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -20; this.comp.knee.value = 6; this.comp.ratio.value = 1.5;
    this.comp.attack.value = 0.02; this.comp.release.value = 0.2;
    this.master = c.createGain();
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
    this.post = this.comp;
    this.comp.connect(this.master); this.master.connect(lim); lim.connect(c.destination);
    for (const s of STEMS) this.gains[s] = c.createGain();
    // medidores por canal (los analizadores dejan pasar el audio tal cual)
    const mk = () => { const a = c.createAnalyser(); a.fftSize = 1024; a.connect(this.bus); return a; };
    this.meters = { rebuild: mk(), voice: mk(), noise: mk(), music: mk() };
    this.levels = [c.createGain(), c.createGain()];  // nivelado: solo a la voz, no al fondo
    this.gains.voice.connect(this.levels[0]); this.gains.enh.connect(this.levels[0]); this.levels[0].connect(this.meters.voice);
    this.gains.rec.connect(this.levels[1]); this.levels[1].connect(this.meters.rebuild);
    this.gains.noise.connect(this.meters.noise); this.gains.music.connect(this.meters.music);
    this._td = new Float32Array(1024);
    this.bus.connect(this.post);
  },

  async load(jobId, meta, onProgress) {
    this.init(); this.stop(); this.meta = meta; this.buf = {}; this.jobId = null; this.cuts = []; this.levelOn = false;
    this.defaultMix = { ...this.baseMix, ...(meta.mix || {}) };
    const curve = await fetch(`/api/jobs/${jobId}/level`);  // falta en audios de versiones anteriores
    this.curve = curve.ok ? new Float32Array(await curve.arrayBuffer()).map(db => Math.pow(10, db / 20)) : null;
    this.stems = STEMS.filter(s => s === "rec" ? meta.rebuilt : s !== "music" || !meta.no_music); this.power = { rec: 0, music: 0 };
    let done = 0;
    const loadStem = async s => {
      this.buf[s] = window.Local ? await Local.layer(this.ctx, jobId, s)  // versión web (web/local.js)
        : await this.ctx.decodeAudioData(await (await fetch(`/api/jobs/${jobId}/stem/${s}`)).arrayBuffer());
      const d = this.buf[s].getChannelData(0); let acc = 0;
      for (let i = 0; i < d.length; i += 4) acc += d[i] * d[i];
      this.power[s] = acc / (d.length / 4) + 1e-12;
      onProgress && onProgress(++done / this.stems.length);
    };
    if (window.Local) for (const s of this.stems) await loadStem(s);  // de a una: en un teléfono la memoria es poca
    else await Promise.all(this.stems.map(loadStem));
    this.duration = this.buf.voice.duration; this.offset = 0; this.jobId = jobId;
    this.apply();
    this.emit();
  },

  removeGain(p) { return p >= 1 ? 0 : Math.pow(10, -p * this.rangeDb / 20); },

  // ganancias de cada capa según el modo y las perillas
  stemGains(mix = this.mix) {
    const a = mix.enhance, r = this.meta?.rebuilt ? mix.rebuild : 0;
    return { voice: (1 - r) * (1 - a), enh: (1 - r) * a, rec: r, noise: this.removeGain(mix.noise), music: this.removeGain(mix.music) };
  },
  gainsNow() { return this.mode === "original" ? { voice: 1, enh: 0, rec: 0, noise: 1, music: 1 } : this.stemGains(); },
  // potencia aproximada de una mezcla (para mantener el volumen al mover perillas)
  mixPower(g) {
    const v = g.voice * Math.sqrt(this.power.voice) + g.enh * Math.sqrt(this.power.enh);
    return v * v + g.rec * g.rec * this.power.rec + g.noise * g.noise * this.power.noise + g.music * g.music * this.power.music;
  },
  apply() {
    if (!this.ctx || !this.buf.voice) return;
    const g = this.gainsNow(), t = this.ctx.currentTime;
    for (const s of STEMS) this.gains[s].gain.setTargetAtTime(g[s], t, 0.015);
    // volumen: referencia medida en el servidor + corrección por el cambio de mezcla
    let ref;
    if (this.mode === "original") ref = this.meta.orig_lufs;
    else ref = this.meta.mix_lufs + (10 * Math.log10(this.mixPower(g) / this.mixPower(this.stemGains(this.defaultMix))) || 0);  // 0/0 si todo es silencio
    const gainDb = clampN(this.loudness - ref, -30, 30);
    this.master.gain.setTargetAtTime(Math.pow(10, gainDb / 20), t, 0.03);
    this.comp.ratio.setTargetAtTime(this.mode === "original" || (this.mix.enhance <= 0 && !g.rec) ? 1 : 1.5, t, 0.03);
    this.peaksDirty = true;
    this.emit();
  },
  setMix(k, v) { this.mix[k] = v; this.apply(); },
  setLevel(on) { this.levelOn = on && !!this.curve; this.scheduleLevel(); this.apply(); },
  levelNow() { return this.levelOn && this.mode !== "original"; },
  // programa la curva de nivelado desde donde está la reproducción
  scheduleLevel() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, on = this.levelNow() && this.playing, rate = this.meta?.level_rate || 20;
    for (const { gain } of this.levels) {
      gain.cancelScheduledValues(0); gain.setValueAtTime(1, now);
      if (!on) continue;
      const when = Math.max(now, this.startedAt + this.offset) + 0.005, from = (when - this.startedAt) * rate;
      const n = Math.floor(this.curve.length - 1 - from);
      if (n < 2) continue;
      const part = Float32Array.from({ length: n }, (_, i) => {
        const x = from + i, k = Math.floor(x); return this.curve[k] + (this.curve[k + 1] - this.curve[k]) * (x - k);
      });
      gain.setValueCurveAtTime(part, when, (n - 1) / rate);
    }
  },
  setMode(m) { this.mode = m; this.scheduleLevel(); this.apply(); if (typeof rebuildGraph === "function") rebuildGraph(); },
  setLoudness(v) { this.loudness = v; this.apply(); },

  play() {
    if (!this.buf.voice || this.playing) return;
    this.ctx.resume();
    if (this.offset >= this.duration - 0.05) this.offset = 0;
    const when = this.ctx.currentTime + 0.03;
    this.sources = this.stems.map(s => {
      const src = this.ctx.createBufferSource(); src.buffer = this.buf[s]; src.connect(this.gains[s]);
      src.start(when, this.offset); return src;
    });
    this.sources[0].onended = () => { if (this.playing && this.currentTime() >= this.duration - 0.1) { this.stop(); this.offset = 0; this.emit(); } };
    this.startedAt = when - this.offset; this.playing = true; this.scheduleLevel(); this.emit();
    clearInterval(this.skipper); this.skipper = setInterval(() => this.skip(), 20);
  },
  // salta los tramos que se van a quitar
  skip() {
    const now = this.currentTime(), cut = this.playing && this.cuts.find(([a, b]) => now >= a - 0.01 && now < b - 0.03);
    if (!cut) return;
    if (cut[1] < this.duration - 0.05) return this.seek(cut[1]);
    this.stop(); this.offset = this.cuts[0][0] <= 0 ? this.cuts[0][1] : 0; this.emit();  // llegó al final del recorte
  },
  stop() {
    clearInterval(this.skipper);
    this.sources.forEach(s => { try { s.onended = null; s.stop(); } catch (e) {} });
    this.sources = []; this.playing = false;
  },
  pause() { if (!this.playing) return; this.offset = this.currentTime(); this.stop(); this.emit(); },
  toggle() { this.playing ? this.pause() : this.play(); },
  seek(t) { const was = this.playing; this.stop(); this.offset = clampN(t, 0, this.duration); if (was) this.play(); this.emit(); },
  currentTime() { return this.playing ? clampN(this.ctx.currentTime - this.startedAt, 0, this.duration) : this.offset; },

  // forma de onda de la mezcla actual (se recalcula al mover una perilla)
  peaks(n) {
    if (!this.peaksDirty && this._peaks && this._peaks.length === n) return this._peaks;
    const g = this.gainsNow(), ch = {}; for (const s of this.stems) if (g[s]) ch[s] = this.buf[s].getChannelData(0);
    const len = this.buf.voice.length, step = Math.floor(len / n), out = new Float32Array(n);
    const keys = Object.keys(ch), lv = this.levelNow() ? this.curve : null, per = 48000 / (this.meta.level_rate || 20);
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = i * step, e = (i + 1) * step; j < e; j += 24) {
        let v = 0, u = lv ? lv[Math.floor(j / per)] : 1;
        for (const k of keys) v += g[k] * ch[k][j] * (k === "noise" || k === "music" ? 1 : u);
        if (v < 0) v = -v; if (v > m) m = v;
      }
      out[i] = m;
    }
    const mx = Math.max(...out, 1e-6), norm = Math.pow(10, (this.loudness - (this.mode === "original" ? this.meta.orig_lufs : this.meta.mix_lufs)) / 20);
    for (let i = 0; i < n; i++) out[i] = Math.min(1, out[i] * norm * 1.4);
    this._peaks = out; this.peaksDirty = false; return out;
  },

  // nivel (dBFS aproximado tras el volumen final) de un canal, para los medidores
  level(k) {
    if (!this.meters || !this.playing) return -100;
    this.meters[k].getFloatTimeDomainData(this._td);
    let acc = 0; for (let i = 0; i < this._td.length; i++) acc += this._td[i] * this._td[i];
    return 10 * Math.log10(acc / this._td.length + 1e-12) + 20 * Math.log10(this.master.gain.value + 1e-9);
  },

  on(fn) { this.listeners.push(fn); },
  emit() { this.listeners.forEach(f => f()); },
};
function clampN(v, a, b) { return Math.max(a, Math.min(b, v)); }

// =====================================================================
//  Perilla giratoria: arrastra arriba/abajo, rueda, doble clic = valor inicial,
//  flechas del teclado. Mayús = ajuste fino. Debajo, un medidor de nivel en vivo.
// =====================================================================
const KNOBS = [];
function makeKnob(el, { key, label, desc, value, def, onChange }) {
  const N = 31, R0 = 56, R1 = 63, C = 66, gid = "kg-" + key;
  const pt = (deg, r) => [C + r * Math.sin(deg * Math.PI / 180), C - r * Math.cos(deg * Math.PI / 180)];
  const ticks = Array.from({ length: N }, (_, i) => {
    const d = -135 + 270 * i / (N - 1), [x1, y1] = pt(d, R0), [x2, y2] = pt(d, R1);
    return `<line class="tick" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }).join("");
  const grips = Array.from({ length: 24 }, (_, i) => {
    const d = i * 15, [x1, y1] = pt(d, 40), [x2, y2] = pt(d, 44);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }).join("");
  el.innerHTML = `
    <div class="klabel" data-i18n>${label}</div>
    <div class="knob" tabindex="0" role="slider" aria-label="${label}" data-i18n-attr="aria-label" aria-valuemin="0" aria-valuemax="100">
      <svg viewBox="0 0 132 132" aria-hidden="true">
        <defs>
          <radialGradient id="${gid}" cx="38%" cy="30%" r="75%">
            <stop offset="0" stop-color="#4a4a47"/><stop offset=".55" stop-color="#1b1b1a"/><stop offset="1" stop-color="#080808"/>
          </radialGradient>
        </defs>
        ${ticks}
        <ellipse cx="66" cy="74" rx="44" ry="42" fill="#0000002e"/>
        <g class="body">
          <circle cx="66" cy="66" r="46" fill="url(#${gid})"/>
          <circle cx="66" cy="66" r="45.5" fill="none" stroke="#ffffff1c"/>
          <g class="rot"><g stroke="#ffffff14" stroke-width="2">${grips}</g>
            <line class="ind" x1="66" y1="48" x2="66" y2="28"/></g>
          <circle cx="66" cy="66" r="30" fill="#151514" stroke="#ffffff0f"/>
        </g>
      </svg>
    </div>
    <div class="kval"><span></span><small>%</small></div>
    <div class="meter" aria-hidden="true">${"<i></i>".repeat(16)}</div>
    <div class="kdesc" data-i18n>${desc}</div>`;
  const knob = el.querySelector(".knob"), rot = el.querySelector(".rot"), val = el.querySelector(".kval span");
  const tickEls = [...el.querySelectorAll(".tick")], segs = [...el.querySelectorAll(".meter i")];
  let v = value, shown = value, anim = null;
  function render(x) {
    rot.setAttribute("transform", `rotate(${(-135 + 270 * x).toFixed(2)} 66 66)`);
    const lit = Math.round(x * (N - 1));
    tickEls.forEach((t, i) => t.classList.toggle("lit", i <= lit && x > 0.001));
    val.textContent = Math.round(x * 100);
    knob.setAttribute("aria-valuenow", Math.round(x * 100));
  }
  function show(target, animate) {
    cancelAnimationFrame(anim);
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) { shown = target; render(shown); return; }
    const from = shown, t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / 380), e = 1 - Math.pow(1 - k, 3);
      shown = from + (target - from) * e; render(shown);
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  function set(nv, animate) {
    nv = Math.max(0, Math.min(1, Math.round(nv * 1000) / 1000));
    if (nv === v) return;
    v = nv; show(v, animate); onChange(v);
  }
  let drag = null, idle = null;
  const active = on => { el.classList.toggle("active", on); clearTimeout(idle); if (on) idle = setTimeout(() => !drag && el.classList.remove("active"), 700); };
  knob.addEventListener("pointerdown", e => { drag = { y: e.clientY, v }; knob.setPointerCapture(e.pointerId); knob.focus(); active(true); });
  knob.addEventListener("pointermove", e => { if (drag) set(drag.v + (drag.y - e.clientY) / (e.shiftKey ? 800 : 170)); });
  const end = () => { drag = null; active(false); };
  knob.addEventListener("pointerup", end); knob.addEventListener("pointercancel", end);
  knob.addEventListener("wheel", e => { e.preventDefault(); active(true); set(v - Math.sign(e.deltaY) * (e.shiftKey ? 0.01 : 0.05), true); }, { passive: false });
  knob.addEventListener("dblclick", () => { active(true); set(def, true); });
  knob.addEventListener("keydown", e => {
    const st = e.shiftKey ? 0.01 : 0.05;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); active(true); set(v + st, true); }
    if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); active(true); set(v - st, true); }
    if (e.key === "Home") { e.preventDefault(); set(0, true); } if (e.key === "End") { e.preventDefault(); set(1, true); }
  });
  render(v);
  const k = { key, segs, lvl: -100, set: x => { v = x; show(x, true); }, setDefault: x => { def = x; } };
  KNOBS.push(k);
  return k;
}

// medidores: de -60 dB (apagado) a 0 dB; los últimos segmentos se encienden en naranja
(function meterLoop() {
  requestAnimationFrame(meterLoop);
  for (const k of KNOBS) {
    const db = Engine.level(k.key);
    k.lvl = db > k.lvl ? db : k.lvl - 1.2;          // sube rápido, cae despacio
    const n = Math.round(Math.max(0, Math.min(1, (k.lvl + 60) / 60)) * k.segs.length);
    k.segs.forEach((s, i) => { s.classList.toggle("on", i < n); s.classList.toggle("hot", i >= 12); });
  }
})();
