(function (global) {
  function parseJsonSafe(raw) {
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    try { return JSON.parse(raw); } catch (_e) { return null; }
  }

  function resolverContextoRO() {
    const params = new URLSearchParams(global.location.search);
    const trab = parseJsonSafe(global.localStorage.getItem("smk_ro_trabajador")) ||
                 parseJsonSafe(global.sessionStorage.getItem("smk_ro_trabajador")) || {};

    const rut = decodeURIComponent(params.get("rut") || trab.rut || global.localStorage.getItem("smk_ro_rut") || "--");
    const cleanRut = rut.replace(/[^0-9Kk]/g, "").toUpperCase() || "SRUT";
    const nombre = decodeURIComponent(params.get("nombre") || trab.nombre || global.localStorage.getItem("smk_ro_nombre") || "Evaluado Operacional");
    const cargo = decodeURIComponent(params.get("cargo") || trab.cargo || global.localStorage.getItem("smk_ro_cargo") || "conductor_forestal");
    const empresa = decodeURIComponent(params.get("empresa") || trab.empresa || global.localStorage.getItem("smk_ro_empresa_nombre") || "Empresa Mandante");

    // Prioriza session/invite_id en URL; si no viene al refrescar, usa el último sessionId persistido o uno estable por RUT+cargo
    const sessionId = (
      params.get("session") ||
      params.get("invite_id") ||
      global.sessionStorage.getItem("smk_ro_session_activa") ||
      global.localStorage.getItem("smk_ro_session_activa") ||
      trab.sessionId ||
      `RO_${cleanRut}_${cargo}`
    ).trim();

    try {
      global.localStorage.setItem("smk_ro_session_activa", sessionId);
      global.sessionStorage.setItem("smk_ro_session_activa", sessionId);
      global.localStorage.setItem("smk_ro_rut", rut);
      global.localStorage.setItem("smk_ro_nombre", nombre);
      global.localStorage.setItem("smk_ro_cargo", cargo);
    } catch (_e) {}

    return { rut, cleanRut, nombre, cargo, empresa, sessionId };
  }

  function clavesModuloRO(ctx, moduloKey) {
    return [
      `smk_ro_${ctx.sessionId}_modulo_${moduloKey}`,
      `smk_ro_${ctx.cleanRut}_${ctx.sessionId}_modulo_${moduloKey}`,
      `smk_ro_persist_${moduloKey}_${ctx.cleanRut}_${ctx.cargo}`,
      `smk_ro_persist_${moduloKey}_${ctx.cleanRut}`
    ];
  }

  function guardarResultadoModuloRO(moduloKey, payload) {
    const ctx = resolverContextoRO();
    const registro = Object.assign({}, payload, {
      modulo: payload.modulo || moduloKey,
      completado: true,
      estado: "completado",
      sessionId: ctx.sessionId,
      rut: ctx.rut,
      nombre: ctx.nombre,
      cargo: ctx.cargo,
      empresa: ctx.empresa,
      actualizadoEn: payload.actualizadoEn || Date.now()
    });

    const raw = JSON.stringify(registro);
    for (const key of clavesModuloRO(ctx, moduloKey)) {
      try { global.localStorage.setItem(key, raw); } catch (_e) {}
      try { global.sessionStorage.setItem(key, raw); } catch (_e) {}
    }

    // Actualiza mapa consolidado de la sesión y respaldo por RUT
    const mapKeys = [`smk_ro_resultados_${ctx.sessionId}`, `smk_ro_resultados_${ctx.cleanRut}`];
    for (const mKey of mapKeys) {
      const actual = parseJsonSafe(global.localStorage.getItem(mKey)) ||
                     parseJsonSafe(global.sessionStorage.getItem(mKey)) || {};
      actual[moduloKey] = registro;
      const mRaw = JSON.stringify(actual);
      try { global.localStorage.setItem(mKey, mRaw); } catch (_e) {}
      try { global.sessionStorage.setItem(mKey, mRaw); } catch (_e) {}
    }

    return registro;
  }

  function cargarResultadoModuloRO(moduloKey, ctxCustom) {
    const ctx = ctxCustom || resolverContextoRO();
    for (const key of clavesModuloRO(ctx, moduloKey)) {
      const dLocal = parseJsonSafe(global.localStorage.getItem(key));
      if (dLocal && (dLocal.completado || Object.keys(dLocal).length > 0)) return dLocal;

      const dSess = parseJsonSafe(global.sessionStorage.getItem(key));
      if (dSess && (dSess.completado || Object.keys(dSess).length > 0)) return dSess;
    }

    for (const mKey of [`smk_ro_resultados_${ctx.sessionId}`, `smk_ro_resultados_${ctx.cleanRut}`]) {
      const mapa = parseJsonSafe(global.localStorage.getItem(mKey)) ||
                   parseJsonSafe(global.sessionStorage.getItem(mKey));
      if (mapa && mapa[moduloKey]) return mapa[moduloKey];
    }

    return null;
  }

  global.SmkRoPersistencia = {
    resolverContextoRO,
    guardarResultadoModuloRO,
    cargarResultadoModuloRO
  };
})(window);