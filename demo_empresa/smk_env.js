/* ==========================================================================
   SENSOMETRIKA - Entorno Aislado Demo B2B (smk_env.js)
   • Aísla claves de almacenamiento, modo y rutas para demo_b2b
   • Evita colisiones con flujos B2B oficiales y B2C
   ========================================================================== */

(function (global) {
  'use strict';

  const PREFIX = 'smk_demo_b2b_';

  const urlParams = new URLSearchParams(global.location.search || '');
  const modeFromUrl = (urlParams.get('mode') || '').toLowerCase();

  const SMK_ENV = {
    envName: 'demo_b2b',
    mode: modeFromUrl || 'b2b',
    isDemoB2B: true,
    prefix: PREFIX,
    defaults: {
      intentos: 10,
      maxSimulaciones: 1,
      umbralAprobadoMs: 350,
      toleranciaAnticipacion: 0,
      logoFile: 'sensometrica.jpg',
      menuDemo: 'menu_b2b_planes.html'
    },

    key(rawKey) {
      const clean = String(rawKey || '').replace(/^smk_demo_b2b_/, '');
      return `${PREFIX}${clean}`;
    },

    setItem(rawKey, value) {
      const k = this.key(rawKey);
      const serialized = typeof value === 'string' ? value : JSON.stringify(value);
      global.localStorage.setItem(k, serialized);
      return k;
    },

    getItem(rawKey, fallback = null) {
      const raw = global.localStorage.getItem(this.key(rawKey));
      if (raw === null || raw === undefined) return fallback;
      try {
        return JSON.parse(raw);
      } catch (_e) {
        return raw;
      }
    },

    removeItem(rawKey) {
      global.localStorage.removeItem(this.key(rawKey));
    },

    clearAllDemoData() {
      const keysToRemove = [];
      for (let i = 0; i < global.localStorage.length; i++) {
        const k = global.localStorage.key(i);
        if (k && k.startsWith(PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => global.localStorage.removeItem(k));
    },

    getSessionId() {
      const fromUrl = urlParams.get('session') || urlParams.get('token');
      if (fromUrl) {
        this.setItem('session_activa', fromUrl);
        return fromUrl;
      }
      const existing = this.getItem('session_activa');
      if (existing) return existing;

      const created = `DEMO_B2B_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      this.setItem('session_activa', created);
      return created;
    },

    buildUrl(targetPage, extraParams = {}) {
      const merged = new URLSearchParams(global.location.search || '');
      merged.set('mode', 'b2b');
      merged.set('env', 'demo_b2b');
      merged.set('session', this.getSessionId());

      Object.entries(extraParams).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') {
          merged.set(k, String(v));
        } else {
          merged.delete(k);
        }
      });

      const qs = merged.toString();
      return qs ? `${targetPage}?${qs}` : targetPage;
    }
  };

  // Inicializar sesión aislada automáticamente al cargar
  SMK_ENV.getSessionId();

  global.SMK_ENV = SMK_ENV;
})(window);