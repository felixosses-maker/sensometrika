(function (global) {
  "use strict";

  function limpiarRut(rut) {
    return String(rut || "").replace(/[^0-9Kk]/g, "").toUpperCase() || "SINRUT";
  }

  function sanitizarParte(valor) {
    return String(valor || "").trim().replace(/[^A-Za-z0-9_-]/g, "_");
  }

  function parseJsonSafe(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_e) {
      return fallback;
    }
  }

  function setItemSafe(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function existeCheckpoint(cleanR, scopes, hito) {
    return scopes.some((sc) =>
      Boolean(localStorage.getItem(`sensometrika_cp_${cleanR}_${sc}_${hito}`)) ||
      Boolean(localStorage.getItem(`smk_psicosensometrico_${cleanR}_${sc}_${hito}`))
    );
  }

  function capturarFrameVideo(videoEl) {
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = videoEl.videoWidth;
      canvas.height = videoEl.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.8);
    } catch (_e) {
      return null;
    }
  }

  function metadatoLigero(registro) {
    const { imagen, ...resto } = registro;
    return {
      ...resto,
      tieneImagen: Boolean(imagen)
    };
  }

  /**
   * Captura un checkpoint específico (2 = intermedio, 3 = cierre) con su propia hora real,
   * independiente del módulo ejecutado según el perfil del evaluado.
   */
  async function capturarCheckpoint(numCheckpoint, { videoEl, rut, sessionId, scopes = [], moduloOrigen = "" } = {}) {
    const num = Number(numCheckpoint);
    if (num !== 2 && num !== 3) return null;

    const cleanR = limpiarRut(rut);
    const ses = sanitizarParte(sessionId);
    if (!ses) return null;

    const hito = `cp${num}`;
    const scopesSanitizados = Array.isArray(scopes)
      ? scopes.map((s) => sanitizarParte(s)).filter(Boolean)
      : [];
    const listaScopes = Array.from(new Set([ses, ...scopesSanitizados]));

    if (existeCheckpoint(cleanR, listaScopes, hito)) {
      return null;
    }

    const imagen = capturarFrameVideo(videoEl);
    if (!imagen) return null;

    const ahora = new Date();
    const registro = {
      checkpoint: hito,
      imagen,
      timestamp: ahora.toLocaleString("es-CL", { hour12: false }),
      fechaISO: ahora.toISOString(),
      session: ses,
      moduloOrigen: String(moduloOrigen || "").trim() || "sesion_perfil"
    };

    for (const sc of listaScopes) {
      setItemSafe(`sensometrika_cp_${cleanR}_${sc}_${hito}`, JSON.stringify(registro));
      setItemSafe(`smk_psicosensometrico_${cleanR}_${sc}_${hito}`, JSON.stringify(registro));
    }

    const sesRaw = parseJsonSafe(localStorage.getItem("sensometrika_psico_sesion"), {});
    const sesObj = sesRaw && typeof sesRaw === "object" && !Array.isArray(sesRaw) ? { ...sesRaw } : {};
    if (!sesObj.session || sanitizarParte(sesObj.session) === ses) {
      const meta = metadatoLigero(registro);
      sesObj.session = sesObj.session || ses;
      sesObj.sessionId = ses;
      sesObj.checkpoints = sesObj.checkpoints && typeof sesObj.checkpoints === "object"
        ? { ...sesObj.checkpoints }
        : {};
      sesObj.checkpoints[hito] = meta;
      if (num === 3) {
        sesObj.checkpoints.cp3_cierre = { ...meta, completado: true };
      }
      setItemSafe("sensometrika_psico_sesion", JSON.stringify(sesObj));
    }

    return registro;
  }

  /**
   * Evalúa el avance de la sesión para el perfil actual (sin depender de un módulo concreto):
   * - CP2 al alcanzar >= 50% de las etapas requeridas del perfil.
   * - CP3 al completar todas las etapas o cerrar la sesión.
   */
  async function evaluarYCapturar({
    videoEl,
    rut,
    sessionId,
    scopes = [],
    pasosCompletados,
    pasosTotales,
    cerrandoSesion = false,
    moduloOrigen = ""
  } = {}) {
    const total = Number(pasosTotales) || 0;
    const hechos = Number(pasosCompletados) || 0;
    if (total <= 0) return { cp2: null, cp3: null };

    const avance = hechos / total;
    let cp2 = null;
    let cp3 = null;

    if (avance >= 0.5 && hechos < total) {
      cp2 = await capturarCheckpoint(2, { videoEl, rut, sessionId, scopes, moduloOrigen });
    }

    if (Boolean(cerrandoSesion) || hechos >= total) {
      cp3 = await capturarCheckpoint(3, { videoEl, rut, sessionId, scopes, moduloOrigen });
    }

    return { cp2, cp3 };
  }

  global.SmkPsicoCheckpoints = {
    capturarCheckpoint,
    evaluarYCapturar
  };
})(window);