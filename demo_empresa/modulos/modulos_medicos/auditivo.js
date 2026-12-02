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
  const claveModulo = urlParams.get('modulo') || 'auditivo';

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;
  let testEnCurso = false;
  let aciertosAuditivos = 0;
  let tiempoRestante = 20;
  let intervaloTimer = null;
  let audioCtx = null;
  let alarmaActivaMomento = false;
  let cameraInstance = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoAuditivo() {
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

  function emitirTonoAlarma(frecuencia, duracion) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = frecuencia;
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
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
          if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) return;
          const landmarks = results.multiFaceLandmarks[0];
          const dx = landmarks[33].x - landmarks[263].x;
          const dy = landmarks[33].y - landmarks[263].y;
          const distNorm = Math.sqrt(dx * dx + dy * dy);
          if (!distNorm) return;

          const dist = Math.round(9.5 / distNorm);
          distanciaMedidaCm = Math.round(distanciaMedidaCm * 0.5 + dist * 0.5);

          const overlay = document.getElementById('boxBlockDistancia');
          const lblDistVal = document.getElementById('lblDistVal');
          if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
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

  window.registrarReaccionAlarma = function () {
    if (!testEnCurso) return;
    if (alarmaActivaMomento) {
      aciertosAuditivos++;
      const lblAciertos = document.getElementById('lblAciertos');
      const lblEstado = document.getElementById('lblEstado');
      if (lblAciertos) lblAciertos.textContent = `${aciertosAuditivos} ACIERTOS`;
      if (lblEstado) {
        lblEstado.textContent = '✓ ¡Reacción registrada correctamente!';
        lblEstado.style.color = 'var(--accent-green)';
      }
      alarmaActivaMomento = false;
    }
  };

  window.iniciarTestAuditivo = function () {
    if (estaBloqueadoPorDistancia) return;
    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';

    testEnCurso = true;
    aciertosAuditivos = 0;
    tiempoRestante = 20;
    alarmaActivaMomento = false;

    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');

    emitirTonoAlarma(880, 0.3);
    if (lblEstado) lblEstado.textContent = 'Escuche atentamente la alarma de faena...';

    if (intervaloTimer) clearInterval(intervaloTimer);
    intervaloTimer = setInterval(() => {
      tiempoRestante--;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;

      if (tiempoRestante === 16 || tiempoRestante === 12 || tiempoRestante === 8 || tiempoRestante === 4) {
        emitirTonoAlarma(1200, 0.8);
        alarmaActivaMomento = true;
        if (lblEstado) {
          lblEstado.textContent = '🚨 ¡ALARMA SONANDO! ¡PULSE EL BOTÓN!';
          lblEstado.style.color = 'var(--accent-red)';
        }
      }

      if (tiempoRestante <= 0) {
        clearInterval(intervaloTimer);
        testEnCurso = false;
        if (cameraInstance) {
          try {
            cameraInstance.stop();
          } catch (_e) {}
        }

        emitirTonoAlarma(587, 0.2);
        setTimeout(() => emitirTonoAlarma(880, 0.4), 250);

        if (lblEstado) lblEstado.textContent = `✓ Tamizaje auditivo completado (${aciertosAuditivos} aciertos)`;
        if (lblTimer) lblTimer.style.color = 'var(--accent-green)';

        localStorage.setItem(`sensometrika_auditivo_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`medico_auditivo_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`medico_auditivo_score_${cleanRut}_${sessionId}`, String(aciertosAuditivos));
        marcarCompletadoDemo();

        let modulosRendidos = {};
        try {
          modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
        } catch (_e) {}
        modulosRendidos.auditivo = true;
        modulosRendidos.medico_auditivo = true;
        localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

        setTimeout(() => {
          window.location.href = resolverDestinoAuditivo();
        }, 1800);
      }
    }, 1000);
  };

  window.volverMenu = function () {
    window.location.href = resolverDestinoAuditivo();
  };

  document.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoAuditivo();
      linkMenuEl.textContent = esFlujoDemo ? '← Menú Demo' : '← Menú';
    }
    iniciarMediaPipeFaceMesh();
  });
})();