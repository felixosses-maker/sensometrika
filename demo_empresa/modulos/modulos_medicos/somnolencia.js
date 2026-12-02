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
  const claveModulo = urlParams.get('modulo') || 'somnolencia';

  let distanciaMedidaCm = 30;
  let estaBloqueadoPorDistancia = false;
  let testEnCurso = false;
  let intervaloTimer = null;
  let totalFramesActivos = 0;
  let framesOjosCerradosTotal = 0;
  let cameraInstance = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoSomnolencia() {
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
          const telEstadoOjos = document.getElementById('tel-estado-ojos');
          const telAlerta = document.getElementById('tel-alerta');
          const overlay = document.getElementById('boxBlockDistancia');
          const lblDistVal = document.getElementById('lblDistVal');

          if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
            if (testEnCurso) {
              totalFramesActivos++;
              framesOjosCerradosTotal++;
              if (telEstadoOjos) {
                telEstadoOjos.textContent = 'Ausente';
                telEstadoOjos.style.color = '#ef4444';
              }
            }
            return;
          }

          const landmarks = results.multiFaceLandmarks[0];
          const verticalOjoIzq = Math.abs(landmarks[159].y - landmarks[145].y);
          const verticalOjoDer = Math.abs(landmarks[386].y - landmarks[374].y);
          const aperturaPromedio = (verticalOjoIzq + verticalOjoDer) / 2;
          const ojosCerrados = aperturaPromedio < 0.014;

          if (testEnCurso) {
            totalFramesActivos++;
            if (ojosCerrados) {
              framesOjosCerradosTotal++;
              if (telEstadoOjos) {
                telEstadoOjos.textContent = 'Cerrados / Fatiga';
                telEstadoOjos.style.color = '#ef4444';
              }
            } else if (telEstadoOjos) {
              telEstadoOjos.textContent = 'Abiertos';
              telEstadoOjos.style.color = '#10b981';
            }

            const porcentajeCierre = (framesOjosCerradosTotal / totalFramesActivos) * 100;
            const indiceActual = Math.max(0, Math.round(100 - porcentajeCierre * 1.5));

            if (telAlerta) {
              telAlerta.textContent = `${indiceActual}%`;
              telAlerta.style.color = indiceActual >= 70 ? '#10b981' : '#ef4444';
            }
          }

          const dx = landmarks[33].x - landmarks[263].x;
          const dy = landmarks[33].y - landmarks[263].y;
          const distNorm = Math.sqrt(dx * dx + dy * dy);
          if (!distNorm) return;

          const dist = Math.round(9.5 / distNorm);
          distanciaMedidaCm = Math.round(distanciaMedidaCm * 0.5 + dist * 0.5);

          if (distanciaMedidaCm >= 25 && distanciaMedidaCm <= 38) {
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
      console.warn('Error al iniciar MediaPipe:', err);
    }
  }

  window.iniciarSomnolencia = function () {
    if (estaBloqueadoPorDistancia) return;
    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';

    testEnCurso = true;
    totalFramesActivos = 0;
    framesOjosCerradosTotal = 0;

    let tiempoRestante = 25;
    const cronometroFatiga = document.getElementById('cronometro-fatiga');
    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const telAlerta = document.getElementById('tel-alerta');

    emitirPitido(880, 0.3);
    if (lblEstado) lblEstado.textContent = 'Fase de preparación (0s - 5s): Mantenga la mirada abierta...';

    if (intervaloTimer) clearInterval(intervaloTimer);
    intervaloTimer = setInterval(() => {
      tiempoRestante--;
      if (cronometroFatiga) cronometroFatiga.textContent = `${tiempoRestante} s`;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;

      if (tiempoRestante === 20) {
        emitirPitido(1046, 0.2);
        if (lblEstado) lblEstado.textContent = 'Tamizaje de somnolencia activo (Captura 20s)...';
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

        const proporcionCierre = totalFramesActivos > 0
          ? framesOjosCerradosTotal / totalFramesActivos
          : 0;
        const indiceFinal = Math.max(0, Math.round(100 - proporcionCierre * 100));
        const aprobadoFatiga = proporcionCierre < 0.25 && indiceFinal >= 70;

        if (aprobadoFatiga) {
          if (lblEstado) lblEstado.textContent = '✓ Tamizaje superado con éxito';
          if (lblTimer) lblTimer.style.color = 'var(--accent-green)';
          if (telAlerta) {
            telAlerta.textContent = `${indiceFinal}% (Óptimo)`;
            telAlerta.style.color = '#10b981';
          }
        } else {
          if (lblEstado) lblEstado.textContent = '⚠️ Alerta: Cierre ocular prolongado detectado';
          if (lblTimer) lblTimer.style.color = 'var(--accent-red)';
          if (telAlerta) {
            telAlerta.textContent = `${indiceFinal}% (Fatiga Crítica)`;
            telAlerta.style.color = '#ef4444';
          }
        }

        localStorage.setItem(`medico_somnolencia_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`sensometrika_somnolencia_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`sensometrika_last_somnolencia_${cleanRut}_${sessionId}`, JSON.stringify({
          aprobado: aprobadoFatiga,
          score: indiceFinal,
          timestamp: Date.now()
        }));
        marcarCompletadoDemo();

        setTimeout(() => {
          window.location.href = resolverDestinoSomnolencia();
        }, 2000);
      }
    }, 1000);
  };

  document.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoSomnolencia();
      linkMenuEl.textContent = esFlujoDemo ? '← Menú Demo' : '← Menú';
    }
    iniciarMediaPipeFaceMesh();
  });
})();