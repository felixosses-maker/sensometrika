(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || (localStorage.getItem('sensometrika_b2c_mode') === 'true' ? 'b2c' : 'b2b');
  const esB2B = modeParam === 'b2b';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'campo_periferico';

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
  let stimIndex = 0;
  const totalEstimulos = 8;
  let tiempoInicio = 0;
  let resultadosTiempos = [];
  let aciertosCount = 0;
  let erroresCount = 0;
  let timeoutEstimulo = null;
  let timeoutSiguiente = null;
  let intervaloAnillo = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`smk_demo_b2b_campo_periferico_${sessionId}`, 'true');
  }

  function resolverDestinoCampoPeriferico() {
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

    const menuDestino = esB2B ? '../menu_B2B.html' : '../menu_B2C.html';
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
      if (btnComenzar && estadoTest !== 'corriendo' && estadoTest !== 'finalizado') {
        btnComenzar.disabled = false;
      }
    } else {
      estaBloqueadoPorDistancia = true;
      if (mDistancia) mDistancia.style.color = '#ef4444';
      if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
      if (overlayBlock) overlayBlock.style.display = 'flex';
      if (btnComenzar && estadoTest !== 'corriendo') {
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
    const valEnsayo = document.getElementById('valEnsayo');
    const valLatencia = document.getElementById('valLatencia');
    if (valEnsayo) valEnsayo.textContent = `${stimIndex} / ${totalEstimulos}`;
    const promedioRt = resultadosTiempos.length > 0
      ? Math.round(resultadosTiempos.reduce((acc, curr) => acc + curr.tiempo, 0) / resultadosTiempos.length)
      : 0;
    if (valLatencia) valLatencia.textContent = `${promedioRt} ms`;
  }

  function siguienteEstimulo() {
    if (stimIndex >= totalEstimulos) {
      finalizarPrueba();
      return;
    }

    stimIndex++;
    actualizarMetricasUI();

    const dot = document.getElementById('dotStimulus');
    if (dot) dot.style.display = 'none';

    const delayAparicion = Math.random() * 1200 + 1000;

    timeoutEstimulo = setTimeout(() => {
      if (estadoTest !== 'corriendo') return;

      const viewport = document.getElementById('viewportTest');
      if (!viewport || !dot) return;

      const maxY = viewport.clientHeight - 50;
      const ladoIzquierdo = Math.random() < 0.5;
      const posX = ladoIzquierdo ? (Math.random() * 50 + 20) : (viewport.clientWidth - (Math.random() * 50 + 20));
      const posY = maxY / 2 + (Math.random() * 40 - 20);

      dot.style.left = `${posX}px`;
      dot.style.top = `${posY}px`;
      dot.style.display = 'block';
      tiempoInicio = performance.now();

      timeoutSiguiente = setTimeout(() => {
        if (dot.style.display === 'block') {
          dot.style.display = 'none';
          erroresCount++;
          resultadosTiempos.push({ stim: stimIndex, tiempo: 2500, acierto: false });
          actualizarMetricasUI();
          siguienteEstimulo();
        }
      }, 1800);
    }, delayAparicion);
  }

  function finalizarPrueba() {
    estadoTest = 'finalizado';
    const btn = document.getElementById('btn-accion');
    if (btn) {
      btn.disabled = false;
      btn.textContent = '✓ SIMULACIÓN COMPLETADA';
    }

    const promedioRt = resultadosTiempos.length > 0
      ? Math.round(resultadosTiempos.reduce((acc, curr) => acc + curr.tiempo, 0) / resultadosTiempos.length)
      : 0;
    const porcentajeAciertos = Math.round((aciertosCount / totalEstimulos) * 100);

    const modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
    modulosRendidos.campo_periferico = true;
    localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

    const datosResultado = {
      modulo: 'Campo Visual Periférico',
      aciertos: aciertosCount,
      errores: erroresCount,
      total: totalEstimulos,
      porcentajeAciertos: porcentajeAciertos,
      tiempoReaccionPromedio: promedioRt,
      distanciaAvgCm: distanciaMedidaCm,
      dictamen: porcentajeAciertos >= 70 ? 'APROBADO' : 'OBSERVADO',
      detalle: resultadosTiempos,
      fecha: new Date().toISOString()
    };

    localStorage.setItem(`sensometrika_last_campo_periferico_${cleanRut}_${sessionId}`, JSON.stringify(datosResultado));
    marcarCompletadoDemo();

    const historial = JSON.parse(localStorage.getItem(`sensometrika_historial_campo_periferico_${cleanRut}`)) || [];
    historial.push(datosResultado);
    localStorage.setItem(`sensometrika_historial_campo_periferico_${cleanRut}`, JSON.stringify(historial));

    setTimeout(() => {
      window.regresarAlMenu();
    }, 2000);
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
    clearTimeout(timeoutEstimulo);
    clearTimeout(timeoutSiguiente);
    clearInterval(intervaloAnillo);
    window.location.href = resolverDestinoCampoPeriferico();
  };

  window.comenzarPrueba = function () {
    if (estaBloqueadoPorDistancia) return;
    window.cerrarModalGuia();

    const btn = document.getElementById('btn-accion');
    if (btn) btn.disabled = true;
    estadoTest = 'corriendo';
    stimIndex = 0;
    resultadosTiempos = [];
    aciertosCount = 0;
    erroresCount = 0;
    actualizarMetricasUI();
    siguienteEstimulo();
  };

  window.registrarAcierto = function (e) {
    if (e && e.stopPropagation) e.stopPropagation();
    if (estadoTest !== 'corriendo') return;

    const tiempoReaccion = Math.round(performance.now() - tiempoInicio);
    clearTimeout(timeoutSiguiente);

    const dot = document.getElementById('dotStimulus');
    if (dot) dot.style.display = 'none';

    aciertosCount++;
    resultadosTiempos.push({ stim: stimIndex, tiempo: tiempoReaccion, acierto: true });
    actualizarMetricasUI();

    setTimeout(siguienteEstimulo, 600);
  };

  window.registrarClicFondo = function (_e) {
    if (estadoTest !== 'corriendo') return;
    const dot = document.getElementById('dotStimulus');
    if (dot && dot.style.display === 'block') {
      clearTimeout(timeoutSiguiente);
      dot.style.display = 'none';
      erroresCount++;
      resultadosTiempos.push({ stim: stimIndex, tiempo: 2500, acierto: false });
      actualizarMetricasUI();
      setTimeout(siguienteEstimulo, 600);
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    const btnVolverTop = document.getElementById('btnVolverTop');
    if (btnVolverTop && esFlujoDemo) {
      btnVolverTop.textContent = '← Menú Demo';
    }

    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();

    intervaloAnillo = setInterval(() => {
      const ring = document.getElementById('fixationRing');
      if (ring) {
        ring.style.borderColor = ring.style.borderColor === 'rgb(56, 189, 248)' ? '#10b981' : '#38bdf8';
      }
    }, 1000);
  });
})();