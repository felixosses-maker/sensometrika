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
  const claveModulo = urlParams.get('modulo') || 'espirometria';

  let audioContext = null;
  let analyser = null;
  let microphone = null;
  let dataArray = null;
  let micActivo = false;
  let cameraInstance = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoEspirometria() {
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
      const oscCtx = new AudioContextClass();
      const osc = oscCtx.createOscillator();
      const gain = oscCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frecuencia;
      gain.gain.setValueAtTime(0.15, oscCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, oscCtx.currentTime + duracion);
      osc.connect(gain);
      gain.connect(oscCtx.destination);
      osc.start();
      osc.stop(oscCtx.currentTime + duracion);
    } catch (e) {
      console.log('Audio no soportado', e);
    }
  }

  function obtenerVolumenMicrofono() {
    if (!micActivo || !analyser || !dataArray) return 0;
    analyser.getByteFrequencyData(dataArray);
    let suma = 0;
    for (let i = 0; i < dataArray.length; i++) {
      suma += dataArray[i];
    }
    return suma / dataArray.length;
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
          minDetectionConfidence: 0.4,
          minTrackingConfidence: 0.4
        });

        faceMesh.onResults((results) => {
          const telDistancia = document.getElementById('tel-distancia');
          if (!telDistancia) return;
          if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
            telDistancia.textContent = 'Detectando...';
            return;
          }
          const landmarks = results.multiFaceLandmarks[0];
          const dx = landmarks[33].x - landmarks[263].x;
          const dy = landmarks[33].y - landmarks[263].y;
          const distNorm = Math.sqrt(dx * dx + dy * dy);
          if (!distNorm) return;
          const dist = Math.round(9.5 / distNorm);
          telDistancia.textContent = `${Math.min(Math.max(dist, 30), 75)} cm`;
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

  window.otorgarPermisoMic = async function () {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioContext = new AudioContextClass();
      analyser = audioContext.createAnalyser();
      microphone = audioContext.createMediaStreamSource(stream);
      microphone.connect(analyser);
      analyser.fftSize = 256;
      dataArray = new Uint8Array(analyser.frequencyBinCount);
      micActivo = true;
      const boxMicPrompt = document.getElementById('boxMicPrompt');
      if (boxMicPrompt) boxMicPrompt.style.display = 'none';
    } catch (_e) {
      alert('No se pudo activar el sensor de audio. Verifique que el navegador tenga permitido el acceso al micrófono.');
    }
  };

  window.iniciarEspirometria = function () {
    if (!micActivo) {
      const boxMicPrompt = document.getElementById('boxMicPrompt');
      if (boxMicPrompt) boxMicPrompt.style.display = 'flex';
      return;
    }

    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';

    let tiempoTranscurrido = 0;
    const totalSegundos = 25;
    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const cronometroEspirometria = document.getElementById('cronometro-espirometría');
    const telFlujo = document.getElementById('tel-flujo');

    emitirPitido(880, 0.3);
    if (lblEstado) lblEstado.textContent = 'Fase de preparación (0s - 5s): Tome aire profundamente...';

    let muestrasValidas = 0;
    let flujoTotalAcumulado = 0;

    const intervalo = setInterval(() => {
      tiempoTranscurrido++;
      const tiempoRestante = totalSegundos - tiempoTranscurrido;
      if (cronometroEspirometria) cronometroEspirometria.textContent = `${tiempoRestante} s`;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;

      if (tiempoTranscurrido === 5) {
        emitirPitido(1046, 0.2);
        if (lblEstado) {
          lblEstado.textContent = '⚡ ¡SOPLE HACIA EL MICRÓFONO! (Captura Activa 5s a 20s)...';
          lblEstado.style.color = 'var(--accent-cyan)';
        }
      }

      if (tiempoTranscurrido === 20) {
        emitirPitido(784, 0.2);
        if (lblEstado) lblEstado.textContent = 'Prueba completada. Relájese (20s - 25s)...';
      }

      if (tiempoTranscurrido >= 5 && tiempoTranscurrido <= 20) {
        const volumenActual = obtenerVolumenMicrofono();

        if (volumenActual > 8) {
          muestrasValidas++;
          let flujoNum = (volumenActual - 7) / 4;
          if (flujoNum < 1.0) flujoNum = 1.5;
          if (flujoNum > 6.0) flujoNum = 6.0;
          const flujoCalculado = flujoNum.toFixed(1);
          flujoTotalAcumulado += parseFloat(flujoCalculado);

          if (telFlujo) {
            telFlujo.textContent = `${flujoCalculado} L/s`;
            telFlujo.style.color = 'var(--accent-green)';
          }
          if (lblEstado) {
            lblEstado.textContent = '✓ Detectando flujo respiratorio constante';
            lblEstado.style.color = 'var(--accent-green)';
          }
        } else {
          if (telFlujo) {
            telFlujo.textContent = '0.0 L/s (Sin Soplo)';
            telFlujo.style.color = 'var(--accent-red)';
          }
          if (lblEstado) {
            lblEstado.textContent = '⚠️ ADVERTENCIA: Acerque la boca al micrófono y sople con más fuerza';
            lblEstado.style.color = 'var(--accent-red)';
          }
        }
      }

      if (tiempoTranscurrido >= totalSegundos) {
        clearInterval(intervalo);
        if (cameraInstance) {
          try {
            cameraInstance.stop();
          } catch (_e) {}
        }

        emitirPitido(587, 0.2);
        setTimeout(() => emitirPitido(880, 0.4), 250);

        const flujoFinalPromedio = muestrasValidas > 0
          ? (flujoTotalAcumulado / muestrasValidas).toFixed(1)
          : '0.0';
        const aprobadoEspiro = muestrasValidas >= 4;

        if (aprobadoEspiro) {
          if (lblEstado) lblEstado.textContent = '✓ Espirometría validada con éxito';
          if (lblTimer) lblTimer.style.color = 'var(--accent-green)';
          if (telFlujo) {
            telFlujo.textContent = `${flujoFinalPromedio} L/s (Óptimo)`;
            telFlujo.style.color = 'var(--accent-green)';
          }
        } else {
          if (lblEstado) lblEstado.textContent = '⚠️ Sin flujo o flujo insuficiente registrado';
          if (lblTimer) lblTimer.style.color = 'var(--accent-red)';
          if (telFlujo) {
            telFlujo.textContent = `${flujoFinalPromedio} L/s (Nulo/Bajo)`;
            telFlujo.style.color = 'var(--accent-red)';
          }
        }

        localStorage.setItem(`sensometrika_espirometria_${cleanRut}_${sessionId}`, aprobadoEspiro ? 'true' : 'false');
        localStorage.setItem(`medico_espirometria_${cleanRut}_${sessionId}`, aprobadoEspiro ? 'true' : 'false');
        localStorage.setItem(`medico_espirometria_flujo_${cleanRut}_${sessionId}`, `${flujoFinalPromedio} L/s`);
        marcarCompletadoDemo();

        let modulosRendidos = {};
        try {
          modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
        } catch (_e) {}
        modulosRendidos.espirometria = true;
        modulosRendidos.medico_espirometria = true;
        localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

        setTimeout(() => {
          window.location.href = resolverDestinoEspirometria();
        }, 2200);
      }
    }, 1000);
  };

  document.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoEspirometria();
      linkMenuEl.textContent = esFlujoDemo ? '← Menú Demo' : '← Menú';
    }
    iniciarMediaPipeFaceMesh();
  });
})();