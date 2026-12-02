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
  const claveModulo = urlParams.get('modulo') || 'temblores';

  let datosAcelerometro = [];
  let listenerMovimiento = null;
  let cameraInstance = null;
  let intervalo = null;
  let audioCtx = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoTemblores() {
    const returnUrl = urlParams.get('returnUrl');
    if (returnUrl) {
      return decodeURIComponent(returnUrl);
    }

    const paramsSalida = new URLSearchParams(urlParams.toString());
    if (esFlujoDemo) {
      paramsSalida.set('flujo', 'demo');
      paramsSalida.set('mode', 'demo');
      paramsSalida.set('modulo', claveModulo);
      return `../demo_empresa/demo_menu_b2b.html?${paramsSalida.toString()}`;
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

  async function solicitarPermisosSensores() {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        await DeviceMotionEvent.requestPermission();
      } catch (e) {
        console.warn('Permiso de acelerómetro:', e);
      }
    }
  }

  function calcularDesviacionMedia(muestras) {
    if (!muestras || muestras.length === 0) return 0;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    muestras.forEach((d) => {
      sumX += d.x;
      sumY += d.y;
      sumZ += d.z;
    });
    const avgX = sumX / muestras.length;
    const avgY = sumY / muestras.length;
    const avgZ = sumZ / muestras.length;

    let devTotal = 0;
    muestras.forEach((d) => {
      devTotal += Math.abs(d.x - avgX) + Math.abs(d.y - avgY) + Math.abs(d.z - avgZ);
    });
    return devTotal / muestras.length;
  }

  async function inicializarCamaraBiometrica() {
    const videoElement = document.getElementById('webcamVideo');
    const lblDistancia = document.getElementById('lblDistanciaCam');

    try {
      if (typeof FaceMesh !== 'undefined' && typeof Camera !== 'undefined' && videoElement) {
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
          if (!lblDistancia) return;
          if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
            const landmarks = results.multiFaceLandmarks[0];
            const distanciaPixel = Math.hypot(
              landmarks[10].x - landmarks[152].x,
              landmarks[10].y - landmarks[152].y
            );
            const distanciaCm = distanciaPixel > 0 ? Math.round(1850 / (distanciaPixel * 100)) : 0;

            if (distanciaCm >= 45 && distanciaCm <= 100) {
              lblDistancia.textContent = `Distancia: ${distanciaCm} cm (Óptima)`;
              lblDistancia.style.color = '#10b981';
            } else {
              lblDistancia.textContent = `Distancia: ${distanciaCm} cm (Ajuste brazos)`;
              lblDistancia.style.color = '#ef4444';
            }
          } else {
            lblDistancia.textContent = 'Buscando rostro...';
            lblDistancia.style.color = '#00bfff';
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
      console.warn('Error en MediaPipe:', err);
      if (lblDistancia) lblDistancia.textContent = 'Cámara Activa';
    }
  }

  function finalizarPruebaFormal() {
    if (intervalo) clearInterval(intervalo);
    if (listenerMovimiento) window.removeEventListener('devicemotion', listenerMovimiento);
    if (cameraInstance) {
      try {
        cameraInstance.stop();
      } catch (_e) {}
    }

    emitirPitido(587, 0.2);
    setTimeout(() => emitirPitido(880, 0.4), 250);

    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const desviacionTemblores = document.getElementById('desviacion-temblores');

    if (datosAcelerometro.length < 10) {
      alert('⚠️ No se registraron muestras motrices suficientes. Compruebe los sensores del dispositivo.');
      location.reload();
      return;
    }

    if (lblEstado) lblEstado.textContent = '✓ Evaluación de estabilidad motora completada';
    if (lblTimer) lblTimer.style.color = 'var(--accent-green)';

    const desviacionTotal = calcularDesviacionMedia(datosAcelerometro);
    if (desviacionTemblores) desviacionTemblores.textContent = `${desviacionTotal.toFixed(3)} m/s²`;

    localStorage.setItem(`sensometrika_temblores_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`medico_temblores_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`medico_temblores_desviacion_${cleanRut}_${sessionId}`, desviacionTotal.toFixed(3));
    localStorage.setItem(`medico_temblores_muestras_${cleanRut}_${sessionId}`, String(datosAcelerometro.length));
    marcarCompletadoDemo();

    let modulosRendidos = {};
    try {
      modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
    } catch (_e) {}
    modulosRendidos.temblores = true;
    modulosRendidos.medico_temblores = true;
    localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

    setTimeout(() => {
      window.location.href = resolverDestinoTemblores();
    }, 1800);
  }

  window.iniciarTemblores = async function () {
    await solicitarPermisosSensores();
    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';

    let tiempoRestante = 25;
    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const cronometroTemblores = document.getElementById('cronometro-temblores');
    const contadorMuestras = document.getElementById('contador-muestras');
    const desviacionTemblores = document.getElementById('desviacion-temblores');

    emitirPitido(880, 0.3);
    if (lblEstado) lblEstado.textContent = 'Fase de preparación (0s - 5s): Extienda brazos al frente...';

    datosAcelerometro = [];
    if (listenerMovimiento) {
      window.removeEventListener('devicemotion', listenerMovimiento);
    }

    listenerMovimiento = (event) => {
      if (tiempoRestante <= 20 && tiempoRestante > 0) {
        const acc = event.accelerationIncludingGravity || event.acceleration;
        if (acc) {
          datosAcelerometro.push({ x: acc.x || 0, y: acc.y || 0, z: acc.z || 0 });
          if (contadorMuestras) contadorMuestras.textContent = String(datosAcelerometro.length);

          const devActual = calcularDesviacionMedia(datosAcelerometro);
          if (desviacionTemblores) desviacionTemblores.textContent = `${devActual.toFixed(3)} m/s²`;
        }
      }
    };
    window.addEventListener('devicemotion', listenerMovimiento);

    if (intervalo) clearInterval(intervalo);
    intervalo = setInterval(() => {
      tiempoRestante--;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;
      if (cronometroTemblores) cronometroTemblores.textContent = `${tiempoRestante} s`;

      if (tiempoRestante === 20) {
        emitirPitido(1046, 0.2);
        if (lblEstado) lblEstado.textContent = 'Midiendo micro-oscilaciones reales (Captura Activa 20s)...';
      }

      if (tiempoRestante <= 0) {
        finalizarPruebaFormal();
      }
    }, 1000);
  };

  window.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoTemblores();
      linkMenuEl.textContent = esFlujoDemo ? '← MENÚ DEMO' : '← MENÚ B2B';
    }
    inicializarCamaraBiometrica();
  });
})();