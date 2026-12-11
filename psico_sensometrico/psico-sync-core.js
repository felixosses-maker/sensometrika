(function () {
  "use strict";

  const STORAGE_KEYS = {
    EMPRESA: "smk_psico_consola_empresa",
    NOMINA: "smk_psico_consola_nomina",
    ULTIMO_INFORME: "smk_psico_ultimo_informe",
    COLA_CORREOS: "smk_psico_cola_correos"
  };

  function parseJsonSafe(raw, fallback = null) {
    if (!raw) return fallback;
    if (typeof raw === "object") return raw;
    try {
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function storageSetSafe(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function storageRemoveSafe(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function limpiarRut(rut) {
    return String(rut || "").replace(/[^0-9Kk]/g, "").toUpperCase();
  }

  function formatearRutChileno(valor) {
    const limpio = limpiarRut(valor);
    if (!limpio) return "";
    if (limpio.length === 1) return limpio;
    const cuerpo = limpio.slice(0, -1).slice(0, 8).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${cuerpo}-${limpio.slice(-1)}`;
  }

  function sanitizarParteClave(valor) {
    return String(valor || "").replace(/[^A-Za-z0-9_-]/g, "_");
  }

  function normalizarSessionId(rawSession, rut) {
    const cRut = limpiarRut(rut);
    let s = String(rawSession || "").trim();
    if (!s) {
      return cRut ? `SESION_PSICO_${cRut}_LOCAL` : "SESION_PSICO_LOCAL";
    }
    if (s.startsWith("SESION_B2B_")) {
      s = s.replace(/^SESION_B2B_/, "SESION_PSICO_");
    }
    return s;
  }

  function claveEstadoTrabajador(rut, sessionId, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const scopeLimpio = sanitizarParteClave(runScope);
    return scopeLimpio
      ? `smk_psico_estado_${cRut}_${sId}_${scopeLimpio}`
      : `smk_psico_estado_${cRut}_${sId}`;
  }

  function claveHdvTrabajador(rut, sessionId, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const scopeLimpio = sanitizarParteClave(runScope);
    return scopeLimpio
      ? `smk_psicosensometrico_${cRut}_${sId}_${scopeLimpio}_hdv`
      : `smk_psicosensometrico_${cRut}_${sId}_hdv`;
  }

  function claveInformeFolio(folio) {
    return `smk_psico_informe_${String(folio || "").trim()}`;
  }

  function prioridadEstado(estado) {
    const e = String(estado || "").toUpperCase();
    if (e === "EJECUTADO" || e === "APROBADO" || e === "CON OBSERVACIONES" || e === "REPROBADO / NO CONCLUYENTE") return 3;
    if (e === "EN_EJECUCION" || e === "EN EVALUACIÓN") return 2;
    return 1;
  }

  function resumenLigeroHdv(hdvObj) {
    if (!hdvObj || typeof hdvObj !== "object") return hdvObj;
    const { adjuntos, ...resto } = hdvObj;
    if (!Array.isArray(adjuntos)) {
      return {
        ...resto,
        totalAdjuntos: typeof resto.totalAdjuntos === "number" ? resto.totalAdjuntos : 0,
        cantidadFotos: typeof resto.cantidadFotos === "number" ? resto.cantidadFotos : 0
      };
    }
    const fotosCount = adjuntos.filter((a) => Boolean(a && a.esFoto)).length;
    return {
      ...resto,
      totalAdjuntos: adjuntos.length,
      cantidadFotos: fotosCount,
      resumenAdjuntos: adjuntos.map((a) => ({
        nombre: a && a.nombre ? a.nombre : "archivo",
        tipo: a && a.tipo ? a.tipo : "",
        esFoto: Boolean(a && a.esFoto),
        tamanoKb: a && a.tamanoKb ? a.tamanoKb : 0
      }))
    };
  }

  function metadatoCheckpointLigero(cpObj) {
    if (!cpObj || typeof cpObj !== "object") return cpObj;
    const { imagen, foto, fotoRostroDataUrl, dataUrl, ...resto } = cpObj;
    return {
      ...resto,
      tieneImagen: Boolean(imagen || foto || fotoRostroDataUrl || dataUrl)
    };
  }

  function leerEstadoConsolidado(rut, sessionId, runScope = "") {
    const cRut = limpiarRut(rut);
    const sId = normalizarSessionId(sessionId, cRut);

    if (runScope) {
      const conScope = parseJsonSafe(localStorage.getItem(claveEstadoTrabajador(cRut, sId, runScope)), null);
      if (conScope) return conScope;
    }

    const directo = parseJsonSafe(localStorage.getItem(claveEstadoTrabajador(cRut, sId)), null);
    if (directo) return directo;

    if (cRut && sId) {
      const prefijo = `smk_psico_estado_${cRut}_${sId}_`;
      let mejor = null;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefijo)) {
          const candidato = parseJsonSafe(localStorage.getItem(k), null);
          if (candidato && (!mejor || (candidato.updatedAt || 0) >= (mejor.updatedAt || 0))) {
            mejor = candidato;
          }
        }
      }
      if (mejor) return mejor;
    }

    const ultimoInf = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.ULTIMO_INFORME), null);
    if (!ultimoInf || typeof ultimoInf !== "object") return null;

    const infSessionNorm = normalizarSessionId(ultimoInf.sessionId, cRut);
    const coincideSession = Boolean(ultimoInf.sessionId) && (ultimoInf.sessionId === sId || infSessionNorm === sId);
    const coincideRutSinSesion = Boolean(cRut && limpiarRut(ultimoInf.rut) === cRut && !ultimoInf.sessionId);

    if (coincideSession || coincideRutSinSesion) {
      return {
        rut: formatearRutChileno(ultimoInf.rut || rut) || rut,
        rutLimpio: cRut,
        sessionId: sId,
        nombre: ultimoInf.nombre || ultimoInf.trabajador || "",
        cargo: ultimoInf.cargo || "",
        empresa: ultimoInf.empresa || "",
        estado: "EJECUTADO",
        informeListo: true,
        folio: ultimoInf.folio || null,
        dictamen: ultimoInf.dictamen || null,
        estadoResumen: ultimoInf.estado || null,
        pctRiesgoEvaluacion: typeof ultimoInf.pctRiesgoEvaluacion === "number" ? ultimoInf.pctRiesgoEvaluacion : null,
        indiceAptitudEvaluacion: typeof ultimoInf.indiceAptitudEvaluacion === "number" ? ultimoInf.indiceAptitudEvaluacion : null,
        pctCobertura: typeof ultimoInf.pctCobertura === "number" ? ultimoInf.pctCobertura : null,
        vigenciaMeses: ultimoInf.vigenciaMeses || null,
        fechaVencimiento: ultimoInf.fechaVencimiento || null,
        hash: ultimoInf.hash || null,
        updatedAt: Date.now()
      };
    }

    return null;
  }

  function guardarEstadoConsolidado(payload) {
    if (!payload || typeof payload !== "object") return null;
    const cRut = limpiarRut(payload.rut || payload.rutLimpio);
    const sId = normalizarSessionId(payload.sessionId, cRut);
    const scope = sanitizarParteClave(payload.runScope || "");
    const key = claveEstadoTrabajador(cRut, sId, scope);
    const previo = parseJsonSafe(localStorage.getItem(key), {}) || {};

    const nuevoEstado = payload.estado || previo.estado || "RECIBIDO";
    const estadoFinal = prioridadEstado(nuevoEstado) >= prioridadEstado(previo.estado)
      ? nuevoEstado
      : previo.estado;

    const combinado = {
      ...previo,
      ...payload,
      runScope: scope || previo.runScope || "",
      rut: formatearRutChileno(payload.rut || previo.rut) || payload.rut || previo.rut || "",
      rutLimpio: cRut,
      sessionId: sId,
      estado: estadoFinal,
      informeListo: Boolean(payload.informeListo || previo.informeListo || estadoFinal === "EJECUTADO"),
      updatedAt: Date.now()
    };

    if (!storageSetSafe(key, JSON.stringify(combinado))) {
      storageSetSafe(key, JSON.stringify(resumenLigeroHdv(combinado)));
    }

    const nomina = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.NOMINA), null);
    if (Array.isArray(nomina)) {
      let huboCambio = false;
      const actualizada = nomina.map((reg) => {
        if (!reg || typeof reg !== "object") return reg;
        const regSessionNorm = normalizarSessionId(reg.sessionId || reg.session, cRut);
        const coincidePorSesion = Boolean(reg.sessionId || reg.session) && (reg.sessionId === sId || regSessionNorm === sId);
        const coincidePorRutSinSesion = Boolean(!reg.sessionId && !reg.session && cRut && limpiarRut(reg.rut) === cRut);
        if (!coincidePorSesion && !coincidePorRutSinSesion) return reg;
        huboCambio = true;
        const estReg = prioridadEstado(combinado.estado) >= prioridadEstado(reg.estado) ? combinado.estado : reg.estado;
        const hdvLigero = combinado.hdv ? { ...(reg.hdv || {}), ...resumenLigeroHdv(combinado.hdv) } : reg.hdv;
        return {
          ...reg,
          estado: estReg,
          informeListo: Boolean(combinado.informeListo || reg.informeListo || estReg === "EJECUTADO"),
          enlaceInforme: combinado.enlaceInforme || reg.enlaceInforme || null,
          hdv: hdvLigero,
          ultimoFolio: combinado.folio || reg.ultimoFolio || null,
          ultimoDictamen: combinado.dictamen || reg.ultimoDictamen || null
        };
      });
      if (huboCambio) {
        storageSetSafe(STORAGE_KEYS.NOMINA, JSON.stringify(actualizada));
      }
    }

    return combinado;
  }

  function guardarHdvConsolidado(rut, sessionId, hdvObj, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const key = claveHdvTrabajador(cRut, sId, runScope);

    if (hdvObj && hdvObj.requerido) {
      if (!storageSetSafe(key, JSON.stringify(hdvObj))) {
        storageSetSafe(key, JSON.stringify(resumenLigeroHdv(hdvObj)));
      }
    } else {
      storageRemoveSafe(key);
    }

    return guardarEstadoConsolidado({
      rut,
      sessionId: sId,
      runScope,
      hdv: hdvObj || { requerido: false }
    });
  }

  function leerHdvConsolidado(rut, sessionId, fallbackObj = null, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    if (runScope) {
      const conScope = parseJsonSafe(localStorage.getItem(claveHdvTrabajador(cRut, sId, runScope)), null);
      if (conScope) return conScope;
    }
    const sinScope = parseJsonSafe(localStorage.getItem(claveHdvTrabajador(cRut, sId)), null);
    if (sinScope) return sinScope;
    return fallbackObj;
  }

  function guardarModuloSesion(rut, sessionId, modId, data, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const scope = sanitizarParteClave(runScope);

    const payloadModulo = {
      ...(data && typeof data === "object" ? data : { valor: data }),
      modulo: modId,
      sessionId: sId,
      rutLimpio: cRut,
      completado: true,
      estado: "completado",
      updatedAt: Date.now()
    };

    if (scope) {
      storageSetSafe(`smk_psicosensometrico_${cRut}_${scope}_modulo_${modId}`, JSON.stringify(payloadModulo));
    }
    storageSetSafe(`smk_psicosensometrico_${cRut}_${sId}_modulo_${modId}`, JSON.stringify(payloadModulo));
    storageSetSafe(`sensometrika_last_${modId}_${cRut}_${sId}`, JSON.stringify(payloadModulo));
    storageSetSafe(`sensometrika_${modId}_${cRut}_${sId}`, "true");

    const sesionObj = parseJsonSafe(localStorage.getItem("sensometrika_psico_sesion"), {}) || {};
    sesionObj.session = sesionObj.session || sId;
    sesionObj.sessionId = sId;
    sesionObj.modulos = {
      ...(sesionObj.modulos || {}),
      [modId]: { completado: true, estado: "completado", updatedAt: payloadModulo.updatedAt }
    };
    storageSetSafe("sensometrika_psico_sesion", JSON.stringify(sesionObj));

    return payloadModulo;
  }

  function guardarCheckpointSesion(rut, sessionId, hitoNum, data, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const scope = sanitizarParteClave(runScope);
    const num = Number(hitoNum);
    const hito = `cp${num}`;
    const payloadCp = {
      ...(data && typeof data === "object" ? data : { imagen: data }),
      checkpoint: hito,
      sessionId: sId,
      timestamp: (data && data.timestamp) || new Date().toLocaleString("es-CL", { hour12: false })
    };

    storageSetSafe(`sensometrika_cp_${cRut}_${sId}_${hito}`, JSON.stringify(payloadCp));
    storageSetSafe(`smk_psicosensometrico_${cRut}_${sId}_${hito}`, JSON.stringify(payloadCp));
    if (scope) {
      storageSetSafe(`sensometrika_cp_${cRut}_${scope}_${hito}`, JSON.stringify(payloadCp));
      storageSetSafe(`smk_psicosensometrico_${cRut}_${scope}_${hito}`, JSON.stringify(payloadCp));
    }

    const sesionObj = parseJsonSafe(localStorage.getItem("sensometrika_psico_sesion"), {}) || {};
    const metaCp = metadatoCheckpointLigero(payloadCp);
    sesionObj.session = sesionObj.session || sId;
    sesionObj.sessionId = sId;
    sesionObj.checkpoints = {
      ...(sesionObj.checkpoints || {}),
      [hito]: metaCp,
      ...(num === 3 ? { cp3_cierre: { ...metaCp, completado: true } } : {})
    };
    storageSetSafe("sensometrika_psico_sesion", JSON.stringify(sesionObj));

    return payloadCp;
  }

  window.SmkPsicoSync = {
    STORAGE_KEYS,
    parseJsonSafe,
    limpiarRut,
    formatearRutChileno,
    normalizarSessionId,
    claveEstadoTrabajador,
    claveHdvTrabajador,
    claveInformeFolio,
    leerEstadoConsolidado,
    guardarEstadoConsolidado,
    guardarHdvConsolidado,
    leerHdvConsolidado,
    guardarModuloSesion,
    guardarCheckpointSesion
  };
})();