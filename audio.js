// =====================================================================
//  El mismo proceso que app/engine.py, app/tone.py y app/edit.py, pero en el
//  navegador: tono de la voz, silencios, nivelado, volumen y exportación.
//  Si cambia algo allá, tiene que cambiar aquí.
// =====================================================================
import { FFT } from "./clean.js";

export const SR = 48000;
const NFFT = 4096, HALF = NFFT / 2 + 1;
const CENTERS = Array.from({ length: 64 }, (_, i) => 1000 * 2 ** ((i - 36) / 6)).filter(c => c >= 40 && c <= 22000);
const HANN = Float64Array.from({ length: NFFT }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (NFFT - 1)));
const fft4k = new FFT(NFFT), BIG = 32768, fftBig = new FFT(BIG);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function percentile(values, p) {  // como np.percentile
  const s = Float64Array.from(values).sort(), x = (s.length - 1) * p / 100, i = Math.floor(x);
  return s[i] + ((s[i + 1] ?? s[i]) - s[i]) * (x - i);
}
function interp(x, xs, ys) {  // como np.interp en un punto
  if (x <= xs[0]) return ys[0];
  let i = 1; while (i < xs.length && xs[i] < x) i++;
  return i === xs.length ? ys[i - 1] : ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
}

// ---- tono ----
function voicedSpectrum(x) {
  const hop = NFFT / 2, n = Math.floor((x.length - NFFT) / hop);
  if (n < 4) throw new Error("Audio demasiado corto");
  const rms = new Float64Array(n), out = new Float64Array(HALF), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  for (let f = 0; f < n; f++) { let s = 0; for (let i = f * hop, e = i + NFFT; i < e; i++) s += x[i] * x[i]; rms[f] = Math.sqrt(s / NFFT) + 1e-12; }
  const limit = percentile(rms, 55), use = [];
  for (let f = 0; f < n; f++) if (rms[f] >= limit) use.push(f * hop);
  for (let k = 0; k < use.length; k += 2) {  // dos tramos por transformada: uno en la parte real y otro en la imaginaria
    const a = use[k], b = use[k + 1];
    for (let i = 0; i < NFFT; i++) { re[i] = x[a + i] * HANN[i]; im[i] = b === undefined ? 0 : x[b + i] * HANN[i]; }
    fft4k.run(re, im);
    for (let i = 0; i < HALF; i++) { const j = NFFT - i & NFFT - 1; out[i] += (re[i] ** 2 + im[i] ** 2 + re[j] ** 2 + im[j] ** 2) / 2; }
  }
  return out.map(v => v / use.length);
}
export function bands(x) {
  const p = voicedSpectrum(x), step = SR / NFFT, edge = 2 ** (1 / 12);
  const out = CENTERS.map(c => {
    let s = 0, n = 0;
    for (let i = Math.ceil(c / edge / step); i < HALF && i * step < c * edge; i++) { s += p[i]; n++; }
    return 10 * Math.log10((n ? s / n : p[Math.round(c / step)]) + 1e-20);
  });
  const mid = out.filter((_, i) => CENTERS[i] >= 300 && CENTERS[i] <= 3000), ref = mid.reduce((a, b) => a + b) / mid.length;
  return out.map(v => v - ref);
}
function fir(gains) {
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), logs = CENTERS.map(Math.log), h = new Float64Array(NFFT);
  for (let i = 0; i < HALF; i++) re[i] = re[NFFT - i & NFFT - 1] = 10 ** (interp(Math.log(Math.max(i * SR / NFFT, 1)), logs, gains) / 20);
  fft4k.run(re, im);
  for (let i = 0; i < NFFT; i++) h[i] = Math.fround(re[i + NFFT / 2 & NFFT - 1] / NFFT * HANN[i]);
  return h;
}
function convolve(x, h) {  // sin retraso; dos bloques por transformada
  const Hr = new Float64Array(BIG), Hi = new Float64Array(BIG), re = new Float64Array(BIG), im = new Float64Array(BIG);
  Hr.set(h); fftBig.run(Hr, Hi);
  const block = BIG - NFFT, d = NFFT / 2, out = new Float32Array(x.length);
  for (let s = 0; s < x.length; s += 2 * block) {
    re.fill(0); im.fill(0); re.set(x.subarray(s, s + block)); im.set(x.subarray(Math.min(s + block, x.length), s + 2 * block));
    fftBig.run(re, im);
    for (let i = 0; i < BIG; i++) { const a = re[i], b = im[i]; re[i] = a * Hr[i] - b * Hi[i]; im[i] = -(a * Hi[i] + b * Hr[i]); }
    fftBig.run(re, im);
    for (let i = 0, o = s - d; i < BIG; i++, o++) {
      if (o >= 0 && o < out.length) out[o] += re[i] / BIG;
      if (o + block >= 0 && o + block < out.length) out[o + block] -= im[i] / BIG;
    }
  }
  return out;
}
function exciter(x) {
  const pass = ok => fir(CENTERS.map(c => ok(c) ? 0 : -60)), band = convolve(x, pass(c => c > 2500 && c < 7000));
  for (let i = 0; i < band.length; i++) band[i] = Math.abs(band[i]);
  const slow = convolve(band, pass(c => c < 300));
  for (let i = 0; i < band.length; i++) band[i] -= slow[i];
  const harm = convolve(band, pass(c => c > 7000));
  for (let i = 0; i < harm.length; i++) harm[i] += x[i];
  return harm;
}
function match(x, target, limit, smooth, low) {
  let g = bands(x).map((v, i) => clamp(target[i] - v, -limit, limit));
  if (smooth) { const e = g, at = i => e[clamp(i, 0, e.length - 1)]; g = e.map((_, i) => (at(i - 2) + 2 * at(i - 1) + 3 * at(i) + 2 * at(i + 1) + at(i + 2)) / 9); }
  return convolve(x, fir(g.map((v, i) => CENTERS[i] < 200 ? Math.min(v, low) : v)));
}
export function enhance(voice, profile) {
  if (!profile) return convolve(voice, fir(CENTERS.map(c => c < 60 ? -24 : 0)));
  const low = profile.low_boost_db ?? 15;
  return match(match(exciter(voice), profile.bands_db, 15, true, low), profile.bands_db, 6, false, low);
}

// ---- preparación y edición ----
const FRAME = 960, LEVEL_RATE = 20;
function framesDb(x) {
  const n = Math.max(Math.floor(x.length / FRAME), 1), out = new Float64Array(n);
  for (let f = 0; f < n; f++) { let s = 0; for (let i = f * FRAME, e = Math.min(i + FRAME, x.length); i < e; i++) s += x[i] * x[i]; out[f] = 10 * Math.log10(s / FRAME + 1e-12); }
  return out;
}
function runs(n, on) { const out = []; let a = -1; for (let i = 0; i <= n; i++) { const v = i < n && on(i); if (v && a < 0) a = i; else if (!v && a >= 0) { out.push([a, i]); a = -1; } } return out; }

export function findSilences(voice, noise) {
  const v = framesDb(voice), n = framesDb(noise), top = percentile(v, 95), mid = percentile(n, 50);
  if (top < -80) return [];
  const r = x => Math.round(x * FRAME / SR * 1000) / 1000;
  return runs(v.length, i => v[i] < top - 35 && (n[i] < mid + 12 || n[i] < top - 35))
    .map(([a, b]) => [a + 6, b - 6]).filter(([a, b]) => (b - a) * FRAME >= .5 * SR).map(([a, b]) => [r(a), r(b), false]);
}
export function levelCurve(voice) {
  const db = framesDb(voice), points = Math.ceil(voice.length / SR * LEVEL_RATE) + 1, top = percentile(db, 95), out = new Float32Array(points);
  if (top < -80) return out;
  const active = Array.from(db, v => v > top - 32), where = [], value = [], voicedValues = [];
  for (const [a, b] of runs(db.length, i => !active[i])) if (b - a < 13) active.fill(true, a, b);
  for (const [a, b] of runs(db.length, i => active[i])) {
    if (b - a < 8) continue;
    const p = Array.from(db.subarray(a, b), v => 10 ** (v / 10)), max = p.reduce((x, y) => Math.max(x, y)), c = [0], k = [0];
    p.forEach((v, i) => { const on = v > max / 1000; c.push(c[i] + (on ? v : 0)); k.push(k[i] + on); });
    p.forEach((v, i) => {
      const lo = Math.max(i - 75, 0), hi = Math.min(i + 76, b - a), loud = 10 * Math.log10((c[hi] - c[lo]) / Math.max(k[hi] - k[lo], 1) + 1e-12);
      where.push(i + a); value.push(loud); if (v > max / 1000) voicedValues.push(loud);
    });
  }
  if (!where.length) return out;
  const target = percentile(voicedValues, 50), xs = [], ys = [];
  value.forEach((v, i) => { if (v > target - 24) { xs.push((where[i] + .5) * FRAME / SR); ys.push(clamp(.9 * (target - v), -12, 12)); } });
  const curve = new Float64Array(points);
  for (let i = 0, j = 1; i < points; i++) {
    const t = i / LEVEL_RATE; while (j < xs.length && xs[j] < t) j++;
    curve[i] = t <= xs[0] ? ys[0] : j >= xs.length ? ys[ys.length - 1] : ys[j - 1] + (ys[j] - ys[j - 1]) * (t - xs[j - 1]) / (xs[j] - xs[j - 1]);
  }
  for (let i = 0; i < points; i++) out[i] = .25 * curve[Math.max(i - 1, 0)] + .5 * curve[i] + .25 * curve[Math.min(i + 1, points - 1)];
  return out;
}
function cleanCuts(cuts, duration) {
  const out = [];
  for (const [a, b] of cuts.map(([a, b]) => [Math.max(0, a), Math.min(duration, b)]).sort((x, y) => x[0] - y[0])) {
    if (b - a < .02) continue;
    const last = out[out.length - 1];
    if (last && a <= last[1] + .02) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}
function applyCuts(x, cuts) {
  if (!cuts.length) return x;
  const keep = []; let pos = 0;
  for (const [a, b] of cuts) { if (a > pos) keep.push([pos, a]); pos = b; }
  if (pos < x.length / SR) keep.push([pos, x.length / SR]);
  const spans = keep.map(([a, b]) => [Math.round(a * SR), Math.min(Math.round(b * SR), x.length)]), out = new Float32Array(spans.reduce((n, [a, b]) => n + b - a, 0));
  let o = 0;
  for (const [a, b] of spans) {
    out.set(x.subarray(a, b), o);
    const n = b - a, k = Math.min(240, n >> 1);  // 5 ms de entrada y salida en cada unión
    for (let i = 0; i < k; i++) { const g = k > 1 ? i / (k - 1) : 0; if (a > 0) out[o + i] *= g; if (b < x.length) out[o + n - 1 - i] *= g; }
    o += n;
  }
  return out;
}

// ---- volumen ----
function biquad(x, [b0, b1, b2, a0, a1, a2], out = x) {
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let p = 0, q = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + p; p = b1 * v - a1 * y + q; q = b2 * v - a2 * y; out[i] = y; }
  return out;
}
export function lufs(x) {  // ITU-R BS.1770: null si no hay nada que medir
  const y = biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285, 1, -1.69065929318241, .73248077421585], new Float64Array(x.length));
  biquad(y, [1, -2, 1, 1, -1.99004745483398, .99007225036621]);
  const step = SR / 10, sums = new Float64Array(Math.floor(x.length / step)), blocks = [];
  for (let k = 0; k < sums.length; k++) for (let i = k * step, e = i + step; i < e; i++) sums[k] += y[i] * y[i];
  for (let k = 0; k + 3 < sums.length; k++) blocks.push((sums[k] + sums[k + 1] + sums[k + 2] + sums[k + 3]) / (4 * step));
  const db = p => -.691 + 10 * Math.log10(p), mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const loud = blocks.filter(p => db(p) > -70); if (!loud.length) return null;
  const gate = db(mean(loud)) - 10; return db(mean(loud.filter(p => db(p) > gate)));
}
function eqCoefs({ type, f, g = 0, q = 1 }) {  // RBJ: las mismas fórmulas que la vista previa y que ffmpeg
  if (!(f >= 20 && f <= 20000)) return null;
  g = clamp(g, -24, 24); q = clamp(q, .1, 30);
  const w = 2 * Math.PI * f / SR, c = Math.cos(w), s = Math.sin(w), A = 10 ** (g / 40), al = s / (2 * q);
  if (type === "highpass") return [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + al, -2 * c, 1 - al];
  if (type === "lowpass") return [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al];
  if (type === "notch") return [1, -2 * c, 1, 1 + al, -2 * c, 1 - al];
  if (Math.abs(g) < .05) return null;
  if (type === "peaking") return [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
  const r = Math.sqrt(A) * s * Math.SQRT2, m = A - 1, p = A + 1, k = type === "lowshelf" ? 1 : type === "highshelf" ? -1 : 0;
  return k ? [A * (p - k * m * c + r), k * 2 * A * (m - k * p * c), A * (p - k * m * c - r), p + k * m * c + r, -k * 2 * (m + k * p * c), p + k * m * c - r] : null;
}
function compress(x) {  // acompressor de ffmpeg: umbral -20 dB, 1.5:1, 20 ms / 200 ms
  const T = Math.log(.1), knee = Math.log(2.82843) / 2, k0 = T - knee, k1 = T + knee, end = knee / 1.5 + T, w = k1 - k0;
  const at = 1 / (20 * SR / 4000), re = 1 / (200 * SR / 4000), from = Math.exp(2 * k0); let env = 0;
  for (let i = 0; i < x.length; i++) {
    const p = x[i] * x[i]; env += (p - env) * (p > env ? at : re);
    if (env <= from) continue;
    const s = Math.log(env) / 2; let g = (s - T) / 1.5 + T;
    if (s < k1) { const t = (s - k0) / w, m0 = w, m1 = w / 1.5; g = ((2 * k0 + m0 - 2 * end + m1) * t + (-3 * k0 - 2 * m0 + 3 * end - m1)) * t * t + m0 * t + k0; }
    x[i] *= Math.exp(g - s);
  }
}
// Limitador con anticipación (5 ms) sobre el pico real, medido con sobremuestreo x4
const PHASES = [1, 2, 3].map(p => Float64Array.from({ length: 16 }, (_, i) => {
  const d = i - 7 - p / 4; return Math.sin(Math.PI * d) / (Math.PI * d) * (.5 + .5 * Math.cos(Math.PI * d / 8.5));
}));
function limit(x, ceiling) {
  const n = x.length, W = 240, need = new Float32Array(n + 1).fill(1); let any = false;
  for (let i = 0; i < n; i++) {
    let p = Math.abs(x[i]);
    if (p > ceiling * .6 && i >= 7 && i + 9 < n) for (const h of PHASES) { let s = 0; for (let k = 0; k < 16; k++) s += x[i - 7 + k] * h[k]; if (s < 0) s = -s; if (s > p) p = s; }
    if (p > ceiling) { need[i] = Math.min(need[i], ceiling / p); need[i + 1] = ceiling / p; any = true; }
  }
  if (!any) return;
  // mínimo en ±W y promedio en ±W/2: la ganancia ya bajó cuando llega el pico y nunca hace un escalón
  const low = new Float32Array(n), q = new Int32Array(n + 1); let h = 0, t = 0;
  for (let i = 0, j = 0; i < n; i++) {
    for (; j < n && j <= i + W; j++) { while (t > h && need[q[t - 1]] >= need[j]) t--; q[t++] = j; }
    while (q[h] < i - W) h++;
    low[i] = need[q[h]];
  }
  let sum = 0; const at = i => low[clamp(i, 0, n - 1)]; for (let i = -W; i <= W; i++) sum += at(i);
  for (let i = 0; i < n; i++) { x[i] *= Math.min(1, sum / (2 * W + 1)); sum += at(i + W + 1) - at(i - W); }
}

// ---- análisis y exportación ----
export async function analyze(x, cleaner, profile, report) {
  liftQuiet(x);
  await report("Limpiando la voz con IA", .05);
  const voice = await cleaner.clean(x, p => report("Limpiando la voz con IA", .05 + .75 * p));
  await report("Mejorando el tono", .82);
  const enh = enhance(voice, profile), noise = x;  // la misma memoria: el original ya no hace falta
  const orig = lufs(x) ?? -70;
  for (let i = 0; i < noise.length; i++) noise[i] -= voice[i];
  await report("Midiendo volumen", .93);
  const mix = mixStems({ voice, enh, noise }, { noise: .9, enhance: 1 });
  return { stems: { voice, enh, noise }, level: levelCurve(voice),
    meta: { mix_lufs: lufs(mix) ?? -70, orig_lufs: orig, duration: x.length / SR, rebuilt: false, mix: {}, silences: findSilences(voice, noise), level_rate: LEVEL_RATE, fps: null } };
}
function activeRms(x) {  // nivel de los tramos con voz, sin contar las pausas
  const n = Math.min(SR / 10, x.length), p = [];
  for (let s = 0; s + n <= x.length && n; s += n) { let e = 0; for (let i = s; i < s + n; i++) e += x[i] * x[i]; p.push(e / n); }
  const top = p.reduce((a, b) => Math.max(a, b), 0) / 100, on = p.filter(v => v >= top);
  return on.length ? Math.sqrt(on.reduce((a, b) => a + b) / on.length) : 0;
}
export function liftQuiet(x) {  // sube las grabaciones muy bajas: si no, la limpieza toma la voz por ruido
  let peak = 0; for (const v of x) { const a = Math.abs(v); if (a > peak) peak = a; }
  const level = activeRms(x);
  if (peak < 1e-4 || level > 10 ** (-35 / 20)) return;
  const g = Math.min(10 ** (-24 / 20) / level, .95 / peak);
  for (let i = 0; i < x.length; i++) x[i] *= g;
}
export function mixStems({ voice, enh, noise }, mix, level) {
  const a = clamp(mix.enhance ?? 1, 0, 1), p = clamp(mix.noise ?? 1, 0, 1), g = p >= 1 ? 0 : 10 ** (-p * 45 / 20), out = new Float32Array(voice.length);
  const lin = level && Float64Array.from(level, d => 10 ** (d / 20)), per = SR / LEVEL_RATE;
  for (let i = 0; i < out.length; i++) {
    let v = (1 - a) * voice[i] + a * enh[i];
    if (lin) { const t = i / per, k = Math.min(Math.floor(t), lin.length - 2); v *= lin[k] + (lin[k + 1] - lin[k]) * (t - k); }
    out[i] = v + g * noise[i];
  }
  return out;
}
export function render(stems, level, req) {  // -> { audio, silent }
  let x = mixStems(stems, req.mix, req.level && level);
  x = applyCuts(x, cleanCuts(req.cuts, x.length / SR));
  if (x.length < SR / 10) throw new Error("El recorte no deja audio");
  for (const b of req.bands.slice(0, 16)) { const c = eqCoefs(b); if (c) biquad(x, c); }
  if ((req.mix.enhance ?? 1) > 0) compress(x);
  const now = lufs(x), ceiling = 10 ** (-2 / 20);
  if (now === null) { let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); limit(x, ceiling); return { audio: x, silent: peak < .01 }; }
  const g = 10 ** ((clamp(req.loudness, -30, -10) - now) / 20);
  for (let i = 0; i < x.length; i++) x[i] *= g;
  limit(x, ceiling);
  return { audio: x, silent: false };
}
export function wav(x, channels, float) {  // 24 bits para guardar; 32 con coma para las capas
  const size = float ? 4 : 3, g = channels > 1 ? Math.SQRT1_2 : 1, bytes = x.length * channels * size, head = new DataView(new ArrayBuffer(44));
  const str = (o, s) => [...s].forEach((c, i) => head.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); head.setUint32(4, 36 + bytes, true); str(8, "WAVEfmt "); head.setUint32(16, 16, true); head.setUint16(20, float ? 3 : 1, true);
  head.setUint16(22, channels, true); head.setUint32(24, SR, true); head.setUint32(28, SR * channels * size, true);
  head.setUint16(32, channels * size, true); head.setUint16(34, size * 8, true); str(36, "data"); head.setUint32(40, bytes, true);
  if (float) return new Blob([head.buffer, x], { type: "audio/wav" });
  const out = new Uint8Array(bytes);
  for (let i = 0, o = 0; i < x.length; i++) {
    const v = Math.round(clamp(x[i] * g, -1, 1) * 8388607);
    for (let c = 0; c < channels; c++) { out[o++] = v; out[o++] = v >> 8; out[o++] = v >> 16; }
  }
  return new Blob([head.buffer, out], { type: "audio/wav" });
}
