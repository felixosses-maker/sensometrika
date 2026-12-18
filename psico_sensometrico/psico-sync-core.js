(function () {
  "use strict";

  const STORAGE_KEYS = {
    EMPRESA: "smk_psico_consola_empresa",
    NOMINA: "smk_psico_consola_nomina",
    ULTIMO_INFORME: "smk_psico_ultimo_informe",
    COLA_CORREOS: "smk_psico_cola_correos",
    ULTIMA_SESION: "smk_psico_ultima_sesion_emitida"
  };

  const PREFIX_CANON_SESION = "smk_psico_canon_sesion_";
  const PREFIX_CANON_FOLIO = "smk_psico_canon_folio_";
  const TABLA_REMOTA = "evaluaciones_pro_b2b";
  const MODULO_CONSOLIDADO = "INFORME_PERICIAL_CONSOLIDADO";

  let clienteSupabaseCache = { url: "", key: "", client: null };

  function esNumeroFinito(val) {
    return typeof val === "number" && Number.isFinite(val);
  }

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

  function normalizarFolio(folio) {
    return String(folio || "").trim().toUpperCase();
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
    } else if (s.startsWith("SESION_PRO_")) {
      s = s.replace(/^SESION_PRO_/, "SESION_PSICO_");
    }
    return s;
  }

  function variantesSessionId(rawSession, rut) {
    const base = normalizarSessionId(rawSession, rut);
    const original = String(rawSession || "").trim();
    const set = new Set([base, original].filter(Boolean));
    if (base.startsWith("SESION_PSICO_")) {
      const sufijo = base.slice("SESION_PSICO_".length);
      set.add(`SESION_B2B_${sufijo}`);
      set.add(`SESION_PRO_${sufijo}`);
    }
    return Array.from(set);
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
    const f = normalizarFolio(folio);
    return `smk_psico_informe_${f}`;
  }

  function claveCanonSesion(sessionId) {
    const s = String(sessionId || "SIN_SESION").trim();
    return `${PREFIX_CANON_SESION}${s}`;
  }

  function claveCanonFolio(folio) {
    const f = normalizarFolio(folio) || "SIN_FOLIO";
    return `${PREFIX_CANON_FOLIO}${f}`;
  }

  function prioridadEstado(estado) {
    const e = String(estado || "").toUpperCase();
    if (e === "NO APTO" || e === "REPROBADO / NO CONCLUYENTE") return 5;
    if (e === "CON OBSERVACIONES") return 4;
    if (e === "APROBADO" || e === "EJECUTADO") return 3;
    if (e === "EN_EJECUCION" || e === "EN EVALUACIÓN" || e === "PARCIAL") return 2;
    return 1;
  }

  function resumenLigeroHdv(hdvObj) {
    if (!hdvObj || typeof hdvObj !== "object") return hdvObj;
    const { adjuntos, ...resto } = hdvObj;
    if (!Array.isArray(adjuntos)) {
      return {
        ...resto,
        totalAdjuntos: esNumeroFinito(resto.totalAdjuntos) ? resto.totalAdjuntos : 0,
        cantidadFotos: esNumeroFinito(resto.cantidadFotos) ? resto.cantidadFotos : 0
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
      if (conScope && typeof conScope === "object") return { ...conScope };
    }

    const directo = parseJsonSafe(localStorage.getItem(claveEstadoTrabajador(cRut, sId)), null);
    if (directo && typeof directo === "object") return { ...directo };

    if (cRut && sId) {
      const prefijos = variantesSessionId(sId, cRut).map((v) => `smk_psico_estado_${cRut}_${v}_`);
      let mejor = null;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !prefijos.some((p) => k.startsWith(p))) continue;
        const candidato = parseJsonSafe(localStorage.getItem(k), null);
        if (candidato && typeof candidato === "object" && (!mejor || (candidato.updatedAt || 0) >= (mejor.updatedAt || 0))) {
          mejor = candidato;
        }
      }
      if (mejor) return { ...mejor };
    }

    const ultimoInf = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.ULTIMO_INFORME), null);
    if (!ultimoInf || typeof ultimoInf !== "object") return null;

    const infSessionNorm = normalizarSessionId(ultimoInf.sessionId, cRut);
    const coincideSession = Boolean(ultimoInf.sessionId) && (ultimoInf.sessionId === sId || infSessionNorm === sId);
    const coincideRutSinSesion = Boolean(cRut && limpiarRut(ultimoInf.rut) === cRut && !ultimoInf.sessionId);

    if (coincideSession || coincideRutSinSesion) {
      const listo = typeof ultimoInf.informeListo === "boolean" ? ultimoInf.informeListo : true;
      return {
        rut: formatearRutChileno(ultimoInf.rut || rut) || rut,
        rutLimpio: cRut,
        sessionId: sId,
        nombre: ultimoInf.nombre || ultimoInf.trabajador || "",
        cargo: ultimoInf.cargo || "",
        empresa: ultimoInf.empresa || "",
        estado: listo ? "EJECUTADO" : "EN_EJECUCION",
        informeListo: listo,
        folio: ultimoInf.folio ? normalizarFolio(ultimoInf.folio) : null,
        dictamen: ultimoInf.dictamen || null,
        estadoResumen: ultimoInf.estado || null,
        pctRiesgoEvaluacion: esNumeroFinito(ultimoInf.pctRiesgoEvaluacion) ? ultimoInf.pctRiesgoEvaluacion : null,
        indiceAptitudEvaluacion: esNumeroFinito(ultimoInf.indiceAptitudEvaluacion) ? ultimoInf.indiceAptitudEvaluacion : null,
        pctCobertura: esNumeroFinito(ultimoInf.pctCobertura) ? ultimoInf.pctCobertura : null,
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

    const folioNorm = payload.folio ? normalizarFolio(payload.folio) : (previo.folio || null);

    const combinado = {
      ...previo,
      ...payload,
      folio: folioNorm,
      runScope: scope || previo.runScope || "",
      rut: formatearRutChileno(payload.rut || previo.rut) || payload.rut || previo.rut || "",
      rutLimpio: cRut,
      sessionId: sId,
      estado: estadoFinal,
      informeListo: typeof payload.informeListo === "boolean"
        ? payload.informeListo
        : Boolean(previo.informeListo || estadoFinal === "EJECUTADO"),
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

    return { ...combinado };
  }

  function guardarHdvConsolidado(rut, sessionId, hdvObj, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const key = claveHdvTrabajador(cRut, sId, runScope);
    const copiaHdv = hdvObj && typeof hdvObj === "object" ? { ...hdvObj } : hdvObj;

    if (copiaHdv && copiaHdv.requerido) {
      if (!storageSetSafe(key, JSON.stringify(copiaHdv))) {
        storageSetSafe(key, JSON.stringify(resumenLigeroHdv(copiaHdv)));
      }
    } else {
      storageRemoveSafe(key);
    }

    return guardarEstadoConsolidado({
      rut,
      sessionId: sId,
      runScope,
      hdv: copiaHdv || { requerido: false }
    });
  }

  function leerHdvConsolidado(rut, sessionId, fallbackObj = null, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    if (runScope) {
      const conScope = parseJsonSafe(localStorage.getItem(claveHdvTrabajador(cRut, sId, runScope)), null);
      if (conScope && typeof conScope === "object") return { ...conScope };
    }
    const sinScope = parseJsonSafe(localStorage.getItem(claveHdvTrabajador(cRut, sId)), null);
    if (sinScope && typeof sinScope === "object") return { ...sinScope };
    return fallbackObj;
  }

  function marcarModuloRendidoEnMapa(claveMapa, modId) {
    const actual = parseJsonSafe(localStorage.getItem(claveMapa), {}) || {};
    const copiaMapa = typeof actual === "object" && !Array.isArray(actual) ? { ...actual } : {};
    copiaMapa[modId] = true;
    storageSetSafe(claveMapa, JSON.stringify(copiaMapa));
  }

  function guardarModuloSesion(rut, sessionId, modId, data, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const scope = sanitizarParteClave(runScope);
    const now = Date.now();

    const payloadModulo = {
      ...(data && typeof data === "object" ? data : { valor: data }),
      modulo: modId,
      sessionId: sId,
      rutLimpio: cRut,
      completado: true,
      estado: "completado",
      updatedAt: now
    };

    if (scope) {
      storageSetSafe(`smk_psicosensometrico_${cRut}_${scope}_modulo_${modId}`, JSON.stringify(payloadModulo));
      storageSetSafe(`sensometrika_psico_${modId}_${cRut}_${scope}`, JSON.stringify(payloadModulo));
      marcarModuloRendidoEnMapa(`smk_psicosensometrico_${cRut}_${scope}_modulos_rendidos`, modId);
    }
    storageSetSafe(`smk_psicosensometrico_${cRut}_${sId}_modulo_${modId}`, JSON.stringify(payloadModulo));
    storageSetSafe(`sensometrika_last_${modId}_${cRut}_${sId}`, JSON.stringify(payloadModulo));
    storageSetSafe(`sensometrika_psico_${modId}_${cRut}_${sId}`, JSON.stringify(payloadModulo));
    storageSetSafe(`sensometrika_${modId}_${cRut}_${sId}`, "true");
    marcarModuloRendidoEnMapa(`smk_psicosensometrico_${cRut}_${sId}_modulos_rendidos`, modId);

    const sesionRaw = parseJsonSafe(localStorage.getItem("sensometrika_psico_sesion"), {}) || {};
    const sesionObj = typeof sesionRaw === "object" && !Array.isArray(sesionRaw) ? { ...sesionRaw } : {};
    sesionObj.session = sesionObj.session || sId;
    sesionObj.sessionId = sId;
    sesionObj.modulos = {
      ...(sesionObj.modulos && typeof sesionObj.modulos === "object" ? sesionObj.modulos : {}),
      [modId]: {
        completado: true,
        estado: "completado",
        updatedAt: now,
        precision: esNumeroFinito(payloadModulo.precision) ? payloadModulo.precision : undefined,
        promedioMs: esNumeroFinito(payloadModulo.promedioMs) ? payloadModulo.promedioMs : undefined
      }
    };
    storageSetSafe("sensometrika_psico_sesion", JSON.stringify(sesionObj));

    return { ...payloadModulo };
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

    const sesionRaw = parseJsonSafe(localStorage.getItem("sensometrika_psico_sesion"), {}) || {};
    const sesionObj = typeof sesionRaw === "object" && !Array.isArray(sesionRaw) ? { ...sesionRaw } : {};
    const metaCp = metadatoCheckpointLigero(payloadCp);
    sesionObj.session = sesionObj.session || sId;
    sesionObj.sessionId = sId;
    sesionObj.checkpoints = {
      ...(sesionObj.checkpoints && typeof sesionObj.checkpoints === "object" ? sesionObj.checkpoints : {}),
      [hito]: metaCp,
      ...(num === 3 ? { cp3_cierre: { ...metaCp, completado: true } } : {})
    };
    storageSetSafe("sensometrika_psico_sesion", JSON.stringify(sesionObj));

    return { ...payloadCp };
  }

  function guardarInformeCanonico(payload) {
    if (!payload || typeof payload !== "object") return null;
    const cRut = limpiarRut(payload.rut || payload.rutLimpio);
    const sId = normalizarSessionId(payload.sessionId || payload.session, cRut);
    const scope = sanitizarParteClave(payload.runScope || "");
    const folio = normalizarFolio(payload.folio);
    const informeListo = typeof payload.informeListo === "boolean" ? payload.informeListo : true;

    const riesgoVal = esNumeroFinito(payload.riesgoPct)
      ? payload.riesgoPct
      : (esNumeroFinito(payload.pctRiesgoEvaluacion) ? payload.pctRiesgoEvaluacion : null);
    const aptitudVal = esNumeroFinito(payload.aptitudPct)
      ? payload.aptitudPct
      : (esNumeroFinito(payload.indiceAptitudEvaluacion) ? payload.indiceAptitudEvaluacion : null);
    const coberturaVal = esNumeroFinito(payload.coberturaPct)
      ? payload.coberturaPct
      : (esNumeroFinito(payload.pctCobertura) ? payload.pctCobertura : null);

    const registro = {
      ...payload,
      runScope: scope,
      rut: formatearRutChileno(payload.rut) || payload.rut || "",
      rutLimpio: cRut,
      sessionId: sId,
      session: sId,
      folio,
      informeListo,
      actualizadoEn: new Date().toISOString()
    };

    if (sId) {
      for (const vSid of variantesSessionId(sId, cRut)) {
        storageSetSafe(claveCanonSesion(vSid), JSON.stringify(registro));
      }
      storageSetSafe(STORAGE_KEYS.ULTIMA_SESION, sId);
    }
    if (folio) {
      storageSetSafe(claveCanonFolio(folio), JSON.stringify(registro));
      storageSetSafe(claveInformeFolio(folio), JSON.stringify(registro));
    }
    storageSetSafe(STORAGE_KEYS.ULTIMO_INFORME, JSON.stringify(registro));

    guardarEstadoConsolidado({
      rut: registro.rut,
      rutLimpio: cRut,
      sessionId: sId,
      runScope: scope,
      nombre: registro.nombre,
      cargo: registro.cargo,
      empresa: registro.empresa,
      estado: informeListo ? "EJECUTADO" : "EN_EJECUCION",
      informeListo,
      folio: registro.folio || null,
      dictamen: registro.dictamen || null,
      pctRiesgoEvaluacion: riesgoVal,
      indiceAptitudEvaluacion: aptitudVal,
      pctCobertura: coberturaVal,
      fechaVencimiento: registro.venceFecha || registro.fechaVencimiento || null,
      hash: registro.hashIntegridad || registro.hash || null
    });

    return { ...registro };
  }

  function leerInformeCanonico({ sessionId = "", folio = "", rut = "" } = {}) {
    const cRut = limpiarRut(rut);
    const sId = sessionId ? normalizarSessionId(sessionId, cRut) : "";
    const folioLimpio = normalizarFolio(folio);

    if (!folioLimpio && !sId && !cRut) {
      return null;
    }

    if (folioLimpio) {
      const porFolio = parseJsonSafe(localStorage.getItem(claveCanonFolio(folioLimpio)), null)
        || parseJsonSafe(localStorage.getItem(claveInformeFolio(folioLimpio)), null);
      if (porFolio && typeof porFolio === "object") return { ...porFolio };
    }

    if (sId) {
      for (const vSid of variantesSessionId(sId, cRut)) {
        const porSesion = parseJsonSafe(localStorage.getItem(claveCanonSesion(vSid)), null);
        if (porSesion && typeof porSesion === "object") return { ...porSesion };
      }
    }

    const ultimo = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.ULTIMO_INFORME), null);
    if (ultimo && typeof ultimo === "object") {
      const ultSid = ultimo.sessionId ? normalizarSessionId(ultimo.sessionId, cRut) : "";
      const ultRut = limpiarRut(ultimo.rut || ultimo.rutLimpio);
      const ultFolio = normalizarFolio(ultimo.folio);
      if (folioLimpio && ultFolio && ultFolio !== folioLimpio) return null;
      if (sId && ultSid && ultSid !== sId) return null;
      if (cRut && ultRut && ultRut !== cRut) return null;
      return { ...ultimo };
    }

    return null;
  }

  function obtenerClienteSupabase() {
    if (!window.supabase || typeof window.supabase.createClient !== "function") return null;
    const cfg = window.SMK_SUPABASE_CONFIG || window.__SMK_SUPABASE__ || null;
    const url = cfg?.url || window.SUPABASE_URL || window.__SMK_SUPABASE_URL__ || window.SmkSupabaseTelemetry?.url || "";
    const key = cfg?.anonKey || cfg?.key || window.SUPABASE_ANON_KEY || window.__SMK_SUPABASE_ANON_KEY__ || window.SmkSupabaseTelemetry?.anonKey || "";
    if (!url || !key) return null;
    if (clienteSupabaseCache.client && clienteSupabaseCache.url === url && clienteSupabaseCache.key === key) {
      return clienteSupabaseCache.client;
    }
    const client = window.supabase.createClient(url, key);
    clienteSupabaseCache = { url, key, client };
    window.__smkPsicoSbClient = client;
    return client;
  }

  async function sincronizarInformeRemoto(registro) {
    const sb = obtenerClienteSupabase();
    const folio = normalizarFolio(registro?.folio);
    if (!sb || !registro || !folio) return false;

    const cRut = limpiarRut(registro.rut || registro.rutLimpio);
    const sId = normalizarSessionId(registro.sessionId || registro.session, cRut);
    const hash = registro.hashIntegridad || registro.hash || "";

    const fila = {
      company_id: registro.empresa || "Particular / No Informada",
      evaluator_id: "PSICO_SYNC_CORE",
      evaluated_rut: registro.rut || cRut || "No Informado",
      evaluated_name: registro.nombre || "Evaluado",
      module_code: MODULO_CONSOLIDADO,
      modality_code: "PSICOSENSOMETRICO_B2B",
      metrics: {
        folio,
        session_id: sId,
        cargo: registro.cargo || null,
        perfil_cargo: registro.perfilCargo || null,
        dictamen: registro.dictamen || null,
        resumen_ejecutivo: registro.resumenEjecutivo || null,
        estado_resumen: registro.estado || null,
        pct_riesgo_evaluacion: esNumeroFinito(registro.riesgoPct) ? registro.riesgoPct : (registro.pctRiesgoEvaluacion ?? null),
        indice_aptitud_evaluacion: esNumeroFinito(registro.aptitudPct) ? registro.aptitudPct : (registro.indiceAptitudEvaluacion ?? null),
        pct_cobertura: esNumeroFinito(registro.coberturaPct) ? registro.coberturaPct : (registro.pctCobertura ?? null),
        vigencia_meses: registro.vigenciaMeses ?? null,
        vigencia_dias: registro.vigenciaDias ?? null,
        fecha_vencimiento: registro.venceFecha || registro.fechaVencimiento || null,
        link_informe: registro.linkInforme || null,
        url_validacion_qr: registro.urlValidacion || null,
        payload_json: registro
      },
      integrity_hash: hash,
      is_valid_test: Boolean(registro.informeListo)
    };

    try {
      const { error } = await sb.from(TABLA_REMOTA).insert(fila);
      return !error;
    } catch (_e) {
      return false;
    }
  }

  async function consultarInformeRemoto({ sessionId = "", folio = "", rut = "" } = {}) {
    const sb = obtenerClienteSupabase();
    const cRut = limpiarRut(rut);
    const folioLimpio = normalizarFolio(folio);
    const variantes = sessionId ? variantesSessionId(sessionId, cRut) : [];
    if (!sb || (!folioLimpio && !variantes.length && !cRut)) return null;

    try {
      let rows = [];
      if (folioLimpio) {
        const { data, error } = await sb
          .from(TABLA_REMOTA)
          .select("evaluated_rut, evaluated_name, company_id, metrics, integrity_hash, created_at")
          .eq("module_code", MODULO_CONSOLIDADO)
          .eq("metrics->>folio", folioLimpio)
          .order("created_at", { ascending: false })
          .limit(1);
        if (!error && Array.isArray(data)) rows = data;
      }

      if (!rows.length && variantes.length) {
        const { data, error } = await sb
          .from(TABLA_REMOTA)
          .select("evaluated_rut, evaluated_name, company_id, metrics, integrity_hash, created_at")
          .eq("module_code", MODULO_CONSOLIDADO)
          .in("metrics->>session_id", variantes)
          .order("created_at", { ascending: false })
          .limit(1);
        if (!error && Array.isArray(data)) rows = data;
      }

      if (!rows.length && cRut) {
        const baseRut = cRut.length > 1 ? cRut.slice(0, -1) : cRut;
        const { data, error } = await sb
          .from(TABLA_REMOTA)
          .select("evaluated_rut, evaluated_name, company_id, metrics, integrity_hash, created_at")
          .eq("module_code", MODULO_CONSOLIDADO)
          .ilike("evaluated_rut", `%${baseRut}%`)
          .order("created_at", { ascending: false })
          .limit(1);
        if (!error && Array.isArray(data)) rows = data;
      }

      if (!rows.length) return null;
      const row = rows[0];
      const m = row.metrics && typeof row.metrics === "object" ? row.metrics : {};
      const pj = parseJsonSafe(m.payload_json, null);

      const canon = {
        ...(pj && typeof pj === "object" ? pj : {}),
        folio: normalizarFolio(m.folio || pj?.folio || folioLimpio),
        sessionId: normalizarSessionId(m.session_id || pj?.sessionId || sessionId, cRut),
        rut: row.evaluated_rut || pj?.rut || rut,
        nombre: row.evaluated_name || pj?.nombre || null,
        empresa: row.company_id || pj?.empresa || null,
        dictamen: m.dictamen || pj?.dictamen || null,
        resumenEjecutivo: m.resumen_ejecutivo || pj?.resumenEjecutivo || null,
        estado: m.estado_resumen || pj?.estado || null,
        pctRiesgoEvaluacion: m.pct_riesgo_evaluacion ?? pj?.pctRiesgoEvaluacion ?? null,
        indiceAptitudEvaluacion: m.indice_aptitud_evaluacion ?? pj?.indiceAptitudEvaluacion ?? null,
        pctCobertura: m.pct_cobertura ?? pj?.pctCobertura ?? null,
        vigenciaMeses: m.vigencia_meses ?? pj?.vigenciaMeses ?? null,
        venceFecha: m.fecha_vencimiento || pj?.venceFecha || null,
        hashIntegridad: row.integrity_hash || pj?.hashIntegridad || null
      };

      guardarInformeCanonico(canon);
      return canon;
    } catch (_e) {
      return null;
    }
  }

  function construirUrlValidacion({ folio, sessionId, rut }) {
    const pathname = window.location.pathname || "";
    const esYaRaizValidar = /(?:^|\/)validar\.html$/i.test(pathname);
    const targetRel = esYaRaizValidar ? "./validar.html" : "../validar.html";
    const url = new URL(targetRel, window.location.href);
    url.search = "";
    if (folio) url.searchParams.set("folio", normalizarFolio(folio));
    if (sessionId) url.searchParams.set("session", String(sessionId).trim());
    const cRut = limpiarRut(rut);
    if (cRut) url.searchParams.set("rut", formatearRutChileno(rut) || cRut);
    return url.toString();
  }

  async function enviarCorreoPsico(params = {}, { esReintento = false } = {}) {
    const destinatario = String(params.to || params.emailDestino || params.destinatario || "").trim();
    if (!destinatario) {
      return { ok: false, error: "Falta correo destinatario" };
    }

    const folioNorm = params.folio ? normalizarFolio(params.folio) : "";
    const payload = {
      tipo: params.tipo || "psico_dictamen_apr",
      rama: "psico_sensometrico",
      esPsico: true,
      planNombre: "Pase Psicosensométrico",
      from: params.from || "Sensometrika <notificaciones@sensometrika.com>",
      to: destinatario,
      emailDestino: destinatario,
      replyTo: params.replyTo || "contacto@sensometrika.com",
      nombreTrabajador: params.nombreTrabajador || params.nombre || "",
      rutTrabajador: params.rutTrabajador || params.rut || "",
      cargo: params.cargo || "",
      empresa: params.empresa || "",
      sessionId: params.sessionId || "",
      folio: folioNorm,
      enlace: params.enlace || params.enlaceInforme || params.enlaceTrabajador || "",
      enlaceInforme: params.enlaceInforme || params.enlace || "",
      enlaceTrabajador: params.enlaceTrabajador || "",
      subject: params.subject || `Pase Psicosensométrico · ${params.nombreTrabajador || params.nombre || "Evaluado"}`,
      text: params.text || ""
    };

    try {
      const resp = await fetch("/api/enviar-correo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!resp.ok) {
        const err = new Error(`HTTP ${resp.status}`);
        err.status = resp.status;
        throw err;
      }
      const data = await resp.json().catch(() => ({ ok: true }));
      return { ok: true, data };
    } catch (err) {
      const esErrorRed = !err || !err.status;
      if (!esReintento) {
        const colaRaw = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.COLA_CORREOS), []) || [];
        const cola = Array.isArray(colaRaw) ? colaRaw : [];
        const firmaItem = `${destinatario}__${folioNorm}__${payload.sessionId || ""}`;
        const sinDuplicado = cola.filter((item) => {
          const itemFirma = `${item && item.destinatario || ""}__${item && item.folio || ""}__${item && item.sessionId || ""}`;
          return itemFirma !== firmaItem;
        });
        sinDuplicado.unshift({
          destinatario,
          folio: folioNorm || null,
          sessionId: payload.sessionId || null,
          fecha: new Date().toISOString(),
          intentos: 1,
          error: err && err.message ? err.message : "Error de red",
          payload
        });
        storageSetSafe(STORAGE_KEYS.COLA_CORREOS, JSON.stringify(sinDuplicado.slice(0, 100)));
      }
      return {
        ok: false,
        networkError: esErrorRed,
        queued: !esReintento,
        error: err && err.message ? err.message : "Encolado localmente"
      };
    }
  }

  async function procesarColaCorreos() {
    const colaRaw = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.COLA_CORREOS), []) || [];
    if (!Array.isArray(colaRaw) || colaRaw.length === 0) {
      return { enviados: 0, pendientes: 0 };
    }
    const pendientes = [];
    let enviados = 0;
    let cortarPorRed = false;

    for (let i = 0; i < colaRaw.length; i++) {
      const item = colaRaw[i];
      if (!item || typeof item !== "object" || !item.payload) continue;
      if (cortarPorRed) {
        pendientes.push(item);
        continue;
      }
      const intentosActuales = Number(item.intentos || 1);
      if (intentosActuales >= 8) {
        pendientes.push(item);
        continue;
      }
      const res = await enviarCorreoPsico(item.payload, { esReintento: true });
      if (res && res.ok) {
        enviados++;
      } else {
        pendientes.push({ ...item, intentos: intentosActuales + 1, ultimoError: res?.error || "Error" });
        if (res && res.networkError) cortarPorRed = true;
      }
    }
    storageSetSafe(STORAGE_KEYS.COLA_CORREOS, JSON.stringify(pendientes.slice(0, 100)));
    return { enviados, pendientes: pendientes.length };
  }

  window.SmkPsicoSync = {
    STORAGE_KEYS,
    parseJsonSafe,
    limpiarRut,
    formatearRutChileno,
    normalizarFolio,
    normalizarSessionId,
    variantesSessionId,
    claveEstadoTrabajador,
    claveHdvTrabajador,
    claveInformeFolio,
    leerEstadoConsolidado,
    guardarEstadoConsolidado,
    guardarHdvConsolidado,
    leerHdvConsolidado,
    guardarModuloSesion,
    guardarCheckpointSesion,
    guardarInformeCanonico,
    leerInformeCanonico,
    sincronizarInformeRemoto,
    consultarInformeRemoto,
    construirUrlValidacion,
    enviarCorreoPsico,
    procesarColaCorreos
  };
})();