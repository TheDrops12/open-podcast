// =====================================================================
//  Modelos de IA que no vienen en el instalador, por su tamaño. Aquí se
//  ofrecen, se descargan una sola vez y se ve el avance.
// =====================================================================
const Models = {
  info: {},  // clean y rebuild: { ready, state, progress } o null si este equipo no lo puede usar
  ready: {
    clean: "saca más ruido y la voz se entiende mejor",
    rebuild: "convierte un micrófono barato en uno de estudio",
  },

  show(info) {
    this.info = info;
    for (const b of document.querySelectorAll("#models [data-get]")) b.onclick = () => this.download(b.dataset.get);
    this.render(); this.follow();
  },
  async download(name) {
    this.info[name].state = "running"; this.render();
    try { this.info = await (await fetch(`/api/models/${name}`, { method: "POST" })).json(); }
    catch (err) { this.info[name].state = "error"; }
    this.render(); this.follow();
  },
  follow() {
    clearTimeout(this.timer);
    const before = Object.keys(this.info).filter(n => this.info[n]?.state === "running");
    if (!before.length) return;
    this.timer = setTimeout(async () => {
      try { this.info = await (await fetch("/api/models")).json(); } catch (err) { /* se reintenta */ }
      this.render(); this.follow();
      if (before.some(n => this.info[n]?.ready)) toast(t("Modelo listo: ya puedes procesar tu audio"));
    }, 700);
  },
  render() {  // también al cambiar de idioma
    for (const [name, m] of Object.entries(this.info)) {
      const row = document.querySelector(`#models [data-model=${name}]`);
      row.classList.toggle("hidden", !m);
      if (!m) continue;
      row.querySelector("[data-get]").classList.toggle("hidden", m.ready || m.state === "running");
      row.querySelector(".info").textContent = m.state === "running" ? `${t("Descargando el modelo…")} ${Math.round(m.progress * 100)}%`
        : m.state === "error" ? t("No se pudo descargar. Revisa tu conexión e inténtalo de nuevo.")
        : (m.ready ? "✓ " : "") + t(this.ready[name]);
    }
    $("stepRebuild").classList.toggle("hidden", !this.info.rebuild?.ready);
  },
};
