// =====================================================================
//  Edición no destructiva de cada audio: recorte, silencios largos, nivelado
//  entre voces y ajustes guardados (presets). Todo suena en vivo; al exportar,
//  el servidor hace lo mismo (app/edit.py).
// =====================================================================
const SILENCES = { soft: [2, 1], normal: [1, 0.5], fast: [0.6, 0.3] };  // [desde cuántos segundos, cuánto queda]

// tramos a quitar, en segundos, según el recorte y los silencios elegidos
function cutsFor(state, meta) {
  const D = meta.duration, [a, b] = state.trim || [0, D], cuts = [];
  if (a > 0) cuts.push([0, a]);
  if (b < D) cuts.push([b, D]);
  const rule = SILENCES[state.silence];
  if (rule) for (const [s, e, music] of meta.silences || []) {
    if (e - s < rule[0] || (music && state.mix.music < 0.9)) continue;  // si la música se queda, no se corta
    cuts.push([s + rule[1] / 2, e - rule[1] / 2]);
  }
  cuts.sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const c of cuts) {
    const last = out[out.length - 1];
    if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]); else out.push([...c]);
  }
  return out;
}
const cutsLength = cuts => cuts.reduce((n, [a, b]) => n + b - a, 0);

// ajustes de un audio que todavía no se tocó
function defaultState(meta) {
  return { mix: { ...Engine.baseMix, ...(meta.mix || {}) }, bands: [], eqOn: true, loudness: -16, trim: null, silence: "", level: false };
}
// lo que se le pide al servidor para exportar
function renderBody(state, meta, fmt) {
  return { mix: state.mix, bands: state.eqOn ? state.bands.filter(eqMatters).map(({ type, f, q, g }) => ({ type, f, q, g })) : [],
           loudness: state.loudness, fmt, level: !!state.level, cuts: cutsFor(state, meta) };
}

const Editor = {
  trim: null, silence: "", level: false, saved: "", presets: [],

  state() {
    return { mix: { ...Engine.mix }, bands: eqAll(), eqOn: $("eqOn").checked, loudness: +$("loudness").value,
             trim: this.trim, silence: this.silence, level: this.level };
  },

  // deja los controles como los pide state; keepTrim: un preset no cambia el recorte de este audio
  apply(state, keepTrim) {
    const s = { ...defaultState(Engine.meta), ...state };
    s.mix = { ...Engine.baseMix, ...s.mix };
    for (const k in knobs) { knobs[k].set(s.mix[k]); Engine.mix[k] = s.mix[k]; }
    if ([...$("loudness").options].some(o => +o.value === s.loudness)) $("loudness").value = s.loudness;
    if (!keepTrim) { this.trim = s.trim; $("preset").value = ""; this.renderPresets(); }  // otro audio
    this.silence = s.silence; this.level = s.level;
    $("silence").value = this.silence; $("level").checked = this.level;
    eqLoad(s.bands, s.eqOn);
    syncRebuild();
    Engine.loudness = s.loudness; Engine.setLevel(this.level);
    this.refresh();
  },

  refresh() {
    if (!Engine.meta) return;
    Engine.cuts = cutsFor({ trim: this.trim, silence: this.silence, mix: Engine.mix }, Engine.meta);
    Engine.peaksDirty = true;
    const D = Engine.meta.duration, gone = cutsLength(Engine.cuts);
    $("trimOff").classList.toggle("hidden", !this.trim);
    $("cutInfo").textContent = gone < 0.05 ? "" : `${t("Quedará de")} ${fmtTime(D - gone)} (−${fmtTime(gone)})`;
  },

  // which: 0 = inicio, 1 = final
  setTrim(which, time) {
    const D = Engine.meta.duration, tr = this.trim ? [...this.trim] : [0, D];
    tr[which] = which ? clampN(time, tr[0] + 0.5, D) : clampN(time, 0, tr[1] - 0.5);
    this.trim = tr[0] <= 0.01 && tr[1] >= D - 0.01 ? null : tr;
    this.refresh();
  },

  // guarda los ajustes de este audio en el historial, si cambiaron
  async save() {
    if (!window.job || !Engine.meta || job.id !== Engine.jobId) return;
    const text = JSON.stringify(this.state());
    if (text === this.saved) return;
    this.saved = text; job.state = JSON.parse(text);
    try { await fetch(`/api/jobs/${job.id}/state`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: text }); }
    catch (err) { this.saved = ""; }  // se reintenta
  },

  // ---- presets: perillas, ecualizador, volumen, silencios y nivelado ----
  renderPresets() {
    for (const [id, first] of [["preset", "Elegir ajustes…"], ["batchPreset", "Los de cada audio"]]) {
      const sel = $(id), was = sel.value;
      sel.replaceChildren(new Option(t(first), ""), ...this.presets.map(p => new Option(p.name, p.name)));
      sel.value = this.presets.some(p => p.name === was) ? was : "";
    }
    $("presetDel").classList.toggle("hidden", !$("preset").value);
  },
  find(name) { return this.presets.find(p => p.name === name); },
  savePreset(name) {
    const { trim, ...state } = this.state();
    this.presets = [...this.presets.filter(p => p.name !== name), { name, ...state }].sort((a, b) => a.name.localeCompare(b.name));
    saveSettings({ presets: this.presets });
    this.renderPresets(); $("preset").value = name; this.renderPresets();
    toast(t("Ajustes guardados: ") + name);
  },

  init(presets) {
    this.presets = presets || [];
    $("trimIn").onclick = () => this.setTrim(0, Engine.currentTime());
    $("trimOut").onclick = () => this.setTrim(1, Engine.currentTime());
    $("trimOff").onclick = () => { this.trim = null; this.refresh(); };
    $("silence").onchange = e => { this.silence = e.target.value; this.refresh(); };
    $("level").onchange = e => { this.level = e.target.checked; Engine.setLevel(this.level); };
    $("preset").onchange = e => {
      const p = this.find(e.target.value);
      if (p) { const { name, ...state } = p; this.apply(state, true); setMode("mix"); }
      this.renderPresets();
    };
    const box = $("presetNew"), input = $("presetName");
    $("presetSave").onclick = () => { box.classList.remove("hidden"); input.value = $("preset").value; input.focus(); input.select(); };
    $("presetCancel").onclick = () => box.classList.add("hidden");
    box.onsubmit = e => {
      e.preventDefault(); const name = input.value.trim().slice(0, 60); if (!name) return;
      this.savePreset(name); box.classList.add("hidden");
    };
    $("presetDel").onclick = () => {
      const name = $("preset").value, old = this.presets;
      this.presets = old.filter(p => p.name !== name); saveSettings({ presets: this.presets }); this.renderPresets();
      toast(t("Ajustes borrados: ") + name, { label: t("Deshacer"), run: () => { this.presets = old; saveSettings({ presets: old }); this.renderPresets(); } });
    };
    this.renderPresets();
    setInterval(() => this.save(), 1500);
  },
};

function fmtTime(s) {
  s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
