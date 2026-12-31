// Procesa fuera de la pantalla para que no se trabe. Se crea uno por tarea: al terminar, el equipo recupera la memoria.
import { Cleaner } from "./clean.js";
import { analyze, render, wav } from "./audio.js";

const samples = async blob => new Float32Array(await blob.arrayBuffer(), 44);

onmessage = async ({ data }) => {
  try {
    if (data.task === "analyze") {
      const model = await fetch("clean.bin"); if (!model.ok) throw new Error("No se pudo descargar. Revisa tu conexión e inténtalo de nuevo.");
      const { stems, level, meta } = await analyze(data.audio, await Cleaner.create(await model.arrayBuffer()), data.profile,
        (stage, progress) => postMessage({ stage, progress }));
      const files = { "level.f32": new Blob([level]) };
      for (const k of Object.keys(stems)) { files[k] = wav(stems[k], 1, true); stems[k] = null; }
      postMessage({ done: { files, meta } });
    } else {
      const { voice, enh, noise, level } = data.files;
      const { audio, silent } = render({ voice: await samples(voice), enh: await samples(enh), noise: await samples(noise) },
        new Float32Array(await level.arrayBuffer()), data.req);
      postMessage({ done: { blob: wav(audio, data.channels), silent } });
    }
  } catch (err) { postMessage({ error: err.message || String(err) }); }
};
