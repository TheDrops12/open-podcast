// =====================================================================
//  Idiomas: el español es el texto original y aquí está su versión en inglés.
//  - t("texto")          traduce un texto de la interfaz
//  - tMsg("texto")       traduce lo que manda el servidor (etapas, avisos, errores)
//  - loc(grupo, clave)   traduce la guía del ecualizador (EN_EQ)
//  - data-i18n           marca en el HTML los elementos que se traducen
//  El servidor pone en data-lang el idioma guardado; "system" usa el del equipo.
// =====================================================================
const EN = {
  // cabecera
  "Conectando…": "Connecting…",
  "Sin conexión con el servidor": "Can't reach the server",
  "Tema": "Theme", "Idioma": "Language",
  "Tema del sistema": "System theme", "Tema claro": "Light theme", "Tema oscuro": "Dark theme",
  "Voz de estudio desde cualquier grabación. Todo se procesa en tu equipo.":
    "Studio-quality voice from any recording. Everything is processed on your computer.",
  "No se pudieron guardar los ajustes": "Couldn't save your settings",
  // actualizaciones
  "Hay una versión nueva:": "A new version is available:",
  "Descargar": "Download", "Ver novedades": "What's new", "Omitir esta versión": "Skip this version",
  "Avisar si hay una versión nueva": "Tell me when there's a new version",
  "Buscar ahora": "Check now", "Ya tienes la última versión": "You have the latest version",
  "No se pudo buscar. Revisa tu conexión o inténtalo más tarde": "Couldn't check. Check your connection or try again later",
  // subida
  "Elegir archivo de audio": "Choose an audio file",
  "Arrastra tus audios o videos aquí": "Drop your audio or video here",
  "o haz clic para elegir · MP3, WAV, M4A, FLAC, OGG, MP4…": "or click to choose · MP3, WAV, M4A, FLAC, OGG, MP4…",
  "listo para procesar": "ready to process",
  "Tono de la voz mejorada": "Enhanced voice tone",
  "Sin perfil (solo brillo y limpieza)": "No profile (brightness and cleanup only)",
  "Podcast profesional": "Professional podcast", "Como Adobe Podcast": "Like Adobe Podcast",
  "Procesar": "Process",
  // reconstrucción de voz
  "Reconstruir voz": "Rebuild voice", "Descargar modelo (1 GB)": "Download model (1 GB)",
  "convierte un micrófono barato en uno de estudio": "turns a cheap microphone into a studio one",
  "quita los que ya no uses": "remove the ones you no longer need",
  "Limpieza avanzada": "Advanced cleaning", "Descargar modelo (0,5 GB)": "Download model (0.5 GB)",
  "saca más ruido y la voz se entiende mejor": "removes more noise and makes speech clearer",
  "Descargando el modelo…": "Downloading the model…",
  "No se pudo descargar. Revisa tu conexión e inténtalo de nuevo.": "Couldn't download it. Check your connection and try again.",
  "Modelo listo: ya puedes procesar tu audio": "Model ready: you can now process your audio",
  "Reconstruyendo la voz con IA": "Rebuilding the voice with AI",
  "La IA vuelve a crear tu voz como grabada con un micrófono de estudio. Al 0% usa tu grabación limpia.":
    "AI recreates your voice as if recorded with a studio microphone. At 0% it uses your cleaned recording.",
  // fila, historial y varios a la vez
  "archivos": "files", "listos para procesar": "ready to process",
  "Tus audios": "Your audio", "Ocupan": "Using", "Elegir": "Select", "Elegir todos": "Select all",
  "Ajustes": "Settings", "Los de cada audio": "Each file's own", "Video (MP4)": "Video (MP4)",
  "Guardar elegidos": "Save selected", "Guardando": "Saving", "Guardados: ": "Files saved: ",
  "Abrir": "Open", "Cancelar": "Cancel", "Quitar": "Remove",
  "¿Quitar de la lista? Tu archivo original no se borra.": "Remove from the list? Your original file is kept.",
  "Se interrumpió al cerrar la app": "Interrupted when the app was closed",
  "El archivo no tiene sonido": "The file has no sound",
  // edición
  "Empezar aquí": "Start here", "Terminar aquí": "End here", "Quitar recorte": "Undo trim",
  "Quita todo lo que está antes del cursor": "Removes everything before the cursor",
  "Quita todo lo que está después del cursor": "Removes everything after the cursor",
  "Silencios": "Silences", "Sin tocar": "Leave as is", "Acortar los de más de 2 s": "Shorten those over 2 s",
  "Acortar los de más de 1 s": "Shorten those over 1 s", "Ritmo ágil": "Fast pace",
  "Igualar voces": "Even out voices",
  "Si una persona habla más fuerte que otra, las deja parejas": "If one person is louder than another, brings them to the same level",
  "Quedará de": "Will be", "El recorte no deja audio": "The trim leaves no audio",
  "Mis ajustes": "My settings", "Elegir ajustes…": "Choose settings…", "Guardar ajustes…": "Save settings…",
  "Nombre de los ajustes": "Settings name", "Guardar": "Save", "Deshacer": "Undo",
  "Ajustes guardados: ": "Settings saved: ", "Ajustes borrados: ": "Settings deleted: ",
  // progreso
  "Separar música": "Separate music", "Limpiar voz": "Clean voice",
  "Mejorar tono": "Enhance tone", "Preparar mezclador": "Prepare mixer",
  "Subiendo…": "Uploading…",
  "Cargando capas en el mezclador…": "Loading layers into the mixer…",
  "¡Listo! Mueve las perillas mientras suena.": "Done! Turn the knobs while it plays.",
  "Error: ": "Error: ",
  "no se pudieron cargar las capas: ": "couldn't load the layers: ",
  // reproductor y perillas
  "Reproducir o pausar": "Play or pause",
  "Original": "Original", "Mejorado": "Enhanced",
  "Sacar ruido": "Remove noise", "Sacar música": "Remove music", "Mejorar voz": "Enhance voice",
  "Quita el ruido de fondo, el eco de la sala y los ruidos cercanos. Al 100% queda solo la voz; un poco menos deja un ambiente natural.":
    "Removes background noise, room echo and nearby sounds. At 100% only the voice remains; a little less keeps a natural ambience.",
  "Quita la música de fondo. Bájalo si quieres conservar la música detrás de la voz.":
    "Removes background music. Turn it down to keep the music behind the voice.",
  "Tono de estudio: brillo, cuerpo y ecualización hacia el tono elegido. Al 0% la voz queda limpia pero con su tono original.":
    "Studio tone: brightness, body and equalization towards the chosen tone. At 0% the voice is clean but keeps its original tone.",
  // guardar
  "Volumen": "Loudness", "Formato": "Format",
  "Natural · -21 LUFS (como Adobe)": "Natural · -21 LUFS (like Adobe)",
  "Redes · -14 LUFS (YouTube, Instagram)": "Social · -14 LUFS (YouTube, Instagram)",
  "WAV (máxima calidad)": "WAV (best quality)",
  "Guardar como…": "Save as…", "Preparando…": "Preparing…",
  "Guardado: ": "Saved: ", "Descarga lista: ": "Download ready: ",
  " · Ojo: quedó en silencio": " · Heads up: it came out silent",
  "Abrir carpeta": "Open folder",
  "No se pudo guardar: ": "Couldn't save: ",
  // ecualizador
  "Ecualizador": "Equalizer", "Activado": "On", "Restablecer": "Reset",
  "Barras de ganancia": "Gain sliders",
  "Haz doble clic en la curva para añadir una banda.": "Double-click the curve to add a band.",
  "Frecuencia": "Frequency", "Ganancia": "Gain", "Activa": "On",
  "Escuchar sola": "Solo", "Escucha solo esta zona para localizar problemas": "Listen to this range only, to track down problems",
  "Borrar": "Delete", "Borrar banda (Supr)": "Delete band (Del)",
  "estás en": "you're at", "Súbelo": "Boost it", "Bájalo": "Cut it", "Cuidado:": "Careful:",
  "Máximo de bandas: ": "Maximum number of bands: ",
  // servidor
  "En cola": "Queued", "Decodificando": "Decoding", "Separando la música": "Separating the music",
  "Limpiando la voz con IA": "Cleaning the voice with AI", "Mejorando el tono": "Enhancing the tone",
  "Midiendo volumen": "Measuring loudness", "Listo": "Done",
  "Procesador (CPU)": "Processor (CPU)",
  "Limpieza de voz en CPU": "Voice cleanup on CPU", "Separación de música en CPU": "Music separation on CPU",
  "Audio demasiado corto": "Audio is too short",
  "Perfil no encontrado": "Profile not found",
  "No existe": "Not found", "Formato no válido": "Invalid format", "Aún no está listo": "Not ready yet",
  "falló la preparación del audio": "the audio could not be prepared",
  "El audio ya no está disponible": "The audio is no longer available",
  "El archivo aún no está listo": "The file isn't ready yet",
  "No se encontró ffmpeg. Instálalo y asegúrate de que esté en el PATH.": "ffmpeg was not found. Install it and make sure it is in the PATH.",
  "ffmpeg falló:": "ffmpeg failed:",
};

// textos con etiquetas: van por clave (data-i18n="@clave")
const EN_HTML = {
  eqHint: `Drag the points (frequency ↔, gain ↕) · <kbd>wheel</kbd> over a point: width (Q) ·
      <kbd>double-click</kbd> the curve: new band · <kbd>double-click</kbd> a point: back to 0 dB ·
      <kbd>right-click</kbd> or <kbd>Del</kbd>: delete · <kbd>Shift</kbd>: fine adjustment.`,
  footer: `The knobs and equalizer work live: audio is only processed when you save · <kbd>Space</kbd> plays or pauses`,
};

const EN_EQ = {
  zones: {
    rumble: { name: "Rumble",
      what: "The deepest lows. They add almost nothing to a voice: this is where desk bumps, air conditioning, traffic and the air bursts of “P” and “B” live.",
      up: "almost never on a voice. Only if you want a very deep radio-announcer sound and the audio is clean.",
      down: "if you hear bumps, low hums or a boomy voice. A high-pass between 60 and 90 Hz works very well here.",
      care: "Boosting it a lot makes the audio sound bloated and small speakers distort." },
    body: { name: "Body",
      what: "The weight and warmth of the voice: what makes it sound full and close, especially deeper voices.",
      up: "if the voice sounds thin, distant or like a phone call.",
      down: "if it sounds bloated or has “proximity effect” (you spoke too close to the microphone).",
      care: "At +4 dB or more the voice starts to sound muffled." },
    mud: { name: "Mud",
      what: "The range that muddies things up. When it builds up, the voice sounds dull and blurry, as if in a small room.",
      up: "rarely. Only if the voice became hollow after cutting “Body”.",
      down: "if it sounds dull, boxed-in or undefined. Cutting 2–4 dB with a wide bell usually clears it up a lot.",
      care: "Cut too much and the voice loses body and sounds metallic." },
    box: { name: "Nasal / boxy",
      what: "The nasal or “cardboard box” tone. Cheap microphones and untreated rooms tend to exaggerate it.",
      up: "if the voice gets lost behind background music: a bit of this range brings it forward.",
      down: "if it sounds nasal, tinny, or like a phone or megaphone. Tip: boost a narrow bell a lot, move it until it sounds worst, then cut there.",
      care: "This range is very sensitive: 1–3 dB is usually enough." },
    clarity: { name: "Clarity",
      what: "Intelligibility: the consonants (T, K, P, D) that make every word understandable.",
      up: "if the words are hard to understand or the voice sounds like it's behind a curtain.",
      down: "if it sounds harsh or gets tiring to listen to for long.",
      care: "The ear is most sensitive here: any excess quickly becomes tiring." },
    presence: { name: "Presence",
      what: "What puts the voice up front, as if the person were right next to you.",
      up: "if the voice sounds distant or is masked by other sounds.",
      down: "if it sounds aggressive, shrill or metallic.",
      care: "Together with “Sibilance”, this is what makes a voice annoying the fastest." },
    sibilance: { name: "Sibilance",
      what: "Where S, Z, SH and CH live. If they whistle or sting the ear, the problem is here.",
      up: "almost never. Only if the voice became very dull and the S sounds can't be made out.",
      down: "if the “S” sounds whistle, especially on headphones. Use “Solo” with a narrow bell to find the exact whistle and cut it by 3–6 dB.",
      care: "Cutting too much makes the person sound as if they had a lisp." },
    air: { name: "Air",
      what: "The sparkle and the “high quality” or expensive-microphone feel. It's what Adobe Podcast adds the most.",
      up: "if the voice sounds dull or dated. A high shelf of +2 to +4 dB gives a modern, open sound.",
      down: "if you hear hiss or high-pitched background noise. A low-pass at 16–18 kHz also helps.",
      care: "If the original audio was poor quality, boosting this also boosts the hiss." },
  },
  types: {
    peaking: { name: "Bell", help: "Boosts or cuts a range around the frequency. Q sets the width: low = gentle and musical, high = surgical." },
    lowshelf: { name: "Low shelf", help: "Boosts or cuts everything below the frequency, like the “bass” control on a stereo." },
    highshelf: { name: "High shelf", help: "Boosts or cuts everything above the frequency, like a “treble” control." },
    highpass: { name: "High-pass", help: "Removes everything below the frequency. It's the most used filter on voices: it removes rumble and bumps without touching the voice." },
    lowpass: { name: "Low-pass", help: "Removes everything above the frequency. Useful for getting rid of very high hiss." },
    notch: { name: "Notch", help: "Removes one very specific tone (a beep or a 50/60 Hz hum) without affecting the rest." },
  },
  fixes: {
    dull: { label: "Dull, no sparkle", msg: "I boosted “Clarity”, “Presence” and “Air” to open up the voice and make it brighter." },
    harsh: { label: "Shrill / whistling S", msg: "I cut “Sibilance” (where S and Z whistle) and a little “Presence” to soften it." },
    boxy: { label: "Boxy / tinny", msg: "I cut “Mud” and “Nasal / boxy”, the two ranges that sound like a small room or a phone." },
    thin: { label: "Thin, no body", msg: "I boosted “Body” to add weight and warmth." },
    boomy: { label: "Boomy / bumps", msg: "I turned “Rumble” into a high-pass at 90 Hz, which removes bumps and lows the voice doesn't need, and cut “Body” a little." },
    radio: { label: "Radio voice", msg: "Classic announcer curve: high-pass at 70 Hz, more body, less mud, and more clarity and air." },
  },
};

let LANG = "es";
function resolveLang() {
  const pref = document.documentElement.dataset.lang;
  LANG = pref === "es" || pref === "en" ? pref : /^es\b/i.test(navigator.language || "") ? "es" : "en";
  document.documentElement.lang = LANG;
}
function t(text) {
  if (LANG === "es") return text;
  if (!(text in EN)) console.warn("Sin traducir:", text);
  return EN[text] ?? text;
}
// Lo del servidor puede llevar un detalle detrás: "Limpieza de voz en CPU (RuntimeError)"
function tMsg(text) {
  if (LANG === "es" || !text) return text;
  if (text in EN) return EN[text];
  const key = Object.keys(EN).find(k => k.length > 8 && text.startsWith(k));
  return key ? EN[key] + text.slice(key.length) : text;
}
const loc = (group, key, src) => LANG === "es" ? src : { ...src, ...EN_EQ[group][key] };
const dec = s => LANG === "es" ? s.replace(".", ",") : s;   // coma o punto decimal

function translatePage() {
  for (const el of document.querySelectorAll("[data-i18n]")) {
    const key = el.dataset.i18n;
    el._es ??= el.innerHTML;
    if (key[0] === "@") el.innerHTML = LANG === "es" ? el._es : EN_HTML[key.slice(1)];
    else el.textContent = t(el._esText ??= el.textContent);
  }
  for (const el of document.querySelectorAll("[data-i18n-attr]"))
    for (const a of el.dataset.i18nAttr.split(" ")) el.setAttribute(a, t((el._esAttr ??= {})[a] ??= el.getAttribute(a)));
}
resolveLang();
