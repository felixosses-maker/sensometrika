(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || (localStorage.getItem('sensometrika_b2c_mode') === 'true' ? 'b2c' : 'b2b');
  const esB2B = modeParam === 'b2b';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'memoria_trabajo';

  let datosUsuario = {};
  try {
    datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
  } catch (_e) {}

  const rut = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || 'GENERICO';
  const cleanRut = rut.replace(/[^0-9Kk]/g, '').toUpperCase() || 'GENERICO';
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_${Date.now()}`;

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;

  let estadoTest = 'esperando';
  let rondaActual = 0;
  const totalRondas = 4;
  let secuenciaObjetivo = [];
  let secuenciaIngresada = [];
  let aciertosTotales = 0;
  let erroresTotales = 0;

  function asegurarLogoMemoria() {
    const img = document.getElementById('logoMemoriaTrabajo');
    if (!img) return;
    const rutas = ['sensometrica.jpg', '../sensometrica.jpg', '../../sensometrica.jpg'];
    let idx = 0;
    img.addEventListener('error', function () {
      idx++;
      if (idx < rutas.length) {
        img.src = rutas[idx];
      } else {
        img.style.display = 'none';
      }
    });
  }

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoMemoria() {
    const returnUrlParam = urlParams.get('returnUrl');
    if (returnUrlParam) {
      return decodeURIComponent(returnUrlParam);
    }

    const paramsSalida = new URLSearchParams(urlParams.toString());
    if (esFlujoDemo) {
      paramsSalida.set('flujo', 'demo');
      paramsSalida.set('mode', 'demo');
      paramsSalida.set('modulo', claveModulo);
      return `../demo_menu_empresa.html?${paramsSalida.toString()}`;
    }

    const menuDestino = esB2B ? 'menu_B2B.html' : 'menu_B2C.html';
    return `${menuDestino}?${paramsSalida.toString()}`;
  }

  function evaluarRangoDistancia() {
    const overlayBlock = document.getElementById('boxBlockDistancia');
    const lblDetalle = document.getElementById('lblDistDetalleVal');
    const mDistancia = document.getElementById('m-distancia');
    const btnComenzar = document.getElementById('btn-accion');

    if (mDistancia) mDistancia.textContent = `${distanciaMedidaCm} cm`;

    if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
      estaBloqueadoPorDistancia = false;
      if (mDistancia) mDistancia.style.color = '#10b981';
      if (overlayBlock) overlayBlock.style.display = 'none';
      if (btnComenzar && estadoTest !== 'mostrando' && estadoTest !== 'input_usuario') {
        btnComenzar.disabled = false;
      }
    } else {
      estaBloqueadoPorDistancia = true;
      if (mDistancia) mDistancia.style.color = '#ef4444';
      if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
      if (overlayBlock) overlayBlock.style.display = 'flex';
      if (btnComenzar && estadoTest === 'esperando') {
        btnComenzar.disabled = true;
      }
    }
  }

  function onResultsFaceMesh(results) {
    if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) return;
    const landmarks = results.multiFaceLandmarks[0];
    const leftEye = landmarks[33];
    const rightEye = landmarks[263];
    const dx = leftEye.x - rightEye.x;
    const dy = leftEye.y - rightEye.y;
    const eyeDistanceNormalized = Math.sqrt(dx * dx + dy * dy);
    if (!eyeDistanceNormalized) return;

    const distCalculada = Math.round(9.5 / eyeDistanceNormalized);
    distanciaMedidaCm = Math.round(distanciaMedidaCm * 0.5 + distCalculada * 0.5);
    evaluarRangoDistancia();
  }

  function iniciarMediaPipeFaceMesh() {
    const videoElement = document.getElementById('webcamVideo');
    if (!videoElement || typeof FaceMesh === 'undefined' || typeof Camera === 'undefined') {
      distanciaMedidaCm = 55;
      evaluarRangoDistancia();
      return;
    }

    try {
      const faceMesh = new FaceMesh({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
      });

      faceMesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });
      faceMesh.onResults(onResultsFaceMesh);

      const camera = new Camera(videoElement, {
        onFrame: async () => {
          await faceMesh.send({ image: videoElement });
        },
        width: 320,
        height: 240
      });
      camera.start().catch(() => {
        distanciaMedidaCm = 55;
        evaluarRangoDistancia();
      });
    } catch (_e) {
      distanciaMedidaCm = 55;
      evaluarRangoDistancia();
    }
  }

  function actualizarMetricasUI() {
    const efectividad = Math.round((aciertosTotales / rondaActual) * 100);
    const valEf = document.getElementById('valEfectividad');
    if (valEf) valEf.textContent = `${efectividad}%`;
  }

  function finalizarPrueba() {
    estadoTest = 'finalizado';
    const btn = document.getElementById('btn-accion');
    if (btn) {
      btn.disabled = false;
      btn.textContent = '✓ SIMULACIÓN COMPLETADA';
    }

    const efectividadFinal = Math.round((aciertosTotales / totalRondas) * 100);
    const aprobado = efectividadFinal >= 75;

    let modulosRendidos = {};
    try {
      modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
    } catch (_e) {}
    modulosRendidos.memoria_trabajo = true;
    localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

    const datosResultado = {
      modulo: 'Memoria de Trabajo Operativa',
      aciertos: aciertosTotales,
      errores: erroresTotales,
      total: totalRondas,
      efectividad: efectividadFinal,
      aprobado,
      distanciaAvgCm: distanciaMedidaCm,
      fecha: new Date().toISOString()
    };

    localStorage.setItem(`sensometrika_last_memoria_trabajo_${cleanRut}_${sessionId}`, JSON.stringify(datosResultado));
    let historial = [];
    try {
      historial = JSON.parse(localStorage.getItem(`sensometrika_historial_memoria_trabajo_${cleanRut}`)) || [];
    } catch (_e) {}
    historial.push(datosResultado);
    localStorage.setItem(`sensometrika_historial_memoria_trabajo_${cleanRut}`, JSON.stringify(historial));
    marcarCompletadoDemo();

    setTimeout(() => {
      window.regresarAlMenu();
    }, 2000);
  }

  function reproducirSecuencia(index) {
    if (index >= secuenciaObjetivo.length) {
      setTimeout(() => {
        estadoTest = 'input_usuario';
        const panel = document.getElementById('panel-estado');
        if (panel) panel.textContent = 'Su turno: Repita la secuencia en orden.';
      }, 400);
      return;
    }

    const celdaIndex = secuenciaObjetivo[index];
    const celda = document.querySelector(`.celda-memoria[data-index="${celdaIndex}"]`);
    if (!celda) return;

    celda.classList.add('activa');
    setTimeout(() => {
      celda.classList.remove('activa');
      setTimeout(() => {
        reproducirSecuencia(index + 1);
      }, 300);
    }, 600);
  }

  function siguienteRonda() {
    if (rondaActual >= totalRondas) {
      finalizarPrueba();
      return;
    }

    rondaActual++;
    secuenciaIngresada = [];

    const valRonda = document.getElementById('valRonda');
    const panel = document.getElementById('panel-estado');
    if (valRonda) valRonda.textContent = `${rondaActual} / ${totalRondas}`;
    if (panel) panel.textContent = `Ronda ${rondaActual}: Observe la secuencia...`;

    const longitudSecuencia = rondaActual + 2;
    secuenciaObjetivo = [];
    for (let i = 0; i < longitudSecuencia; i++) {
      secuenciaObjetivo.push(Math.floor(Math.random() * 9));
    }

    estadoTest = 'mostrando';
    reproducirSecuencia(0);
  }

  window.abrirModalGuia = function () {
    const modal = document.getElementById('modalGuia');
    if (modal) modal.style.display = 'flex';
  };

  window.cerrarModalGuia = function () {
    const modal = document.getElementById('modalGuia');
    if (modal) modal.style.display = 'none';
  };

  window.regresarAlMenu = function () {
    window.location.href = resolverDestinoMemoria();
  };

  window.comenzarPrueba = function () {
    if (estaBloqueadoPorDistancia) return;
    window.cerrarModalGuia();

    const btn = document.getElementById('btn-accion');
    if (btn) btn.disabled = true;

    rondaActual = 0;
    aciertosTotales = 0;
    erroresTotales = 0;
    const valEf = document.getElementById('valEfectividad');
    if (valEf) valEf.textContent = '100%';

    siguienteRonda();
  };

  window.clicCelda = function (index) {
    if (estadoTest !== 'input_usuario' || estaBloqueadoPorDistancia) return;

    secuenciaIngresada.push(index);
    const celda = document.querySelector(`.celda-memoria[data-index="${index}"]`);

    if (celda) {
      celda.classList.add('activa');
      setTimeout(() => celda.classList.remove('activa'), 200);
    }

    const pasoActual = secuenciaIngresada.length - 1;
    const panel = document.getElementById('panel-estado');

    if (secuenciaIngresada[pasoActual] !== secuenciaObjetivo[pasoActual]) {
      erroresTotales++;
      if (celda) {
        celda.classList.add('error');
        setTimeout(() => celda.classList.remove('error'), 500);
      }
      if (panel) panel.textContent = '❌ Secuencia incorrecta. Pasando a siguiente ronda...';
      estadoTest = 'esperando';
      actualizarMetricasUI();
      setTimeout(siguienteRonda, 1500);
      return;
    }

    if (secuenciaIngresada.length === secuenciaObjetivo.length) {
      aciertosTotales++;
      if (celda) {
        celda.classList.add('correcta');
        setTimeout(() => celda.classList.remove('correcta'), 600);
      }
      if (panel) panel.textContent = '✔ ¡Secuencia correcta!';
      estadoTest = 'esperando';
      actualizarMetricasUI();
      setTimeout(siguienteRonda, 1500);
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    asegurarLogoMemoria();

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverTop');
      const badge = document.getElementById('badge-modo');
      if (btnTop) btnTop.textContent = '← Menú Demo';
      if (badge) badge.textContent = '🧩 SIMULACIÓN DEMO B2B PRO';
    }

    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();
  });
})();