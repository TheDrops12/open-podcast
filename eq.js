// =====================================================================
//  Ecualizador paramétrico interactivo + guía de frecuencias
//  - arrastra un punto: frecuencia (horizontal) y ganancia (vertical)
//  - rueda del ratón sobre un punto: ancho (Q)
//  - doble clic en un hueco: nueva banda · doble clic en un punto: a 0 dB
//  - clic derecho o tecla Supr: borrar banda · Mayús + arrastrar: ajuste fino
// =====================================================================

// ---- guía: qué hace cada zona del espectro en una voz ----
const ZONES = [
  { id: "rumble", name: "Retumbe", lo: 20, hi: 100,
    what: "Los graves más profundos. En una voz casi no aportan nada: aquí viven los golpes en la mesa, el aire acondicionado, el tráfico y los golpes de aire de las «P» y «B».",
    up: "casi nunca en voz. Solo si buscas una voz de locutor de radio muy grave y el audio está limpio.",
    down: "si se oyen golpes, zumbidos graves o la voz «retumba». Aquí va muy bien un pasa altos entre 60 y 90 Hz.",
    care: "Subirlo mucho hace que el audio suene inflado y que los altavoces pequeños distorsionen." },
  { id: "body", name: "Cuerpo", lo: 100, hi: 250,
    what: "El peso y la calidez de la voz: lo que hace que suene llena y cercana, sobre todo en voces masculinas.",
    up: "si la voz suena delgada, lejana o «de teléfono».",
    down: "si suena hinchada o con «efecto proximidad» (hablaste muy pegado al micrófono).",
    care: "Con +4 dB o más la voz empieza a sonar sorda." },
  { id: "mud", name: "Barro", lo: 250, hi: 500,
    what: "La zona que «embarra». Cuando se acumula, la voz suena apagada, confusa, como dentro de una habitación pequeña.",
    up: "rara vez. Solo si al bajar «Cuerpo» la voz se quedó vacía.",
    down: "si suena apagada, encajonada o poco definida. Bajar 2–4 dB con una campana ancha suele aclarar mucho.",
    care: "Si bajas demasiado, la voz pierde cuerpo y suena metálica." },
  { id: "box", name: "Nasal / lata", lo: 500, hi: 1200,
    what: "El tono nasal o de «caja de cartón». Los micrófonos baratos y las salas sin tratar suelen exagerarlo.",
    up: "si la voz se pierde detrás de una música de fondo: algo de esta zona la hace avanzar.",
    down: "si suena nasal, «a lata», a teléfono o a megáfono. Truco: sube mucho una campana estrecha, muévela hasta que suene peor y bájala ahí.",
    care: "Es una zona muy sensible: con 1–3 dB suele bastar." },
  { id: "clarity", name: "Claridad", lo: 1200, hi: 3500,
    what: "La inteligibilidad: las consonantes (T, K, P, D) que hacen que se entienda cada palabra.",
    up: "si cuesta entender lo que se dice o la voz suena «detrás de una cortina».",
    down: "si suena dura o cansa escucharla mucho rato.",
    care: "Es la zona a la que el oído es más sensible: lo que sobra aquí cansa enseguida." },
  { id: "presence", name: "Presencia", lo: 3500, hi: 5500,
    what: "Lo que pone la voz «delante», como si la persona estuviera a tu lado.",
    up: "si la voz suena lejana o queda tapada por otros sonidos.",
    down: "si suena agresiva, chillona o «metálica».",
    care: "Junto con «Eses» es lo que más rápido vuelve molesta una voz." },
  { id: "sibilance", name: "Eses", lo: 5500, hi: 9500,
    what: "La sibilancia: donde viven la S, la Z, la CH y la X. Si silban o pinchan el oído, el problema está aquí.",
    up: "casi nunca. Solo si la voz quedó muy apagada y las eses no se distinguen.",
    down: "si las «S» silban, sobre todo con auriculares. Usa «Escuchar sola» con una campana estrecha para encontrar el silbido exacto y bájalo 3–6 dB.",
    care: "Bajar demasiado hace que la persona suene como si tuviera un problema de dicción." },
  { id: "air", name: "Aire", lo: 9500, hi: 20000,
    what: "El brillo y la sensación de «alta calidad» o de micrófono caro. Es lo que más añade Adobe Podcast.",
    up: "si la voz suena opaca o «antigua». Un estante agudo de +2 a +4 dB da un sonido moderno y abierto.",
    down: "si se oye un siseo o ruido de fondo agudo. Un pasa bajos a 16–18 kHz también ayuda.",
    care: "Si el audio original era de mala calidad, subirlo también sube el siseo." },
];
const zoneOf = f => ZONES.find(z => f >= z.lo && f < z.hi) || (f < 20 ? ZONES[0] : ZONES[ZONES.length - 1]);
// textos en el idioma elegido (static/i18n.js)
const zoneT = z => loc("zones", z.id, z), typeT = k => loc("types", k, TYPES[k]), fixT = f => loc("fixes", f.id, f);

const TYPES = {
  peaking:   { name: "Campana", gain: true, q: true,
               help: "Sube o baja una zona alrededor de la frecuencia. La Q decide el ancho: baja = suave y musical, alta = quirúrgica." },
  lowshelf:  { name: "Estante grave", gain: true, q: false,
               help: "Sube o baja todo lo que está por debajo de la frecuencia, como el control de «graves» de un equipo de música." },
  highshelf: { name: "Estante agudo", gain: true, q: false,
               help: "Sube o baja todo lo que está por encima de la frecuencia, como el control de «agudos»." },
  highpass:  { name: "Pasa altos", gain: false, q: true,
               help: "Elimina todo lo que está por debajo de la frecuencia. Es el filtro más usado en voz: quita retumbe y golpes sin tocar la voz." },
  lowpass:   { name: "Pasa bajos", gain: false, q: true,
               help: "Elimina todo lo que está por encima de la frecuencia. Útil para quitar siseo muy agudo." },
  notch:     { name: "Muesca", gain: false, q: true,
               help: "Elimina un tono muy concreto (un pitido o un zumbido de 50/60 Hz) sin afectar al resto." },
};

const DEFAULTS = [
  { zone: "rumble", type: "lowshelf", f: 80, q: 0.7 },
  { zone: "body", type: "peaking", f: 160, q: 1.0 },
  { zone: "mud", type: "peaking", f: 350, q: 1.2 },
  { zone: "box", type: "peaking", f: 800, q: 1.4 },
  { zone: "clarity", type: "peaking", f: 2500, q: 1.0 },
  { zone: "presence", type: "peaking", f: 4500, q: 1.0 },
  { zone: "sibilance", type: "peaking", f: 7000, q: 2.0 },
  { zone: "air", type: "highshelf", f: 12000, q: 0.7 },
];
const FIXES = [
  { id: "dull", label: "Apagada, sin brillo", set: { clarity: 2, presence: 2, air: 3 },
    msg: "Subí «Claridad», «Presencia» y «Aire» para abrir la voz y darle brillo." },
  { id: "harsh", label: "Chillona / eses que silban", set: { presence: -2, sibilance: -5, air: -1 },
    msg: "Bajé «Eses» (donde silban la S y la Z) y un poco de «Presencia» para suavizarla." },
  { id: "boxy", label: "Encajonada / a lata", set: { mud: -3, box: -3 },
    msg: "Bajé «Barro» y «Nasal / lata», las dos zonas que hacen sonar a habitación pequeña o a teléfono." },
  { id: "thin", label: "Delgada, sin cuerpo", set: { body: 3, mud: 1 },
    msg: "Subí «Cuerpo» para darle peso y calidez." },
  { id: "boomy", label: "Retumba / golpes", set: { body: -2 }, hp: 90,
    msg: "Cambié «Retumbe» por un pasa altos a 90 Hz, que elimina golpes y graves que la voz no necesita, y bajé un poco «Cuerpo»." },
  { id: "radio", label: "Voz de radio", set: { body: 3, mud: -2, box: -1, clarity: 2, air: 3 }, hp: 70,
    msg: "Curva típica de locutor: pasa altos a 70 Hz, más cuerpo, menos barro y más claridad y aire." },
];

const FMIN = 20, FMAX = 20000, DBR = 18, MAXB = 16;
const COLORS = ["#ff5b1f", "#ffb347", "#f3e07a", "#9fe3b0", "#62d2d9", "#7fb2ff", "#b59bff", "#ff8fc0"];
let bands = [], selUid = null, hoverUid = null, uidSeq = 1, soloOn = false;
let actx = null, srcNode = null, analyser = null, chain = new Map(), soloNode = null;

const fToX = f => Math.log(f / FMIN) / Math.log(FMAX / FMIN);
const xToF = x => FMIN * Math.pow(FMAX / FMIN, x);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtF = f => f < 1000 ? Math.round(f) + " Hz" : dec((f / 1000).toFixed(f < 10000 ? 2 : 1)) + " kHz";
const fmtG = g => (g > 0 ? "+" : "") + dec(g.toFixed(1)) + " dB";
const sel = () => bands.find(b => b.uid === selUid);

function resetBands() {
  bands = DEFAULTS.map((d, i) => ({ ...d, g: 0, on: true, uid: uidSeq++, color: COLORS[i % COLORS.length] }));
  selUid = bands[4].uid;
}

// ---------------------------- audio ----------------------------
function ensureAudioGraph() {
  if (!Engine.ctx) return;
  actx = Engine.ctx; srcNode = Engine.bus;
  if (!analyser) {
    analyser = actx.createAnalyser(); analyser.fftSize = 8192; analyser.smoothingTimeConstant = 0.75;
    analyser.connect(Engine.post);
  }
  rebuildGraph();
}
function setNode(node, b) {
  node.type = b.type;
  node.frequency.value = b.f;
  node.gain.value = TYPES[b.type].gain ? b.g : 0;
  // en el navegador la Q de pasa altos/bajos se expresa en dB
  node.Q.value = (b.type === "highpass" || b.type === "lowpass") ? 20 * Math.log10(b.q) : b.q;
}
function rebuildGraph() {
  if (!actx || !analyser) return;
  srcNode.disconnect(); chain.forEach(n => n.disconnect()); chain.clear();
  if (soloNode) { soloNode.disconnect(); soloNode = null; }
  let node = srcNode;
  if ($("eqOn").checked && Engine.mode !== "original") for (const b of bands) if (b.on) {
    const f = actx.createBiquadFilter(); setNode(f, b); chain.set(b.uid, f); node.connect(f); node = f;
  }
  const s = sel();
  if (soloOn && s) {
    soloNode = actx.createBiquadFilter(); soloNode.type = "bandpass";
    soloNode.frequency.value = s.f; soloNode.Q.value = TYPES[s.type].q && s.type === "peaking" || s.type === "notch" ? s.q : 1;
    node.connect(soloNode); node = soloNode;
  }
  node.connect(analyser);
}
function updateNode(b) {
  const n = chain.get(b.uid); if (n) setNode(n, b);
  if (soloNode && b.uid === selUid) { soloNode.frequency.value = b.f; if (b.type === "peaking" || b.type === "notch") soloNode.Q.value = b.q; }
}

// ------------------------ respuesta (dibujo) ------------------------
function coeffs(b, sr = 48000) {
  const A = Math.pow(10, b.g / 40), w0 = 2 * Math.PI * b.f / sr, cs = Math.cos(w0), sn = Math.sin(w0);
  const al = sn / (2 * b.q);
  switch (b.type) {
    case "peaking": return [1 + al * A, -2 * cs, 1 - al * A, 1 + al / A, -2 * cs, 1 - al / A];
    case "highpass": return [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2, 1 + al, -2 * cs, 1 - al];
    case "lowpass": return [(1 - cs) / 2, 1 - cs, (1 - cs) / 2, 1 + al, -2 * cs, 1 - al];
    case "notch": return [1, -2 * cs, 1, 1 + al, -2 * cs, 1 - al];
    default: {
      const sq = 2 * Math.sqrt(A) * sn / 2 * Math.SQRT2, s = b.type === "lowshelf" ? 1 : -1;
      return [A * ((A + 1) - s * (A - 1) * cs + sq), s * 2 * A * ((A - 1) - s * (A + 1) * cs),
              A * ((A + 1) - s * (A - 1) * cs - sq), (A + 1) + s * (A - 1) * cs + sq,
              -s * 2 * ((A - 1) + s * (A + 1) * cs), (A + 1) + s * (A - 1) * cs - sq];
    }
  }
}
function respDb(c, f, sr = 48000) {
  const [b0, b1, b2, a0, a1, a2] = c, w = 2 * Math.PI * f / sr;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2), dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di) + 1e-30);
}
const affects = b => b.on && (!TYPES[b.type].gain || Math.abs(b.g) > 0.04 || Math.abs(b.dg ?? 0) > 0.04);
// valores "mostrados": siguen a los reales con un deslizamiento suave (animación de la curva)
const disp = b => ({ ...b, g: TYPES[b.type].gain ? (b.dg ?? b.g) : 0, f: b.df ?? b.f });
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
function stepDisplay() {
  for (const b of bands) {
    const tg = TYPES[b.type].gain ? b.g : 0, snap = REDUCED || (drag && drag.uid === b.uid);
    if (b.dg == null || snap) { b.dg = tg; b.df = b.f; continue; }
    b.dg += (tg - b.dg) * 0.2; if (Math.abs(tg - b.dg) < 0.01) b.dg = tg;
    b.df = Math.exp(Math.log(b.df) + (Math.log(b.f) - Math.log(b.df)) * 0.2); if (Math.abs(b.f / b.df - 1) < 0.001) b.df = b.f;
  }
}

// ---------------------------- dibujo ----------------------------
let specData = null, geo = null;
function nodePos(b) {
  const d = disp(b);
  return [fToX(d.f) * geo.W, geo.yOf(d.g)];
}
function draw() {
  requestAnimationFrame(draw);
  const c = $("eqCanvas");
  if (!c || c.offsetParent === null) return;
  const dpr = devicePixelRatio || 1, W = c.width = c.clientWidth * dpr, H = c.height = c.clientHeight * dpr;
  const g = c.getContext("2d"), pad = 18 * dpr;
  geo = { W, H, dpr, yOf: db => H / 2 - db / DBR * (H / 2 - pad), dbOf: y => (H / 2 - y) / (H / 2 - pad) * DBR };
  g.font = `${11 * dpr}px Archivo, system-ui`;
  const s = sel();
  stepDisplay();

  // zona guiada de la banda seleccionada
  if (s) {
    const z = zoneOf(s.f);
    g.fillStyle = "#ff5b1f12"; g.fillRect(fToX(z.lo) * W, 0, (fToX(z.hi) - fToX(z.lo)) * W, H);
  }
  // rejilla
  const narrow = W / dpr < 560;  // en un teléfono no entran todos los nombres
  g.lineWidth = 1; g.textAlign = "center";
  for (const f of narrow ? [50, 100, 300, 1000, 3000, 10000] : [30, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 15000]) {
    const x = fToX(f) * W; g.strokeStyle = "#1f211e"; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    g.fillStyle = "#6d6f69"; g.fillText(f >= 1000 ? f / 1000 + "k" : f, x, H - 5 * dpr);
  }
  g.textAlign = "right";
  for (const db of [-12, -6, 0, 6, 12]) {
    const y = geo.yOf(db); g.strokeStyle = db ? "#1f211e" : "#3a3c37";
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    g.fillStyle = "#6d6f69"; g.fillText((db > 0 ? "+" : "") + db, W - 4 * dpr, y - 3 * dpr);
  }
  // nombres de las zonas arriba
  g.textAlign = "center";
  for (const z of ZONES) {
    if (narrow && !(s && zoneOf(s.f) === z)) continue;
    const name = zoneT(z).name, half = g.measureText(name).width / 2 + 4 * dpr;
    const x = clamp((fToX(z.lo) + fToX(z.hi)) / 2 * W, half, W - half);
    g.fillStyle = s && zoneOf(s.f) === z ? "#ff5b1f" : "#5a5c57"; g.fillText(name, x, 14 * dpr);
  }
  // espectro en vivo
  if (analyser && Engine.playing) {
    specData = specData || new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(specData);
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 2 * dpr) {
      const i = Math.min(specData.length - 1, Math.round(xToF(x / W) / (actx.sampleRate / 2) * specData.length));
      const v = clamp((specData[i] + 95) / 75, 0, 1);
      g.lineTo(x, H - v * H * 0.92);
    }
    g.lineTo(W, H);
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#f3efe633"); gr.addColorStop(1, "#f3efe605");
    g.fillStyle = gr; g.fill();
  }
  const on = $("eqOn").checked;
  const active = bands.filter(affects).map(b => ({ b, c: coeffs(disp(b)) }));
  // curva individual de la banda seleccionada (relleno de color)
  if (s && affects(s) && on) {
    const cs = coeffs(disp(s));
    g.beginPath(); g.moveTo(0, geo.yOf(0));
    for (let x = 0; x <= W; x += 2 * dpr) g.lineTo(x, geo.yOf(clamp(respDb(cs, xToF(x / W)), -DBR * 1.5, DBR * 1.5)));
    g.lineTo(W, geo.yOf(0)); g.closePath();
    g.fillStyle = s.color + "33"; g.fill();
  }
  // curva total
  g.beginPath();
  for (let x = 0; x <= W; x += 2 * dpr) {
    let db = 0; if (on) for (const a of active) db += respDb(a.c, xToF(x / W));
    const y = geo.yOf(clamp(db, -DBR * 1.5, DBR * 1.5)); x ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.strokeStyle = on ? "#f2f3f7" : "#59606f"; g.lineWidth = 2 * dpr; g.stroke();
  // puntos
  bands.forEach((b, i) => {
    const [x, y] = nodePos(b), isSel = b.uid === selUid, isHov = b.uid === hoverUid;
    g.beginPath(); g.arc(x, y, (isSel ? 9 : isHov ? 8 : 7) * dpr, 0, 7);
    g.fillStyle = b.on ? b.color : "#3a404d"; g.globalAlpha = b.on ? 1 : 0.7; g.fill(); g.globalAlpha = 1;
    if (isSel) { g.lineWidth = 2 * dpr; g.strokeStyle = "#fff"; g.stroke(); }
    g.fillStyle = "#0f1115"; g.font = `bold ${9 * dpr}px system-ui`; g.textAlign = "center";
    g.fillText(i + 1, x, y + 3 * dpr); g.font = `${10 * dpr}px system-ui`;
  });
  // etiqueta flotante
  const t = bands.find(b => b.uid === (drag ? drag.uid : hoverUid)) || null;
  if (t) {
    const [x, y] = nodePos(t);
    const parts = [zoneT(zoneOf(t.f)).name, fmtF(t.f)];
    if (TYPES[t.type].gain) parts.push(fmtG(t.g));
    if (TYPES[t.type].q) parts.push("Q " + dec(t.q.toFixed(2)));
    const text = parts.join(" · "); g.font = `${11 * dpr}px system-ui`;
    const tw = g.measureText(text).width + 14 * dpr, th = 20 * dpr;
    let tx = clamp(x - tw / 2, 2, W - tw - 2), ty = y - 34 * dpr; if (ty < 2) ty = y + 16 * dpr;
    g.fillStyle = "#0b0d11ee"; g.fillRect(tx, ty, tw, th);
    g.strokeStyle = t.color; g.lineWidth = 1; g.strokeRect(tx, ty, tw, th);
    g.fillStyle = "#e8eaf0"; g.textAlign = "left"; g.fillText(text, tx + 7 * dpr, ty + 14 * dpr);
  }
}

// --------------------------- interacción ---------------------------
let drag = null;
function hit(ev) {
  if (!geo) return null;
  const r = $("eqCanvas").getBoundingClientRect(), x = (ev.clientX - r.left) * geo.dpr, y = (ev.clientY - r.top) * geo.dpr;
  let best = null, bd = 14 * geo.dpr;
  for (const b of bands) { const [bx, by] = nodePos(b), d = Math.hypot(bx - x, by - y); if (d < bd) { bd = d; best = b; } }
  return { band: best, x, y };
}
function bindCanvas() {
  const c = $("eqCanvas");
  c.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    const h = hit(ev); c.focus();
    if (h.band) {
      select(h.band.uid);
      drag = { uid: h.band.uid, x: h.x, y: h.y, f: h.band.f, g: h.band.g };
      c.setPointerCapture(ev.pointerId);
    }
  });
  c.addEventListener("pointermove", ev => {
    const h = hit(ev);
    if (drag) {
      const b = bands.find(x => x.uid === drag.uid), k = ev.shiftKey ? 0.15 : 1;
      const nx = drag.x + (h.x - drag.x) * k, ny = drag.y + (h.y - drag.y) * k;
      b.f = clamp(xToF(fToX(drag.f) + (nx - drag.x) / geo.W), FMIN, FMAX);
      if (TYPES[b.type].gain) b.g = clamp(Math.round(geo.dbOf(geo.yOf(drag.g) + (ny - drag.y)) * 10) / 10, -DBR, DBR);
      changed(b);
    } else {
      hoverUid = h.band ? h.band.uid : null;
      c.style.cursor = h.band ? "grab" : "crosshair";
    }
  });
  const end = () => { drag = null; };
  c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
  c.addEventListener("pointerleave", () => { if (!drag) hoverUid = null; });
  c.addEventListener("wheel", ev => {
    const h = hit(ev), b = h.band || null;
    if (!b || !TYPES[b.type].q) return;
    ev.preventDefault(); select(b.uid);
    b.q = clamp(b.q * Math.exp(-ev.deltaY * (ev.shiftKey ? 0.0005 : 0.002)), 0.1, 18);
    changed(b);
  }, { passive: false });
  c.addEventListener("dblclick", ev => {
    const h = hit(ev);
    if (h.band) { h.band.g = 0; changed(h.band); return; }
    if (bands.length >= MAXB) return message(t("Máximo de bandas: ") + MAXB);
    const f = xToF(h.x / geo.W), gv = clamp(Math.round(geo.dbOf(h.y) * 10) / 10, -DBR, DBR);
    const used = new Set(bands.map(b => b.color));
    const nb = { type: "peaking", f, g: gv, q: 1.0, on: true, uid: uidSeq++,
                 color: COLORS.find(x => !used.has(x)) || COLORS[bands.length % COLORS.length] };
    bands.push(nb); bands.sort((a, b) => a.f - b.f);
    select(nb.uid); rebuildGraph(); renderAll();
  });
  c.addEventListener("contextmenu", ev => { const h = hit(ev); if (h.band) { ev.preventDefault(); removeBand(h.band.uid); } });
  c.addEventListener("keydown", ev => {
    if ((ev.key === "Delete" || ev.key === "Backspace") && sel()) { ev.preventDefault(); removeBand(selUid); }
  });
}
function removeBand(uid) {
  bands = bands.filter(b => b.uid !== uid);
  if (selUid === uid) selUid = bands.length ? bands[0].uid : null;
  soloOn = false; rebuildGraph(); renderAll();
}
function select(uid) {
  if (selUid === uid) return;
  selUid = uid; if (soloOn) rebuildGraph(); renderAll();
}
function changed(b) {
  updateNode(b); renderPanel(); renderBars(true); if ($("fixMsg").textContent) message("");
}
function message(t) { $("fixMsg").textContent = t; if (!t) document.querySelectorAll(".chip.on").forEach(x => x.classList.remove("on")); }

// ----------------------- panel de la banda -----------------------
function renderPanel(force) {
  const b = sel(), p = $("bandPanel");
  if (!b) { p.innerHTML = `<div class="empty">${t("Haz doble clic en la curva para añadir una banda.")}</div>`; $("info").innerHTML = ""; return; }
  const type = TYPES[b.type], idx = bands.indexOf(b) + 1;
  // si el foco está en un campo de este panel, solo se actualizan los valores
  if (!force && p.dataset.uid == b.uid && p.dataset.type === b.type && $("pF")) {
    syncPanelValues(b); renderInfo(b); return;
  }
  p.dataset.uid = b.uid; p.dataset.type = b.type;
  p.innerHTML = `
    <span class="dot" style="background:${b.color}">${idx}</span>
    <select id="pType">${Object.entries(TYPES).map(([k]) => `<option value="${k}" ${k === b.type ? "selected" : ""}>${typeT(k).name}</option>`).join("")}</select>
    <label>${t("Frecuencia")} <input id="pF" type="number" min="20" max="20000" step="1"> Hz</label>
    <label class="${type.gain ? "" : "off"}">${t("Ganancia")} <input id="pG" type="number" min="-18" max="18" step="0.1" ${type.gain ? "" : "disabled"}> dB</label>
    <label class="${type.q ? "" : "off"}">Q <input id="pQ" type="number" min="0.1" max="18" step="0.05" ${type.q ? "" : "disabled"}></label>
    <label class="switch"><input type="checkbox" id="pOn" ${b.on ? "checked" : ""}> ${t("Activa")}</label>
    <button class="ghost small ${soloOn ? "soloOn" : ""}" id="pSolo" title="${t("Escucha solo esta zona para localizar problemas")}">🎧 ${t("Escuchar sola")}</button>
    <button class="ghost small" id="pDel" title="${t("Borrar banda (Supr)")}">${t("Borrar")}</button>`;
  syncPanelValues(b);
  $("pType").onchange = e => { b.type = e.target.value; if (!TYPES[b.type].gain) b.g = 0; if (b.type === "highpass" || b.type === "lowpass") b.q = 0.71; rebuildGraph(); renderAll(); };
  $("pF").onchange = e => { b.f = clamp(+e.target.value || b.f, FMIN, FMAX); changed(b); };
  $("pG").oninput = e => { if (e.target.value !== "") { b.g = clamp(+e.target.value, -DBR, DBR); changed(b); } };
  $("pQ").oninput = e => { if (+e.target.value > 0) { b.q = clamp(+e.target.value, 0.1, 18); changed(b); } };
  $("pOn").onchange = e => { b.on = e.target.checked; rebuildGraph(); renderPanel(true); renderBars(false); };
  $("pSolo").onclick = () => { soloOn = !soloOn; ensureAudioGraph(); rebuildGraph(); renderPanel(true); if (soloOn && !Engine.playing) Engine.play(); };
  $("pDel").onclick = () => removeBand(b.uid);
  renderInfo(b);
}
function syncPanelValues(b) {
  const set = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v; };
  set("pF", Math.round(b.f)); set("pG", b.g.toFixed(1)); set("pQ", b.q.toFixed(2));
}
let lastInfo = "";
function renderInfo(b) {
  const z = zoneT(zoneOf(b.f)), type = typeT(b.type);
  const keyInfo = z.id + b.type;
  if (keyInfo !== lastInfo) { lastInfo = keyInfo; const i = $("info"); i.classList.remove("swap"); void i.offsetWidth; i.classList.add("swap"); }
  $("info").innerHTML = `<h3>${z.name} <span class="range">· ${fmtF(z.lo)} – ${fmtF(z.hi)} · ${t("estás en")} ${fmtF(b.f)}</span></h3>
    <p>${z.what}</p>
    <p><b class="up">${t("Súbelo")}</b> ${z.up}</p>
    <p><b class="down">${t("Bájalo")}</b> ${z.down}</p>
    <p><b class="warn">${t("Cuidado:")}</b> ${z.care}</p>
    <p class="typehelp"><b>${type.name}:</b> ${type.help}</p>`;
}

// ------------------------ barras (deslizadores) ------------------------
function renderBars(valuesOnly) {
  const box = $("bands");
  if (valuesOnly && box.children.length === bands.length) {
    bands.forEach((b, i) => {
      const el = box.children[i], inp = el.querySelector("input");
      if (document.activeElement !== inp) inp.value = b.g;
      el.querySelector(".bn").textContent = zoneT(zoneOf(b.f)).name;
      el.querySelector(".bf").textContent = fmtF(b.f);
      const gEl = el.querySelector(".bg");
      gEl.textContent = TYPES[b.type].gain ? fmtG(b.g).replace(/[.,]0 /, " ") : typeT(b.type).name;
      gEl.className = "bg" + (b.g > 0 ? " up" : b.g < 0 ? " down" : "");
      el.classList.toggle("sel", b.uid === selUid);
    });
    return;
  }
  box.style.gridTemplateColumns = `repeat(${Math.max(bands.length, 1)}, minmax(56px, 1fr))`;
  box.innerHTML = bands.map((b, i) => `
    <div class="band ${b.uid === selUid ? "sel" : ""} ${b.on ? "" : "bypass"}" data-uid="${b.uid}">
      <div class="bn">${zoneT(zoneOf(b.f)).name}</div>
      <input type="range" min="-18" max="18" step="0.1" value="${b.g}" ${TYPES[b.type].gain ? "" : "disabled"} style="accent-color:${b.color}">
      <div class="bg"></div>
      <div class="bf"></div>
      <span class="dot sm" style="background:${b.color}">${i + 1}</span>
    </div>`).join("");
  [...box.children].forEach(el => {
    const b = bands.find(x => x.uid == el.dataset.uid), inp = el.querySelector("input");
    el.onclick = () => select(b.uid);
    inp.oninput = () => { b.g = +inp.value; select(b.uid); changed(b); };
    inp.ondblclick = () => { b.g = 0; changed(b); };
  });
  renderBars(true);
}
function renderAll() { renderPanel(true); renderBars(false); }

// al cambiar de idioma: se vuelven a escribir los textos sin tocar las bandas
function renderEqTexts() {
  renderAll();
  document.querySelectorAll(".chip").forEach((c, i) => {
    c.textContent = fixT(FIXES[i]).label;
    if (c.classList.contains("on")) $("fixMsg").textContent = "✓ " + fixT(FIXES[i]).msg;
  });
}

// ---------------------------- arranque ----------------------------
function initEq() {
  resetBands();
  $("chips").innerHTML = FIXES.map((f, i) => `<button class="chip" data-i="${i}">${fixT(f).label}</button>`).join("");
  document.querySelectorAll(".chip").forEach(c => c.onclick = () => {
    const fix = FIXES[+c.dataset.i];
    resetBands();
    for (const b of bands) if (fix.set[b.zone] != null) b.g = fix.set[b.zone];
    if (fix.hp) Object.assign(bands[0], { type: "highpass", f: fix.hp, q: 0.71, g: 0 });
    selUid = (bands.find(b => b.zone === Object.keys(fix.set)[0]) || bands[0]).uid;
    $("eqOn").checked = true; soloOn = false;
    rebuildGraph(); renderAll(); message("✓ " + fixT(fix).msg);
    document.querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === c));
  });
  $("eqOn").onchange = () => rebuildGraph();
  $("eqReset").onclick = () => { resetBands(); soloOn = false; rebuildGraph(); renderAll(); message(""); };
  bindCanvas();
  renderAll();
  requestAnimationFrame(draw);
}

function eqIsFlat() { return !$("eqOn").checked || !bands.some(affects); }
// bandas para guardar con cada audio o en un preset; [] = tal como vienen
const eqMatters = b => b.on && (!TYPES[b.type].gain || Math.abs(b.g) > 0.04);
const eqPlain = ({ zone, type, f, q, g, on }) => ({ ...(zone && { zone }), type, f, q, g, on });
function eqAll() {
  const all = bands.map(eqPlain), base = DEFAULTS.map(d => eqPlain({ ...d, g: 0, on: true }));
  return JSON.stringify(all) === JSON.stringify(base) ? [] : all;
}
function eqLoad(list, on) {
  resetBands();
  if (list && list.length) {
    bands = list.slice(0, MAXB).filter(b => TYPES[b.type]).map((b, i) => ({ ...b, uid: uidSeq++, color: COLORS[i % COLORS.length] }));
    selUid = bands.length ? bands[0].uid : null;
  }
  $("eqOn").checked = on !== false; soloOn = false;
  rebuildGraph(); renderAll(); message("");
}

initEq();
