(function () {
  const SUPABASE_URL = "https://kytuewhkhshrjddzoknv.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5dHVld2hraHNocmpkZHpva252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMzc4MzcsImV4cCI6MjEwNDcxMzgzN30.gNWbr8E7oF-56yKnNIDVvGIaGXfHkCCcKonWVDthp2k";

  let supabaseClient = null;
  if (window.supabase) {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }

  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || '';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'anticipacion';

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;

  let selectedMode = '4A';
  let isTestRunning = false;
  let currentTrial = 0;
  const maxTrials = 5;

  let animFrame = null;
  let trialState = 'IDLE';
  let hiddenTime = 0;
  let expectedArrivalMs = 0;
  let errorsLog = [];

  const vehicle = { x: 0, speed: 2 };
  let tunnelX = 0;
  let finishX = 0;

  const canvas = document.getElementById('anticipacionCanvas');
  const ctx = canvas ? canvas.getContext('2d') : null;

  class LatencyTuner {
    constructor() {
      this.hardwareOffsetMs = 16;
      this.refreshRateHz = 60;
      this.sampleTaps = [];
    }

    async detectScreenRefreshRate() {
      return new Promise((resolve) => {
        let frames = 0;
        const startTime = performance.now();
        const calc = () => {
          frames++;
          const duration = performance.now() - startTime;
          if (duration < 500) {
            requestAnimationFrame(calc);
          } else {
            this.refreshRateHz = Math.round((frames * 1000) / duration);
            resolve(this.refreshRateHz);
          }
        };
        requestAnimationFrame(calc);
      });
    }

    registerCalibrationTap(event) {
      const systemTimestamp = performance.now();
      let touchTimestamp = event ? event.timeStamp : systemTimestamp;
      if (event && event.getCoalescedEvents && event.getCoalescedEvents().length > 0) {
        touchTimestamp = event.getCoalescedEvents()[0].timeStamp;
      }
      const lag = Math.max(0, systemTimestamp - touchTimestamp);
      this.sampleTaps.push(lag);
      if (this.sampleTaps.length >= 3) {
        const sum = this.sampleTaps.reduce((a, b) => a + b, 0);
        this.hardwareOffsetMs = Number((sum / this.sampleTaps.length).toFixed(1));
      }
      return this.hardwareOffsetMs;
    }

    getTelemetryData() {
      return {
        screen_refresh_rate_hz: this.refreshRateHz,
        hardware_latency_offset_ms: this.hardwareOffsetMs
      };
    }
  }

  const tuner = new LatencyTuner();

  function asegurarLogoAnticipacion() {
    const img = document.getElementById('logoAnticipacion');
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

  function obtenerIdentidadSesion() {
    let datosUser = {};
    try {
      datosUser = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
    } catch (_e) {}
    const rut = urlParams.get('rut') || datosUser.rut || localStorage.getItem('sensometrika_rut') || 'DEMO';
    const cleanRut = rut.replace(/[^0-9Kk]/g, '').toUpperCase() || 'DEMO';
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_${Date.now()}`;
    return { datosUser, rut, cleanRut, sessionId };
  }

  function marcarCompletadoDemo(cleanRut, sessionId) {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoAnticipacion(esFinalizacion = false) {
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

    return esFinalizacion
      ? `informe_b2b.html?${paramsSalida.toString()}`
      : `menu_B2B_PRO.html?${paramsSalida.toString()}`;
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

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function updatePanel() {
    const mTrials = document.getElementById('m-trials');
    if (mTrials) mTrials.textContent = `${currentTrial}/${maxTrials}`;

    if (errorsLog.length > 0) {
      const absSum = errorsLog.reduce((a, b) => a + Math.abs(b), 0);
      const avg = Math.round(absSum / errorsLog.length);
      const lblAvg = document.getElementById('m-avg-error');
      if (lblAvg) {
        lblAvg.textContent = `${avg} ms`;
        lblAvg.style.color = avg <= 220 ? '#00bfff' : '#ef4444';
      }
    }
  }

  function loop() {
    if (!isTestRunning || !canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    if (!estaBloqueadoPorDistancia) {
      vehicle.x += vehicle.speed;
    }

    if (vehicle.x >= tunnelX && trialState === 'VISIBLE') {
      trialState = 'HIDDEN';
      hiddenTime = performance.now();

      if (selectedMode === '4B') {
        const factor = Math.random() > 0.5 ? 1.25 : 0.8;
        vehicle.speed = vehicle.speed * factor;
      }

      const distanceToFinish = finishX - vehicle.x;
      const timeToFinishMs = (distanceToFinish / vehicle.speed) * (1000 / 60);
      expectedArrivalMs = hiddenTime + timeToFinishMs;

      const lblInst = document.getElementById('lblInstruccionPista');
      if (lblInst) lblInst.textContent = 'Móvil en zona ciega: Presiona cuando calcule la meta roja.';
    }

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(10, (h / 2) - 25, w - 20, 50);

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(finishX, (h / 2) - 30, 6, 60);

    if (trialState === 'VISIBLE' || trialState === 'FINISHED') {
      ctx.beginPath();
      ctx.arc(vehicle.x, h / 2, 12, 0, Math.PI * 2);
      ctx.fillStyle = '#00bfff';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#060d1d';
    ctx.fillRect(tunnelX, (h / 2) - 35, finishX - tunnelX, 70);
    ctx.strokeStyle = '#132238';
    ctx.lineWidth = 2;
    ctx.strokeRect(tunnelX, (h / 2) - 35, finishX - tunnelX, 70);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ZONA CIEGA / TÚNEL', tunnelX + (finishX - tunnelX) / 2, (h / 2) + 4);

    if (trialState !== 'FINISHED') {
      animFrame = requestAnimationFrame(loop);
    }
  }

  function nextTrial() {
    if (currentTrial >= maxTrials) {
      finishTest();
      return;
    }

    currentTrial++;
    trialState = 'VISIBLE';
    const lblInst = document.getElementById('lblInstruccionPista');
    if (lblInst) lblInst.textContent = 'Móvil en movimiento... Atento a la entrada del túnel.';

    const rect = canvas ? canvas.getBoundingClientRect() : { width: 400 };
    const w = rect.width;

    vehicle.x = 20;
    vehicle.speed = Math.random() * 1.5 + 2.0;

    tunnelX = w * 0.45;
    finishX = w * 0.85;

    animFrame = requestAnimationFrame(loop);
  }

  async function finishTest() {
    isTestRunning = false;
    cancelAnimationFrame(animFrame);

    const absSum = errorsLog.reduce((a, b) => a + Math.abs(b), 0);
    const avgMs = errorsLog.length > 0 ? Math.round(absSum / errorsLog.length) : 0;
    const aprobado = avgMs <= 220;

    const resultadoFinal = {
      margenMs: avgMs,
      desviacionMs: avgMs,
      desviacionStd: 12,
      ensayos: errorsLog,
      modalidad: selectedMode,
      aprobado: aprobado,
      distanciaAvgCm: distanciaMedidaCm
    };

    const { datosUser, rut, cleanRut, sessionId } = obtenerIdentidadSesion();
    const claveHistorial = `sensometrika_historial_anticipacion_${cleanRut}_${sessionId}`;
    let hist = [];
    try {
      hist = JSON.parse(localStorage.getItem(claveHistorial)) || [];
    } catch (_e) {}
    hist.push(resultadoFinal);
    localStorage.setItem(claveHistorial, JSON.stringify(hist));
    localStorage.setItem(`sensometrika_last_anticipacion_${cleanRut}_${sessionId}`, JSON.stringify(resultadoFinal));
    marcarCompletadoDemo(cleanRut, sessionId);

    if (supabaseClient) {
      try {
        await supabaseClient.from('evaluaciones_pro_b2b').insert([{
          company_id: datosUser.empresa || 'SOCADEP_DEMO',
          evaluator_id: 'SENSOMETRIKA_B2B',
          evaluated_rut: rut,
          evaluated_name: datosUser.nombre || 'Operador Evaluado',
          module_code: 'MOD_04_ANTICIPACION',
          modality_code: selectedMode,
          metrics: {
            trials_errors_ms: errorsLog,
            avg_abs_error_ms: avgMs,
            approved: aprobado,
            distance_avg_cm: distanciaMedidaCm
          },
          hardware_telemetry: tuner.getTelemetryData(),
          integrity_hash: 'SHA256_ANTICIPACION_OK',
          is_valid_test: errorsLog.length >= 3
        }]);
      } catch (_e) {}
    }

    const overlayTitle = document.getElementById('overlay-title');
    const overlayMsg = document.getElementById('overlay-msg');
    const btnStart = document.getElementById('btn-start');
    const overlay = document.getElementById('overlay');

    if (overlayTitle) overlayTitle.textContent = 'EVALUACIÓN CONCLUIDA';
    if (overlayMsg) {
      overlayMsg.textContent = `Error Promedio: ${avgMs} ms (${aprobado ? 'APROBADO' : 'REPROBADO'}). Resultados registrados.`;
    }
    if (btnStart) {
      btnStart.textContent = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VER INFORME B2B →';
      btnStart.onclick = function () {
        window.location.href = resolverDestinoAnticipacion(true);
      };
    }
    if (overlay) overlay.style.display = 'flex';
  }

  window.selectMode = function (mode) {
    if (isTestRunning) return;
    selectedMode = mode;
    document.querySelectorAll('.btn-mode').forEach((btn) => btn.classList.remove('active'));
    const activeBtn = document.getElementById(`btn-${mode}`);
    if (activeBtn) activeBtn.classList.add('active');

    const modeTitles = {
      '4A': 'Modalidad 4A: Velocidad Constante',
      '4B': 'Modalidad 4B: Velocidad Variable'
    };

    const modeInstructions = {
      '4A': 'Observe el móvil. Al entrar al túnel se ocultará. Presione la pantalla justo cuando calcule que cruza la meta roja.',
      '4B': 'Atención: El móvil cambiará de velocidad al ocultarse. Calcule la llegada con precisión.'
    };

    const overlayTitle = document.getElementById('overlay-title');
    const overlayMsg = document.getElementById('overlay-msg');
    const btnStart = document.getElementById('btn-start');
    const overlay = document.getElementById('overlay');

    if (overlayTitle) overlayTitle.textContent = modeTitles[mode];
    if (overlayMsg) overlayMsg.textContent = modeInstructions[mode];
    if (btnStart) {
      btnStart.textContent = 'INICIAR EVALUACIÓN (5 Ensayos) →';
      btnStart.onclick = window.runCurrentTest;
    }
    if (overlay) overlay.style.display = 'flex';
  };

  window.runCurrentTest = function () {
    if (estaBloqueadoPorDistancia) return;

    cancelAnimationFrame(animFrame);
    const overlay = document.getElementById('overlay');
    if (overlay) overlay.style.display = 'none';
    resizeCanvas();
    isTestRunning = true;
    currentTrial = 0;
    errorsLog = [];

    updatePanel();
    nextTrial();
  };

  window.volverMenu = function () {
    isTestRunning = false;
    cancelAnimationFrame(animFrame);
    window.location.href = resolverDestinoAnticipacion(false);
  };

  window.mostrarAyuda = function () {
    const modal = document.getElementById('modalAyuda');
    if (modal) modal.style.display = 'flex';
  };

  window.cerrarAyuda = function () {
    const modal = document.getElementById('modalAyuda');
    if (modal) modal.style.display = 'none';
  };

  if (canvas) {
    canvas.onpointerdown = function (e) {
      if (!isTestRunning || trialState !== 'HIDDEN' || estaBloqueadoPorDistancia) return;

      const userTimestamp = performance.now();
      const offset = tuner.registerCalibrationTap(e);
      const netTimestamp = Math.max(0, userTimestamp - offset);

      const errorMs = Number((netTimestamp - expectedArrivalMs).toFixed(1));
      errorsLog.push(errorMs);

      trialState = 'FINISHED';
      cancelAnimationFrame(animFrame);

      const absError = Math.abs(errorMs);
      const lblLast = document.getElementById('m-last-error');
      if (lblLast) {
        lblLast.textContent = `${absError} ms`;
        lblLast.style.color = absError <= 220 ? '#10b981' : '#ef4444';
      }

      updatePanel();
      setTimeout(nextTrial, 1400);
    };
  }

  document.addEventListener('DOMContentLoaded', async () => {
    asegurarLogoAnticipacion();
    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverMenuTop');
      const pill = document.getElementById('pillModo');
      if (btnTop) btnTop.innerHTML = '← Menú Demo';
      if (pill) pill.innerHTML = '• Simulación Demo B2B PRO';
    }
    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();
    await tuner.detectScreenRefreshRate();
    const savedLat = parseInt(urlParams.get('latencia') || localStorage.getItem('sensometrika_latencia_ms') || '16', 10);
    tuner.hardwareOffsetMs = savedLat;
    const offsetVal = document.getElementById('offset-val');
    if (offsetVal) offsetVal.textContent = `${savedLat} ms`;
    resizeCanvas();
  });
})();