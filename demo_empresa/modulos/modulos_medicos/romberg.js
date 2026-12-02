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
  const claveModulo = urlParams.get('modulo') || 'romberg';

  let datosAcelerometro = [];
  let listenerMovimiento = null;
  let intervalo = null;
  let audioCtx = null;

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoRomberg() {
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
        const response = await DeviceMotionEvent.requestPermission();
        if (response !== 'granted') {
          alert('⚠️ Se requieren permisos de acelerómetro obligatorios para la prueba formal.');
          return false;
        }
      } catch (e) {
        console.warn('Error al solicitar permisos:', e);
      }
    }
    return true;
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

  function finalizarPruebaFormal() {
    if (intervalo) clearInterval(intervalo);
    if (listenerMovimiento) window.removeEventListener('devicemotion', listenerMovimiento);

    emitirPitido(587, 0.2);
    setTimeout(() => emitirPitido(880, 0.4), 250);

    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const desviacionRomberg = document.getElementById('desviacion-romberg');

    if (datosAcelerometro.length < 10) {
      alert('⚠️ No se registraron suficientes muestras del acelerómetro. Verifique que el dispositivo admita lectura de movimiento en este navegador.');
      location.reload();
      return;
    }

    if (lblEstado) lblEstado.textContent = '✓ Evaluación vestibular completada y registrada';
    if (lblTimer) lblTimer.style.color = 'var(--accent-green)';

    const desviacionTotal = calcularDesviacionMedia(datosAcelerometro);
    if (desviacionRomberg) desviacionRomberg.textContent = `${desviacionTotal.toFixed(3)} m/s²`;

    localStorage.setItem(`sensometrika_romberg_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`medico_romberg_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`medico_romberg_desviacion_${cleanRut}_${sessionId}`, desviacionTotal.toFixed(3));
    localStorage.setItem(`medico_romberg_muestras_${cleanRut}_${sessionId}`, String(datosAcelerometro.length));
    marcarCompletadoDemo();

    let modulosRendidos = {};
    try {
      modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
    } catch (_e) {}
    modulosRendidos.romberg = true;
    modulosRendidos.medico_romberg = true;
    localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

    setTimeout(() => {
      window.location.href = resolverDestinoRomberg();
    }, 1800);
  }

  window.iniciarRomberg = async function () {
    const permisoConcedido = await solicitarPermisosSensores();
    if (!permisoConcedido) return;

    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';

    let tiempoRestante = 25;
    const lblTimer = document.getElementById('lblTimer');
    const lblEstado = document.getElementById('lblEstado');
    const cronometroRomberg = document.getElementById('cronometro-romberg');
    const contadorMuestras = document.getElementById('contador-muestras');
    const desviacionRomberg = document.getElementById('desviacion-romberg');

    emitirPitido(880, 0.3);
    if (lblEstado) lblEstado.textContent = 'Fase de preparación (0s - 5s): Mantenga estabilidad...';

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
          if (desviacionRomberg) desviacionRomberg.textContent = `${devActual.toFixed(3)} m/s²`;
        }
      }
    };
    window.addEventListener('devicemotion', listenerMovimiento);

    if (intervalo) clearInterval(intervalo);
    intervalo = setInterval(() => {
      tiempoRestante--;
      if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;
      if (cronometroRomberg) cronometroRomberg.textContent = `${tiempoRestante} s`;

      if (tiempoRestante === 20) {
        emitirPitido(1046, 0.2);
        if (lblEstado) lblEstado.textContent = 'Midiendo oscilación postural real (Captura Activa 20s)...';
      }

      if (tiempoRestante <= 0) {
        finalizarPruebaFormal();
      }
    }, 1000);
  };

  document.addEventListener('DOMContentLoaded', () => {
    const linkMenuEl = document.getElementById('linkMenu');
    if (linkMenuEl) {
      linkMenuEl.href = resolverDestinoRomberg();
      linkMenuEl.textContent = esFlujoDemo ? '← MENÚ DEMO' : '← MENÚ B2B';
    }
  });
})();