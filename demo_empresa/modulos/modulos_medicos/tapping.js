(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const cleanRut = (urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || '12345678')
    .replace(/[^0-9Kk]/g, '')
    .toUpperCase();
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || 'SESION_DEFAULT';
  const isB2C = localStorage.getItem('sensometrika_b2c_mode') === 'true' || urlParams.get('mode') === 'b2c';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    urlParams.get('mode') === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'tapping';

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;
  let testEnCurso = false;
  let conteoTaps = 0;
  let intervaloTimer = null;
  let cameraInstance = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoTapping() {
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

    return isB2C ? `../menu_B2C.html?${paramsSalida.toString()}` : `../menu_B2B.html?${paramsSalida.toString()}`;
  }

  function emitirPitido(frecuencia, duracion) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const audioCtx = new AudioContextClass();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frecuencia;
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duracion);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duracion);
    } catch (e) {
      console.log('Audio no soportado', e);
    }
  }

  async function iniciarMediaPipeFaceMesh() {
    const videoElement = document.getElementById('webcamVideo');
    if (!videoElement) return;

    try {
      if (typeof FaceMesh !== 'undefined' && typeof Camera !== 'undefined') {
        const faceMesh = new FaceMesh({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
        });
        faceMesh.setOptions({
          maxNumFaces: 1,
          refineLandmarks: true,
          minDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5
        });

        faceMesh.onResults((results) => {
          const telDistancia = document.getElementById('tel-distancia');
          const overlay = document.getElementById('boxBlockDistancia');
          const lblDistVal = document.getElementById('lblDistVal');

          if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
            if (telDistancia) telDistancia.textContent = 'Sin Rostro';
            return;
          }

          const landmarks = results.multiFaceLandmarks[0];
          const dx = landmarks[33].x - landmarks[263].x;
          const dy = landmarks[33].y - landmarks[263].y;
          const distNorm = Math.sqrt(dx * dx + dy * dy);
          if (!distNorm) return;

          const dist = Math.round(9.5 / distNorm);
          distanciaMedidaCm = Math.round(distanciaMedidaCm * 0.5 + dist * 0.5);
          if (telDistancia) telDistancia.textContent = `${distanciaMedidaCm} cm`;

          if (distanciaMedidaCm >= 40 && distanciaMedidaCm <= 70) {
            estaBloqueadoPorDistancia = false;
            if (overlay) overlay.style.display = 'none';
          } else {
            estaBloqueadoPorDistancia = true;
            if (lblDistVal) lblDistVal.textContent = `${distanciaMedidaCm} cm`;
            if (overlay) overlay.style.display = 'flex';
          }
        });

        cameraInstance = new Camera(videoElement, {
          onFrame: async () => {
            await faceMesh.send({ image: videoElement });
          },
          width: 320,
          height: 240
        });
        await cameraInstance.start();
      }
    } catch (err) {
      console.warn('Error al iniciar cámara:', err);
    }
  }

  window.registrarTap = function () {
    if (!testEnCurso) return;
    conteoTaps++;
    const lblTapCount = document.getElementById('lblTapCount');
    const telRitmo = document.getElementById('tel-ritmo');
    if (lblTapCount) lblTapCount.textContent = `${conteoTaps} TAPS`;
    if (telRitmo) telRitmo.textContent = `${conteoTaps} taps`;
  };

  window.iniciarTapping = function () {
    if (estaBloqueadoPorDistancia) return;
    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';

    testEnCurso = true;
    conteoTaps = 0;

    let tiempoRestante = 25;
    const cronometroTapping = document.getElementById('cronometro-tapping');
    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const telRitmo = document.getElementById('tel-ritmo');

    emitirPitido(880, 0.3);
    if (lblEstado) lblEstado.textContent = 'Fase de preparación (0s - 5s): Prepárese...';

    if (intervaloTimer) clearInterval(intervaloTimer);
    intervaloTimer = setInterval(() => {
      tiempoRestante--;
      if (cronometroTapping) cronometroTapping.textContent = `${tiempoRestante} s`;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;

      if (tiempoRestante === 20) {
        emitirPitido(1046, 0.2);
        if (lblEstado) lblEstado.textContent = '¡Tapping activo! Pulse el panel lo más rápido posible...';
      }

      if (tiempoRestante <= 0) {
        clearInterval(intervaloTimer);
        testEnCurso = false;
        if (cameraInstance) {
          try {
            cameraInstance.stop();
          } catch (_e) {}
        }

        emitirPitido(587, 0.2);
        setTimeout(() => emitirPitido(880, 0.4), 250);

        if (lblEstado) lblEstado.textContent = `✓ Tapping completado (${conteoTaps} taps registrados)`;
        if (cronometroTapping) cronometroTapping.style.color = 'var(--accent-green)';
        if (telRitmo) {
          telRitmo.textContent = `${conteoTaps} (Óptimo)`;
          telRitmo.style.color = 'var(--accent-green)';
        }

        localStorage.setItem(`sensometrika_tapping_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`medico_tapping_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`medico_tapping_score_${cleanRut}_${sessionId}`, String(conteoTaps));
        marcarCompletadoDemo();

        let modulosRendidos = {};
        try {
          modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
        } catch (_e) {}
        modulosRendidos.tapping = true;
        modulosRendidos.medico_tapping = true;
        localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

        setTimeout(() => {
          window.location.href = resolverDestinoTapping();
        }, 2200);
      }
    }, 1000);
  };

  window.volverMenu = function () {
    window.location.href = resolverDestinoTapping();
  };

  document.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoTapping();
      linkMenuEl.textContent = esFlujoDemo ? '← Menú Demo' : '← Menú';
    }
    iniciarMediaPipeFaceMesh();
  });
})();