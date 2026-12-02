/* ==========================================================================
   SENSOMETRIKA - GUARDIÁN DE ACCESO Y NAVEGACIÓN (guardia-acceso.js)
   • Registra contexto de navegación desde el ingreso
   • Protege rutas B2C y B2B en producción evitando saltos directos sin sesión
   • Respeta el entorno local (localhost / 127.0.0.1) para pruebas ágiles
   ========================================================================== */

(function () {
  'use strict';

  const RUTA_ACTUAL = (window.location.pathname || '').toLowerCase();
  const PARAMS = new URLSearchParams(window.location.search);
  const ES_LOCAL = ['127.0.0.1', 'localhost'].includes(window.location.hostname);

  const RUTAS_PUBLICAS = [
    '/',
    '/index.html',
    '/index_v1.html',
    '/pago_resultado.html',
    '/pago-resultado.html',
    '/checkout.html',
    '/b2c/registro_b2c.html',
    '/b2c/checkout_b2c.html'
  ];

  const RUTAS_B2C_PROTEGIDAS = [
    '/b2c/menu_b2c.html',
    '/b2c/informe_b2c.html',
    '/b2c/reactimetro_b2c.html',
    '/b2c/palancas_b2c.html',
    '/b2c/punteo_b2c.html',
    '/b2c/visual_b2c.html',
    '/b2c/audicion_b2c.html'
  ];

  const RUTAS_B2B_PROTEGIDAS = [
    '/dashboard_apr.html',
    '/dashboard_empresa.html',
    '/menu_b2b_planes.html',
    '/informe_b2b_planes.html',
    '/verificacion_trabajador.html',
    '/psico_sensometrico/index.html',
    '/riesgo_operacional/index.html'
  ];

  function leerJSON(clave, fallback) {
    try {
      const raw = localStorage.getItem(clave);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function obtenerRaizRelativa() {
    const partes = RUTA_ACTUAL.split('/').filter(Boolean);
    // Si estamos en una subcarpeta (ej. /b2c/archivo.html), subimos un nivel
    if (partes.length >= 2) {
      return '../';
    }
    return './';
  }

  function redirigir(destinoRelativo) {
    const base = obtenerRaizRelativa();
    const limpio = destinoRelativo.replace(/^\/+/, '');
    const destinoAbsoluto = new URL(`${base}${limpio}`, window.location.href).href;
    if (window.location.href !== destinoAbsoluto) {
      window.location.replace(destinoAbsoluto);
    }
  }

  function esRutaPublica() {
    return RUTAS_PUBLICAS.some((r) => RUTA_ACTUAL === r || RUTA_ACTUAL.endsWith(r));
  }

  function esRutaB2CProtegida() {
    return RUTAS_B2C_PROTEGIDAS.some((r) => RUTA_ACTUAL.endsWith(r));
  }

  function esRutaB2BProtegida() {
    return RUTAS_B2B_PROTEGIDAS.some((r) => RUTA_ACTUAL.endsWith(r));
  }

  function validarSesionB2C() {
    const sesion = leerJSON('sensometrika_sesion', null);
    const b2cMode = localStorage.getItem('sensometrika_b2c_mode') === 'true';

    if (!b2cMode || !sesion || sesion.pagoAprobado !== true) {
      return { ok: false, motivo: 'sin_acreditacion_b2c' };
    }

    if (sesion.rol && sesion.rol !== 'particular') {
      return { ok: false, motivo: 'segmento_invalido' };
    }

    const userDatos = leerJSON('sensometrika_datos_usuario', {});
    const rutRaw = sesion.rut || userDatos.rut || localStorage.getItem('sensometrika_rut') || '';
    const cleanRut = String(rutRaw).replace(/[^0-9Kk]/g, '').toUpperCase();

    if (cleanRut) {
      const expiraStr = localStorage.getItem(`sensometrika_b2c_expira_${cleanRut}`);
      if (expiraStr) {
        const expiraTs = Number(expiraStr);
        if (!Number.isNaN(expiraTs) && Date.now() > expiraTs) {
          return { ok: false, motivo: 'pase_expirado' };
        }
      }
    }

    const paseActivo = localStorage.getItem('sensometrika_b2c_pase_activo');
    if (paseActivo) {
      const paseObj = leerJSON(`sensometrika_b2c_pase_${paseActivo}`, null);
      if (paseObj && paseObj.expiraTs && Date.now() > Number(paseObj.expiraTs)) {
        return { ok: false, motivo: 'pase_expirado' };
      }
    }

    return { ok: true };
  }

  function validarSesionB2B() {
    const sesion = leerJSON('sensometrika_sesion', null);
    const planEmp = leerJSON('sensometrika_plan_empresa', null);
    const datosEmp = leerJSON('sensometrika_datos_empresa', null);
    const tokenB2B = localStorage.getItem('sensometrika_b2b_token');

    const tieneSesionAprobada = Boolean(
      sesion && sesion.pagoAprobado === true && (sesion.rol === 'empresa' || sesion.tipo === 'b2b')
    );
    const tieneBolsaActiva = Boolean(planEmp && (planEmp.rutEmpresa || planEmp.razonSocial));
    const tieneEmpresaGuardada = Boolean(datosEmp && (datosEmp.rutEmpresa || datosEmp.empresa || datosEmp.codigo));
    const tieneToken = Boolean(tokenB2B && tokenB2B.trim().length > 0);
    const vieneConContextoUrl = Boolean(PARAMS.get('token') || PARAMS.get('session') || PARAMS.get('mode') === 'b2b');

    if (!tieneSesionAprobada && !tieneBolsaActiva && !tieneEmpresaGuardada && !tieneToken && !vieneConContextoUrl) {
      return { ok: false, motivo: 'sin_acreditacion_b2b' };
    }

    return { ok: true };
  }

  function registrarTrazaNavegacion() {
    try {
      const previo = leerJSON('sensometrika_nav_ctx', {});
      localStorage.setItem(
        'sensometrika_nav_ctx',
        JSON.stringify({
          entradaInicial: previo.entradaInicial || RUTA_ACTUAL,
          ultimaRuta: RUTA_ACTUAL,
          ts: Date.now()
        })
      );
    } catch (_e) {}
  }

  function ejecutarGuardia() {
    registrarTrazaNavegacion();

    if (ES_LOCAL || esRutaPublica()) {
      return;
    }

    if (esRutaB2CProtegida()) {
      const checkB2C = validarSesionB2C();
      if (!checkB2C.ok) {
        redirigir('b2c/registro_b2c.html');
      }
      return;
    }

    if (esRutaB2BProtegida()) {
      const checkB2B = validarSesionB2B();
      if (!checkB2B.ok) {
        redirigir('index.html');
      }
    }
  }

  ejecutarGuardia();
  window.addEventListener('pageshow', ejecutarGuardia);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) ejecutarGuardia();
  });
})();