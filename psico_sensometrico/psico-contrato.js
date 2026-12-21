(function (global) {
  "use strict";

  const SUPABASE_URL = "https://kytuewhkhshrjddzoknv.supabase.co";
  const SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5dHVld2hraHNocmpkZHpva252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMzc4MzcsImV4cCI6MjEwNDcxMzgzN30.gNWbr8E7oF-56yKnNIDVvGIaGXfHkCCcKonWVDthp2k";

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
    if (global.__smkSupabaseSingleton) {
      cachedClient = global.__smkSupabaseSingleton;
      return cachedClient;
    }
    if (global.SmkSupabaseTelemetry && global.SmkSupabaseTelemetry.client) {
      cachedClient = global.SmkSupabaseTelemetry.client;
      return cachedClient;
    }
    if (global.SmkPsicoSync && typeof global.SmkPsicoSync.obtenerClienteSupabase === "function") {
      const syncClient = global.SmkPsicoSync.obtenerClienteSupabase();
      if (syncClient) {
        cachedClient = syncClient;
        return cachedClient;
      }
    }
    if (cachedClient) return cachedClient;
    if (global.supabase && typeof global.supabase.createClient === "function") {
      cachedClient = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: "smk_psico_auth_v1"
        }
      });
      return cachedClient;
    }
    return null;
  }

  function construirUrlValidacion(opts) {
    const o = opts || {};
    const origen = global.location && global.location.origin
      ? global.location.origin
      : "https://www.sensometrika.com";
    const url = new URL("/psico_sensometrico/validar.html", origen);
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
    const url = new URL("/psico_sensometrico/informe.html", origen);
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