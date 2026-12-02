(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || 'b2b';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'palancas';

  if (!esFlujoDemo) {
    localStorage.removeItem('sensometrika_b2c_mode');
  }

  const rutEvaluado = (urlParams.get('rut') || localStorage.getItem('sensometrika_rut_activo') || 'SIN-RUT').trim();
  const cleanRut = rutEvaluado.replace(/[^0-9kK]/g, '').toUpperCase() || 'GENERAL';
  const rawNombre = urlParams.get('nombre') || localStorage.getItem('sensometrika_nombre_activo') || 'TRABAJADOR EVALUADO';
  const rawCargo = urlParams.get('cargo') || localStorage.getItem('sensometrika_cargo_activo') || 'OPERADOR';
  const rawEmpresa = urlParams.get('empresa') || localStorage.getItem('sensometrika_empresa_activo') || 'FAENA CORPORATIVA';
  const planActivo = (urlParams.get('plan') || localStorage.getItem('sensometrika_plan_activo') || 'BASICO').toUpperCase();
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || 'B2B_DEFAULT';

  const KEY_DEMO = `palancas_demo_b2b_${cleanRut}_${sessionId}`;
  const KEY_OFICIAL = `sensometrika_palancas_${cleanRut}_${sessionId}`;
  const KEY_LAST = `sensometrika_last_palancas_${cleanRut}_${sessionId}`;

  const VEL_PISTA = 90;
  const VEL_PALANCA = 144;
  const ANCHO_CANAL = 54;
  const RADIO_CURSOR = 9;

  let faseActual = 'DEMO';
  let enEjecucion = false;
  let bloqueadoPorDistancia = false;

  let duracionFase = 15;
  let tiempoRestante = 15;
  let distanciaRecorrida = 0;
  let seedCircuito = Math.random() * 100;

  let cursorX = 340;
  let cursorY = 145;
  let inputX = 0;
  let inputY = 0;

  let toquesBorde = 0;
  let estabaEnError = false;
  let tiempoEnError = 0;
  let tiempoTotalActivo = 0;
  let estelaPuntos = [];

  const canvas = document.getElementById('canvasPalancas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const radarStage = document.getElementById('radarStage');

  let ultimoFrame = 0;
  let animId = null;
  let audioCtx = null;

  function asegurarLogoPalancas() {
    const img = document.getElementById('logoPalancas');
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

  function resolverDestinoPalancas() {
    const returnUrl = urlParams.get('returnUrl');
    if (returnUrl) {
      return decodeURIComponent(returnUrl);
    }

    if (esFlujoDemo) {
      const paramsSalida = new URLSearchParams(urlParams.toString());
      paramsSalida.set('flujo', 'demo');
      paramsSalida.set('mode', 'demo');
      paramsSalida.set('modulo', claveModulo);
      return `../demo_menu_empresa.html?${paramsSalida.toString()}`;
    }

    const paramsRegreso = new URLSearchParams({
      rut: rutEvaluado,
      nombre: rawNombre,
      cargo: rawCargo,
      empresa: rawEmpresa,
      plan: planActivo,
      session: sessionId,
      mode: 'b2b'
    });
    return `menu_b2b_planes.html?${paramsRegreso.toString()}`;
  }

  function obtenerCentroCanalY(xCanvas, avancePx) {
    const h = canvas ? canvas.height : 290;
    const s = (xCanvas + avancePx) * 0.0115 + seedCircuito;
    const onda1 = Math.sin(s) * 56;
    const onda2 = Math.cos(s * 0.55 + 1.1) * 28;
    return (h / 2) + onda1 + onda2;
  }

  function actualizarTableroMetricas() {
    const avancePct = Math.min(100, Math.round(((duracionFase - tiempoRestante) / duracionFase) * 100));
    const hudAvance = document.getElementById('hudAvance');
    const mTiempo = document.getElementById('mTiempo');
    const mToques = document.getElementById('mToques');
    const mTError = document.getElementById('mTError');
    const mPrecision = document.getElementById('mPrecision');

    if (hudAvance) hudAvance.textContent = `AVANCE: ${avancePct}%`;
    if (mTiempo) mTiempo.textContent = `${tiempoRestante.toFixed(1)}s`;
    if (mToques) mToques.textContent = toquesBorde;
    if (mTError) mTError.textContent = `${tiempoEnError.toFixed(2)}s`;

    const precision = tiempoTotalActivo > 0
      ? Math.max(0, Math.min(100, Math.round(((tiempoTotalActivo - tiempoEnError) / tiempoTotalActivo) * 100)))
      : 100;
    if (mPrecision) mPrecision.textContent = `${precision}%`;
  }

  function reiniciarVariablesPista(segundos) {
    const w = canvas ? canvas.width : 680;
    duracionFase = segundos;
    tiempoRestante = segundos;
    distanciaRecorrida = 0;
    seedCircuito = Math.random() * 100;
    cursorX = Math.round(w * 0.32);
    cursorY = obtenerCentroCanalY(cursorX, 0);
    toquesBorde = 0;
    estabaEnError = false;
    tiempoEnError = 0;
    tiempoTotalActivo = 0;
    estelaPuntos = [];
    actualizarTableroMetricas();
  }

  function actualizarUIFase() {
    const badge = document.getElementById('badgeFase');
    const txtFase = document.getElementById('txtFaseActual');
    const btn = document.getElementById('btnAccionPrincipal');
    const mTiempo = document.getElementById('mTiempo');

    if (!badge || !txtFase || !btn) return;

    badge.className = 'phase-badge';
    btn.disabled = false;

    if (faseActual === 'DEMO') {
      txtFase.textContent = 'Paso 1: Calibración Demo (1/1)';
      btn.className = 'btn-main-action btn-demo';
      btn.textContent = enEjecucion ? 'CALIBRACIÓN DEMO EN CURSO...' : 'INICIAR CALIBRACIÓN DEMO (15 S) →';
      btn.disabled = enEjecucion;
      if (mTiempo) mTiempo.textContent = '15.0s';
    } else if (faseActual === 'LISTO_OFICIAL') {
      badge.classList.add('oficial');
      txtFase.textContent = esFlujoDemo ? 'Fase 2: Simulación Demo B2B (1/1)' : 'Fase 2: Simulación Oficial B2B (1/1)';
      btn.className = 'btn-main-action btn-oficial';
      btn.textContent = 'INICIAR SIMULACIÓN OFICIAL B2B (30 S) →';
      if (mTiempo) mTiempo.textContent = '30.0s';
    } else if (faseActual === 'OFICIAL') {
      badge.classList.add('oficial');
      txtFase.textContent = 'Fase 2: Simulación Oficial B2B (1/1) • EN CURSO';
      btn.className = 'btn-main-action btn-oficial';
      btn.textContent = 'EVALUACIÓN OFICIAL EN CURSO...';
      btn.disabled = true;
    } else if (faseActual === 'COMPLETADO') {
      badge.classList.add('completado');
      txtFase.textContent = '✓ EVALUACIÓN OFICIAL B2B REGISTRADA (1/1)';
      btn.className = 'btn-main-action btn-return';
      btn.textContent = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VOLVER AL MENÚ DE EVALUACIONES B2B →';
    }
  }

  function dibujarEscena() {
    if (!canvas || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
    ctx.lineWidth = 1;
    const offsetGrid = distanciaRecorrida % 40;
    for (let x = -offsetGrid; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const yTop = obtenerCentroCanalY(x, distanciaRecorrida) - ANCHO_CANAL / 2;
      if (x === 0) ctx.moveTo(x, yTop);
      else ctx.lineTo(x, yTop);
    }
    for (let x = w; x >= 0; x -= 6) {
      const yBot = obtenerCentroCanalY(x, distanciaRecorrida) + ANCHO_CANAL / 2;
      ctx.lineTo(x, yBot);
    }
    ctx.closePath();
    ctx.fillStyle = estabaEnError ? 'rgba(239, 68, 68, 0.12)' : 'rgba(0, 229, 255, 0.10)';
    ctx.fill();

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = estabaEnError ? '#ef4444' : '#00e5ff';
    ctx.shadowColor = estabaEnError ? 'rgba(239, 68, 68, 0.7)' : 'rgba(0, 229, 255, 0.65)';
    ctx.shadowBlur = 10;

    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const yTop = obtenerCentroCanalY(x, distanciaRecorrida) - ANCHO_CANAL / 2;
      if (x === 0) ctx.moveTo(x, yTop);
      else ctx.lineTo(x, yTop);
    }
    ctx.stroke();

    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const yBot = obtenerCentroCanalY(x, distanciaRecorrida) + ANCHO_CANAL / 2;
      if (x === 0) ctx.moveTo(x, yBot);
      else ctx.lineTo(x, yBot);
    }
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const yMid = obtenerCentroCanalY(x, distanciaRecorrida);
      if (x === 0) ctx.moveTo(x, yMid);
      else ctx.lineTo(x, yMid);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    if (estelaPuntos.length > 1) {
      for (let i = 1; i < estelaPuntos.length; i++) {
        const p0 = estelaPuntos[i - 1];
        const p1 = estelaPuntos[i];
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = p1.err ? 'rgba(248, 113, 113, 0.55)' : 'rgba(52, 211, 153, 0.55)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cursorX, cursorY, RADIO_CURSOR, 0, Math.PI * 2);
    ctx.fillStyle = estabaEnError ? '#ef4444' : '#10b981';
    ctx.shadowColor = estabaEnError ? '#ef4444' : '#34d399';
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cursorX, cursorY, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  function emitirAlertaError() {
    if (navigator.vibrate) navigator.vibrate(45);
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.11);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.11);
    } catch (_e) {}
  }

  function finalizarFaseActual() {
    enEjecucion = false;
    if (radarStage) radarStage.classList.remove('error-flash');
    if (animId) cancelAnimationFrame(animId);

    const precisionFinal = tiempoTotalActivo > 0
      ? Math.max(0, Math.min(100, Math.round(((tiempoTotalActivo - tiempoEnError) / tiempoTotalActivo) * 100)))
      : 100;

    if (faseActual === 'DEMO') {
      localStorage.setItem(KEY_DEMO, 'true');
      faseActual = 'LISTO_OFICIAL';
      actualizarUIFase();
      window.mostrarModal(
        'Calibración Demo Completada',
        `Precisión de práctica obtenida: <b>${precisionFinal}%</b> (${toquesBorde} toques de borde).<br><br>Ahora está habilitado para ejecutar la <b>Simulación Oficial B2B (1/1)</b> de 30 segundos que quedará registrada en su informe laboral.`
      );
    } else if (faseActual === 'OFICIAL') {
      const aprobado = precisionFinal >= 75;
      const registroB2B = {
        modulo: 'palancas',
        rut: rutEvaluado,
        nombre: decodeURIComponent(rawNombre),
        cargo: decodeURIComponent(rawCargo),
        empresa: decodeURIComponent(rawEmpresa),
        plan: planActivo,
        session: sessionId,
        precision: precisionFinal,
        toques: toquesBorde,
        tiempoError: Number(tiempoEnError.toFixed(2)),
        duracion: 30,
        dictamen: aprobado ? 'APROBADO' : 'OBSERVADO',
        normativa: 'D.S. N° 170 MTT',
        fecha: new Date().toISOString()
      };

      localStorage.setItem(KEY_OFICIAL, JSON.stringify(registroB2B));
      localStorage.setItem(KEY_LAST, JSON.stringify(registroB2B));
      localStorage.setItem('sensometrika_palancas', JSON.stringify(registroB2B));
      marcarCompletadoDemo();

      try {
        const rendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos') || '{}');
        rendidos.palancas = true;
        localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(rendidos));
      } catch (_e) {}

      faseActual = 'COMPLETADO';
      actualizarUIFase();
      window.mostrarModal(
        'Evaluación Oficial B2B Registrada',
        `Resultado almacenado en expediente corporativo:<br><br>
- <b>Precisión Bimanual:</b> ${precisionFinal}%<br>
- <b>Toques de Borde:</b> ${toquesBorde}<br>
- <b>Tiempo Fuera de Eje:</b> ${tiempoEnError.toFixed(2)} s<br>
- <b>Dictamen Técnico:</b> <b>${registroB2B.dictamen}</b>`
      );
    }
  }

  function loopSimulacion(ahora) {
    if (!enEjecucion) return;
    const dt = Math.min((ahora - ultimoFrame) / 1000, 0.08);
    ultimoFrame = ahora;

    if (!bloqueadoPorDistancia && canvas) {
      tiempoRestante = Math.max(0, tiempoRestante - dt);
      tiempoTotalActivo += dt;
      distanciaRecorrida += VEL_PISTA * dt;

      cursorX += inputX * VEL_PALANCA * dt;
      cursorY += inputY * VEL_PALANCA * dt;

      cursorX = Math.max(24, Math.min(canvas.width - 24, cursorX));
      cursorY = Math.max(24, Math.min(canvas.height - 24, cursorY));

      const centroIdealY = obtenerCentroCanalY(cursorX, distanciaRecorrida);
      const desviacion = Math.abs(cursorY - centroIdealY);
      const fueraDeCanal = desviacion > (ANCHO_CANAL / 2);

      const hudSensor = document.getElementById('hudSensor');
      if (fueraDeCanal) {
        tiempoEnError += dt;
        if (radarStage) radarStage.classList.add('error-flash');
        if (hudSensor) {
          hudSensor.textContent = 'SENSOR: FUERA DE EJE';
          hudSensor.className = 'hud-chip status-err';
        }
        if (!estabaEnError) {
          toquesBorde++;
          estabaEnError = true;
          emitirAlertaError();
        }
      } else {
        estabaEnError = false;
        if (radarStage) radarStage.classList.remove('error-flash');
        if (hudSensor) {
          hudSensor.textContent = 'SENSOR: EN EJE';
          hudSensor.className = 'hud-chip status-ok';
        }
      }

      estelaPuntos.push({ x: cursorX, y: cursorY, err: fueraDeCanal });
      if (estelaPuntos.length > 36) estelaPuntos.shift();
      for (let i = 0; i < estelaPuntos.length; i++) {
        estelaPuntos[i].x -= VEL_PISTA * dt * 0.45;
      }

      actualizarTableroMetricas();
    }

    dibujarEscena();

    if (tiempoRestante <= 0) {
      finalizarFaseActual();
    } else {
      animId = requestAnimationFrame(loopSimulacion);
    }
  }

  function inicializarEstadoFlujo() {
    const yaRindioOficial = localStorage.getItem(KEY_OFICIAL);
    const yaHizoDemo = localStorage.getItem(KEY_DEMO) === 'true';

    if (yaRindioOficial) {
      faseActual = 'COMPLETADO';
    } else if (yaHizoDemo) {
      faseActual = 'LISTO_OFICIAL';
    } else {
      faseActual = 'DEMO';
    }
    actualizarUIFase();
    dibujarEscena();
  }

  function iniciarBiometriaMediaPipe() {
    const videoEl = document.getElementById('webcamVideo');
    const lblDist = document.getElementById('mDistancia');
    const lockOverlay = document.getElementById('bioLockOverlay');
    const lockDesc = document.getElementById('bioLockDesc');

    if (typeof FaceMesh === 'undefined' || !navigator.mediaDevices) {
      if (lblDist) lblDist.textContent = '50 cm';
      return;
    }

    try {
      const faceMesh = new FaceMesh({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
      });

      faceMesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      faceMesh.onResults((results) => {
        if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
          if (lblDist) {
            lblDist.textContent = 'SIN ROSTRO';
            lblDist.style.color = '#f87171';
          }
          if (enEjecucion) {
            bloqueadoPorDistancia = true;
            if (lockDesc) {
              lockDesc.innerHTML = 'No se detecta rostro en el sensor biométrico. Ubíquese frente a la cámara entre <b>35 cm y 65 cm</b>.';
            }
            if (lockOverlay) lockOverlay.classList.add('active');
          }
          return;
        }

        const landmarks = results.multiFaceLandmarks[0];
        const ojoIzq = landmarks[33];
        const ojoDer = landmarks[263];
        const dx = ojoDer.x - ojoIzq.x;
        const dy = ojoDer.y - ojoIzq.y;
        const distOjosNorm = Math.sqrt(dx * dx + dy * dy);

        const cmEstimados = Math.round(6.3 / Math.max(distOjosNorm, 0.04));
        if (lblDist) lblDist.textContent = `${cmEstimados} cm`;

        const enRango = cmEstimados >= 35 && cmEstimados <= 65;
        if (enRango) {
          if (lblDist) lblDist.style.color = '#38bdf8';
          bloqueadoPorDistancia = false;
          if (lockOverlay) lockOverlay.classList.remove('active');
        } else {
          if (lblDist) lblDist.style.color = '#f87171';
          if (enEjecucion) {
            bloqueadoPorDistancia = true;
            if (lockDesc) {
              lockDesc.innerHTML = `Distancia actual: <b>${cmEstimados} cm</b>. Ajuste su postura dentro del rango normativo de <b>35 cm a 65 cm</b> para reanudar.`;
            }
            if (lockOverlay) lockOverlay.classList.add('active');
          }
        }
      });

      if (typeof Camera !== 'undefined' && videoEl) {
        const cam = new Camera(videoEl, {
          onFrame: async () => {
            await faceMesh.send({ image: videoEl });
          },
          width: 320,
          height: 240
        });
        cam.start().catch(() => {
          if (lblDist) lblDist.textContent = '50 cm';
        });
      }
    } catch (_e) {
      if (lblDist) lblDist.textContent = '50 cm';
    }
  }

  window.manejarClickPrincipal = function () {
    if (faseActual === 'COMPLETADO') {
      window.ejecutarRetornoMenu();
      return;
    }
    if (enEjecucion) return;

    if (!audioCtx) {
      try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (_e) {}
    }

    if (faseActual === 'DEMO') {
      reiniciarVariablesPista(15);
      enEjecucion = true;
      actualizarUIFase();
      ultimoFrame = performance.now();
      animId = requestAnimationFrame(loopSimulacion);
    } else if (faseActual === 'LISTO_OFICIAL') {
      faseActual = 'OFICIAL';
      reiniciarVariablesPista(30);
      enEjecucion = true;
      actualizarUIFase();
      ultimoFrame = performance.now();
      animId = requestAnimationFrame(loopSimulacion);
    }
  };

  window.setInput = function (hand, dir, pressed) {
    const btnIzqMenos = document.getElementById('btnIzqMenos');
    const btnIzqMas = document.getElementById('btnIzqMas');
    const btnDerMenos = document.getElementById('btnDerMenos');
    const btnDerMas = document.getElementById('btnDerMas');

    if (hand === 'left') {
      inputX = dir;
      if (btnIzqMenos) btnIzqMenos.classList.toggle('pressed', pressed && dir === -1);
      if (btnIzqMas) btnIzqMas.classList.toggle('pressed', pressed && dir === 1);
    } else if (hand === 'right') {
      inputY = dir;
      if (btnDerMenos) btnDerMenos.classList.toggle('pressed', pressed && dir === -1);
      if (btnDerMas) btnDerMas.classList.toggle('pressed', pressed && dir === 1);
    }
  };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'a' || e.key === 'ArrowLeft') window.setInput('left', -1, true);
    if (k === 'd' || e.key === 'ArrowRight') window.setInput('left', 1, true);
    if (k === 'w' || e.key === 'ArrowUp') window.setInput('right', -1, true);
    if (k === 's' || e.key === 'ArrowDown') window.setInput('right', 1, true);
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'a' || e.key === 'ArrowLeft' || k === 'd' || e.key === 'ArrowRight') window.setInput('left', 0, false);
    if (k === 'w' || e.key === 'ArrowUp' || k === 's' || e.key === 'ArrowDown') window.setInput('right', 0, false);
  });

  window.mostrarModal = function (titulo, htmlCuerpo) {
    const modalTitulo = document.getElementById('modalTitulo');
    const modalCuerpo = document.getElementById('modalCuerpo');
    const modalSistema = document.getElementById('modalSistema');
    if (modalTitulo) modalTitulo.textContent = titulo;
    if (modalCuerpo) modalCuerpo.innerHTML = htmlCuerpo;
    if (modalSistema) modalSistema.classList.add('open');
  };

  window.abrirModalAyuda = function () {
    window.mostrarModal(
      'Protocolo Test de Palancas B2B',
      `Mantenga el sensor luminoso dentro de la trayectoria curvilínea que avanza continuamente:
      <ul>
        <li><b>Mano Izquierda (◄ / ► o teclas A / D):</b> Controla el eje horizontal.</li>
        <li><b>Mano Derecha (▲ / ▼ o teclas W / S):</b> Controla el eje vertical.</li>
        <li><b>Evaluación B2B:</b> Consta de 1 Calibración Demo (15 s) y 1 Simulación Oficial (30 s) bajo supervisión biométrica activa (35–65 cm).</li>
      </ul>`
    );
  };

  window.cerrarModal = function () {
    const modalSistema = document.getElementById('modalSistema');
    if (modalSistema) modalSistema.classList.remove('open');
  };

  window.ejecutarRetornoMenu = function () {
    if (!esFlujoDemo) {
      localStorage.removeItem('sensometrika_b2c_mode');
    }
    window.location.href = resolverDestinoPalancas();
  };

  window.addEventListener('DOMContentLoaded', () => {
    asegurarLogoPalancas();

    const sub = document.getElementById('lblSubtituloPlan');
    const datos = document.getElementById('lblDatosEvaluado');
    if (sub) {
      sub.textContent = esFlujoDemo
        ? `MÓDULO PALANCAS • DEMO B2B (${planActivo})`
        : `MÓDULO COORDINACIÓN BIMANUAL • PLAN ${planActivo} (B2B)`;
    }
    if (datos) {
      datos.textContent = `${decodeURIComponent(rawNombre).toUpperCase()} | RUT: ${rutEvaluado} | ${decodeURIComponent(rawCargo).toUpperCase()}`;
    }

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverTop');
      if (btnTop) btnTop.textContent = '← Menú Demo';
    }

    inicializarEstadoFlujo();
    iniciarBiometriaMediaPipe();
  });
})();