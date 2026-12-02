(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const rawRut = urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || '12345678';
  const cleanRut = rawRut.replace(/[^0-9Kk]/g, '').toUpperCase();
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || 'SESION_DEFAULT';
  const isB2C = localStorage.getItem('sensometrika_b2c_mode') === 'true' || urlParams.get('mode') === 'b2c';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    urlParams.get('mode') === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'pupilar';

  let testEnCurso = false;
  let tiempoRestante = 20;
  let intervaloTimer = null;
  let cameraInstance = null;
  let audioCtx = null;

  let distanciaMedidaCm = 30;
  let estaBloqueadoNormativo = false;
  let totalFramesActivos = 0;
  let framesOjosCerradosTotal = 0;
  let desviacionesRostro = 0;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoPupilar() {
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
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frecuencia;
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duracion);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duracion);
    } catch (e) {
      console.log('Audio no soportado', e);
    }
  }

  function terminarPruebaPupilar() {
    const proporcionFallas = totalFramesActivos > 0
      ? (framesOjosCerradosTotal + desviacionesRostro) / totalFramesActivos
      : 0;
    const indiceOptico = Math.max(0, Math.round(100 - proporcionFallas * 100));
    const aprobado = indiceOptico >= 70 && proporcionFallas < 0.3;

    localStorage.setItem(`medico_pupilar_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_last_pupilar_${cleanRut}_${sessionId}`, JSON.stringify({
      aprobado,
      score: `${indiceOptico}%`,
      timestamp: Date.now()
    }));
    marcarCompletadoDemo();

    if (esFlujoDemo) {
      const btnGuardarVolver = document.getElementById('btnGuardarVolver');
      if (btnGuardarVolver) btnGuardarVolver.textContent = 'GUARDAR Y VOLVER AL MENÚ DEMO';
    }

    const txtResumenPupila = document.getElementById('txtResumenPupila');
    if (txtResumenPupila) {
      txtResumenPupila.innerHTML = `
        Índice de Reactividad Óptica: <strong>${indiceOptico}%</strong><br>
        Parpadeos / Desviaciones: <strong>${framesOjosCerradosTotal} frames</strong><br>
        Resultado Clínico: <strong style="color:${aprobado ? '#10b981' : '#ef4444'};">${aprobado ? 'APTO / ESTABLE' : 'OBSERVADO / FATIGA'}</strong>
      `;
    }

    const modalResultado = document.getElementById('modalResultado');
    if (modalResultado) modalResultado.style.display = 'flex';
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
          const telEstado = document.getElementById('tel-estado');
          const telIndice = document.getElementById('tel-indice');
          const overlay = document.getElementById('boxBlockNormativo');
          const lblTituloBloqueo = document.getElementById('lblTituloBloqueo');
          const lblDetalleBloqueo = document.getElementById('lblDetalleBloqueo');

          if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
            if (testEnCurso) {
              totalFramesActivos++;
              desviacionesRostro++;
              if (telEstado) {
                telEstado.textContent = 'Rostro Ausente';
                telEstado.style.color = '#ef4444';
              }

              estaBloqueadoNormativo = true;
              if (lblTituloBloqueo) lblTituloBloqueo.textContent = '⚠️ ROSTRO NO DETECTADO';
              if (lblDetalleBloqueo) {
                lblDetalleBloqueo.innerHTML = 'Posiciónese frente a la cámara.<br>Mantenga la vista fija en el dispositivo.';
              }
              if (overlay) overlay.style.display = 'flex';
            }
            return;
          }

          const landmarks = results.multiFaceLandmarks[0];

          const dx = landmarks[33].x - landmarks[263].x;
          const dy = landmarks[33].y - landmarks[263].y;
          const distNorm = Math.sqrt(dx * dx + dy * dy);
          if (distNorm > 0) {
            const dist = Math.round(9.5 / distNorm);
            distanciaMedidaCm = Math.round(distanciaMedidaCm * 0.5 + dist * 0.5);
          }

          const verticalOjoIzq = Math.abs(landmarks[159].y - landmarks[145].y);
          const verticalOjoDer = Math.abs(landmarks[386].y - landmarks[374].y);
          const aperturaPromedio = (verticalOjoIzq + verticalOjoDer) / 2;
          const ojosCerrados = aperturaPromedio < 0.014;

          if (testEnCurso && totalFramesActivos >= 0) {
            const baseFrames = Math.max(1, totalFramesActivos + 1);
            totalFramesActivos = baseFrames;

            if (ojosCerrados) {
              framesOjosCerradosTotal++;
              if (telEstado) {
                telEstado.textContent = 'Parpadeo / Cierre';
                telEstado.style.color = '#ef4444';
              }
            } else if (telEstado) {
              telEstado.textContent = 'Fijo / Estable';
              telEstado.style.color = '#10b981';
            }

            const penalizacion = ((framesOjosCerradosTotal + desviacionesRostro * 2) / totalFramesActivos) * 100;
            const indiceActual = Math.max(0, Math.round(100 - penalizacion * 1.2));

            if (telIndice) {
              telIndice.textContent = `${indiceActual}%`;
              telIndice.style.color = indiceActual >= 75 ? '#10b981' : '#ef4444';
            }
          }

          if (distanciaMedidaCm >= 25 && distanciaMedidaCm <= 38) {
            estaBloqueadoNormativo = false;
            if (overlay) overlay.style.display = 'none';
          } else {
            estaBloqueadoNormativo = true;
            if (lblTituloBloqueo) lblTituloBloqueo.textContent = '⚠️ DISTANCIA FUERA DE RANGO';
            if (lblDetalleBloqueo) {
              lblDetalleBloqueo.innerHTML = `Acérquese o aléjese de la cámara.<br>Distancia telemétrica: <b id="lblDistVal" style="color:var(--accent-red);">${distanciaMedidaCm} cm</b><br>(Rango normativo: 25 a 38 cm).`;
            }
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
      console.warn('MediaPipe activo:', err);
    }
  }

  window.iniciarPupilar = function () {
    if (estaBloqueadoNormativo) return;

    const btnIniciar = document.getElementById('btnIniciar');
    const lblEstado = document.getElementById('lblEstado');
    const cronometroPupila = document.getElementById('cronometro-pupila');
    const lblTimer = document.getElementById('lblTimer');

    if (btnIniciar) btnIniciar.style.display = 'none';
    testEnCurso = true;
    tiempoRestante = 20;
    framesOjosCerradosTotal = 0;
    desviacionesRostro = 0;
    totalFramesActivos = 0;

    emitirPitido(784, 0.3);
    if (lblEstado) lblEstado.textContent = 'Escaneo pupilar activo (20s)...';

    if (intervaloTimer) clearInterval(intervaloTimer);
    intervaloTimer = setInterval(() => {
      if (estaBloqueadoNormativo) {
        if (lblEstado) lblEstado.textContent = '⚠️ Prueba en pausa: Ajuste su posición';
        return;
      }

      tiempoRestante--;
      if (cronometroPupila) cronometroPupila.textContent = `${tiempoRestante} s`;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;
      if (lblEstado) lblEstado.textContent = 'Escaneo pupilar activo (20s)...';

      if (tiempoRestante <= 0) {
        clearInterval(intervaloTimer);
        testEnCurso = false;
        if (cameraInstance) {
          try {
            cameraInstance.stop();
          } catch (_e) {}
        }

        emitirPitido(523, 0.2);
        setTimeout(() => emitirPitido(784, 0.4), 200);

        terminarPruebaPupilar();
      }
    }, 1000);
  };

  window.finalizarYVolver = function () {
    if (intervaloTimer) clearInterval(intervaloTimer);
    window.location.href = resolverDestinoPupilar();
  };

  document.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoPupilar();
      linkMenuEl.textContent = esFlujoDemo ? '← Menú Demo' : '← Menú';
    }
    iniciarMediaPipeFaceMesh();
  });
})();