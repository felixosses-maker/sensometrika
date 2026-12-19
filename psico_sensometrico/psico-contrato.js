(function (global) {
  "use strict";

  const SUPABASE_URL = "https://kytuewhkhshrjddzoknv.supabase.co";
  // Reemplaza por tu anon public JWT (eyJ...) si tu despliegue rechaza el formato sb_publishable_.
  const SUPABASE_ANON_KEY = "sb_publishable_ou-yRIieMQOGoWJ4YZIYtg_-Lusc711";

  let cachedClient = null;

  function limpiarRut(rut) {
    return String(rut || "").replace(/[^0-9Kk]/g, "").toUpperCase();
  }

  function formatearRut(rut) {
    const limpio = limpiarRut(rut);
    if (!limpio) return "";
    if (limpio.length === 1) return limpio;
    const cuerpo = limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${cuerpo}-${limpio.slice(-1)}`;
  }

  function normalizarFolio(folio) {
    return String(folio || "").trim().toUpperCase();
  }

  function normalizarSessionId(sessionId, rut) {
    const raw = String(sessionId || "").trim();
    if (!raw) return "";
    if (global.SmkPsicoSync && typeof global.SmkPsicoSync.normalizarSessionId === "function") {
      return global.SmkPsicoSync.normalizarSessionId(raw, limpiarRut(rut));
    }
    return raw.replace(/^SESION_(?:B2B|PRO)_/, "SESION_PSICO_");
  }

  function obtenerSupabaseClient() {
    if (global.SmkSupabaseTelemetry && global.SmkSupabaseTelemetry.client) {
      return global.SmkSupabaseTelemetry.client;
    }
    if (cachedClient) return cachedClient;
    if (global.supabase && typeof global.supabase.createClient === "function") {
      const url = global.SUPABASE_URL || SUPABASE_URL;
      const key = global.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY;
      cachedClient = global.supabase.createClient(url, key);
      return cachedClient;
    }
    return null;
  }

  function construirUrlValidacion(opts) {
    const o = opts || {};
    const origen = global.location && global.location.origin
      ? global.location.origin
      : "https://www.sensometrika.com";
    const url = new URL("/psico_sensometrico/validar_v2.html", origen);
    if (o.folio) url.searchParams.set("folio", normalizarFolio(o.folio));
    if (o.session) url.searchParams.set("session", String(o.session).trim());
    if (o.rut) url.searchParams.set("rut", formatearRut(o.rut) || String(o.rut).trim());
    if (o.hash) url.searchParams.set("hash", String(o.hash).trim().toUpperCase());
    return url.toString();
  }

  function construirUrlInforme(opts) {
    const o = opts || {};
    const origen = global.location && global.location.origin
      ? global.location.origin
      : "https://www.sensometrika.com";
    const url = new URL("/psico_sensometrico/informe_v2.html", origen);
    const params = {
      env: "psicosensometrico",
      mode: "b2b",
      rama: "psico_sensometrico",
      token: o.token || "",
      session: o.session || "",
      rut: o.rut || "",
      nombre: o.nombre || "",
      cargo: o.cargo || "",
      empresa: o.empresa || "",
      rutEmpresa: o.rutEmpresa || "",
      codigoCompra: o.codigoCompra || ""
    };
    Object.keys(params).forEach(function (k) {
      if (params[k]) url.searchParams.set(k, params[k]);
    });
    if (o.folio) url.searchParams.set("folio", normalizarFolio(o.folio));
    if (o.cerrada) {
      url.searchParams.set("cerrada", "1");
      url.searchParams.set("postInforme", "1");
    }
    return url.toString();
  }

  function parseJsonSafe(raw, fallback) {
    if (!raw) return fallback;
    if (typeof raw === "object") return raw;
    try {
      return JSON.parse(raw);
    } catch (_e) {
      return fallback;
    }
  }

  global.SmkPsicoContrato = {
    SUPABASE_URL: SUPABASE_URL,
    SUPABASE_ANON_KEY: SUPABASE_ANON_KEY,
    limpiarRut: limpiarRut,
    formatearRut: formatearRut,
    normalizarFolio: normalizarFolio,
    normalizarSessionId: normalizarSessionId,
    obtenerSupabaseClient: obtenerSupabaseClient,
    construirUrlValidacion: construirUrlValidacion,
    construirUrlInforme: construirUrlInforme,
    parseJsonSafe: parseJsonSafe
  };
})(window);