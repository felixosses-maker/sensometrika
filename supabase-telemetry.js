(function (global) {
  "use strict";

  const SUPABASE_URL = "https://kytuewhkhshrjddzoknv.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5dHVld2hraHNocmpkZHpva252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMzc4MzcsImV4cCI6MjEwNDcxMzgzN30.gNWbr8E7oF-56yKnNIDVvGIaGXfHkCCcKonWVDthp2k";
  const COLA_KEY = "smk_supabase_cola_telemetria_v1";
  const MAX_COLA = 150;
  const INTERVALO_DRENAJE_MS = 30000;

  let clientInstance = null;
  let flushing = false;
  let timerDrenaje = null;

  function getClient() {
    if (clientInstance) return clientInstance;
    if (global.supabase && typeof global.supabase.createClient === "function") {
      clientInstance = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: "smk_telemetry_auth_v1"
        }
      });
    }
    return clientInstance;
  }

  function esModoInvite() {
    try {
      const params = new URLSearchParams(global.location.search || "");
      return (params.get("mode") || "").toLowerCase() === "invite" || Boolean(params.get("invite_id"));
    } catch (_e) {
      return false;
    }
  }

  function leerCola() {
    try {
      const raw = global.localStorage.getItem(COLA_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function guardarCola(items) {
    try {
      const lista = Array.isArray(items) ? items : [];
      global.localStorage.setItem(COLA_KEY, JSON.stringify(lista.slice(-MAX_COLA)));
    } catch (_e) {}
  }

  function encolarPendiente(tabla, payload, conflictoCol, ultimoError) {
    const cola = leerCola();
    cola.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      tabla,
      payload,
      conflictoCol: conflictoCol || null,
      ultimoError: ultimoError || null,
      ts: new Date().toISOString()
    });
    guardarCola(cola);
    asegurarTimerDrenaje();
  }

  async function ejecutarEscritura(client, tabla, payload, conflictoCol) {
    const registro = { ...payload };
    if (tabla === "evaluaciones_pro_b2b" && registro.hardware_telemetry === undefined) {
      registro.hardware_telemetry = {
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "web",
        platform: typeof navigator !== "undefined" ? (navigator.platform || "web") : "web",
        ts: new Date().toISOString()
      };
    }

    if (conflictoCol) {
      return await client
        .from(tabla)
        .upsert([registro], { onConflict: conflictoCol })
        .select();
    }
    return await client.from(tabla).insert([registro]).select();
  }

  async function registrarTelemetria(tabla, payload, opciones = {}) {
    const conflictoCol = opciones.onConflict || null;

    if (!opciones.permitirDemo && esModoInvite()) {
      return { ok: true, modo: "invite_demo", omitido: true };
    }

    const client = getClient();
    if (!client) {
      encolarPendiente(tabla, payload, conflictoCol, {
        code: "NO_CLIENT",
        message: "Cliente Supabase no disponible"
      });
      return {
        ok: false,
        modo: "sin_cliente_encolado",
        code: "NO_CLIENT",
        message: "Cliente Supabase no disponible"
      };
    }

    try {
      const { data, error } = await ejecutarEscritura(client, tabla, payload, conflictoCol);
      if (error) {
        if (error.code === "23505") {
          return { ok: true, modo: "duplicado_existente", data };
        }
        const diag = { code: error.code || null, message: error.message || "Error BD" };
        encolarPendiente(tabla, payload, conflictoCol, diag);
        return {
          ok: false,
          modo: "error_bd_encolado",
          code: diag.code,
          message: diag.message,
          error
        };
      }
      return { ok: true, modo: "supabase_ok", data };
    } catch (err) {
      const diag = {
        code: (err && err.code) || "NETWORK_ERROR",
        message: (err && err.message) || "Error de red"
      };
      encolarPendiente(tabla, payload, conflictoCol, diag);
      return {
        ok: false,
        modo: "red_encolado",
        code: diag.code,
        message: diag.message,
        error: err
      };
    }
  }

  async function vaciarColaPendiente() {
    if (flushing) return { sincronizados: 0, pendientes: leerCola().length };
    const client = getClient();
    if (!client) return { sincronizados: 0, pendientes: leerCola().length };

    const snapshot = leerCola();
    if (!snapshot.length) {
      detenerTimerDrenaje();
      return { sincronizados: 0, pendientes: 0 };
    }

    flushing = true;
    const idsSincronizados = new Set();
    const erroresPorId = new Map();
    let sincronizados = 0;

    try {
      for (const item of snapshot) {
        try {
          const { error } = await ejecutarEscritura(client, item.tabla, item.payload, item.conflictoCol);
          if (!error || error.code === "23505") {
            if (item && item.id) idsSincronizados.add(item.id);
            sincronizados++;
          } else {
            erroresPorId.set(item.id, {
              code: error.code || null,
              message: error.message || "Error BD"
            });
          }
        } catch (err) {
          erroresPorId.set(item.id, {
            code: (err && err.code) || "NETWORK_ERROR",
            message: (err && err.message) || "Error de red"
          });
        }
      }

      // Fusión segura: no pisa items encolados mientras se ejecutaba el flush
      const colaActual = leerCola();
      const fusionada = [];
      for (const item of colaActual) {
        if (item && item.id && idsSincronizados.has(item.id)) continue;
        if (item && item.id && erroresPorId.has(item.id)) {
          fusionada.push({
            ...item,
            ultimoError: erroresPorId.get(item.id)
          });
        } else {
          fusionada.push(item);
        }
      }

      guardarCola(fusionada);
      if (!fusionada.length) detenerTimerDrenaje();
      return { sincronizados, pendientes: fusionada.length };
    } finally {
      flushing = false;
    }
  }

  function asegurarTimerDrenaje() {
    if (timerDrenaje) return;
    timerDrenaje = global.setInterval(function () {
      if (leerCola().length > 0) {
        vaciarColaPendiente();
      } else {
        detenerTimerDrenaje();
      }
    }, INTERVALO_DRENAJE_MS);
  }

  function detenerTimerDrenaje() {
    if (!timerDrenaje) return;
    global.clearInterval(timerDrenaje);
    timerDrenaje = null;
  }

  global.addEventListener("online", () => {
    vaciarColaPendiente();
  });

  if (global.document && typeof global.document.addEventListener === "function") {
    global.document.addEventListener("visibilitychange", () => {
      if (global.document.visibilityState === "visible" && leerCola().length > 0) {
        asegurarTimerDrenaje();
        vaciarColaPendiente();
      }
    });
  }

  global.addEventListener("DOMContentLoaded", () => {
    getClient();
    if (leerCola().length > 0) {
      asegurarTimerDrenaje();
      vaciarColaPendiente();
    }
  });

  global.SmkSupabaseTelemetry = {
    get client() {
      return getClient();
    },
    get url() {
      return SUPABASE_URL;
    },
    get anonKey() {
      return SUPABASE_ANON_KEY;
    },
    getClient,
    registrarTelemetria,
    vaciarColaPendiente,
    leerCola,
    esModoInvite
  };
})(window);