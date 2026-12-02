(function () {
  const canvas = document.getElementById('simCanvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const videoElement = document.getElementById('webcamVideo');
  const btnStart = document.getElementById('btnStart');

  const metricPrecision = document.getElementById('metricPrecision');
  const metricBlancos = document.getElementById('metricBlancos');
  const metricAudio = document.getElementById('metricAudio');
  const metricDistancia = document.getElementById('metricDistancia');

  const btnTouchLeft = document.getElementById('btnTouchLeft');
  const btnTouchRight = document.getElementById('btnTouchRight');
  const btnTouchAudio = document.getElementById('btnTouchAudio');

  const modal = document.getElementById('modalSistema');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalBtnClose = document.getElementById('modalBtnClose');

  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || (localStorage.getItem('sensometrika_b2c_mode') === 'true' ? 'b2c' : 'b2b');
  const esB2B = modeParam === 'b2b';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'cargadual';

  let datosUsuario = {};
  try {
    datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
  } catch (_e) {}

  const rutEvaluado = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || 'GENERICO';
  const cleanRut = rutEvaluado.replace(/[^0-9Kk]/g, '').toUpperCase() || 'GENERICO';
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_${Date.now()}`;
  const latenciaHardware = parseInt(localStorage.getItem('sensometrika_latencia_ms') || '0', 10);

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;

  let simulacionActiva = false;
  let tiempoRestanteSec = 60;
  let timerInterval = null;

  // TAREA 1: RUTA Y CABINA
  const jugador = { x: 200, y: 250, radio: 11, velocidad: 4.5 };
  const teclas = { left: false, right: false };
  let framesEnRuta = 0;
  let framesTotales = 0;
  let centroRutaX = 200;
  const anchoRuta = 95;
  let desvioCurva = 0;

  // TAREA 2: TARGETS MOUSE / TOUCH
  let objetivos = [];
  let blancosAparecidos = 0;
  let blancosImpactados = 0;
  let timerObjetivos = null;

  // TAREA 3: AUDITIVA
  let audioCtx = null;
  let tonoActivoTipo = null;
  let tonoInicioMs = 0;
  let tiemposAudioNetos = [];
  let aciertosAudio = 0;
  let falsasAlarmasAudio = 0;
  let timerAudio = null;

  function asegurarLogoCargaDual() {
    const img = document.getElementById('logoCargaDual');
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

  function marcarCompletadoDemo() {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoCargaDual() {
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

    if (metricDistancia) metricDistancia.textContent = `${distanciaMedidaCm} cm`;

    if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
      estaBloqueadoPorDistancia = false;
      if (metricDistancia) metricDistancia.style.color = '#10b981';
      if (overlayBlock) overlayBlock.style.display = 'none';
    } else {
      estaBloqueadoPorDistancia = true;
      if (metricDistancia) metricDistancia.style.color = '#ef4444';
      if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
      if (overlayBlock) {
        overlayBlock.style.display = 'flex';
        overlayBlock.style.pointerEvents = 'auto';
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

  function emitirTonoAudio(frecuencia) {
    if (!audioCtx) return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(frecuencia, audioCtx.currentTime);

    gain.gain.setValueAtTime(0.18, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.35);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
    osc.stop(audioCtx.currentTime + 0.35);
  }

  function responderAudio() {
    if (tonoInicioMs === 0) return;

    const latenciaBruta = Date.now() - tonoInicioMs;
    const latenciaNeta = Math.max(100, latenciaBruta - latenciaHardware);

    if (tonoActivoTipo === 'AGUDO') {
      tiemposAudioNetos.push(latenciaNeta);
      aciertosAudio++;
      if (metricAudio) metricAudio.textContent = `${latenciaNeta} ms`;
    } else {
      falsasAlarmasAudio++;
    }

    tonoInicioMs = 0;
    tonoActivoTipo = null;
  }

  function programarObjetivoMouse() {
    if (!simulacionActiva) return;

    const delay = 1800 + Math.random() * 2200;
    clearTimeout(timerObjetivos);
    timerObjetivos = setTimeout(() => {
      if (!simulacionActiva || !canvas) return;

      const xPos = Math.random() < 0.5 ? 40 + Math.random() * 60 : 300 + Math.random() * 60;
      const yPos = 50 + Math.random() * 180;

      objetivos.push({ x: xPos, y: yPos, radio: 22, activo: true });
      blancosAparecidos++;
      actualizarMetricasUI();

      programarObjetivoMouse();
    }, delay);
  }

  function programarEstimuloAudio() {
    if (!simulacionActiva) return;

    const delay = 3500 + Math.random() * 4500;
    clearTimeout(timerAudio);
    timerAudio = setTimeout(() => {
      if (!simulacionActiva) return;

      tonoActivoTipo = Math.random() < 0.6 ? 'AGUDO' : 'GRAVE';
      emitirTonoAudio(tonoActivoTipo === 'AGUDO' ? 2500 : 800);

      tonoInicioMs = Date.now();
      programarEstimuloAudio();
    }, delay);
  }

  function manejarImpactoCanvas(clientX, clientY) {
    if (!simulacionActiva || estaBloqueadoPorDistancia || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    const clickX = (clientX - rect.left) * (canvas.width / rect.width);
    const clickY = (clientY - rect.top) * (canvas.height / rect.height);

    objetivos.forEach((obj) => {
      if (obj.activo) {
        const dist = Math.hypot(clickX - obj.x, clickY - obj.y);
        if (dist <= obj.radio) {
          obj.activo = false;
          blancosImpactados++;
          actualizarMetricasUI();
        }
      }
    });
  }

  function actualizarLogica() {
    if (estaBloqueadoPorDistancia || !canvas) return;

    if (teclas.left && jugador.x > 30) jugador.x -= jugador.velocidad;
    if (teclas.right && jugador.x < canvas.width - 30) jugador.x += jugador.velocidad;

    desvioCurva += 0.03;
    centroRutaX = (canvas.width / 2) + Math.sin(desvioCurva) * 65;

    framesTotales++;
    const limiteIzq = centroRutaX - (anchoRuta / 2);
    const limiteDer = centroRutaX + (anchoRuta / 2);

    if (jugador.x >= limiteIzq && jugador.x <= limiteDer) {
      framesEnRuta++;
    }

    actualizarMetricasUI();
  }

  function dibujarEscena() {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const limiteIzq = centroRutaX - (anchoRuta / 2);

    ctx.fillStyle = '#0b1626';
    ctx.fillRect(limiteIzq, 0, anchoRuta, canvas.height);

    ctx.strokeStyle = '#1d4ed8';
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(centroRutaX, 0);
    ctx.lineTo(centroRutaX, canvas.height);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(limiteIzq, 0, anchoRuta, canvas.height);

    ctx.fillStyle = '#10b981';
    ctx.shadowColor = '#10b981';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(jugador.x, jugador.y, jugador.radio, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    objetivos.forEach((obj) => {
      if (obj.activo) {
        ctx.fillStyle = '#ef4444';
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(obj.x, obj.y, obj.radio, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
  }

  function actualizarMetricasUI() {
    const pctPrecision = framesTotales > 0 ? Math.round((framesEnRuta / framesTotales) * 100) : 0;
    if (metricPrecision) metricPrecision.textContent = `${pctPrecision} %`;
    if (metricBlancos) metricBlancos.textContent = `${blancosImpactados} / ${blancosAparecidos}`;
  }

  function mostrarModal(titulo, cuerpo, callback) {
    if (!modal || !modalTitle || !modalBody || !modalBtnClose) return;
    modalTitle.textContent = titulo;
    modalBody.innerHTML = cuerpo;
    modal.style.display = 'flex';
    modalBtnClose.onclick = () => {
      modal.style.display = 'none';
      if (callback) callback();
    };
  }

  function finalizarEvaluacion() {
    simulacionActiva = false;
    clearInterval(timerInterval);
    clearTimeout(timerObjetivos);
    clearTimeout(timerAudio);

    const pctPrecision = Math.round((framesEnRuta / Math.max(1, framesTotales)) * 100);
    const promAudioNeto = tiemposAudioNetos.length > 0
      ? Math.round(tiemposAudioNetos.reduce((a, b) => a + b, 0) / tiemposAudioNetos.length)
      : 0;
    const pctBlancos = blancosAparecidos > 0 ? Math.round((blancosImpactados / blancosAparecidos) * 100) : 0;

    const aprobado = (pctPrecision >= 70) && (pctBlancos >= 55) && (promAudioNeto <= 580 || tiemposAudioNetos.length === 0);

    const registroData = {
      timestamp: new Date().toISOString(),
      bimanual_tracking_pct: pctPrecision,
      target_click_pct: pctBlancos,
      audio_rt_neto_ms: promAudioNeto,
      falsas_alarmas_audio: falsasAlarmasAudio,
      latenciaCompensadaMs: latenciaHardware,
      distanciaAvgCm: distanciaMedidaCm,
      go_no_go_flag: aprobado,
      fecha: new Date().toISOString()
    };

    localStorage.setItem(`sensometrika_last_cargadual_${cleanRut}`, JSON.stringify(registroData));
    localStorage.setItem(`sensometrika_last_cargadual_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
    marcarCompletadoDemo();

    if (esFlujoDemo && modalBtnClose) {
      modalBtnClose.textContent = 'Volver al Menú Demo';
    }

    mostrarModal(
      aprobado ? '✓ ACREDITACIÓN CARGA DUAL APROBADA' : '⚠️ EVALUACIÓN CON OBSERVACIONES',
      `Precisión en Ruta: <b>${pctPrecision}%</b><br>` +
      `Aciertos Blancos: <b>${blancosImpactados} de ${blancosAparecidos} (${pctBlancos}%)</b><br>` +
      `Reacción Audio Agudo: <b>${promAudioNeto > 0 ? promAudioNeto + ' ms' : 'Sin datos'}</b> <span style="font-size:0.75rem; color:#94a3b8;">(Compensación sensor: ${latenciaHardware} ms)</span><br>` +
      `Distancia Telemétrica: <b>${distanciaMedidaCm} cm</b><br><br>` +
      `<b>Dictamen Pericial:</b> ${aprobado ? '<b style="color:#10b981">Apto Alta Exigencia Operativa</b>' : '<b style="color:#ef4444">Requiere Reevaluación en Gabinete</b>'}`,
      () => { window.ejecutarRetornoMenu(); }
    );
  }

  function loopSimulacion() {
    if (!simulacionActiva) return;
    actualizarLogica();
    dibujarEscena();
    requestAnimationFrame(loopSimulacion);
  }

  window.ejecutarRetornoMenu = function () {
    simulacionActiva = false;
    clearInterval(timerInterval);
    clearTimeout(timerObjetivos);
    clearTimeout(timerAudio);
    window.location.href = resolverDestinoCargaDual();
  };

  window.iniciarEvaluacionDual = function () {
    if (estaBloqueadoPorDistancia || !canvas) return;

    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    simulacionActiva = true;
    if (btnStart) btnStart.style.display = 'none';
    tiempoRestanteSec = 60;
    framesEnRuta = 0;
    framesTotales = 0;
    blancosAparecidos = 0;
    blancosImpactados = 0;
    tiemposAudioNetos = [];
    aciertosAudio = 0;
    falsasAlarmasAudio = 0;
    objetivos = [];

    jugador.x = canvas.width / 2;
    jugador.y = canvas.height - 40;
    const badgeText = document.getElementById('badgeText');
    if (badgeText) badgeText.textContent = `Carga Dual: ${tiempoRestanteSec}s`;

    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      tiempoRestanteSec--;
      if (badgeText) badgeText.textContent = `Carga Dual: ${tiempoRestanteSec}s`;
      if (tiempoRestanteSec <= 0) {
        finalizarEvaluacion();
      }
    }, 1000);

    programarObjetivoMouse();
    programarEstimuloAudio();
    requestAnimationFrame(loopSimulacion);
  };

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') teclas.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') teclas.right = true;
    if (e.code === 'Space' && simulacionActiva && !estaBloqueadoPorDistancia) {
      e.preventDefault();
      responderAudio();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') teclas.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') teclas.right = false;
  });

  if (btnTouchLeft) {
    btnTouchLeft.addEventListener('pointerdown', (e) => { e.preventDefault(); teclas.left = true; });
    btnTouchLeft.addEventListener('pointerup', (e) => { e.preventDefault(); teclas.left = false; });
    btnTouchLeft.addEventListener('mouseleave', () => { teclas.left = false; });
  }

  if (btnTouchRight) {
    btnTouchRight.addEventListener('pointerdown', (e) => { e.preventDefault(); teclas.right = true; });
    btnTouchRight.addEventListener('pointerup', (e) => { e.preventDefault(); teclas.right = false; });
    btnTouchRight.addEventListener('mouseleave', () => { teclas.right = false; });
  }

  if (btnTouchAudio) {
    btnTouchAudio.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (simulacionActiva && !estaBloqueadoPorDistancia) responderAudio();
    });
  }

  if (canvas) {
    canvas.addEventListener('mousedown', (e) => manejarImpactoCanvas(e.clientX, e.clientY));
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 0) {
        manejarImpactoCanvas(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
  }

  const btnInfo = document.getElementById('btnInfo');
  if (btnInfo) {
    btnInfo.addEventListener('click', () => {
      mostrarModal(
        '¿CÓMO FUNCIONA LA CARGA COGNITIVA DUAL?',
        'Evalúa atención dividida y coordinación bajo sobrecarga:<br>1. <b>Mover Cabina:</b> Pulsa ◄ / ► en smartphone o teclas A/D en PC.<br>2. <b>Impactar Blancos:</b> Toca o haz clic sobre los círculos rojos.<br>3. <b>Audio:</b> Pulsa 🔔 ALERTA sólo al escuchar el tono AGUDO.'
      );
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    asegurarLogoCargaDual();
    const btnVolverNav = document.getElementById('btnVolverNav');
    if (btnVolverNav && esFlujoDemo) {
      btnVolverNav.textContent = '← Menú Demo';
    }
    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();
    dibujarEscena();
  });
})();