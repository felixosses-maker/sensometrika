(function () {
  "use strict";

  const STORAGE_KEYS = {
    EMPRESA: "smk_psico_consola_empresa",
    NOMINA: "smk_psico_consola_nomina",
    NOMINA_ENLACES: "smk_psico_nomina_enlaces_v1",
    ULTIMO_INFORME: "smk_psico_ultimo_informe",
    COLA_CORREOS: "smk_psico_cola_correos",
    ULTIMA_SESION: "smk_psico_ultima_sesion_emitida"
  };

  const PREFIX_CANON_SESION = "smk_psico_canon_sesion_";
  const PREFIX_CANON_FOLIO = "smk_psico_canon_folio_";

  const CATALOGO_CARGOS_PSICO = {
    conductor_bus_interurbano: {
      etiqueta: "Conductor Bus Interurbano",
      enfoque: "conducción en carretera, control de fatiga, distancia segura, anticipación y tamizaje visual",
      modulos: ["reactimetro", "vigilancia", "test_factores", "carga_dual", "anticipacion", "tamizaje_visual"]
    },
    conductor_brigada_forestal: {
      etiqueta: "Conductor Brigada Forestal",
      enfoque: "respuesta bajo presión, despacho en emergencia, anticipación y tamizajes visual/auditivo",
      modulos: ["reactimetro", "carga_dual", "vigilancia", "test_factores", "anticipacion", "tamizaje_visual", "tamizaje_auditivo"]
    },
    conductor_vehiculo_liviano: {
      etiqueta: "Conductor Vehículo Liviano",
      enfoque: "ruta, caminos ripiados, visibilidad, control de fatiga y tamizaje visual",
      modulos: ["reactimetro", "vigilancia", "test_factores", "carga_dual", "tamizaje_visual"]
    },
    conductor_camion_forestal_minero: {
      etiqueta: "Conductor Camión Forestal / Minero",
      enfoque: "carga pesada, frenado, puntos ciegos, anticipación y tamizajes visual/auditivo",
      modulos: ["palancas", "reactimetro", "vigilancia", "carga_dual", "anticipacion", "tamizaje_visual", "tamizaje_auditivo"]
    },
    conductor_transporte_personal: {
      etiqueta: "Conductor Transporte de Personal",
      enfoque: "conducción defensiva, control de velocidad, estabilidad en ruta y tamizaje visual",
      modulos: ["reactimetro", "vigilancia", "test_factores", "carga_dual", "tamizaje_visual"]
    },
    operador_maquinaria: {
      etiqueta: "Operador de Maquinaria",
      enfoque: "coordinación bimanual, radios de giro, precisión operativa y tamizajes visual/auditivo",
      modulos: ["palancas", "reactimetro", "vigilancia", "test_factores", "carga_dual", "tamizaje_visual", "tamizaje_auditivo"]
    },
    supervisor_faena: {
      etiqueta: "Supervisor / Jefe de Faena",
      enfoque: "criterio de detención, control de fatiga de equipo y protocolos de seguridad",
      modulos: ["test_factores", "carga_dual", "vigilancia", "reactimetro"]
    },
    brigadista_forestal: {
      etiqueta: "Brigadista Forestal",
      enfoque: "operación en línea/frente, exigencia térmica/física, señales auditivas y apego a normas",
      modulos: ["vigilancia", "reactimetro", "punteo", "test_factores", "carga_dual", "tamizaje_auditivo"]
    },
    operador_planta: {
      etiqueta: "Operador de Planta",
      enfoque: "monitoreo de paneles, respuesta a alarmas, multitarea cognitiva y tamizajes auditivo/visual",
      modulos: ["carga_dual", "vigilancia", "test_factores", "reactimetro", "tamizaje_auditivo", "tamizaje_visual"]
    },
    tecnico_precision: {
      etiqueta: "Técnico / Precisión",
      enfoque: "armado, calibración, control de calidad con exigencia de pulso fino y tamizaje visual",
      modulos: ["punteo", "test_factores", "reactimetro", "palancas", "tamizaje_visual"]
    },
    jefatura_prevencion_despacho: {
      etiqueta: "Jefatura / Prevención / Despacho",
      enfoque: "toma de decisiones bajo presión, coordinación de equipos/flotas y apego a protocolos",
      modulos: ["test_factores", "carga_dual", "vigilancia", "reactimetro"]
    }
  };

  const DEFAULT_SUPABASE_URL = "https://kytuewhkhshrjddzoknv.supabase.co";
  const DEFAULT_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5dHVld2hraHNocmpkZHpva252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMzc4MzcsImV4cCI6MjEwNDcxMzgzN30.gNWbr8E7oF-56yKnNIDVvGIaGXfHkCCcKonWVDthp2k";

  function esNumeroFinito(val) {
    return typeof val === "number" && Number.isFinite(val);
  }

  function aNumeroONull(val) {
    if (val === null || val === undefined || val === "") return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }

  function clampPct(val, fallback = null) {
    const n = aNumeroONull(val);
    if (n === null) return fallback;
    return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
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

  function extraerDimensionesTest(fuente) {
    if (!fuente || typeof fuente !== "object") return null;
    const candidatos = [
      fuente.dimensiones,
      fuente.subescalas_riesgo,
      fuente.subescalasRiesgo,
      fuente.test_dimensiones,
      fuente.testFactores?.dimensiones,
      fuente.factoresHumanos?.dimensiones,
      fuente.metrics?.dimensiones,
      fuente.metrics?.subescalas_riesgo,
      fuente.metrics?.test_dimensiones
    ];
    for (const c of candidatos) {
      const parsed = typeof c === "string" ? parseJsonSafe(c, null) : c;
      if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        if (!Array.isArray(parsed) && Object.keys(parsed).length > 0) return parsed;
      }
    }
    return null;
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

  function normalizarFolio(folio) {
    return String(folio || "").trim().toUpperCase();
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

  function resolverClaveCargo(perfilRaw, cargoRaw) {
    const texto = `${String(perfilRaw || "")} ${String(cargoRaw || "")}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();

    if (CATALOGO_CARGOS_PSICO[texto]) return texto;
    if (texto.includes("bus") || texto.includes("interurbano")) return "conductor_bus_interurbano";
    if (texto.includes("brigada") && texto.includes("conductor")) return "conductor_brigada_forestal";
    if (texto.includes("camion") || texto.includes("minero")) return "conductor_camion_forestal_minero";
    if (texto.includes("transporte") && texto.includes("personal")) return "conductor_transporte_personal";
    if (texto.includes("liviano")) return "conductor_vehiculo_liviano";
    if (texto.includes("maquinaria")) return "operador_maquinaria";
    if (texto.includes("supervisor") || (texto.includes("jefe") && texto.includes("faena"))) return "supervisor_faena";
    if (texto.includes("brigadista")) return "brigadista_forestal";
    if (texto.includes("planta")) return "operador_planta";
    if (texto.includes("tecnico") || texto.includes("precision")) return "tecnico_precision";
    if (texto.includes("jefatura") || texto.includes("prevencion") || texto.includes("despacho")) return "jefatura_prevencion_despacho";
    return "conductor_vehiculo_liviano";
  }

  function resolverBateriaCargo(perfilRaw, cargoRaw) {
    const clave = resolverClaveCargo(perfilRaw, cargoRaw);
    const config = CATALOGO_CARGOS_PSICO[clave] || CATALOGO_CARGOS_PSICO.conductor_vehiculo_liviano;
    return { clave, ...config };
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
    const sinSufijoRama = base.replace(/_[A-Z0-9]{3,8}$/i, "");
    const set = new Set([base, original, sinSufijoRama].filter(Boolean));
    for (const item of Array.from(set)) {
      if (item.startsWith("SESION_PSICO_")) {
        const sufijo = item.slice("SESION_PSICO_".length);
        set.add(`SESION_B2B_${sufijo}`);
        set.add(`SESION_PRO_${sufijo}`);
      }
    }
    return Array.from(set);
  }

  function sanitizarScopeModulo(runScope, cRut, sId) {
    let sc = sanitizarParteClave(runScope || "");
    if (!sc) return "";
    if (cRut && sc.startsWith(`${cRut}_`)) sc = sc.slice(cRut.length + 1);
    if (sId) {
      const sSan = sanitizarParteClave(sId);
      if (sc.endsWith(`_${sSan}`)) sc = sc.slice(0, -(sSan.length + 1));
    }
    return sc;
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
    return `smk_psico_informe_${normalizarFolio(folio)}`;
  }

  function claveCanonSesion(sessionId) {
    return `${PREFIX_CANON_SESION}${normalizarSessionId(sessionId || "SIN_SESION")}`;
  }

  function claveCanonFolio(folio) {
    return `${PREFIX_CANON_FOLIO}${normalizarFolio(folio || "SIN_FOLIO")}`;
  }

  function prioridadEstado(estado) {
    const e = String(estado || "").toUpperCase();
    if (e === "REPROBADO / NO CONCLUYENTE" || e === "NO APTO") return 6;
    if (e === "CON OBSERVACIONES") return 5;
    if (e === "APROBADO" || e === "EJECUTADO") return 4;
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

  function actualizarListaNomina(storageKey, combinado, cRut, sId) {
    const nomina = parseJsonSafe(localStorage.getItem(storageKey), null);
    if (!Array.isArray(nomina)) return;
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
        estadoEnlace: estReg,
        informeListo: Boolean(combinado.informeListo || reg.informeListo || estReg === "EJECUTADO"),
        enlaceInforme: combinado.enlaceInforme || reg.enlaceInforme || null,
        hdv: hdvLigero,
        ultimoFolio: combinado.folio || reg.ultimoFolio || null,
        folio: combinado.folio || reg.folio || null,
        ultimoDictamen: combinado.dictamen || reg.ultimoDictamen || null,
        dictamen: combinado.dictamen || reg.dictamen || null,
        modeloCalculo: combinado.modeloCalculo || reg.modeloCalculo || "ADITIVO_PERICIAL_V1",
        pctRiesgoEvaluacion: clampPct(combinado.pctRiesgoEvaluacion ?? reg.pctRiesgoEvaluacion),
        indiceAptitudEvaluacion: clampPct(combinado.indiceAptitudEvaluacion ?? reg.indiceAptitudEvaluacion),
        pctCobertura: clampPct(combinado.pctCobertura ?? reg.pctCobertura)
      };
    });
    if (huboCambio) {
      storageSetSafe(storageKey, JSON.stringify(actualizada));
    }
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
      const prefijo = `smk_psico_estado_${cRut}_${sId}_`;
      let mejor = null;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefijo)) {
          const candidato = parseJsonSafe(localStorage.getItem(k), null);
          if (candidato && typeof candidato === "object" && (!mejor || (candidato.updatedAt || 0) >= (mejor.updatedAt || 0))) {
            mejor = candidato;
          }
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
        modeloCalculo: ultimoInf.modeloCalculo || "ADITIVO_PERICIAL_V1",
        pctRiesgoEvaluacion: clampPct(ultimoInf.pctRiesgoEvaluacion ?? ultimoInf.riesgoPct),
        indiceAptitudEvaluacion: clampPct(ultimoInf.indiceAptitudEvaluacion ?? ultimoInf.aptitudPct),
        pctCobertura: clampPct(ultimoInf.pctCobertura ?? ultimoInf.coberturaPct),
        vigenciaMeses: ultimoInf.vigenciaMeses || null,
        fechaVencimiento: ultimoInf.fechaVencimiento || ultimoInf.venceFecha || null,
        hash: ultimoInf.hash || ultimoInf.hashIntegridad || null,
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

    const folioNorm = payload.folio ? normalizarFolio(payload.folio) : (previo.folio ? normalizarFolio(previo.folio) : null);

    const riesgoFinal = clampPct(payload.pctRiesgoEvaluacion ?? payload.riesgoPct, clampPct(previo.pctRiesgoEvaluacion));
    const aptitudFinal = clampPct(
      payload.indiceAptitudEvaluacion ?? payload.aptitudPct,
      riesgoFinal !== null ? clampPct(100 - riesgoFinal) : clampPct(previo.indiceAptitudEvaluacion)
    );
    const coberturaFinal = clampPct(payload.pctCobertura ?? payload.coberturaPct, clampPct(previo.pctCobertura));

    const combinado = {
      ...previo,
      ...payload,
      folio: folioNorm,
      runScope: scope || previo.runScope || "",
      rut: formatearRutChileno(payload.rut || previo.rut) || payload.rut || previo.rut || "",
      rutLimpio: cRut,
      sessionId: sId,
      estado: estadoFinal,
      modeloCalculo: payload.modeloCalculo || previo.modeloCalculo || "ADITIVO_PERICIAL_V1",
      informeListo: typeof payload.informeListo === "boolean"
        ? payload.informeListo
        : Boolean(previo.informeListo || estadoFinal === "EJECUTADO"),
      pctRiesgoEvaluacion: riesgoFinal,
      indiceAptitudEvaluacion: aptitudFinal,
      pctCobertura: coberturaFinal,
      updatedAt: Date.now()
    };

    if (!storageSetSafe(key, JSON.stringify(combinado))) {
      storageSetSafe(key, JSON.stringify(resumenLigeroHdv(combinado)));
    }

    actualizarListaNomina(STORAGE_KEYS.NOMINA, combinado, cRut, sId);
    actualizarListaNomina(STORAGE_KEYS.NOMINA_ENLACES, combinado, cRut, sId);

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
    const scope = sanitizarScopeModulo(runScope, cRut, sId);

    const payloadModulo = {
      ...(data && typeof data === "object" ? data : { valor: data }),
      modulo: modId,
      sessionId: sId,
      rutLimpio: cRut,
      completado: true,
      estado: "completado",
      updatedAt: Date.now()
    };

    const jsonMod = JSON.stringify(payloadModulo);
    if (scope) {
      storageSetSafe(`smk_psicosensometrico_${cRut}_${scope}_modulo_${modId}`, jsonMod);
      marcarModuloRendidoEnMapa(`smk_psicosensometrico_${cRut}_${scope}_modulos_rendidos`, modId);
    }
    storageSetSafe(`smk_psicosensometrico_${cRut}_${sId}_modulo_${modId}`, jsonMod);
    storageSetSafe(`sensometrika_last_${modId}_${cRut}_${sId}`, jsonMod);
    storageSetSafe(`sensometrika_psico_${modId}_${cRut}_${sId}`, jsonMod);
    storageSetSafe(`sensometrika_${modId}_${cRut}_${sId}`, "true");
    marcarModuloRendidoEnMapa(`smk_psicosensometrico_${cRut}_${sId}_modulos_rendidos`, modId);

    const sesionRaw = parseJsonSafe(localStorage.getItem("sensometrika_psico_sesion"), {}) || {};
    const sesionObj = typeof sesionRaw === "object" && !Array.isArray(sesionRaw) ? { ...sesionRaw } : {};
    sesionObj.session = sesionObj.session || sId;
    sesionObj.sessionId = sId;
    sesionObj.modulos = {
      ...(sesionObj.modulos && typeof sesionObj.modulos === "object" ? sesionObj.modulos : {}),
      [modId]: { ...payloadModulo }
    };
    storageSetSafe("sensometrika_psico_sesion", JSON.stringify(sesionObj));

    return { ...payloadModulo };
  }

  function leerModuloSesion(rut, sessionId, modId, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const scope = sanitizarScopeModulo(runScope, cRut, sId);

    const candidatos = [];
    if (scope) candidatos.push(`smk_psicosensometrico_${cRut}_${scope}_modulo_${modId}`);
    for (const vSid of variantesSessionId(sId, cRut)) {
      candidatos.push(`smk_psicosensometrico_${cRut}_${vSid}_modulo_${modId}`);
      candidatos.push(`sensometrika_last_${modId}_${cRut}_${vSid}`);
      candidatos.push(`sensometrika_psico_${modId}_${cRut}_${vSid}`);
    }

    for (const k of candidatos) {
      const parsed = parseJsonSafe(localStorage.getItem(k), null);
      if (parsed && typeof parsed === "object") return { ...parsed };
    }

    const sesionObj = parseJsonSafe(localStorage.getItem("sensometrika_psico_sesion"), null);
    if (sesionObj && sesionObj.modulos && typeof sesionObj.modulos === "object" && sesionObj.modulos[modId]) {
      return { ...sesionObj.modulos[modId] };
    }
    return null;
  }

  function guardarCheckpointSesion(rut, sessionId, hitoNum, data, runScope = "") {
    const cRut = limpiarRut(rut) || "SINRUT";
    const sId = normalizarSessionId(sessionId, cRut);
    const scope = sanitizarScopeModulo(runScope, cRut, sId);
    const num = Number(hitoNum);
    const hito = `cp${num}`;
    const payloadCp = {
      ...(data && typeof data === "object" ? data : { imagen: data }),
      checkpoint: hito,
      sessionId: sId,
      timestamp: (data && data.timestamp) || new Date().toLocaleString("es-CL", { hour12: false })
    };

    const jsonCp = JSON.stringify(payloadCp);
    storageSetSafe(`sensometrika_cp_${cRut}_${sId}_${hito}`, jsonCp);
    storageSetSafe(`smk_psicosensometrico_${cRut}_${sId}_${hito}`, jsonCp);
    if (scope) {
      storageSetSafe(`sensometrika_cp_${cRut}_${scope}_${hito}`, jsonCp);
      storageSetSafe(`smk_psicosensometrico_${cRut}_${scope}_${hito}`, jsonCp);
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

    const prevCanon = leerInformeCanonico({ sessionId: sId, folio, rut: cRut }) || {};
    const dimsFinales = extraerDimensionesTest(payload) || extraerDimensionesTest(prevCanon);

    const riesgoVal = clampPct(payload.riesgoPct ?? payload.pctRiesgoEvaluacion);
    const aptitudVal = clampPct(
      payload.aptitudPct ?? payload.indiceAptitudEvaluacion,
      riesgoVal !== null ? clampPct(100 - riesgoVal) : null
    );
    const coberturaVal = clampPct(payload.coberturaPct ?? payload.pctCobertura);

    const registro = {
      ...prevCanon,
      ...payload,
      ...(dimsFinales ? { dimensiones: dimsFinales, subescalas_riesgo: dimsFinales } : {}),
      modeloCalculo: payload.modeloCalculo || prevCanon.modeloCalculo || "ADITIVO_PERICIAL_V1",
      runScope: scope || prevCanon.runScope || "",
      rut: formatearRutChileno(payload.rut) || payload.rut || prevCanon.rut || "",
      rutLimpio: cRut,
      sessionId: sId,
      session: sId,
      folio,
      informeListo,
      riesgoPct: riesgoVal,
      aptitudPct: aptitudVal,
      coberturaPct: coberturaVal,
      pctRiesgoEvaluacion: riesgoVal,
      indiceAptitudEvaluacion: aptitudVal,
      pctCobertura: coberturaVal,
      actualizadoEn: new Date().toISOString()
    };

    const jsonReg = JSON.stringify(registro);
    if (sId) {
      storageSetSafe(claveCanonSesion(sId), jsonReg);
      storageSetSafe(STORAGE_KEYS.ULTIMA_SESION, sId);
    }
    if (folio) {
      storageSetSafe(claveCanonFolio(folio), jsonReg);
      storageSetSafe(claveInformeFolio(folio), jsonReg);
    }
    storageSetSafe(STORAGE_KEYS.ULTIMO_INFORME, jsonReg);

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
      modeloCalculo: registro.modeloCalculo,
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

    if (!folioLimpio && !sId && !cRut) return null;

    const ultimo = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.ULTIMO_INFORME), null);
    if (ultimo && typeof ultimo === "object") {
      const ultSid = ultimo.sessionId ? normalizarSessionId(ultimo.sessionId, cRut) : "";
      const ultRut = limpiarRut(ultimo.rut || ultimo.rutLimpio);
      const ultFolio = normalizarFolio(ultimo.folio);
      if (folioLimpio && ultFolio && ultFolio !== folioLimpio) return null;
      if (sId && ultSid && ultSid !== sId) return null;
      if (!folioLimpio && !sId && cRut && ultRut && ultRut !== cRut) return null;
      return { ...ultimo };
    }

    return null;
  }

  function obtenerClienteSupabase() {
    if (!window.supabase || typeof window.supabase.createClient !== "function") return null;
    const cfg = window.SMK_SUPABASE_CONFIG || window.__SMK_SUPABASE__ || window.SMK_ENV || null;
    const tel = window.SmkSupabaseTelemetry || null;
    const url = String(
      cfg?.url || cfg?.supabaseUrl || window.SUPABASE_URL || window.__SMK_SUPABASE_URL__ ||
      tel?.url || tel?.supabaseUrl || DEFAULT_SUPABASE_URL
    ).trim();
    const key = String(
      cfg?.anonKey || cfg?.key || cfg?.supabaseAnonKey || window.SUPABASE_ANON_KEY || window.__SMK_SUPABASE_ANON_KEY__ ||
      tel?.anonKey || tel?.supabaseKey || DEFAULT_SUPABASE_ANON_KEY
    ).trim();
    if (!url || !key) return null;
    if (
      !window.__smkPsicoSbClient ||
      window.__smkPsicoSbClientUrl !== url ||
      window.__smkPsicoSbClientKey !== key
    ) {
      window.__smkPsicoSbClient = window.supabase.createClient(url, key);
      window.__smkPsicoSbClientUrl = url;
      window.__smkPsicoSbClientKey = key;
    }
    return window.__smkPsicoSbClient;
  }

  async function upsertCertificadoSeguro(sb, filaCertificado) {
    if (window.__smkCertFoliosDisabled) return false;
    const folioNorm = normalizarFolio(filaCertificado.folio);
    if (!folioNorm) return false;

    try {
      const { error } = await sb
        .from("certificados_folios")
        .upsert(filaCertificado, { onConflict: "folio" });
      if (!error) return true;
    } catch (_e) {}

    try {
      const payloadMinimo = {
        folio: folioNorm,
        session_id: filaCertificado.session_id || null,
        evaluado: filaCertificado.nombre || filaCertificado.evaluado || "Evaluado",
        rut: filaCertificado.rut || "SIN-RUT",
        dictamen: filaCertificado.dictamen || "REGISTRADO",
        payload_json: filaCertificado.payload_json || {}
      };

      const { data: existentes, error: selErr } = await sb
        .from("certificados_folios")
        .select("folio")
        .eq("folio", folioNorm)
        .limit(1);

      if (!selErr && Array.isArray(existentes) && existentes.length > 0) {
        const { error: updErr } = await sb
          .from("certificados_folios")
          .update(payloadMinimo)
          .eq("folio", folioNorm);
        return !updErr;
      }

      const { error: insErr } = await sb
        .from("certificados_folios")
        .insert(payloadMinimo);
      return !insErr;
    } catch (_e) {
      return false;
    }
  }

  async function sincronizarInformeRemoto(registro) {
    const sb = obtenerClienteSupabase();
    const folioNorm = normalizarFolio(registro && registro.folio);
    if (!registro || !folioNorm) return false;

    const sessionNorm = normalizarSessionId(registro.sessionId, registro.rut);
    const rutFormateado = formatearRutChileno(registro.rut) || registro.rut || "SIN-RUT";
    const rutLimpio = limpiarRut(registro.rut);
    const hashFinal = registro.hashIntegridad || registro.hash || `SMK-INT-${folioNorm.slice(-8)}`;

    const riesgoVal = clampPct(registro.riesgoPct ?? registro.pctRiesgoEvaluacion);
    const aptitudVal = clampPct(
      registro.aptitudPct ?? registro.indiceAptitudEvaluacion,
      riesgoVal !== null ? clampPct(100 - riesgoVal) : null
    );
    const coberturaVal = clampPct(registro.coberturaPct ?? registro.pctCobertura);

    const modulosArr = Array.isArray(registro.modulos) ? registro.modulos : [];
    const dimsFinales = extraerDimensionesTest(registro);

    const payloadJsonFinal = {
      ...registro,
      ...(dimsFinales ? { dimensiones: dimsFinales, subescalas_riesgo: dimsFinales } : {}),
      modeloCalculo: registro.modeloCalculo || "ADITIVO_PERICIAL_V1",
      folio: folioNorm,
      riesgoPct: riesgoVal,
      aptitudPct: aptitudVal,
      coberturaPct: coberturaVal,
      hashIntegridad: hashFinal,
      modulos: modulosArr
    };

    const filaCertificado = {
      folio: folioNorm,
      session_id: sessionNorm,
      evaluado: registro.nombre || "Evaluado",
      rut: rutFormateado,
      rut_limpio: rutLimpio,
      nombre: registro.nombre || "",
      cargo: registro.cargo || "",
      perfil_cargo: registro.perfilCargo || "",
      empresa: registro.empresa || "",
      dictamen: registro.dictamen || "REGISTRADO",
      riesgo_pct: riesgoVal,
      aptitud_pct: aptitudVal,
      cobertura_pct: coberturaVal,
      vigencia_dias: registro.vigenciaDias,
      vence_fecha: registro.venceFecha,
      hash_integridad: hashFinal,
      payload_json: payloadJsonFinal,
      updated_at: new Date().toISOString()
    };

    const metricsEval = {
      folio: folioNorm,
      session_id: sessionNorm,
      session_trabajador: sessionNorm,
      modelo_calculo: registro.modeloCalculo || "ADITIVO_PERICIAL_V1",
      rut_empresa: registro.rutEmpresa || registro.rut_empresa || null,
      codigo_compra: registro.codigoCompra || registro.codigo_compra || null,
      token_trabajador: registro.tokenTrabajador || registro.token_trabajador || null,
      dictamen: registro.dictamen || "REGISTRADO",
      pct_riesgo_evaluacion: riesgoVal,
      indice_aptitud_evaluacion: aptitudVal,
      pct_cobertura: coberturaVal,
      vigencia_dias: registro.vigenciaDias || null,
      vence_fecha: registro.venceFecha || null,
      resumen_ejecutivo: registro.resumenEjecutivo || "",
      gates_periciales: registro.gatesPericiales || null,
      desglose_deduccion: registro.desgloseDeduccion || null,
      ...(dimsFinales ? { dimensiones: dimsFinales, subescalas_riesgo: dimsFinales, test_dimensiones: dimsFinales } : {}),
      modulos_completados: registro.modulosCompletados ?? null,
      total_modulos: registro.totalModulos ?? null,
      modulos_detalle: modulosArr.length > 0 ? modulosArr : (registro.modulosDetalle || [])
    };

    let certOk = false;
    let evalOk = false;

    if (sb) {
      certOk = await upsertCertificadoSeguro(sb, filaCertificado);

      try {
        const payloadEval = {
          company_id: registro.empresa || "PSICOSENSOMETRICO_B2B",
          evaluator_id: "PSICO_SYNC_CORE",
          evaluated_rut: rutFormateado,
          evaluated_name: registro.nombre || "",
          module_code: "INFORME_PERICIAL_CONSOLIDADO",
          modality_code: registro.plan ? `PLAN_${String(registro.plan).toUpperCase()}` : "PSICOSENSOMETRICO",
          metrics: metricsEval,
          integrity_hash: hashFinal,
          is_valid_test: true
        };

        if (window.SmkSupabaseTelemetry && typeof window.SmkSupabaseTelemetry.registrarTelemetria === "function") {
          await Promise.resolve(window.SmkSupabaseTelemetry.registrarTelemetria("evaluaciones_pro_b2b", payloadEval));
          evalOk = true;
        } else {
          const { error: errEval } = await sb.from("evaluaciones_pro_b2b").insert(payloadEval);
          evalOk = !errEval;
        }
      } catch (_e) {
        evalOk = false;
      }
    } else if (window.SmkSupabaseTelemetry && typeof window.SmkSupabaseTelemetry.registrarTelemetria === "function") {
      try {
        await Promise.resolve(window.SmkSupabaseTelemetry.registrarTelemetria("evaluaciones_pro_b2b", {
          company_id: registro.empresa || "PSICOSENSOMETRICO_B2B",
          evaluator_id: "PSICO_SYNC_CORE",
          evaluated_rut: rutFormateado,
          evaluated_name: registro.nombre || "",
          module_code: "INFORME_PERICIAL_CONSOLIDADO",
          modality_code: "PSICOSENSOMETRICO",
          metrics: metricsEval,
          integrity_hash: hashFinal,
          is_valid_test: true
        }));
        evalOk = true;
      } catch (_e) {
        evalOk = false;
      }
    }

    return certOk || evalOk;
  }

  function puntajeCompletitudCanon(canon) {
    if (!canon || typeof canon !== "object") return -1;
    const cov = Number(canon.coberturaPct ?? canon.pctCobertura ?? 0) || 0;
    const mods = Array.isArray(canon.modulos) ? canon.modulos.length : 0;
    const dims = extraerDimensionesTest(canon) ? 10 : 0;
    return cov * 100 + mods + dims;
  }

  async function consultarInformeRemoto({ sessionId = "", folio = "", rut = "" } = {}) {
    const sb = obtenerClienteSupabase();
    const cRut = limpiarRut(rut);
    const folioLimpio = normalizarFolio(folio);
    const variantes = sessionId ? variantesSessionId(sessionId, cRut) : [];
    if (!sb || (!folioLimpio && !variantes.length && !cRut)) return null;

    let mejorCanon = null;

    try {
      let rows = [];
      if (folioLimpio) {
        const { data, error } = await sb
          .from("certificados_folios")
          .select("payload_json, folio, session_id")
          .eq("folio", folioLimpio)
          .limit(1);
        if (!error && Array.isArray(data)) rows = data;
      }

      if (!rows.length && variantes.length) {
        const { data, error } = await sb
          .from("certificados_folios")
          .select("payload_json, folio, session_id")
          .in("session_id", variantes)
          .limit(1);
        if (!error && Array.isArray(data)) rows = data;
      }

      if (!rows.length && cRut && !folioLimpio && !variantes.length) {
        const { data, error } = await sb
          .from("certificados_folios")
          .select("payload_json, folio, session_id")
          .ilike("payload_json->>rutLimpio", cRut)
          .limit(1);
        if (!error && Array.isArray(data)) rows = data;
      }

      if (rows.length) {
        const row = rows[0];
        const rawPayload = parseJsonSafe(row.payload_json, null);
        if (rawPayload && typeof rawPayload === "object") {
          const dimsCert = extraerDimensionesTest(rawPayload);
          mejorCanon = {
            ...rawPayload,
            ...(dimsCert ? { dimensiones: dimsCert, subescalas_riesgo: dimsCert } : {}),
            folio: normalizarFolio(rawPayload.folio || row.folio),
            sessionId: normalizarSessionId(rawPayload.sessionId || row.session_id, cRut)
          };
        }
      }

      const { data: evalRows, error: evalErr } = await sb
        .from("evaluaciones_pro_b2b")
        .select("id, created_at, company_id, evaluated_rut, evaluated_name, module_code, integrity_hash, metrics")
        .eq("module_code", "INFORME_PERICIAL_CONSOLIDADO")
        .order("id", { ascending: false })
        .limit(120);

      if (!evalErr && Array.isArray(evalRows)) {
        let match = evalRows.find((r) => {
          const m = r && r.metrics && typeof r.metrics === "object" ? r.metrics : {};
          const fRow = normalizarFolio(m.folio || "");
          const sRow = String(m.session_id || m.session_trabajador || "").trim();
          if (folioLimpio && fRow === folioLimpio) return true;
          if (variantes.length && variantes.includes(sRow)) return true;
          return false;
        });

        if (!match && cRut) {
          const baseRut = cRut.length > 1 ? cRut.slice(0, -1) : cRut;
          match = evalRows.find((r) => {
            const rClean = limpiarRut(r.evaluated_rut || "");
            return rClean === cRut || (baseRut && rClean.startsWith(baseRut));
          });
        }

        if (match) {
          const m = match.metrics || {};
          const riesgoEval = clampPct(m.pct_riesgo_evaluacion);
          const aptitudEval = clampPct(m.indice_aptitud_evaluacion, riesgoEval !== null ? clampPct(100 - riesgoEval) : null);
          const dimsEval = extraerDimensionesTest(m) || extraerDimensionesTest(mejorCanon);
          const canonEval = {
            folio: normalizarFolio(m.folio || folioLimpio),
            sessionId: normalizarSessionId(m.session_id || sessionId, cRut),
            rut: formatearRutChileno(match.evaluated_rut || rut),
            nombre: match.evaluated_name || "",
            empresa: match.company_id || "",
            rutEmpresa: m.rut_empresa || "",
            codigoCompra: m.codigo_compra || "",
            dictamen: m.dictamen || "REGISTRADO",
            modeloCalculo: m.modelo_calculo || "ADITIVO_PERICIAL_V1",
            riesgoPct: riesgoEval,
            aptitudPct: aptitudEval,
            coberturaPct: clampPct(m.pct_cobertura),
            vigenciaDias: m.vigencia_dias || null,
            venceFecha: m.vence_fecha || null,
            resumenEjecutivo: m.resumen_ejecutivo || "",
            gatesPericiales: m.gates_periciales || null,
            desgloseDeduccion: m.desglose_deduccion || null,
            ...(dimsEval ? { dimensiones: dimsEval, subescalas_riesgo: dimsEval } : {}),
            modulos: Array.isArray(m.modulos_detalle) ? m.modulos_detalle : [],
            hashIntegridad: match.integrity_hash || "",
            informeListo: true
          };

          if (!mejorCanon || puntajeCompletitudCanon(canonEval) >= puntajeCompletitudCanon(mejorCanon)) {
            mejorCanon = { ...(mejorCanon || {}), ...canonEval };
          }
        }
      }

      if (mejorCanon) {
        guardarInformeCanonico(mejorCanon);
        return mejorCanon;
      }

      return null;
    } catch (_e) {
      return mejorCanon;
    }
  }

  function construirUrlValidacion({ folio, sessionId, rut }) {
    const pathname = window.location.pathname || "";
    const esYaRaizValidar = /(?:^|\/)validar\.html$/i.test(pathname);
    const targetRel = esYaRaizValidar ? "./validar.html" : "../validar.html";
    const url = new URL(targetRel, window.location.href);
    url.search = "";
    const folioNorm = normalizarFolio(folio);
    if (folioNorm) url.searchParams.set("folio", folioNorm);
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

    const folioNorm = normalizarFolio(params.folio);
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
      const esErrorRed = !err || typeof err.status !== "number";
      if (!esReintento) {
        const colaRaw = parseJsonSafe(localStorage.getItem(STORAGE_KEYS.COLA_CORREOS), []) || [];
        const cola = Array.isArray(colaRaw) ? colaRaw : [];
        const firmaItem = `${destinatario}__${payload.folio || ""}__${payload.sessionId || ""}`;
        const sinDuplicado = cola.filter((item) => {
          const itemFirma = `${item && item.destinatario || ""}__${item && item.folio || ""}__${item && item.sessionId || ""}`;
          return itemFirma !== firmaItem;
        });
        sinDuplicado.unshift({
          destinatario,
          folio: payload.folio || null,
          sessionId: payload.sessionId || null,
          fecha: new Date().toISOString(),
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
    let cortePorRed = false;

    for (let i = 0; i < colaRaw.length; i++) {
      const item = colaRaw[i];
      if (!item || typeof item !== "object" || !item.payload) continue;
      if (cortePorRed) {
        pendientes.push(item);
        continue;
      }
      const res = await enviarCorreoPsico(item.payload, { esReintento: true });
      if (res && res.ok) {
        enviados++;
      } else {
        pendientes.push(item);
        if (res && res.networkError) {
          cortePorRed = true;
        }
      }
    }
    storageSetSafe(STORAGE_KEYS.COLA_CORREOS, JSON.stringify(pendientes.slice(0, 100)));
    return { enviados, pendientes: pendientes.length };
  }

  setTimeout(() => { procesarColaCorreos().catch(() => {}); }, 2500);

  window.SmkPsicoSync = {
    STORAGE_KEYS,
    CATALOGO_CARGOS_PSICO,
    parseJsonSafe,
    limpiarRut,
    normalizarFolio,
    formatearRutChileno,
    resolverClaveCargo,
    resolverBateriaCargo,
    normalizarSessionId,
    variantesSessionId,
    claveEstadoTrabajador,
    claveHdvTrabajador,
    claveInformeFolio,
    obtenerClienteSupabase,
    leerEstadoConsolidado,
    guardarEstadoConsolidado,
    guardarHdvConsolidado,
    leerHdvConsolidado,
    guardarModuloSesion,
    leerModuloSesion,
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