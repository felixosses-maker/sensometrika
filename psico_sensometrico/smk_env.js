(function (global) {
  "use strict";

  const ENTORNOS = {
    b2c: {
      id: "b2c",
      prefijoSession: "SESION_B2C_",
      home: "verificacion_trabajador.html",
      menu: "menu.html",
      informe: "menu.html",
      permitidas: ["verificacion_trabajador.html", "menu.html"]
    },
    b2b_planes: {
      id: "b2b_planes",
      prefijoSession: "SESION_B2B_",
      home: "verificacion_trabajador.html",
      menu: "menu_b2b.html",
      informe: "informe.html",
      permitidas: ["verificacion_trabajador.html", "menu_b2b.html", "informe.html"]
    },
    demo_b2b: {
      id: "demo_b2b",
      prefijoSession: "SESION_DEMO_",
      home: "verificacion_trabajador.html",
      menu: "menu_b2b.html",
      informe: "menu_b2b.html",
      permitidas: ["verificacion_trabajador.html", "menu_b2b.html"]
    },
    psicosensometrico: {
      id: "psicosensometrico",
      prefijoSession: "SESION_PSICO_",
      home: "verificacion_trabajador.html",
      menu: "menu_b2b.html",
      informe: "informe.html",
      permitidas: [
        "verificacion_trabajador.html",
        "menu_b2b.html",
        "informe.html",
        "resultado_trabajador.html",
        "reactimetro_avanzado.html",
        "palancas_bimanual.html",
        "punteo.html",
        "vigilancia_fatiga.html",
        "carga_dual_cognitiva.html",
        "test.html",
        "modulos/reactimetro_avanzado.html",
        "modulos/palancas_bimanual.html",
        "modulos/punteo.html",
        "modulos/vigilancia_fatiga.html",
        "modulos/carga_dual_cognitiva.html",
        "modulos/test.html"
      ]
    }
  };

  function leerJson(raw) {
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (_e) { return null; }
  }

  function decodificarSeguro(valor) {
    if (!valor) return "";
    try {
      return decodeURIComponent(valor);
    } catch (_e) {
      return String(valor);
    }
  }

  function limpiarRut(rut) {
    return String(rut || "").replace(/[^0-9Kk]/g, "").toUpperCase();
  }

  function crearEntorno(envId = "psicosensometrico", rutasExtraPermitidas = []) {
    const cfg = ENTORNOS[envId] || ENTORNOS.psicosensometrico;
    const extras = Array.isArray(rutasExtraPermitidas) ? rutasExtraPermitidas : [];
    const permitidasSet = new Set([...cfg.permitidas, ...extras]);
    const params = new URLSearchParams(global.location.search);

    const kUsuario = `smk_${cfg.id}_usuario`;
    const kSessionActiva = `smk_${cfg.id}_session_activa`;
    const usuarioPrev = leerJson(global.localStorage.getItem(kUsuario)) || {};

    const rutParamRaw = params.get("rut");
    const rutParam = rutParamRaw ? decodificarSeguro(rutParamRaw) : "";
    const cleanRutParam = limpiarRut(rutParam);
    const cleanRutPrev = limpiarRut(usuarioPrev.rut);

    const sessionParam = (params.get("session") || "").trim();
    const mismaSesionPrevia = Boolean(sessionParam && usuarioPrev.session === sessionParam);
    const mismoRutPrevio = Boolean(cleanRutParam && cleanRutPrev && cleanRutParam === cleanRutPrev);
    const puedeReusarPrevio = mismoRutPrevio || (!cleanRutParam && mismaSesionPrevia);

    const nombre = (params.get("nombre") ? decodificarSeguro(params.get("nombre")) : "")
      || (puedeReusarPrevio ? usuarioPrev.nombre : "")
      || "Evaluado";
    const rut = rutParam
      || (puedeReusarPrevio ? usuarioPrev.rut : "")
      || "--";
    const cargo = (params.get("cargo") ? decodificarSeguro(params.get("cargo")) : "")
      || (puedeReusarPrevio ? usuarioPrev.cargo : "")
      || "Operador";
    const empresa = (params.get("empresa") ? decodificarSeguro(params.get("empresa")) : "")
      || (puedeReusarPrevio ? usuarioPrev.empresa : "")
      || "Empresa Mandante";
    const cleanRut = limpiarRut(rut);

    let sessionId = (sessionParam && sessionParam.startsWith(cfg.prefijoSession))
      ? sessionParam
      : (puedeReusarPrevio && usuarioPrev.session && usuarioPrev.session.startsWith(cfg.prefijoSession)
          ? usuarioPrev.session
          : "");

    if (!sessionId) {
      sessionId = `${cfg.prefijoSession}${cleanRut || "EVAL"}_${Date.now()}`;
    }

    if (params.get("env") !== cfg.id || params.get("session") !== sessionId) {
      params.set("env", cfg.id);
      params.set("session", sessionId);
      const urlCorregida = `${global.location.pathname}?${params.toString()}`;
      try {
        global.history.replaceState(null, "", urlCorregida);
      } catch (_e) {}
    }

    try {
      global.localStorage.setItem(kSessionActiva, sessionId);
      global.localStorage.setItem(kUsuario, JSON.stringify({
        ...(puedeReusarPrevio ? usuarioPrev : {}),
        env: cfg.id,
        nombre,
        rut,
        cargo,
        empresa,
        session: sessionId
      }));
    } catch (_e) {}

    function claveSesion(nombreClave) {
      return `smk_${cfg.id}_${cleanRut || "SINRUT"}_${sessionId}_${nombreClave}`;
    }

    function obtenerRendidos() {
      const data = leerJson(global.localStorage.getItem(claveSesion("modulos_rendidos")));
      return data && typeof data === "object" && !Array.isArray(data) ? data : {};
    }

    function marcarModuloCompletado(moduloId, payloadResultado = {}) {
      if (!moduloId) return;
      const basePayload = payloadResultado && typeof payloadResultado === "object"
        ? payloadResultado
        : { valor: payloadResultado };
      try {
        global.localStorage.setItem(claveSesion(`modulo_${moduloId}`), JSON.stringify({
          ...basePayload,
          env: cfg.id,
          sessionId,
          rut,
          completado: true,
          fecha: new Date().toISOString()
        }));

        const actual = obtenerRendidos();
        actual[moduloId] = true;
        global.localStorage.setItem(claveSesion("modulos_rendidos"), JSON.stringify(actual));

        if (global.SmkPsicoSync && typeof global.SmkPsicoSync.guardarModuloSesion === "function") {
          global.SmkPsicoSync.guardarModuloSesion(cleanRut, sessionId, moduloId, basePayload);
        }
      } catch (_e) {}
    }

    function obtenerResultadoModulo(moduloId) {
      if (!moduloId) return null;
      return leerJson(global.localStorage.getItem(claveSesion(`modulo_${moduloId}`)));
    }

    function estaModuloCompletado(moduloId) {
      const rendidos = obtenerRendidos();
      if (rendidos[moduloId] === true) return true;
      const res = obtenerResultadoModulo(moduloId);
      return Boolean(res && res.completado === true);
    }

    function guardarIdentidad(identidad = {}) {
      const prev = leerJson(global.localStorage.getItem(kUsuario)) || {};
      const nextRut = limpiarRut(identidad.rut || rut) || cleanRut;
      const nextSession = identidad.session || sessionId;
      const payload = {
        ...prev,
        ...identidad,
        env: cfg.id,
        session: nextSession
      };
      try {
        global.localStorage.setItem(kUsuario, JSON.stringify(payload));
        if (nextRut && nextSession) {
          global.localStorage.setItem(
            `smk_${cfg.id}_${nextRut}_${nextSession}_identidad`,
            JSON.stringify(payload)
          );
        }
      } catch (_e) {}
    }

    function obtenerIdentidad() {
      const base = leerJson(global.localStorage.getItem(kUsuario)) || {};
      const det = leerJson(global.localStorage.getItem(claveSesion("identidad"))) || {};
      return { ...base, ...det };
    }

    async function capturarCheckpoint(numCheckpoint, videoElementExistente = null) {
      let streamTemporal = null;
      let videoEl = videoElementExistente;

      try {
        if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
          if (!global.navigator || !global.navigator.mediaDevices || !global.navigator.mediaDevices.getUserMedia) {
            return null;
          }
          streamTemporal = await global.navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
            audio: false
          });
          videoEl = global.document.createElement("video");
          videoEl.muted = true;
          videoEl.playsInline = true;
          videoEl.srcObject = streamTemporal;
          await videoEl.play();
          await new Promise((r) => setTimeout(r, 180));
        }

        const w = videoEl.videoWidth || 320;
        const h = videoEl.videoHeight || 240;
        const canvas = global.document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(videoEl, 0, 0, w, h);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        const ts = new Date().toLocaleString("es-CL", { hour12: false });
        const hito = `cp${numCheckpoint}`;
        const registro = { imagen: dataUrl, timestamp: ts, checkpoint: hito };

        try {
          if (cleanRut) {
            global.localStorage.setItem(`sensometrika_cp${numCheckpoint}_${cleanRut}`, JSON.stringify(registro));
            global.localStorage.setItem(`sensometrika_cp${numCheckpoint}_img`, dataUrl);
          }
          global.localStorage.setItem(`sensometrika_checkpoint_${numCheckpoint}`, JSON.stringify(registro));
          global.localStorage.setItem(claveSesion(hito), JSON.stringify(registro));

          const sesionActual = leerJson(global.localStorage.getItem("sensometrika_psico_sesion")) || {};
          sesionActual.checkpoints = sesionActual.checkpoints && typeof sesionActual.checkpoints === "object"
            ? { ...sesionActual.checkpoints }
            : {};
          sesionActual.checkpoints[hito] = {
            checkpoint: hito,
            timestamp: ts,
            tieneImagen: Boolean(dataUrl)
          };
          sesionActual[`cp${numCheckpoint}_ts`] = ts;
          global.localStorage.setItem("sensometrika_psico_sesion", JSON.stringify(sesionActual));
        } catch (_e) {}

        return registro;
      } catch (_e) {
        return null;
      } finally {
        if (streamTemporal) {
          streamTemporal.getTracks().forEach((t) => {
            try { t.stop(); } catch (_err) {}
          });
        }
      }
    }

    function construirQuery(extra = {}) {
      const q = new URLSearchParams({
        env: cfg.id,
        nombre,
        rut,
        cargo,
        empresa,
        session: sessionId,
        ...extra
      });
      return `?${q.toString()}`;
    }

    function resolverRutaRelativa(rutaCruda) {
      const sinQuery = String(rutaCruda || "").split("?")[0].trim();
      const sinSlashInicial = sinQuery.replace(/^\/+/, "");
      const sinPuntos = sinSlashInicial.replace(/^(\.\.\/)+/, "");

      const esPermitida = permitidasSet.has(sinSlashInicial) || permitidasSet.has(sinPuntos);
      const baseArchivo = esPermitida ? sinPuntos : cfg.menu;

      const estamosEnSubcarpetaModulos = /(?:^|\/)modulos\/[^/]*$/i.test(global.location.pathname || "");
      const yaTraeSubirNivel = sinSlashInicial.startsWith("../");
      const yaTraePrefijoModulos = baseArchivo.startsWith("modulos/");

      if (estamosEnSubcarpetaModulos && !yaTraeSubirNivel && !yaTraePrefijoModulos) {
        return `../${baseArchivo}`;
      }
      return baseArchivo;
    }

    function irA(rutaRelativa, extra = {}) {
      const destinoFinal = resolverRutaRelativa(rutaRelativa);
      global.location.href = `${destinoFinal}${construirQuery(extra)}`;
    }

    return {
      id: cfg.id,
      home: cfg.home,
      menu: cfg.menu,
      informe: cfg.informe,
      nombre,
      rut,
      cleanRut,
      cargo,
      empresa,
      sessionId,
      claveSesion,
      obtenerRendidos,
      marcarModuloCompletado,
      obtenerResultadoModulo,
      estaModuloCompletado,
      guardarIdentidad,
      obtenerIdentidad,
      capturarCheckpoint,
      construirQuery,
      irA
    };
  }

  global.SMKEnv = { crearEntorno, ENTORNOS };
})(window);