// =====================================================================
//  Versión web: hace de "servidor" dentro del navegador. La pantalla es la
//  misma de la app de escritorio y sigue pidiendo /api/…; aquí se responde
//  sin que nada salga del equipo. Los audios quedan guardados en IndexedDB.
// =====================================================================
Object.assign(EN, {
  "En este dispositivo": "On this device", "Licencias": "Licenses",
  "Toca para elegir audios o videos": "Tap to choose audio or video",
  "MP3, WAV, M4A, grabaciones de voz, MP4…": "MP3, WAV, M4A, voice memos, MP4…",
  "Audio listo": "Audio ready",
  "No se pudo leer el sonido de este archivo": "Couldn't read the sound in this file",
  "En el teléfono, por ahora, hasta 10 minutos. Para audios más largos usa la app de PC.":
    "On phones, up to 10 minutes for now. For longer audio, use the desktop app.",
  "Falta espacio en este dispositivo": "This device is out of space",
  "La memoria del dispositivo no alcanzó. Prueba con un audio más corto.": "This device ran out of memory. Try a shorter audio.",
});

const Local = {
  touch: matchMedia("(pointer: coarse)").matches, maxPhone: 10 * 60,
  jobs: new Map(), finals: new Map(), queue: Promise.resolve(), worker: null, current: null,
  mix: { rebuild: 0, noise: 0.9, music: 1, enhance: 1 },

  // ---- datos guardados ----
  async open() {
    this.db = await new Promise((ok, no) => {
      const r = indexedDB.open("open-podcast", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("jobs", { keyPath: "id" }); r.result.createObjectStore("files"); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
    for (const j of await this.tx("jobs", "readonly", s => s.getAll())) {
      if (j.status === "running") Object.assign(j, { status: "error", error: "Se interrumpió al cerrar la app" });
      this.jobs.set(j.id, j);
    }
  },
  tx(store, mode, run) {
    return new Promise((ok, no) => {
      const x = this.db.transaction(store, mode), r = run(x.objectStore(store));
      x.oncomplete = () => ok(r?.result); x.onabort = x.onerror = () => no(x.error?.name === "QuotaExceededError" ? new Error("Falta espacio en este dispositivo") : x.error);
    });
  },
  saveJob(j) { return this.tx("jobs", "readwrite", s => s.put(j)); },
  file(id, name) { return this.tx("files", "readonly", s => s.get(`${id}/${name}`)); },
  settings() { try { return JSON.parse(localStorage.getItem("ajustes")) || {}; } catch (err) { return {}; } },

  // ---- proceso ----
  run(message, transfer, onStage) {
    const w = new Worker("worker.js", { type: "module" });
    const result = new Promise((ok, no) => {
      w.onmessage = ({ data }) => data.done ? ok(data.done) : data.error ? no(new Error(data.error)) : onStage?.(data);
      w.onerror = () => no(new Error("La memoria del dispositivo no alcanzó. Prueba con un audio más corto."));
      w.postMessage(message, transfer);
    }).finally(() => w.terminate());
    return { w, result };
  },
  // mono a 48 kHz, como en la app de escritorio
  async decode(file) {
    if (this.touch) {
      const url = URL.createObjectURL(file), a = new Audio(); a.preload = "metadata"; a.src = url;
      const secs = await new Promise(ok => { a.onloadedmetadata = () => ok(a.duration); a.onerror = () => ok(0); setTimeout(() => ok(0), 5000); });
      URL.revokeObjectURL(url);
      if (isFinite(secs) && secs > this.maxPhone) throw new Error("En el teléfono, por ahora, hasta 10 minutos. Para audios más largos usa la app de PC.");
    }
    let buf;
    try { buf = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer()); }
    catch (err) { throw new Error("No se pudo leer el sonido de este archivo"); }
    const n = buf.numberOfChannels, x = buf.getChannelData(0).slice();
    for (let c = 1; c < n; c++) { const d = buf.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i]; }
    if (n > 1) for (let i = 0; i < x.length; i++) x[i] /= n;
    return { audio: x, channels: Math.min(n, 2) };
  },
  async process(j, file, profile) {
    if (!this.jobs.has(j.id)) return;  // se quitó de la lista antes de empezar
    let lock = null;
    try {
      lock = await navigator.wakeLock?.request("screen").catch(() => null);  // que no se apague la pantalla a mitad de camino
      Object.assign(j, { stage: "Decodificando", progress: .02 });
      const { audio, channels } = await this.decode(file);
      const model = profile ? await (await this.net(`perfiles/${profile}.json`)).json() : null;
      if (!this.jobs.has(j.id)) return;
      const { w, result } = this.run({ task: "analyze", audio, profile: model }, [audio.buffer], s => Object.assign(j, s));
      this.current = { id: j.id, w };
      const { files, meta } = await result;
      if (!this.jobs.has(j.id)) return;
      await this.tx("files", "readwrite", s => { for (const k in files) s.put(files[k], `${j.id}/${k}`); });
      Object.assign(j, { status: "done", stage: "Listo", progress: 1, meta: { ...meta, channels, no_music: true },
        size: Object.values(files).reduce((n, b) => n + b.size, 0) });
    } catch (err) { Object.assign(j, { status: "error", error: err.message }); }
    finally { this.current = null; lock?.release(); }
    if (this.jobs.has(j.id)) await this.saveJob(j).catch(() => {});
  },
  // lee una capa por partes, directo a la memoria del reproductor
  async layer(ctx, id, name) {
    const blob = await this.file(id, name), size = 1 << 23, out = ctx.createBuffer(1, Math.max(1, (blob.size - 44) / 4), 48000);
    for (let o = 44; o < blob.size; o += size) out.copyToChannel(new Float32Array(await blob.slice(o, o + size).arrayBuffer()), 0, (o - 44) / 4);
    return out;
  },
  async remove(id) {
    this.jobs.delete(id); this.finals.delete(id);
    if (this.current?.id === id) this.current.w.terminate();
    await this.tx("files", "readwrite", s => s.delete(IDBKeyRange.bound(id + "/", id + "0")));
    await this.tx("jobs", "readwrite", s => s.delete(id));
  },

  // ---- guardar ----
  // En el teléfono se abre el menú de compartir (Guardar en Archivos, WhatsApp…); en una computadora, se descarga
  async save(id, name, note) {
    const blob = this.finals.get(id), file = new File([blob], name, { type: blob.type });
    if (this.touch && navigator.canShare?.({ files: [file] })) {
      const share = () => navigator.share({ files: [file] });
      try { await share(); } catch (err) {
        if (err.name !== "NotAllowedError") throw err;  // pasó mucho tiempo desde el toque: hace falta otro
        toast(t("Audio listo") + note, { label: t("Guardar"), stay: true, run: () => share().catch(() => {}) });
      }
      return;
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(t("Descarga lista: ") + name + note);
  },

  // ---- las mismas rutas que app/server.py ----
  async api(path, init = {}) {
    await this.ready;
    const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
    const missing = () => json({ detail: "No existe" }, 404), method = init.method || "GET", [, , what, id, act] = path.split("/");
    if (what === "status") return json({ device: { label: "En este dispositivo", notes: [] }, profiles: ["podcast", "adobe"], default_mix: this.mix,
      remove_range_db: 45, models: { clean: null, rebuild: null }, presets: this.settings().presets || [], update: { version: APP_VERSION, edition: "", auto: false, skip: "" } });
    if (what === "settings") { localStorage.setItem("ajustes", JSON.stringify({ ...this.settings(), ...JSON.parse(init.body) })); return json({}); }
    if (what === "enhance") {
      const file = init.body.get("file"), j = { id: Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, "0")).join(""),
        name: file.name, status: "running", stage: "En cola", progress: 0, created: Date.now() / 1000 };
      this.jobs.set(j.id, j); await this.saveJob(j);
      this.queue = this.queue.then(() => this.process(j, file, init.body.get("profile")));
      navigator.storage?.persist?.();  // que el sistema no borre los audios por su cuenta
      return json(j);
    }
    if (what !== "jobs") return missing();
    if (!id) return json([...this.jobs.values()].sort((a, b) => b.created - a.created).map(({ meta, state, ...j }) => ({ ...j, duration: meta?.duration })));
    const j = this.jobs.get(id); if (!j) return missing();
    if (method === "DELETE") { await this.remove(id); return json({ ok: true }); }
    if (!act) return json(j);
    if (act === "state") { j.state = JSON.parse(init.body); await this.saveJob(j); return json({ ok: true }); }
    if (act === "level") return new Response(await this.file(id, "level.f32"));
    if (act === "render") {
      const files = { level: await this.file(id, "level.f32") }; for (const k of ["voice", "enh", "noise"]) files[k] = await this.file(id, k);
      try {
        const { blob, silent } = await this.run({ task: "render", files, req: JSON.parse(init.body), channels: j.meta.channels }).result;
        this.finals.clear(); this.finals.set(id, blob); return json({ ok: true, silent });
      } catch (err) { return json({ detail: err.message }, 500); }
    }
    if (act === "final" && this.finals.has(id)) return new Response(this.finals.get(id));
    return missing();
  },

  init() {
    this.net = window.fetch.bind(window); this.ready = this.open();
    window.fetch = (url, init) => typeof url === "string" && url.startsWith("/api/") ? this.api(url.split("?")[0], init) : this.net(url, init);
    if (navigator.audioSession) navigator.audioSession.type = "playback";  // en iPhone, que suene aunque esté en silencio
    if (this.touch) {
      document.getElementById("dropTitle").textContent = "Toca para elegir audios o videos";
      document.getElementById("dropSub").textContent = "MP3, WAV, M4A, grabaciones de voz, MP4…";
    }
    if ("serviceWorker" in navigator && location.hostname !== "localhost") navigator.serviceWorker.register("sw.js").catch(() => {});  // sin esto, solo no abre sin internet
  },
};
window.Local = Local;
Local.init();
