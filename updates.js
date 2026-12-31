// =====================================================================
//  Actualizaciones: pregunta a GitHub cuál es la última versión publicada y,
//  si es más nueva, muestra un aviso con la descarga para este equipo.
//  Solo se consulta un dato público: no se envía nada del usuario ni de sus
//  audios. Al abrir, si no hay internet, no se molesta con ningún mensaje.
// =====================================================================
const Updates = {
  repo: "TheDrops12/open-podcast",
  info: null,    // { version, edition, auto, skip }, lo manda el servidor
  found: null,   // { version, notes, download }

  start(info) {
    this.info = info;
    $("updAuto").checked = info.auto;
    $("updAuto").onchange = e => saveSettings({ updates: e.target.checked });
    $("updNow").onclick = () => this.check(true);
    $("updSkip").onclick = () => { saveSettings({ skip: this.found.version }); this.found = null; this.render(); };
    this.render();
    if (info.auto) this.check(false);
  },

  parse(tag) {  // "2.0 DEMO" va antes que "2.0.0"
    const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?( DEMO)?$/.exec(tag || "");
    return m && [+m[1], +m[2], +(m[3] || 0), m[4] ? 0 : 1];
  },
  newer(a, b) {  // ¿a es posterior a b?
    const x = this.parse(a), y = this.parse(b);
    if (!x || !y) return false;
    const i = x.findIndex((n, k) => n !== y[k]);
    return i >= 0 && x[i] > y[i];
  },

  async check(manual) {
    $("updNow").disabled = true;
    try {
      const r = await fetch(`https://api.github.com/repos/${this.repo}/releases/latest`,
        { headers: { Accept: "application/vnd.github+json" }, cache: "no-store", credentials: "omit",
          referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error("GitHub " + r.status);
      this.found = this.pick(await r.json(), manual);
      this.render();
      if (manual && !this.found) toast(t("Ya tienes la última versión"));
    } catch (err) {
      console.info("Actualizaciones:", err.message);
      if (manual) toast(t("No se pudo buscar. Revisa tu conexión o inténtalo más tarde"));
    } finally { $("updNow").disabled = false; }
  },

  pick(rel, manual) {
    const version = (rel.tag_name || "").replace(/^v/, ""), site = `https://github.com/${this.repo}/releases/`;
    if (!this.newer(version, this.info.version) || (!manual && version === this.info.skip)) return null;
    const ours = url => typeof url === "string" && url.startsWith(site);  // solo se abren enlaces del proyecto
    if (!ours(rel.html_url)) return null;
    let download = rel.html_url;
    if (this.info.edition) {
      const own = (rel.assets || []).find(a => a.name.endsWith("-" + this.info.edition))?.browser_download_url;
      if (ours(own)) download = own;
      else if (!manual) return null;  // el instalador de este equipo aún no está publicado: no se avisa
    }
    return { version, notes: rel.html_url, download };
  },

  render() {  // también al cambiar de idioma
    if (!this.info) return;
    $("version").textContent = "Open Podcast " + this.info.version;
    $("update").classList.toggle("hidden", !this.found);
    if (!this.found) return;
    $("updText").textContent = `${t("Hay una versión nueva:")} ${this.found.version}`;
    $("updGet").href = this.found.download;
    $("updNotes").href = this.found.notes;
  },
};
