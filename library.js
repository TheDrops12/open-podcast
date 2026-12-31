// =====================================================================
//  Tus audios: la fila de los que se están procesando y el historial de los
//  anteriores, para volver a abrirlos sin esperar o guardar varios de una vez.
// =====================================================================
const Library = {
  jobs: [], checked: new Set(), auto: null,  // auto: el que se abre solo al terminar

  async refresh() {
    clearTimeout(this.timer);
    try { this.jobs = await (await fetch("/api/jobs")).json(); } catch (err) { /* se reintenta */ }
    this.render();
    const mine = this.auto && this.jobs.find(j => j.id === this.auto);
    if (mine) showJobProgress(mine);
    if (mine && mine.status !== "running") { this.auto = null; if (mine.status === "done") openJob(mine.id); }
    if (this.jobs.some(j => j.status === "running")) this.timer = setTimeout(() => this.refresh(), 700);
  },

  // solo se rehace la lista si cambió algo, para no perder el foco del teclado
  render(force) {
    const key = JSON.stringify([this.jobs, [...this.checked], window.job?.id, LANG]);
    if (!force && key === this.key) return;
    this.key = key;
    $("library").classList.toggle("hidden", !this.jobs.length);
    const focus = document.activeElement?.closest?.("#libRows [data-act]"), again = focus && [focus.closest("li").dataset.id, focus.dataset.act];
    $("libRows").replaceChildren(...this.jobs.map(j => this.row(j)));
    if (again) $("libRows").querySelector(`[data-id="${again[0]}"] [data-act="${again[1]}"]`)?.focus();
    const total = this.jobs.reduce((n, j) => n + (j.size || 0), 0), done = this.jobs.filter(j => j.status === "done");
    $("libSize").textContent = total ? `${t("Ocupan")} ${fmtSize(total)}` + (total > 1e10 ? ` · ${t("quita los que ya no uses")}` : "") : "";
    for (const id of this.checked) if (!done.some(j => j.id === id)) this.checked.delete(id);
    $("batch").classList.toggle("hidden", done.length < 2);
    $("libAll").checked = done.length > 0 && this.checked.size === done.length;
    $("libSave").disabled = !this.checked.size || this.saving;
    $("libSave").textContent = this.checked.size ? `${t("Guardar elegidos")} (${this.checked.size})` : t("Guardar elegidos");
  },

  row(j) {
    const li = document.createElement("li"), name = j.name || "audio", done = j.status === "done";
    li.dataset.id = j.id; li.className = j.status + (window.job?.id === j.id ? " open" : "");
    const pick = document.createElement("input");
    pick.type = "checkbox"; pick.disabled = !done; pick.checked = this.checked.has(j.id); pick.dataset.act = "pick";
    pick.setAttribute("aria-label", `${t("Elegir")} ${name}`);
    pick.onchange = () => { this.checked[pick.checked ? "add" : "delete"](j.id); this.render(); };
    const title = document.createElement("span"); title.className = "name"; title.textContent = name; title.title = name;
    const info = document.createElement("span"); info.className = "info";
    info.textContent = done ? [fmtTime(j.duration || 0), new Date(j.created * 1000).toLocaleDateString(LANG, { day: "numeric", month: "short" })].join(" · ")
      : j.status === "error" ? "Error: " + tMsg(j.error || "") : tMsg(j.stage) + (j.progress ? ` ${Math.round(j.progress * 100)}%` : "");
    const button = (label, act, run) => {
      const b = document.createElement("button"); b.className = "ghost small"; b.textContent = t(label); b.dataset.act = act;
      b.setAttribute("aria-label", `${t(label)} ${name}`); b.onclick = run; return b;
    };
    li.append(pick, title, info);
    if (done) li.append(button("Abrir", "open", () => openJob(j.id)));
    li.append(button(j.status === "running" ? "Cancelar" : "Quitar", "del", () => this.remove(j)));
    return li;
  },

  // Quitar un audio ya procesado se confirma con un segundo clic en el aviso
  remove(j) {
    const run = async () => {
      await fetch("/api/jobs/" + j.id, { method: "DELETE" });
      this.checked.delete(j.id);
      if (this.auto === j.id) { this.auto = null; hideProgress(); }
      if (window.job?.id === j.id) closeJob();
      this.refresh();
    };
    if (j.status !== "done") return run();
    toast(t("¿Quitar de la lista? Tu archivo original no se borra."), { label: t("Quitar"), run });
  },

  async saveChecked() {
    const api = window.pywebview && window.pywebview.api, want = $("batchFmt").value, preset = Editor.find($("batchPreset").value);
    const ids = this.jobs.filter(j => this.checked.has(j.id)).map(j => j.id);
    await Editor.save();
    if (api) {
      const res = await api.choose_folder();
      if (!res.ok) return;
    }
    this.saving = true; $("libSave").disabled = true;
    let ok = 0, last = null; const failed = [];
    for (const [i, id] of ids.entries()) {
      $("batchMsg").textContent = `${t("Guardando")} ${i + 1}/${ids.length}…`;
      let j = null;
      try {
        j = await (await fetch("/api/jobs/" + id)).json();
        let state = { ...defaultState(j.meta), ...(j.state || {}) };
        if (preset) state = { ...state, ...preset, trim: state.trim };
        const fmt = want === "mp4" && !j.meta.fps ? "wav" : want;  // un audio no puede salir como video
        const r = await fetch(`/api/jobs/${id}/render`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(renderBody(state, j.meta, fmt)) });
        if (!r.ok) throw new Error((await r.json()).detail || r.statusText);
        if (api) {
          const res = await api.save_in_folder(id, LANG);
          if (!res.ok) throw new Error(res.error);
          last = res.path;
        } else {
          const a = document.createElement("a"); a.href = `/api/jobs/${id}/final?lang=${LANG}&t=${Date.now()}`; a.download = ""; a.click();
          await new Promise(r => setTimeout(r, 400));  // el navegador descarta descargas demasiado seguidas
        }
        ok++;
      } catch (err) { failed.push(`${j?.name || id}: ${tMsg(err.message)}`); }
    }
    this.saving = false; this.render(true);
    $("batchMsg").textContent = failed.length ? `${t("No se pudo guardar: ")}${failed.join(" · ")}` : "";
    if (ok) toast(`${t("Guardados: ")}${ok}`, last && { label: t("Abrir carpeta"), run: () => api.show_in_folder(last) });
  },

  init() {
    $("libAll").onchange = e => {
      this.checked = new Set(e.target.checked ? this.jobs.filter(j => j.status === "done").map(j => j.id) : []); this.render();
    };
    $("libSave").onclick = () => this.saveChecked();
    this.refresh();
  },
};
const fmtSize = n => n > 1e9 ? dec((n / 1e9).toFixed(1)) + " GB" : Math.round(n / 1e6) + " MB";
