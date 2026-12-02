(function () {
  let testEnc = null;
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || '';
  const isB2C = localStorage.getItem('sensometrika_b2c_mode') === 'true' || modeParam === 'b2c';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'encandilamiento';

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;

  function asegurarLogoEncandilamiento() {
    const img = document.getElementById('logoEncandilamiento');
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

  function obtenerDatosSesion() {
    const rut = urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || 'S/RUT';
    const cleanRut = rut.replace(/[^0-9Kk]/g, '').toUpperCase() || 'SRUT';
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${Date.now()}`;
    return { rut, cleanRut, sessionId };
  }

  function marcarCompletadoDemo(cleanRut, sessionId) {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoEncandilamiento() {
    const returnUrl = urlParams.get('returnUrl');
    if (returnUrl) {
      return decodeURIComponent(returnUrl);
    }

    const paramsSalida = new URLSearchParams(urlParams.toString());
    if (esFlujoDemo) {
      paramsSalida.set('flujo', 'demo');
      paramsSalida.set('mode', 'demo');
      paramsSalida.set('modulo', claveModulo);
      return `../demo_menu_empresa.html?${paramsSalida.toString()}`;
    }

    return isB2C ? `menu_B2C.html?${paramsSalida.toString()}` : `menu_B2B.html?${paramsSalida.toString()}`;
  }

  function evaluarRangoDistancia() {
    const overlayBlock = document.getElementById('boxBlockDistancia');
    const lblDetalle = document.getElementById('lblDistDetalleVal');
    const mDistancia = document.getElementById('m-distancia');

    if (mDistancia) mDistancia.textContent = `${distanciaMedidaCm} cm`;

    if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
      estaBloqueadoPorDistancia = false;
      if (mDistancia) mDistancia.style.color = '#10b981';
      if (overlayBlock) overlayBlock.style.display = 'none';
    } else {
      estaBloqueadoPorDistancia = true;
      if (mDistancia) mDistancia.style.color = '#ef4444';
      if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
      if (overlayBlock) overlayBlock.style.display = 'flex';
    }
  }

  function onResultsFaceMesh(results) {
    if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
      return;
    }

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

  window.iniciarPrueba = function () {
    if (estaBloqueadoPorDistancia) return;

    if (testEnc) {
      const btnIniciar = document.getElementById('btnIniciar');
      if (btnIniciar) btnIniciar.style.display = 'none';
      testEnc.iniciarEvaluacion();
    }
  };

  window.volverMenu = function () {
    window.location.href = resolverDestinoEncandilamiento();
  };

  window.mostrarAyuda = function () {
    const modal = document.getElementById('modalAyuda');
    if (modal) modal.style.display = 'flex';
  };

  window.cerrarAyuda = function () {
    const modal = document.getElementById('modalAyuda');
    if (modal) modal.style.display = 'none';
  };

  document.addEventListener('DOMContentLoaded', () => {
    asegurarLogoEncandilamiento();

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverMenuTop');
      const pill = document.getElementById('pillModo');
      if (btnTop) btnTop.textContent = '← Menú Demo';
      if (pill) pill.textContent = '• Simulación Demo B2B PRO';
    }

    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();

    const { cleanRut, sessionId } = obtenerDatosSesion();
    const latencia = parseInt(urlParams.get('latencia') || localStorage.getItem('sensometrika_latencia_ms') || '16', 10);
    const lblLatencia = document.getElementById('lblLatencia');
    if (lblLatencia) lblLatencia.textContent = `${latencia} ms`;

    if (typeof ModuloEncandilamiento !== 'undefined') {
      testEnc = new ModuloEncandilamiento({
        containerId: 'containerEncandilamiento',
        latenciaHardwareMs: latencia,
        onUpdateTelemetry: (telemetry) => {
          if (telemetry.ensayoActual !== undefined) {
            const lblEnsayo = document.getElementById('lblEnsayo');
            if (lblEnsayo) lblEnsayo.textContent = `${telemetry.ensayoActual}/${telemetry.totalEnsayos || 3}`;
          }
          if (telemetry.errores !== undefined) {
            const lblErrores = document.getElementById('lblErrores');
            if (lblErrores) lblErrores.textContent = telemetry.errores;
          }
          if (telemetry.tiempoRecuperacionMs !== undefined) {
            const lblTiempoRec = document.getElementById('lblTiempoRec');
            if (lblTiempoRec) lblTiempoRec.textContent = `${(telemetry.tiempoRecuperacionMs / 1000).toFixed(2)}s`;
          }
        },
        onFinish: (res) => {
          const tiempoMs = res && typeof res.tiempoRecuperacionMs === 'number' ? res.tiempoRecuperacionMs : 0;
          const tiempoFinalSec = (tiempoMs / 1000).toFixed(2);
          const lblTiempoRec = document.getElementById('lblTiempoRec');
          if (lblTiempoRec) lblTiempoRec.textContent = `${tiempoFinalSec}s`;

          localStorage.setItem(`sensometrika_encandilamiento_${cleanRut}_${sessionId}`, 'true');
          localStorage.setItem(`sensometrika_last_encandilamiento_${cleanRut}_${sessionId}`, JSON.stringify({
            aprobado: tiempoMs <= 3000,
            score: `${tiempoFinalSec}s`,
            tiempoRecuperacionMs: tiempoMs,
            distanciaAvgCm: distanciaMedidaCm
          }));
          marcarCompletadoDemo(cleanRut, sessionId);

          setTimeout(() => {
            window.location.href = resolverDestinoEncandilamiento();
          }, 1500);
        }
      });
    }
  });
})();