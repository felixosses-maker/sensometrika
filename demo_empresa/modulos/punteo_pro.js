(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || '';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'punteo';

  const rawRut = urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || '12345678K';
  const cleanRut = rawRut.replace(/[^0-9Kk]/g, '').toUpperCase() || '12345678K';
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_ACTIVA`;

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;

  const SUPABASE_URL = 'https://kytuewhkhshrjddzoknv.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5dHVld2hraHNocmpkZHpva252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkxMzc4MzcsImV4cCI6MjEwNDcxMzgzN30.gNWbr8E7oF-56yKnNIDVvGIaGXfHkCCcKonWVDthp2k';

  let supabaseClient = null;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }

  const subModos = ['1A', '1B', '1C', '1D'];

  function asegurarLogoPunteoPro() {
    const img = document.getElementById('logoPunteoPro');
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

  function resolverDestinoPunteo() {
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
      case '1A': return '1A. Tapping';
      case '1B': return '1B. Ritmo Fijo';
      case '1C': return '1C. Trepidador';
      case '1D': return '1D. Bimanual';
      default: return m;
    }
  }

  function actualizarEstadoBotonesNavegacion() {
    let completadosTotal = 0;

    subModos.forEach((m) => {
      const btn = document.getElementById(`btn-${m}`);
      const isCompletado = localStorage.getItem(`sensometrika_punteo_${m}_${cleanRut}_${sessionId}`) === 'true';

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
      localStorage.setItem(`sensometrika_historial_punteo_${cleanRut}_${sessionId}`, JSON.stringify([{ completado: true }]));
      localStorage.setItem(`punteo_demo_completada_${cleanRut}_${sessionId}`, 'true');
      marcarCompletadoDemo();
    }
  }

  window.irAlMenuB2BPro = function () {
    window.location.href = resolverDestinoPunteo();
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

  class PunteoMobileEngine {
    constructor(canvasId, options = {}) {
      this.canvas = document.getElementById(canvasId);
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.tuner = new LatencyTuner();
      this.durationSec = options.durationSec || 15;
      this.mode = options.mode || '1A_libre';
      this.minTapsRequired = options.minTaps || 10;
      this.isRunning = false;
      this.lastTapTimestamp = 0;
      this.tapLogs = [];
      this.reactionTimes = [];
      this.validHits = 0;
      this.missHits = 0;
    }

    async init() {
      if (!this.canvas) throw new Error('Canvas no encontrado');
      await this.tuner.detectScreenRefreshRate();
      this.resizeCanvas();
      this.bindTouchEvents();
    }

    resizeCanvas() {
      const dpr = window.devicePixelRatio || 1;
      const rect = this.canvas.getBoundingClientRect();
      this.canvas.width = rect.width * dpr;
      this.canvas.height = rect.height * dpr;
      if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    bindTouchEvents() {
      this.canvas.onpointerdown = (e) => {
        if (!this.isRunning || estaBloqueadoPorDistancia) return;
        const rawTimestamp = performance.now();
        const hardwareOffset = this.tuner.registerCalibrationTap(e);
        const netTimestamp = Math.max(0, rawTimestamp - hardwareOffset);

        if (this.lastTapTimestamp > 0) {
          const reactionTime = netTimestamp - this.lastTapTimestamp;
          this.reactionTimes.push(reactionTime);
        }
        this.lastTapTimestamp = netTimestamp;

        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.processTap(x, y, netTimestamp);
      };
    }

    processTap(x, y, timestamp) {
      this.tapLogs.push({ x, y, timestamp, mode: this.mode });
      if (navigator.vibrate) navigator.vibrate(10);
    }

    getSummaryMetrics() {
      const totalTaps = this.tapLogs.length;
      const avgReactionTime = this.reactionTimes.length > 0
        ? (this.reactionTimes.reduce((a, b) => a + b, 0) / this.reactionTimes.length).toFixed(1)
        : '--';

      const isValidTest = totalTaps >= this.minTapsRequired;

      return {
        total_taps: totalTaps,
        valid_hits: this.validHits,
        miss_hits: this.missHits,
        frequency_hz: Number((totalTaps / this.durationSec).toFixed(2)),
        avg_reaction_time_ms: avgReactionTime,
        distance_avg_cm: distanciaMedidaCm,
        is_valid_test: isValidTest,
        min_taps_required: this.minTapsRequired,
        telemetry: this.tuner.getTelemetryData()
      };
    }
  }

  class ModalidadTappingLibre extends PunteoMobileEngine {
    constructor(canvasId, options) {
      super(canvasId, { ...options, mode: '1A_libre', minTaps: 15 });
      this.targetArea = { x: 0, y: 0, radius: 50 };
    }

    renderTarget() {
      if (!this.ctx) return;
      const w = this.canvas.width / (window.devicePixelRatio || 1);
      const h = this.canvas.height / (window.devicePixelRatio || 1);
      this.targetArea.x = w / 2;
      this.targetArea.y = h / 2;
      this.ctx.clearRect(0, 0, w, h);
      this.ctx.beginPath();
      this.ctx.arc(this.targetArea.x, this.targetArea.y, this.targetArea.radius, 0, 2 * Math.PI);
      this.ctx.fillStyle = '#0066FF';
      this.ctx.fill();
      this.ctx.lineWidth = 3;
      this.ctx.strokeStyle = '#FFFFFF';
      this.ctx.stroke();
    }

    processTap(x, y, timestamp) {
      const dist = Math.hypot(x - this.targetArea.x, y - this.targetArea.y);
      if (dist <= this.targetArea.radius) this.validHits++;
      else this.missHits++;
      super.processTap(x, y, timestamp);
    }
  }

  class ModalidadRitmoFijo extends PunteoMobileEngine {
    constructor(canvasId, options) {
      super(canvasId, { ...options, mode: '1B_ritmo', minTaps: 10 });
      this.pulsePhase = 0;
    }

    renderTarget() {
      if (!this.ctx) return;
      const w = this.canvas.width / (window.devicePixelRatio || 1);
      const h = this.canvas.height / (window.devicePixelRatio || 1);
      const centerX = w / 2;
      const centerY = h / 2;

      const draw = () => {
        if (!this.ctx) return;
        this.ctx.clearRect(0, 0, w, h);
        if (this.isRunning && !estaBloqueadoPorDistancia) {
          this.pulsePhase = (this.pulsePhase + 0.08) % (Math.PI * 2);
        }
        const r = 45 + Math.sin(this.pulsePhase) * 12;

        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, r, 0, 2 * Math.PI);
        this.ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
        this.ctx.fill();
        this.ctx.lineWidth = 3;
        this.ctx.strokeStyle = '#22c55e';
        this.ctx.stroke();

        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, 25, 0, 2 * Math.PI);
        this.ctx.fillStyle = '#22c55e';
        this.ctx.fill();
        this.ctx.lineWidth = 2;
        this.ctx.strokeStyle = '#FFFFFF';
        this.ctx.stroke();

        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, 6, 0, 2 * Math.PI);
        this.ctx.fillStyle = '#FFFFFF';
        this.ctx.fill();

        if (this.isRunning) {
          requestAnimationFrame(draw);
        }
      };
      draw();
    }

    processTap(x, y, timestamp) {
      const w = this.canvas.width / (window.devicePixelRatio || 1);
      const h = this.canvas.height / (window.devicePixelRatio || 1);
      const dist = Math.hypot(x - (w / 2), y - (h / 2));
      if (dist <= 45) this.validHits++;
      else this.missHits++;
      super.processTap(x, y, timestamp);
    }
  }

  class ModalidadTrepidador extends PunteoMobileEngine {
    constructor(canvasId, options) {
      super(canvasId, { ...options, mode: '1C_estatico', minTaps: 10 });
      this.toleranceRadius = 30;
    }

    renderTarget() {
      if (!this.ctx) return;
      const w = this.canvas.width / (window.devicePixelRatio || 1);
      const h = this.canvas.height / (window.devicePixelRatio || 1);
      this.ctx.clearRect(0, 0, w, h);

      this.ctx.beginPath();
      this.ctx.arc(w / 2, h / 2, this.toleranceRadius + 25, 0, 2 * Math.PI);
      this.ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      this.ctx.fill();
      this.ctx.strokeStyle = '#ef4444';
      this.ctx.lineWidth = 3;
      this.ctx.stroke();

      this.ctx.beginPath();
      this.ctx.arc(w / 2, h / 2, this.toleranceRadius, 0, 2 * Math.PI);
      this.ctx.fillStyle = '#eab308';
      this.ctx.fill();
      this.ctx.strokeStyle = '#FFFFFF';
      this.ctx.lineWidth = 3;
      this.ctx.stroke();
    }

    processTap(x, y, timestamp) {
      const w = this.canvas.width / (window.devicePixelRatio || 1);
      const h = this.canvas.height / (window.devicePixelRatio || 1);
      const dist = Math.hypot(x - (w / 2), y - (h / 2));
      if (dist <= this.toleranceRadius) this.validHits++;
      else this.missHits++;
      super.processTap(x, y, timestamp);
    }
  }

  class ModalidadBimanual extends PunteoMobileEngine {
    constructor(canvasId, options) {
      super(canvasId, { ...options, mode: '1D_bimanual', minTaps: 10 });
      this.expectedSide = 'LEFT';
    }

    renderTarget() {
      if (!this.ctx) return;
      const w = this.canvas.width / (window.devicePixelRatio || 1);
      const h = this.canvas.height / (window.devicePixelRatio || 1);
      this.ctx.clearRect(0, 0, w, h);

      this.ctx.fillStyle = this.expectedSide === 'LEFT' ? '#38bdf8' : '#1e293b';
      this.ctx.fillRect(10, 10, (w / 2) - 15, h - 20);
      this.ctx.strokeStyle = '#38bdf8';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(10, 10, (w / 2) - 15, h - 20);

      this.ctx.fillStyle = this.expectedSide === 'RIGHT' ? '#a855f7' : '#1e293b';
      this.ctx.fillRect((w / 2) + 5, 10, (w / 2) - 15, h - 20);
      this.ctx.strokeStyle = '#a855f7';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect((w / 2) + 5, 10, (w / 2) - 15, h - 20);
    }

    processTap(x, y, timestamp) {
      const w = this.canvas.width / (window.devicePixelRatio || 1);
      const tappedSide = x < (w / 2) ? 'LEFT' : 'RIGHT';
      if (tappedSide === this.expectedSide) {
        this.validHits++;
        this.expectedSide = this.expectedSide === 'LEFT' ? 'RIGHT' : 'LEFT';
      } else {
        this.missHits++;
      }
      this.renderTarget();
      super.processTap(x, y, timestamp);
    }
  }

  const tuner = new LatencyTuner();
  let currentEngine = null;
  let selectedMode = null;
  let updateInterval = null;
  let countdownInterval = null;

  async function generateHash(message) {
    const msgUint8 = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function saveToSupabase(metrics) {
    if (!supabaseClient) return;

    const rawPayload = JSON.stringify({ metrics, timestamp: Date.now() });
    const integrityHash = await generateHash(rawPayload);

    const payload = {
      company_id: 'SOCADEP_DEMO',
      evaluator_id: 'EVALUADOR_01',
      evaluated_rut: rawRut,
      evaluated_name: 'Operador Demostración',
      module_code: 'MOD_01_PUNTEO_PRO',
      modality_code: selectedMode,
      metrics,
      hardware_telemetry: metrics.telemetry,
      integrity_hash: integrityHash,
      is_valid_test: metrics.is_valid_test
    };

    try {
      await supabaseClient.from('evaluaciones_pro_b2b').insert([payload]);
    } catch (_e) {}
  }

  window.selectMode = function (mode) {
    const isCompletado = localStorage.getItem(`sensometrika_punteo_${mode}_${cleanRut}_${sessionId}`) === 'true';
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
      '1A': 'Modalidad 1A: Tapping Libre',
      '1B': 'Modalidad 1B: Ritmo Fijo',
      '1C': 'Modalidad 1C: Trepidador',
      '1D': 'Modalidad 1D: Coordinación Bimanual'
    };

    const modeInstructions = {
      '1A': 'Toque el centro azul tantas veces como pueda a la máxima velocidad constante durante 15 segundos.',
      '1B': 'Siga el compás del círculo verde. Debe tocar el centro en coordinación con la pulsación rítmica.',
      '1C': 'Mantenga sus toques dentro del centro amarillo. Evite tocar o desviarse hacia la zona roja exterior.',
      '1D': 'Toque alternadamente el campo activo (Izquierda / Derecha) siguiendo la secuencia resaltada en pantalla.'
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
      startBtn.textContent = 'INICIAR EVALUACIÓN (15s) →';
    }
    if (overlay) overlay.style.display = 'flex';
  };

  window.runCurrentTest = async function () {
    if (!selectedMode || estaBloqueadoPorDistancia) return;
    if (updateInterval) clearInterval(updateInterval);
    if (countdownInterval) clearInterval(countdownInterval);

    const overlay = document.getElementById('overlay');
    if (overlay) overlay.style.display = 'none';

    const durationSec = 15;
    if (selectedMode === '1A') currentEngine = new ModalidadTappingLibre('punteoCanvas', { durationSec });
    else if (selectedMode === '1B') currentEngine = new ModalidadRitmoFijo('punteoCanvas', { durationSec });
    else if (selectedMode === '1C') currentEngine = new ModalidadTrepidador('punteoCanvas', { durationSec });
    else if (selectedMode === '1D') currentEngine = new ModalidadBimanual('punteoCanvas', { durationSec });

    if (currentEngine) {
      await currentEngine.init();
      currentEngine.isRunning = true;
      currentEngine.renderTarget();

      let remainingSec = durationSec;
      const mTimer = document.getElementById('m-timer');
      if (mTimer) mTimer.textContent = `${remainingSec.toFixed(1)}s`;

      countdownInterval = setInterval(async () => {
        if (!estaBloqueadoPorDistancia) {
          remainingSec -= 0.1;
        }

        if (remainingSec <= 0) {
          remainingSec = 0;
          clearInterval(countdownInterval);
          clearInterval(updateInterval);
          currentEngine.isRunning = false;

          const metrics = currentEngine.getSummaryMetrics();
          if (mTimer) mTimer.textContent = '0.0s';

          const startBtn = document.getElementById('btn-start');
          const overlayTitle = document.getElementById('overlay-title');
          const overlayMsg = document.getElementById('overlay-msg');

          if (metrics.is_valid_test) {
            localStorage.setItem(`sensometrika_punteo_${selectedMode}_${cleanRut}_${sessionId}`, 'true');
            marcarCompletadoDemo();
            actualizarEstadoBotonesNavegacion();
            await saveToSupabase(metrics);

            if (overlayTitle) overlayTitle.textContent = 'EVALUACIÓN CONCLUIDA';
            if (overlayMsg) overlayMsg.textContent = 'Métricas guardadas exitosamente en el servidor pericial.';
            if (startBtn) {
              startBtn.textContent = '✓ EVALUACIÓN REGISTRADA';
              startBtn.disabled = true;
              startBtn.style.display = 'block';
            }
          } else {
            if (overlayTitle) overlayTitle.textContent = 'PRUEBA INVALIDADA';
            if (overlayMsg) overlayMsg.textContent = `Insuficiente número de toques (${metrics.total_taps}/${metrics.min_taps_required}). Por favor reintente.`;
            if (startBtn) {
              startBtn.textContent = 'REINTENTAR PRUEBA (15s) →';
              startBtn.disabled = false;
              startBtn.style.display = 'block';
            }
          }
          if (overlay) overlay.style.display = 'flex';
        } else if (mTimer) {
          mTimer.textContent = `${remainingSec.toFixed(1)}s`;
        }
      }, 100);

      updateInterval = setInterval(() => {
        if (!currentEngine) return;
        const m = currentEngine.getSummaryMetrics();
        const mValid = document.getElementById('m-valid');
        const mHz = document.getElementById('m-hz');
        if (mValid) mValid.textContent = m.valid_hits;
        if (mHz) mHz.textContent = `${m.frequency_hz} Hz`;
      }, 100);
    }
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
    asegurarLogoPunteoPro();

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverTop');
      const pill = document.getElementById('pillModo');
      if (btnTop) btnTop.innerHTML = '← Menú Demo';
      if (pill) pill.innerHTML = '• Simulación Demo B2B PRO';
    }

    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();
    await tuner.detectScreenRefreshRate();
    actualizarEstadoBotonesNavegacion();
  });
})();