(function (global) {
  function parseJsonSafe(raw) {
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    try { return JSON.parse(raw); } catch (_e) { return null; }
  }

  function escribirStorage(key, val) {
    if (!key) return;
    const str = typeof val === "string" ? val : JSON.stringify(val);
    try { global.localStorage.setItem(key, str); } catch (_e) {}
    try { global.sessionStorage.setItem(key, str); } catch (_e) {}
  }

  function leerStorage(key) {
    if (!key) return null;
    try {
      const l = global.localStorage.getItem(key);
      if (l !== null && l !== "") return l;
    } catch (_e) {}
    try {
      const s = global.sessionStorage.getItem(key);
      if (s !== null && s !== "") return s;
    } catch (_e) {}
    return null;
  }

  function extraerImagen(val) {
    if (!val) return "";
    if (typeof val === "string") {
      const s = val.trim();
      if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/i.test(s)) return s;
      if (/^https?:\/\//i.test(s)) return s;
      return "";
    }
    if (typeof val === "object") {
      return extraerImagen(
        val.imagen || val.foto || val.fotoRostroDataUrl ||
        val.firmaDataUrl || val.dataUrl || val.src || val.url || val.firma || ""
      );
    }
    return "";
  }

  function resolverContextoRO() {
    const params = new URLSearchParams(global.location.search);
    const trab = parseJsonSafe(leerStorage("smk_ro_trabajador")) || {};

    const rut = decodeURIComponent(params.get("rut") || trab.rut || leerStorage("smk_ro_rut") || "--");
    const cleanRut = rut.replace(/[^0-9Kk]/g, "").toUpperCase() || "SRUT";
    const nombre = decodeURIComponent(params.get("nombre") || trab.nombre || leerStorage("smk_ro_nombre") || "Evaluado Operacional");
    const cargo = decodeURIComponent(params.get("cargo") || trab.cargo || leerStorage("smk_ro_cargo") || "conductor_forestal");
    const empresa = decodeURIComponent(params.get("empresa") || trab.empresa || leerStorage("smk_ro_empresa_nombre") || "Empresa Mandante");

    const sessionId = (
      params.get("session") ||
      params.get("invite_id") ||
      leerStorage("smk_ro_session_activa") ||
      leerStorage("smk_ro_session") ||
      trab.sessionId ||
      `RO_${cleanRut}_${cargo}`
    ).trim();

    escribirStorage("smk_ro_session_activa", sessionId);
    escribirStorage("smk_ro_session", sessionId);
    escribirStorage("smk_ro_rut", rut);
    escribirStorage("smk_ro_nombre", nombre);
    escribirStorage("smk_ro_cargo", cargo);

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
      escribirStorage(key, raw);
    }

    const mapKeys = [`smk_ro_resultados_${ctx.sessionId}`, `smk_ro_resultados_${ctx.cleanRut}`];
    for (const mKey of mapKeys) {
      const actual = parseJsonSafe(leerStorage(mKey)) || {};
      actual[moduloKey] = registro;
      escribirStorage(mKey, actual);
    }

    return registro;
  }

  function cargarResultadoModuloRO(moduloKey, ctxCustom) {
    const ctx = ctxCustom || resolverContextoRO();
    for (const key of clavesModuloRO(ctx, moduloKey)) {
      const d = parseJsonSafe(leerStorage(key));
      if (d && (d.completado || Object.keys(d).length > 0)) return d;
    }

    for (const mKey of [`smk_ro_resultados_${ctx.sessionId}`, `smk_ro_resultados_${ctx.cleanRut}`]) {
      const mapa = parseJsonSafe(leerStorage(mKey));
      if (mapa && mapa[moduloKey]) return mapa[moduloKey];
    }

    return null;
  }

  function guardarCheckpointRO(etapa, datos = {}, ctxCustom) {
    const etapaNorm = String(etapa || "").toLowerCase();
    if (!["cp1", "cp2", "cp3"].includes(etapaNorm)) return null;
    const ctx = ctxCustom || resolverContextoRO();
    const img = extraerImagen(datos);
    const ahoraFmt = datos.timestamp || new Date().toLocaleString("es-CL", { hour12: false });

    const payload = Object.assign({}, typeof datos === "object" ? datos : {}, {
      imagen: img || null,
      timestamp: ahoraFmt,
      timestampIso: datos.timestampIso || new Date().toISOString(),
      sessionId: ctx.sessionId,
      cleanRut: ctx.cleanRut,
      rut: ctx.rut,
      checkpoint: etapaNorm,
      completado: Boolean(img || datos.completado)
    });

    escribirStorage(`smk_ro_${ctx.sessionId}_${etapaNorm}`, payload);
    if (ctx.cleanRut && ctx.cleanRut !== "SRUT") {
      escribirStorage(`sensometrika_${etapaNorm}_${ctx.cleanRut}_${ctx.sessionId}`, payload);
      escribirStorage(`sensometrika_${etapaNorm}_${ctx.cleanRut}`, payload);
      if (etapaNorm === "cp1" && img) {
        escribirStorage(`sensometrika_ro_foto_${ctx.cleanRut}_${ctx.sessionId}`, img);
        escribirStorage(`sensometrika_ro_foto_${ctx.cleanRut}`, img);
      }
    }

    const etapasKey = `smk_ro_biometria_3etapas_${ctx.sessionId}`;
    const etapasActuales = parseJsonSafe(leerStorage(etapasKey)) || {};
    etapasActuales[etapaNorm] = payload;
    escribirStorage(etapasKey, etapasActuales);

    const bio = parseJsonSafe(leerStorage("smk_ro_biometria")) || {};
    bio.sessionId = ctx.sessionId;
    bio.rut = ctx.rut;
    bio[etapaNorm] = payload;
    if (etapaNorm === "cp1" && img) {
      bio.foto = img;
      bio.timestamp = ahoraFmt;
    }
    escribirStorage("smk_ro_biometria", bio);

    if (etapaNorm === "cp1" && img) {
      const trab = parseJsonSafe(leerStorage("smk_ro_trabajador")) || {};
      trab.foto = img;
      trab.cp1 = payload;
      escribirStorage("smk_ro_trabajador", trab);
    }

    return payload;
  }

  function cargarCheckpointRO(num, ctxCustom) {
    const etapaNorm = `cp${num}`;
    const ctx = ctxCustom || resolverContextoRO();
    const etapasSid = parseJsonSafe(leerStorage(`smk_ro_biometria_3etapas_${ctx.sessionId}`)) || {};
    const etapasRut = (ctx.cleanRut && ctx.cleanRut !== "SRUT")
      ? (parseJsonSafe(leerStorage(`smk_ro_biometria_3etapas_${ctx.cleanRut}`)) || {})
      : {};
    const bio = parseJsonSafe(leerStorage("smk_ro_biometria")) || {};
    const trab = parseJsonSafe(leerStorage("smk_ro_trabajador")) || {};

    const candidatos = [
      etapasSid[etapaNorm],
      parseJsonSafe(leerStorage(`smk_ro_${ctx.sessionId}_${etapaNorm}`)),
      parseJsonSafe(leerStorage(`smk_ro_${ctx.sessionId}_checkpoint_${num}`)),
      parseJsonSafe(leerStorage(`smk_ro_${ctx.sessionId}_cp_${num}`)),
      (ctx.cleanRut && ctx.cleanRut !== "SRUT") ? parseJsonSafe(leerStorage(`sensometrika_${etapaNorm}_${ctx.cleanRut}_${ctx.sessionId}`)) : null,
      (ctx.cleanRut && ctx.cleanRut !== "SRUT") ? parseJsonSafe(leerStorage(`sensometrika_${etapaNorm}_${ctx.cleanRut}`)) : null,
      etapasRut[etapaNorm],
      bio[etapaNorm],
      bio.checkpoints && bio.checkpoints[etapaNorm]
    ];

    if (num === 1) {
      candidatos.push(
        trab.cp1,
        trab.foto,
        bio.foto,
        (ctx.cleanRut && ctx.cleanRut !== "SRUT") ? leerStorage(`sensometrika_ro_foto_${ctx.cleanRut}_${ctx.sessionId}`) : null,
        (ctx.cleanRut && ctx.cleanRut !== "SRUT") ? leerStorage(`sensometrika_ro_foto_${ctx.cleanRut}`) : null
      );
    } else if (num === 2) {
      candidatos.push(trab.cp2);
    } else if (num === 3) {
      candidatos.push(trab.cp3);
    }

    for (const c of candidatos) {
      if (!c) continue;
      if (typeof c === "string") {
        const img = extraerImagen(c);
        if (img) return { imagen: img, timestamp: `${etapaNorm.toUpperCase()} · Registrado` };
      } else if (typeof c === "object") {
        const img = extraerImagen(c);
        const ts = c.timestamp || c.fecha || c.ts || c.hora || c.fechaRegistro || "";
        if (img || ts || c.completado) {
          return { imagen: img || null, timestamp: ts || `${etapaNorm.toUpperCase()} · Verificado` };
        }
      }
    }
    return null;
  }

  function guardarFirmaRO(firmaData, ctxCustom) {
    const ctx = ctxCustom || resolverContextoRO();
    const img = extraerImagen(firmaData);
    if (!img) return null;
    const ahoraFmt = (typeof firmaData === "object" && firmaData.timestamp) || new Date().toLocaleString("es-CL", { hour12: false });
    const payload = {
      firmaDataUrl: img,
      imagen: img,
      timestamp: ahoraFmt,
      sessionId: ctx.sessionId,
      cleanRut: ctx.cleanRut,
      rut: ctx.rut,
      completado: true
    };

    escribirStorage(`smk_ro_${ctx.sessionId}_firma`, payload);
    if (ctx.cleanRut && ctx.cleanRut !== "SRUT") {
      escribirStorage(`sensometrika_ro_firma_${ctx.cleanRut}_${ctx.sessionId}`, img);
      escribirStorage(`sensometrika_ro_firma_${ctx.cleanRut}`, img);
    }

    const bio = parseJsonSafe(leerStorage("smk_ro_biometria")) || {};
    bio.firma = img;
    bio.firmaDataUrl = img;
    escribirStorage("smk_ro_biometria", bio);

    const trab = parseJsonSafe(leerStorage("smk_ro_trabajador")) || {};
    trab.firma = img;
    escribirStorage("smk_ro_trabajador", trab);

    return payload;
  }

  function cargarFirmaRO(ctxCustom) {
    const ctx = ctxCustom || resolverContextoRO();
    const bio = parseJsonSafe(leerStorage("smk_ro_biometria")) || {};
    const trab = parseJsonSafe(leerStorage("smk_ro_trabajador")) || {};

    const candidatos = [
      leerStorage(`smk_ro_${ctx.sessionId}_firma`),
      parseJsonSafe(leerStorage(`smk_ro_${ctx.sessionId}_firma`)),
      (ctx.cleanRut && ctx.cleanRut !== "SRUT") ? leerStorage(`sensometrika_ro_firma_${ctx.cleanRut}_${ctx.sessionId}`) : null,
      (ctx.cleanRut && ctx.cleanRut !== "SRUT") ? leerStorage(`sensometrika_ro_firma_${ctx.cleanRut}`) : null,
      bio.firma,
      bio.firmaDataUrl,
      trab.firma
    ];

    for (const c of candidatos) {
      const img = extraerImagen(c);
      if (img) return img;
    }
    return null;
  }

  global.SmkRoPersistencia = {
    resolverContextoRO,
    guardarResultadoModuloRO,
    cargarResultadoModuloRO,
    guardarCheckpointRO,
    cargarCheckpointRO,
    guardarFirmaRO,
    cargarFirmaRO
  };
})(window);