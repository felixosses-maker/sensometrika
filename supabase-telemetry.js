(function (global) {
  "use strict";

  const SUPABASE_URL = "https://kytuewhkhshrjddzoknv.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5dHVld2hraHNocmpkZHpva252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMzc4MzcsImV4cCI6MjEwNDcxMzgzN30.gNWbr8E7oF-56yKnNIDVvGIaGXfHkCCcKonWVDthp2k";
  const COLA_KEY = "smk_supabase_cola_telemetria_v1";

  let clientInstance = null;
  let flushing = false;

  function getClient() {
    if (clientInstance) return clientInstance;
    if (global.supabase && typeof global.supabase.createClient === "function") {
      clientInstance = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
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
      global.localStorage.setItem(COLA_KEY, JSON.stringify(items.slice(0, 150)));
    } catch (_e) {}
  }

  function encolarPendiente(tabla, payload, conflictoCol) {
    const cola = leerCola();
    cola.unshift({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      tabla,
      payload,
      conflictoCol: conflictoCol || null,
      ts: new Date().toISOString()
    });
    guardarCola(cola);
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
      encolarPendiente(tabla, payload, conflictoCol);
      return { ok: false, modo: "sin_cliente_encolado" };
    }

    try {
      const { data, error } = await ejecutarEscritura(client, tabla, payload, conflictoCol);
      if (error) {
        if (error.code === "23505") {
          return { ok: true, modo: "duplicado_existente", data };
        }
        encolarPendiente(tabla, payload, conflictoCol);
        return { ok: false, modo: "error_bd_encolado", error };
      }
      return { ok: true, modo: "supabase_ok", data };
    } catch (err) {
      encolarPendiente(tabla, payload, conflictoCol);
      return { ok: false, modo: "red_encolado", error: err };
    }
  }

  async function vaciarColaPendiente() {
    if (flushing) return { sincronizados: 0, pendientes: leerCola().length };
    const client = getClient();
    if (!client) return { sincronizados: 0, pendientes: leerCola().length };

    const cola = leerCola();
    if (!cola.length) return { sincronizados: 0, pendientes: 0 };

    flushing = true;
    const restantes = [];
    let sincronizados = 0;

    try {
      for (const item of cola) {
        try {
          const { error } = await ejecutarEscritura(client, item.tabla, item.payload, item.conflictoCol);
          if (!error || error.code === "23505") {
            sincronizados++;
          } else {
            restantes.push(item);
          }
        } catch (_e) {
          restantes.push(item);
        }
      }
      guardarCola(restantes);
      return { sincronizados, pendientes: restantes.length };
    } finally {
      flushing = false;
    }
  }

  global.addEventListener("online", () => {
    vaciarColaPendiente();
  });

  global.addEventListener("DOMContentLoaded", () => {
    getClient();
    vaciarColaPendiente();
  });

  global.SmkSupabaseTelemetry = {
    get client() {
      return getClient();
    },
    getClient,
    registrarTelemetria,
    vaciarColaPendiente,
    leerCola,
    esModoInvite
  };
})(window);