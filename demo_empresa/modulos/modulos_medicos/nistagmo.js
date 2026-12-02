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
  const claveModulo = urlParams.get('modulo') || 'nistagmo';

  let cameraInstance = null;
  let pruebaActiva = false;
  let distanciaOk = false;

  let tiempoFueraRegistroMs = 0;
  let girosRostroDetectados = 0;
  let parpadeosProlongados = 0;
  let ultimaPosicionNarizX = null;
  let tiempoUltimoFrame = Date.now();
  let movimientoIntervalo = null;
  let cronometroIntervalo = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoNistagmo() {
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
          const banner = document.getElementById('bannerAlerta');
          const btnIniciar = document.getElementById('btnIniciar');
          const lblEstado = document.getElementById('lblEstado');
          const telFuera = document.getElementById('tel-fuera');
          const telGiros = document.getElementById('tel-giros');
          const telParpadeos = document.getElementById('tel-parpadeos');

          const ahora = Date.now();
          const deltaT = (ahora - tiempoUltimoFrame) / 1000;
          tiempoUltimoFrame = ahora;

          if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
            distanciaOk = false;
            if (banner) {
              banner.style.display = 'block';
              banner.textContent = '⚠️ Rostro no detectado / Posiciónese frente a la cámara';
            }
            if (pruebaActiva) {
              tiempoFueraRegistroMs += deltaT;
              if (telFuera) telFuera.textContent = `${tiempoFueraRegistroMs.toFixed(1)}s`;
            }
            if (!pruebaActiva && btnIniciar) {
              btnIniciar.disabled = true;
              btnIniciar.style.opacity = '0.4';
              btnIniciar.style.cursor = 'not-allowed';
              btnIniciar.textContent = 'POSICIONE SU ROSTRO (25-40 CM)';
            }
            return;
          }

          const landmarks = results.multiFaceLandmarks[0];

          const dx = landmarks[33].x - landmarks[263].x;
          const dy = landmarks[33].y - landmarks[263].y;
          const distNorm = Math.sqrt(dx * dx + dy * dy);
          if (!distNorm) return;
          const dist = Math.round(9.5 / distNorm);

          const narizX = landmarks[1].x;
          if (ultimaPosicionNarizX !== null) {
            const diferenciaMovimiento = Math.abs(narizX - ultimaPosicionNarizX);
            if (diferenciaMovimiento > 0.08 && pruebaActiva) {
              girosRostroDetectados++;
              if (telGiros) telGiros.textContent = String(girosRostroDetectados);
            }
          }
          ultimaPosicionNarizX = narizX;

          const ojoIzqAlto = Math.abs(landmarks[159].y - landmarks[145].y);
          if (ojoIzqAlto < 0.007 && pruebaActiva) {
            parpadeosProlongados++;
            if (telParpadeos) telParpadeos.textContent = String(parpadeosProlongados);
          }

          if (dist >= 25 && dist <= 40) {
            distanciaOk = true;
            if (banner) banner.style.display = 'none';
            if (!pruebaActiva) {
              if (btnIniciar) {
                btnIniciar.disabled = false;
                btnIniciar.style.opacity = '1';
                btnIniciar.style.cursor = 'pointer';
                btnIniciar.textContent = 'INICIAR TEST OCULAR →';
              }
              if (lblEstado) {
                lblEstado.textContent = `✓ Distancia óptima (${dist} cm). Listo para iniciar.`;
                lblEstado.style.color = 'var(--accent-green)';
              }
            }
          } else {
            distanciaOk = false;
            if (banner) {
              banner.style.display = 'block';
              banner.textContent = dist < 25
                ? `⚠️ Demasiado cerca (${dist} cm). Aléjese a 25-40 cm.`
                : `⚠️ Demasiado lejos (${dist} cm). Acérquese a 25-40 cm.`;
            }

            if (pruebaActiva) {
              tiempoFueraRegistroMs += deltaT;
              if (telFuera) telFuera.textContent = `${tiempoFueraRegistroMs.toFixed(1)}s`;
            } else {
              if (btnIniciar) {
                btnIniciar.disabled = true;
                btnIniciar.style.opacity = '0.4';
                btnIniciar.style.cursor = 'not-allowed';
                btnIniciar.textContent = `BLOQUEADO: ${dist} CM (MANTENGA 25-40 CM)`;
              }
              if (lblEstado) {
                lblEstado.textContent = 'Ajuste su distancia frente al equipo...';
                lblEstado.style.color = 'var(--accent-red)';
              }
            }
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

  window.iniciarNistagmo = function () {
    if (!distanciaOk) return;

    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';
    pruebaActiva = true;
    tiempoFueraRegistroMs = 0;
    girosRostroDetectados = 0;
    parpadeosProlongados = 0;
    tiempoUltimoFrame = Date.now();

    let tiempoRestante = 15;
    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const targetDot = document.getElementById('targetDot');

    if (lblEstado) {
      lblEstado.textContent = 'Siga el punto con la vista de forma continua...';
      lblEstado.style.color = 'var(--accent-cyan)';
    }

    let posicionPaso = 0;
    const posicionesX = ['10%', '85%', '20%', '80%', '15%', '85%', '50%'];

    if (movimientoIntervalo) clearInterval(movimientoIntervalo);
    movimientoIntervalo = setInterval(() => {
      posicionPaso = (posicionPaso + 1) % posicionesX.length;
      if (targetDot) targetDot.style.left = posicionesX[posicionPaso];
    }, 2000);

    if (cronometroIntervalo) clearInterval(cronometroIntervalo);
    cronometroIntervalo = setInterval(() => {
      tiempoRestante--;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;

      if (tiempoRestante <= 0) {
        clearInterval(cronometroIntervalo);
        clearInterval(movimientoIntervalo);
        pruebaActiva = false;
        if (cameraInstance) {
          try {
            cameraInstance.stop();
          } catch (_e) {}
        }

        const aprobadoNistagmo = girosRostroDetectados <= 4 && tiempoFueraRegistroMs <= 3.5;
        const scoreSeguimiento = `${Math.max(
          60,
          100 - Math.round(tiempoFueraRegistroMs * 4 + girosRostroDetectados * 3)
        )}%`;

        if (aprobadoNistagmo) {
          if (lblEstado) lblEstado.textContent = '✓ Estabilidad oculomotriz validada con éxito';
          if (lblTimer) lblTimer.style.color = 'var(--accent-green)';
        } else {
          if (lblEstado) lblEstado.textContent = '⚠️ Observación: Exceso de pausas o giros registrados';
          if (lblTimer) lblTimer.style.color = 'var(--accent-red)';
        }

        localStorage.setItem(`sensometrika_nistagmo_${cleanRut}_${sessionId}`, aprobadoNistagmo ? 'true' : 'false');
        localStorage.setItem(`medico_nistagmo_${cleanRut}_${sessionId}`, aprobadoNistagmo ? 'true' : 'false');
        marcarCompletadoDemo();

        const detalleJson = {
          aprobado: aprobadoNistagmo,
          score: scoreSeguimiento,
          giros: girosRostroDetectados,
          tiempoFuera: `${tiempoFueraRegistroMs.toFixed(1)}s`,
          parpadeosExt: parpadeosProlongados,
          seguimiento: aprobadoNistagmo ? 'Estable' : 'Con Desvíos'
        };
        localStorage.setItem(`sensometrika_last_nistagmo_${cleanRut}_${sessionId}`, JSON.stringify(detalleJson));

        let modulosRendidos = {};
        try {
          modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
        } catch (_e) {}
        modulosRendidos.nistagmo = true;
        modulosRendidos.medico_nistagmo = true;
        localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

        setTimeout(() => {
          window.location.href = resolverDestinoNistagmo();
        }, 2500);
      }
    }, 1000);
  };

  document.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoNistagmo();
      linkMenuEl.textContent = esFlujoDemo ? '← Menú Demo' : '← Menú';
    }
    iniciarMediaPipeFaceMesh();
  });
})();