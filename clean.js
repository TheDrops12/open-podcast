// =====================================================================
//  Limpieza de voz (DeepFilterNet3) dentro del navegador, sin librerías.
//  Trabaja cuadro a cuadro (10 ms) con memoria fija, así que el largo del
//  audio no importa. Los pesos los prepara packaging/export_web_model.py.
//  Modelo: https://github.com/Rikorose/DeepFilterNet (MIT / Apache-2.0)
// =====================================================================
const N = 960, HOP = 480, BINS = 481, ERB = 32, DFB = 96, CH = 64, HID = 256, LOOK = 2;

// Lo pesado es siempre "matriz por vector": un único núcleo en WebAssembly SIMD.
//   mv(w, b, x, y, columnas, paneles):  y = b + W·x   (posiciones en bytes; paneles de 16 filas)
function kernel() {
  const load = (p, o) => [0x20, p, 0xfd, 0, 2, o], lt = [0x20, 7, 0x49], A = [8, 9, 10, 11];
  const add = (l, n) => [0x20, l, 0x41, ...(n > 63 ? [n | 0x80, 0] : [n]), 0x6a, 0x21, l];
  const body = [
    2, 2, 0x7f, 5, 0x7b,                                              // locales: 2 enteros y 5 vectores
    3, 0x40,                                                          // por panel
    ...A.flatMap((a, i) => [...load(1, i * 16), 0x21, a]),
    0x20, 2, 0x21, 6, 0x20, 2, 0x20, 4, 0x41, 2, 0x74, 0x6a, 0x21, 7,
    3, 0x40,                                                          // por columna
    0x20, 6, 0xfd, 9, 2, 0, 0x21, 12,
    ...A.flatMap((a, i) => [0x20, a, 0x20, 12, ...load(0, i * 16), 0xfd, 0xe6, 1, 0xfd, 0xe4, 1, 0x21, a]),
    ...add(0, 64), ...add(6, 4), 0x20, 6, ...lt, 0x0d, 0, 0x0b,
    ...A.flatMap((a, i) => [0x20, 3, 0x20, a, 0xfd, 11, 2, i * 16]),
    ...add(1, 64), ...add(3, 64), 0x20, 5, 0x41, 1, 0x6b, 0x22, 5, 0x0d, 0, 0x0b,
    0x0b];
  const leb = n => n < 128 ? [n] : [n & 127 | 128, ...leb(n >> 7)], sec = (id, b) => [id, ...leb(b.length), ...b];
  const str = s => [s.length, ...[...s].map(c => c.charCodeAt(0))];
  return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...sec(1, [1, 0x60, 6, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0]),
    ...sec(2, [1, ...str("e"), ...str("m"), 2, 0, 1]),
    ...sec(3, [1, 0]), ...sec(7, [1, ...str("mv"), 0, 0]),
    ...sec(10, [1, ...leb(body.length), ...body])]);
}

function half(h) {  // float16 -> número
  const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, f = h & 1023;
  return s * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -24 * f);
}

// Transformada compleja de cualquier tamaño 2^a·3^b·5^c (Stockham); re/im se transforman en su lugar
export class FFT {
  constructor(n) {
    this.n = n; this.stages = [];
    let m = n;
    for (const p of [4, 2, 3, 5]) while (m % p === 0) { this.stages.push(p); m /= p; }
    if (m > 1) throw new Error("Tamaño no admitido");
    this.c = new Float64Array(n); this.s = new Float64Array(n);
    for (let i = 0; i < n; i++) { this.c[i] = Math.cos(2 * Math.PI * i / n); this.s[i] = -Math.sin(2 * Math.PI * i / n); }
    this.tr = new Float64Array(n); this.ti = new Float64Array(n);
  }
  run(re, im) {
    const { n, c, s } = this; let ar = re, ai = im, br = this.tr, bi = this.ti, len = n, st = 1;
    for (const p of this.stages) {
      const m = len / p, q = n / p;
      for (let k = 0; k < m; k++) {
        const tw = k * st;
        for (let j = 0; j < st; j++) {
          const o = j + st * k * p;
          if (p === 4) {
            const i0 = j + st * k, i1 = i0 + st * m, i2 = i1 + st * m, i3 = i2 + st * m;
            const a = ar[i0] + ar[i2], b = ai[i0] + ai[i2], d = ar[i0] - ar[i2], e = ai[i0] - ai[i2];
            const f = ar[i1] + ar[i3], g = ai[i1] + ai[i3], h = ar[i1] - ar[i3], l = ai[i1] - ai[i3];
            br[o] = a + f; bi[o] = b + g;
            let x = d + l, y = e - h, w = c[tw], z = s[tw]; br[o + st] = x * w - y * z; bi[o + st] = x * z + y * w;
            x = a - f; y = b - g; w = c[2 * tw]; z = s[2 * tw]; br[o + 2 * st] = x * w - y * z; bi[o + 2 * st] = x * z + y * w;
            x = d - l; y = e + h; w = c[3 * tw]; z = s[3 * tw]; br[o + 3 * st] = x * w - y * z; bi[o + 3 * st] = x * z + y * w;
          } else for (let r = 0; r < p; r++) {
            let x = 0, y = 0;
            for (let t = 0; t < p; t++) {
              const i = j + st * (k + m * t), v = r * t % p * q; x += ar[i] * c[v] - ai[i] * s[v]; y += ar[i] * s[v] + ai[i] * c[v];
            }
            const w = c[tw * r], z = s[tw * r]; br[o + st * r] = x * w - y * z; bi[o + st * r] = x * z + y * w;
          }
        }
      }
      [ar, br] = [br, ar]; [ai, bi] = [bi, ai]; len = m; st *= p;
    }
    if (ar !== re) { re.set(ar); im.set(ai); }
  }
}

const relu = (a, o, n) => { for (let i = o; i < o + n; i++) if (a[i] < 0) a[i] = 0; };

export class Cleaner {
  static async create(bytes) {
    const c = new Cleaner(), head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, new Uint32Array(bytes, 0, 1)[0])));
    const data = new Uint16Array(bytes, 4 + new Uint32Array(bytes, 0, 1)[0]);
    const mem = new WebAssembly.Memory({ initial: Math.ceil((data.length + 200000) * 4 / 65536) });
    const { instance } = await WebAssembly.instantiate(kernel(), { e: { m: mem } });
    c.mv = instance.exports.mv; c.m = new Float32Array(mem.buffer); c.top = 0; c.w = {};
    for (const [k, [pos, size]] of Object.entries(head)) {
      const o = c.w[k] = c.room(size);
      for (let i = 0; i < size; i++) c.m[o + i] = half(data[pos + i]);
    }
    c.widths = Array.from(c.m.subarray(c.w.erbWidths, c.w.erbWidths + ERB));
    c.zero = c.room(1024);
    // memoria de trabajo; las que terminan en "s" guardan cuadros anteriores
    for (const [k, size] of Object.entries({ x9: 32, x18: 32, e0: 32 * CH, e1: 16 * CH, e2: 8 * CH, e3: 8 * CH, c1: 48 * CH,
      dw: 96 * CH, c0s: 5 * DFB * CH, a: 1024, b: 1024, emb: 512, q: 512, d: 512, r: 1024, out: 1024, u: 32 * CH, v: 32 * CH, y: 16,
      encGru0: HID, erbGru0: HID, erbGru1: HID, dfGru0: HID, dfGru1: HID })) c[k] = c.room(size);
    c.state0 = c.encGru0;
    c.fft = new FFT(N); c.win = new Float64Array(N);
    for (let i = 0; i < N; i++) c.win[i] = Math.sin(Math.PI / 2 * Math.sin(Math.PI * (i + .5) / N) ** 2);
    c.reset();
    return c;
  }

  room(n) { const o = this.top; this.top += n + 15 & ~15; return o; }

  reset() {
    const z = n => new Float32Array(n);
    this.m.fill(0, this.state0, this.top); this.m.fill(0, this.c0s, this.c0s + 5 * DFB * CH);
    this.inp = new Float64Array(HOP); this.ola = new Float64Array(HOP);
    this.erbMean = Float64Array.from({ length: ERB }, (_, i) => -60 - 30 * i / (ERB - 1));
    this.unit = Float64Array.from({ length: DFB }, (_, i) => 1e-3 - 9e-4 * i / (DFB - 1));
    this.fe = [z(ERB), z(ERB), z(ERB)]; this.fs = [z(2 * DFB), z(2 * DFB), z(2 * DFB)];  // últimos 3 cuadros
    this.spec = Array.from({ length: 5 }, () => z(2 * BINS)); this.n = 0;
  }

  mul(w, b, x, y, cols, rows) { this.mv(w * 4, b * 4, x * 4, y * 4, cols, rows >> 4); }

  grouped(name, x, y, groups, inp, out) {
    const w = this.w[name + ".w"], rows = out + 15 & ~15;
    for (let g = 0; g < groups; g++) this.mul(w + g * inp * rows, this.zero, x + g * inp, y + g * rows, inp, rows);
  }

  gru(name, x) {  // devuelve la posición de la salida, que es también su memoria
    const { m, w, a, b } = this, h = this[name];
    this.mul(w[name + ".iw"], w[name + ".ib"], x, a, HID, 3 * HID); this.mul(w[name + ".hw"], w[name + ".hb"], h, b, HID, 3 * HID);
    for (let i = 0; i < HID; i++) {
      const r = 1 / (1 + Math.exp(-m[a + i] - m[b + i])), z = 1 / (1 + Math.exp(-m[a + HID + i] - m[b + HID + i]));
      m[h + i] = (1 - z) * Math.tanh(m[a + 2 * HID + i] + r * m[b + 2 * HID + i]) + z * m[h + i];
    }
    return h;
  }

  // convolución por canal de 3 en frecuencia + mezcla de canales; stride 2 achica a la mitad y up agranda al doble
  conv(name, x, y, bins, stride, up) {
    const { m, w, dw } = this, d = w[name + ".d"], n = up ? bins * 2 : bins / stride;
    m.fill(0, dw, dw + n * CH);
    for (let f = 0; f < (up ? bins : n); f++) for (let k = 0; k < 3; k++) {
      const i = up ? f : f * stride + k - 1, o = up ? 2 * f + k - 1 : f;
      if (i < 0 || i >= bins || o < 0 || o >= n) continue;
      const p = x + i * CH, q = dw + o * CH, r = d + k * CH;
      for (let c = 0; c < CH; c++) m[q + c] += m[p + c] * m[r + c];
    }
    for (let f = 0; f < n; f++) this.mul(w[name + ".w"], w[name + ".b"], dw + f * CH, y + f * CH, CH, CH);
    relu(m, y, n * CH);
  }

  path(i, x, plus, y, bins) {
    const { m, w } = this, s = w[`path${i}.s`], b = w[`path${i}.b`];
    for (let f = 0, k = 0; f < bins; f++) for (let c = 0; c < CH; c++, k++) m[y + k] = Math.max(0, m[x + k] * m[s + c] + m[b + c]) + m[plus + k];
  }

  // Un paso de la red con los últimos 3 cuadros de rasgos: deja la máscara en this.gain y los coeficientes en this.coef
  net() {
    const { m, w, fe, fs, x9, x18, n } = this, c0 = this.c0s + n % 5 * DFB * CH;
    for (let f = 0; f < ERB; f++) {
      for (let t = 0; t < 3; t++) for (let k = 0; k < 3; k++) m[x9 + 3 * t + k] = fe[t][f + k - 1] || 0;
      this.mul(w["erb0.w"], w["erb0.b"], x9, this.e0 + f * CH, 9, CH);
    }
    relu(m, this.e0, ERB * CH);
    this.conv("erb1", this.e0, this.e1, 32, 2); this.conv("erb2", this.e1, this.e2, 16, 2); this.conv("erb3", this.e2, this.e3, 8, 1);
    for (let f = 0; f < DFB; f++) {
      for (let t = 0; t < 3; t++) for (let k = 0; k < 3; k++) {
        const i = f + k - 1, ok = i >= 0 && i < DFB;
        m[x18 + 3 * t + k] = ok ? fs[t][2 * i] : 0; m[x18 + 9 + 3 * t + k] = ok ? fs[t][2 * i + 1] : 0;
      }
      this.mul(w["df0.w"], w["df0.b"], x18, c0 + f * CH, 18, CH);
    }
    relu(m, c0, DFB * CH);
    this.conv("df1", c0, this.c1, 96, 2);
    const { emb, q, d } = this;
    this.grouped("dfEmb", this.c1, emb, 32, 96, 16);
    for (let i = 0; i < 512; i++) m[emb + i] = Math.max(0, m[emb + i]) + m[this.e3 + i];
    this.grouped("encIn", emb, q, 16, 32, 16); relu(m, q, HID);
    this.grouped("encOut", this.gru("encGru0", q), emb, 16, 16, 32); relu(m, emb, 512);

    // máscara por bandas
    this.grouped("erbIn", emb, q, 16, 32, 16); relu(m, q, HID);
    this.grouped("erbOut", this.gru("erbGru1", this.gru("erbGru0", q)), d, 16, 16, 32); relu(m, d, 512);
    const { u, v } = this;
    this.path(3, this.e3, d, u, 8); this.conv("up3", u, v, 8, 1);
    this.path(2, this.e2, v, u, 8); this.conv("up2", u, v, 8, 1, true);
    this.path(1, this.e1, v, u, 16); this.conv("up1", u, v, 16, 1, true);
    this.path(0, this.e0, v, u, 32);
    const mw = w["mask.w"];
    for (let f = 0; f < ERB; f++) {
      let s = m[w["mask.b"]];
      for (let k = 0; k < 3; k++) if (f + k >= 1 && f + k <= ERB) for (let c = 0, i = u + (f + k - 1) * CH; c < CH; c++) s += m[i + c] * m[mw + k * CH + c];
      this.gain[f] = 1 / (1 + Math.exp(-s));
    }

    // filtro fino de los graves y medios (hasta 4,8 kHz)
    this.grouped("dfIn", emb, q, 8, 64, 32); relu(m, q, HID);
    const h = this.gru("dfGru1", this.gru("dfGru0", q));
    this.grouped("dfSkip", emb, d, 16, 32, 16);
    for (let i = 0; i < HID; i++) m[d + i] += m[h + i];
    this.grouped("dfOut", d, this.out, 16, 16, 60);
    for (let f = 0; f < DFB; f++) {
      let b = w["dfPath.b"];
      for (let t = 0; t < 5; t++) { this.mul(w[`dfPath${t}.w`], b, this.c0s + (n + 1 + t) % 5 * DFB * CH + f * CH, this.y, CH, 16); b = this.y; }
      for (let k = 0; k < 10; k++) { const i = f * 10 + k; this.coef[i] = Math.tanh(m[this.out + (i / 60 | 0) * 64 + i % 60]) + Math.max(0, m[this.y + k]); }
    }
    this.n++;
  }
  gain = new Float32Array(ERB); coef = new Float32Array(DFB * 10); re = new Float64Array(N); im = new Float64Array(N);

  // Entra un cuadro de 480 muestras; sale el de 3 cuadros antes (LOOK de la red + 1 de la transformada)
  frame(x, y) {
    const { re, im, win, inp, spec, widths } = this;
    for (let i = 0; i < HOP; i++) { re[i] = inp[i] * win[i]; re[i + HOP] = x[i] * win[i + HOP]; inp[i] = x[i]; }
    im.fill(0); this.fft.run(re, im);
    const now = spec.shift(), fe = this.fe.shift(), fs = this.fs.shift(); spec.push(now); this.fe.push(fe); this.fs.push(fs);
    for (let i = 0; i < BINS; i++) { now[2 * i] = re[i] / N; now[2 * i + 1] = im[i] / N; }
    for (let b = 0, i = 0; b < ERB; b++) {
      let p = 0; for (let e = i + widths[b]; i < e; i++) p += now[2 * i] ** 2 + now[2 * i + 1] ** 2;
      p = 10 * Math.log10(p / widths[b] + 1e-10); this.erbMean[b] = p * .01 + this.erbMean[b] * .99; fe[b] = (p - this.erbMean[b]) / 40;
    }
    for (let i = 0; i < DFB; i++) {
      const u = this.unit[i] = Math.hypot(now[2 * i], now[2 * i + 1]) * .01 + this.unit[i] * .99, k = 1 / Math.sqrt(u);
      fs[2 * i] = now[2 * i] * k; fs[2 * i + 1] = now[2 * i + 1] * k;
    }
    if (++this.seen <= LOOK) { fe.fill(0); fs.fill(0); return false; }  // la red original no ve los primeros cuadros
    this.net();
    const mid = spec[4 - LOOK], { gain, coef } = this;  // el cuadro que ya tiene su "futuro"
    for (let b = 0, i = 0; b < ERB; b++) for (let e = i + widths[b]; i < e; i++) { re[i] = mid[2 * i] * gain[b]; im[i] = mid[2 * i + 1] * gain[b]; }
    for (let f = 0; f < DFB; f++) {
      let a = 0, b = 0;
      for (let t = 0; t < 5; t++) {
        const p = spec[t][2 * f], q = spec[t][2 * f + 1], c = coef[f * 10 + 2 * t], d = coef[f * 10 + 2 * t + 1]; a += p * c - q * d; b += p * d + q * c;
      }
      re[f] = a; im[f] = b;
    }
    for (let i = 1; i < HOP; i++) { re[N - i] = re[i]; im[N - i] = im[i]; im[i] = -im[i]; }  // conjugado: la inversa con la misma FFT
    im[0] = im[HOP] = 0; this.fft.run(re, im);
    for (let i = 0; i < HOP; i++) { y[i] = re[i] * win[i] + this.ola[i]; this.ola[i] = re[i + HOP] * win[i + HOP]; }
    return true;
  }

  // Audio completo a 48 kHz; onProgress recibe 0..1 y puede devolver una promesa para no trabar la pantalla
  async clean(audio, onProgress) {
    this.reset(); this.seen = 0;
    const out = new Float32Array(audio.length), x = new Float32Array(HOP), y = new Float32Array(HOP), delay = (LOOK + 1) * HOP;
    for (let s = 0; s < audio.length + delay; s += HOP) {
      x.fill(0); if (s < audio.length) x.set(audio.subarray(s, s + HOP));
      if (this.frame(x, y) && s >= delay) out.set(y.subarray(0, Math.min(HOP, audio.length - s + delay)), s - delay);
      if (onProgress && s % (HOP * 200) === 0) await onProgress(Math.min(1, s / audio.length));
    }
    return out;
  }
}
