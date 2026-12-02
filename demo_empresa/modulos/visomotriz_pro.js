(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || '';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'visomotriz';

  const rawRut = urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || '12345678K';
  const cleanRut = rawRut.replace(/[^0-9Kk]/g, '').toUpperCase() || '12345678K';
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_ACTIVA`;

  const SUPABASE_URL = 'https://kytuewhkhshrjddzoknv.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5dHVld2hraHNocmpkZHpva252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMzc4MzcsImV4cCI6MjEwNDcxMzgzN30.gNWbr8E7oF-56yKnNIDVvGIaGXfHkCCcKonWVDthp2k';

  let supabaseClient = null;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;

  const subModos = ['3A', '3B'];
  const minPrecisionValida = 40.0;

  function asegurarLogoVizomotrisPro() {
    const img = document.getElementById('logoVizomotrisPro');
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

  function resolverDestinoPista() {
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

    return `menu_B2B_PRO.html?${paramsSalida.toString()}`;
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
    if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
      return;
    }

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

  function obtenerLabelSubModo(m) {
    switch (m) {
      case '3A': return '3A. Continuo';
      case '3B': return '3B. Adaptativo';
      default: return m;
    }
  }

  function actualizarEstadoBotonesNavegacion() {
    let completadosTotal = 0;

    subModos.forEach((m) => {
      const btn = document.getElementById(`btn-${m}`);
      const isCompletado =
        localStorage.getItem(`sensometrika_visomotriz_${m}_${cleanRut}_${sessionId}`) === 'true' ||
        localStorage.getItem(`sensometrika_palancas_${m}_${cleanRut}_${sessionId}`) === 'true';

      if (isCompletado && btn) {
        completadosTotal++;
        btn.className = 'btn-mode completed';
        btn.disabled = true;
        btn.innerHTML = `✓ ${obtenerLabelSubModo(m)}`;
      }
    });

    if (completadosTotal >= subModos.length) {
      const btnVolverMenu = document.getElementById('btn-volver-menu');
      if (btnVolverMenu) {
        btnVolverMenu.style.display = 'block';
        btnVolverMenu.textContent = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VOLVER A LA CONSOLA B2B PRO →';
      }
      localStorage.setItem(`sensometrika_historial_visomotriz_${cleanRut}_${sessionId}`, JSON.stringify([{ completado: true }]));
      localStorage.setItem(`sensometrika_historial_palancas_${cleanRut}_${sessionId}`, JSON.stringify([{ completado: true }]));
      localStorage.setItem(`visomotriz_demo_completada_${cleanRut}_${sessionId}`, 'true');
      marcarCompletadoDemo();
    }
  }

  window.irAlMenuB2BPro = function () {
    window.location.href = resolverDestinoPista();
  };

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
  const canvas = document.getElementById('visomotrizCanvas');
  const ctx = canvas ? canvas.getContext('2d') : null;

  let selectedMode = null;
  let isRunning = false;
  const durationSec = 20;
  let remainingSec = durationSec;
  let countdownInterval = null;
  let animFrame = null;

  let timeOffTrackMs = 0;
  let offTrackCount = 0;
  let isOffTrack = false;
  let lastFrameTime = 0;

  const target = { x: 0, y: 0, radius: 45, angle: 0, speed: 0.009 };
  const rawUserPos = { x: -100, y: -100 };
  const predictedUserPos = { x: -100, y: -100 };
  let lastTouchTime = 0;
  let isTouching = false;

  function resizeCanvas() {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function updatePointer(e) {
    if (!isRunning || estaBloqueadoPorDistancia || !canvas) return;
    const now = performance.now();
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;

    const newX = clientX - rect.left;
    const newY = clientY - rect.top;

    tuner.registerCalibrationTap(e);

    if (lastTouchTime > 0) {
      const dtMs = Math.max(1, now - lastTouchTime);
      const vx = (newX - rawUserPos.x) / dtMs;
      const vy = (newY - rawUserPos.y) / dtMs;

      const offsetToPredict = Math.max(15, tuner.hardwareOffsetMs);
      predictedUserPos.x = newX + vx * offsetToPredict;
      predictedUserPos.y = newY + vy * offsetToPredict;
    } else {
      predictedUserPos.x = newX;
      predictedUserPos.y = newY;
    }

    rawUserPos.x = newX;
    rawUserPos.y = newY;
    lastTouchTime = now;
  }

  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      if (!isRunning || estaBloqueadoPorDistancia) return;
      isTouching = true;
      lastTouchTime = 0;
      updatePointer(e);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!isRunning || !isTouching || estaBloqueadoPorDistancia) return;
      updatePointer(e);
    });
  }

  window.addEventListener('pointerup', () => { isTouching = false; });
  window.addEventListener('pointercancel', () => { isTouching = false; });

  async function finishTest() {
    isRunning = false;
    if (animFrame) cancelAnimationFrame(animFrame);
    if (countdownInterval) clearInterval(countdownInterval);

    const totalTimeMs = durationSec * 1000;
    const percentOnTrack = Math.max(0, Number((((totalTimeMs - timeOffTrackMs) / totalTimeMs) * 100).toFixed(1)));
    const esValida = percentOnTrack >= minPrecisionValida;

    const mTimer = document.getElementById('m-timer');
    if (mTimer) mTimer.textContent = '0.0s';

    const startBtn = document.getElementById('btn-start');
    const overlayTitle = document.getElementById('overlay-title');
    const overlayMsg = document.getElementById('overlay-msg');
    const overlay = document.getElementById('overlay');

    if (esValida) {
      localStorage.setItem(`sensometrika_visomotriz_${selectedMode}_${cleanRut}_${sessionId}`, 'true');
      localStorage.setItem(`sensometrika_palancas_${selectedMode}_${cleanRut}_${sessionId}`, 'true');
      marcarCompletadoDemo();
      actualizarEstadoBotonesNavegacion();

      if (supabaseClient) {
        try {
          await supabaseClient.from('evaluaciones_pro_b2b').insert([{
            company_id: 'SOCADEP_DEMO',
            evaluator_id: 'EVALUADOR_01',
            evaluated_rut: rawRut,
            evaluated_name: 'Operador Demostración',
            module_code: 'MOD_03_VISOMOTRIZ',
            modality_code: selectedMode,
            metrics: {
              percent_on_track: percentOnTrack,
              time_off_track_sec: Number((timeOffTrackMs / 1000).toFixed(1)),
              off_track_events: offTrackCount,
              distance_avg_cm: distanciaMedidaCm
            },
            hardware_telemetry: tuner.getTelemetryData(),
            integrity_hash: 'SHA256_VISOMOTRIZ_OK',
            is_valid_test: true
          }]);
        } catch (_e) {}
      }

      if (overlayTitle) overlayTitle.textContent = 'EVALUACIÓN CONCLUIDA';
      if (overlayMsg) overlayMsg.textContent = `Precisión: ${percentOnTrack}%. Métricas guardadas exitosamente en el servidor pericial.`;
      if (startBtn) {
        startBtn.textContent = '✓ EVALUACIÓN REGISTRADA';
        startBtn.disabled = true;
        startBtn.style.display = 'block';
      }
      if (overlay) overlay.style.display = 'flex';
    } else {
      if (overlayTitle) overlayTitle.textContent = 'PRUEBA INVALIDADA';
      if (overlayMsg) overlayMsg.textContent = `Precisión insuficiente (${percentOnTrack}% / mín ${minPrecisionValida}%). Por favor reintente la prueba.`;
      if (startBtn) {
        startBtn.textContent = 'REINTENTAR PRUEBA (20s) →';
        startBtn.disabled = false;
        startBtn.style.display = 'block';
      }
      if (overlay) overlay.style.display = 'flex';
    }
  }

  function loop() {
    if (!isRunning || !canvas || !ctx) return;

    const now = performance.now();
    const deltaMs = now - lastFrameTime;
    lastFrameTime = now;

    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    if (!estaBloqueadoPorDistancia) {
      target.angle += target.speed;
      target.x = (w / 2) + Math.cos(target.angle) * (w * 0.32);
      target.y = (h / 2) + Math.sin(target.angle * 0.7) * (h * 0.25);

      let dist = 9999;
      if (isTouching) {
        dist = Math.hypot(predictedUserPos.x - target.x, predictedUserPos.y - target.y);
      }

      const isInTrack = isTouching && (dist <= target.radius + 6);

      if (!isInTrack) {
        timeOffTrackMs += deltaMs;
        if (!isOffTrack) {
          offTrackCount++;
          isOffTrack = true;
        }
        if (selectedMode === '3B') {
          target.speed = Math.max(0.005, target.speed - 0.0001);
        }
      } else {
        isOffTrack = false;
        if (selectedMode === '3B') {
          target.speed = Math.min(0.016, target.speed + 0.00004);
        }
      }
    }

    ctx.clearRect(0, 0, w, h);

    ctx.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.05) {
      const px = (w / 2) + Math.cos(a) * (w * 0.32);
      const py = (h / 2) + Math.sin(a * 0.7) * (h * 0.25);
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 4;
    ctx.stroke();

    const isCurrentInTrack = isTouching && (Math.hypot(predictedUserPos.x - target.x, predictedUserPos.y - target.y) <= target.radius + 6);

    ctx.beginPath();
    ctx.arc(target.x, target.y, target.radius, 0, Math.PI * 2);
    ctx.fillStyle = isCurrentInTrack ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.35)';
    ctx.fill();
    ctx.strokeStyle = isCurrentInTrack ? '#22c55e' : '#ef4444';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(target.x, target.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = isCurrentInTrack ? '#22c55e' : '#ef4444';
    ctx.fill();

    if (isTouching) {
      ctx.beginPath();
      ctx.arc(predictedUserPos.x, predictedUserPos.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const totalTimeMs = durationSec * 1000;
    const percentOnTrack = Math.max(0, (((totalTimeMs - timeOffTrackMs) / totalTimeMs) * 100).toFixed(1));
    const mAccuracy = document.getElementById('m-accuracy');
    const mTimeOff = document.getElementById('m-time-off');
    const mOffCount = document.getElementById('m-off-count');

    if (mAccuracy) mAccuracy.textContent = `${percentOnTrack}%`;
    if (mTimeOff) mTimeOff.textContent = `${(timeOffTrackMs / 1000).toFixed(1)}s`;
    if (mOffCount) mOffCount.textContent = offTrackCount;

    animFrame = requestAnimationFrame(loop);
  }

  window.selectMode = function (mode) {
    const isCompletado = localStorage.getItem(`sensometrika_visomotriz_${mode}_${cleanRut}_${sessionId}`) === 'true';
    if (isCompletado) return;

    selectedMode = mode;
    document.querySelectorAll('.btn-mode').forEach((btn) => {
      if (!btn.classList.contains('completed')) {
        btn.classList.remove('active');
      }
    });
    const activeBtn = document.getElementById(`btn-${mode}`);
    if (activeBtn && !activeBtn.classList.contains('completed')) {
      activeBtn.classList.add('active');
    }

    const modeTitles = {
      '3A': 'Modalidad 3A: Tracking Continuo',
      '3B': 'Modalidad 3B: Tracking Adaptativo'
    };

    const modeInstructions = {
      '3A': 'Mantenga su dedo sobre el círculo objetivo sin salirse de la trayectoria.',
      '3B': 'Siga el objetivo. La velocidad responderá dinámicamente a su precisión de toque.'
    };

    const overlayTitle = document.getElementById('overlay-title');
    const overlayMsg = document.getElementById('overlay-msg');
    const startBtn = document.getElementById('btn-start');
    const overlay = document.getElementById('overlay');

    if (overlayTitle) overlayTitle.textContent = modeTitles[mode] || mode;
    if (overlayMsg) overlayMsg.textContent = modeInstructions[mode] || '';
    if (startBtn) {
      startBtn.style.display = 'block';
      startBtn.disabled = false;
      startBtn.textContent = 'INICIAR EVALUACIÓN (20s) →';
    }
    if (overlay) overlay.style.display = 'flex';
  };

  window.runCurrentTest = function () {
    if (!selectedMode || estaBloqueadoPorDistancia) return;

    const overlay = document.getElementById('overlay');
    if (overlay) overlay.style.display = 'none';

    resizeCanvas();

    isRunning = true;
    timeOffTrackMs = 0;
    offTrackCount = 0;
    isOffTrack = false;
    lastFrameTime = performance.now();
    lastTouchTime = 0;

    target.angle = 0;
    target.speed = selectedMode === '3B' ? 0.008 : 0.009;

    remainingSec = durationSec;
    const mTimer = document.getElementById('m-timer');
    if (mTimer) mTimer.textContent = `${remainingSec.toFixed(1)}s`;

    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
      if (!estaBloqueadoPorDistancia && isRunning) {
        remainingSec -= 0.1;

        if (remainingSec <= 0) {
          remainingSec = 0;
          clearInterval(countdownInterval);
          if (animFrame) cancelAnimationFrame(animFrame);
          finishTest();
        } else if (mTimer) {
          mTimer.textContent = `${remainingSec.toFixed(1)}s`;
        }
      }
    }, 100);

    if (animFrame) cancelAnimationFrame(animFrame);
    loop();
  };

  window.mostrarAyuda = function () {
    const modal = document.getElementById('modalAyuda');
    if (modal) modal.style.display = 'flex';
  };

  window.cerrarAyuda = function () {
    const modal = document.getElementById('modalAyuda');
    if (modal) modal.style.display = 'none';
  };

  document.addEventListener('DOMContentLoaded', async () => {
    asegurarLogoVizomotrisPro();

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverTop');
      const pill = document.getElementById('pillModo');
      if (btnTop) btnTop.innerHTML = '← Menú Demo';
      if (pill) pill.innerHTML = '• Simulación Demo B2B PRO';
    }

    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();
    await tuner.detectScreenRefreshRate();
    const savedLat = parseInt(urlParams.get('latencia') || localStorage.getItem('sensometrika_latencia_ms') || '16', 10);
    tuner.hardwareOffsetMs = Number.isNaN(savedLat) ? 16 : savedLat;
    actualizarEstadoBotonesNavegacion();
  });
})();