(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || 'b2b';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'visual';

  let datosUsuario = {};
  try {
    datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
  } catch (_e) {}

  const rawNombre = urlParams.get('nombre') || datosUsuario.nombre || localStorage.getItem('sensometrika_nombre') || '';
  const rawCargo = urlParams.get('cargo') || datosUsuario.cargo || localStorage.getItem('sensometrika_cargo') || '';
  const rawEmpresa = urlParams.get('empresa') || datosUsuario.empresa || localStorage.getItem('sensometrika_b2b_empresa') || '';
  const planActivo = (urlParams.get('plan') || localStorage.getItem('sensometrika_b2b_plan') || 'BASICO').toUpperCase();
  const rut = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || '12345678-K';
  const cleanRut = rut.replace(/[^0-9Kk]/g, '').toUpperCase() || '12345678K';
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_B2B_${cleanRut}_${Date.now()}`;

  let audioCtx = null;
  let esDemo = true;
  let modoActual = 'DEMO';
  let maxEnsayosActual = 4;
  let ensayoActual = 0;
  let aciertosReales = 0;
  let direccionCorrecta = 'DERECHA';
  let horaInicioEstimulo = 0;
  let latenciasMs = [];
  let examenEnProceso = false;
  let timerInterval = null;
  let toastTimeout = null;
  let distanciaMedidaCm = 54;
  let estaBloqueadoPorDistancia = false;
  const TIEMPO_MAX_MS = 2000;

  const direcciones = ['ARRIBA', 'ABAJO', 'IZQUIERDA', 'DERECHA'];
  const clasesRotacion = {
    DERECHA: 'rot-0',
    ABAJO: 'rot-90',
    IZQUIERDA: 'rot-180',
    ARRIBA: 'rot-270'
  };
  const tamaniosExigentes = ['5.0rem', '3.8rem', '2.8rem', '2.0rem', '1.5rem', '1.1rem', '0.85rem', '0.65rem'];

  const modal = document.getElementById('modalSistema');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalBtnClose = document.getElementById('modalBtnClose');

  function asegurarLogoScreeningVisual() {
    const img = document.getElementById('logoScreeningVisual');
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

  function resolverDestinoScreeningVisual() {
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
      rut,
      nombre: rawNombre,
      cargo: rawCargo,
      empresa: rawEmpresa,
      plan: planActivo,
      session: sessionId,
      mode: 'b2b'
    });
    return `menu_b2b_planes.html?${paramsRegreso.toString()}`;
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

  function verificarModuloEjecutadoEnSesion() {
    if (urlParams.has('reeval')) return false;
    const dataStr = localStorage.getItem(`sensometrika_visual_${cleanRut}_${sessionId}`);
    return dataStr !== null;
  }

  function actualizarEstadoUI() {
    const yaEjecutadoOficial = verificarModuloEjecutadoEnSesion();
    const demoRealizada = localStorage.getItem(`visual_demo_completada_${cleanRut}_${sessionId}`) === 'true';

    const lblBadge = document.getElementById('lblFaseBadge');
    const btnIniciar = document.getElementById('btnIniciarExamen');
    const btnSiguiente = document.getElementById('btnSiguienteFase');
    const boxKeypad = document.getElementById('boxKeypad');
    const lblFaseExamen = document.getElementById('lblFaseExamen');
    const lblAciertos = document.getElementById('lblAciertos');

    if (yaEjecutadoOficial) {
      modoActual = 'BLOQUEADO';
      if (lblBadge) {
        lblBadge.textContent = 'EVALUACIÓN REGISTRADA (1/1)';
        lblBadge.style.borderColor = '#10b981';
        lblBadge.style.color = '#10b981';
        lblBadge.style.background = 'rgba(16, 185, 129, 0.1)';
      }
      if (btnIniciar) btnIniciar.style.display = 'none';
      if (btnSiguiente) {
        btnSiguiente.style.display = 'block';
        btnSiguiente.textContent = esFlujoDemo ? '← RETORNAR AL MENÚ DEMO' : '← RETORNAR AL MENÚ DE EVALUACIONES';
      }
    } else if (!demoRealizada) {
      esDemo = true;
      modoActual = 'DEMO';
      maxEnsayosActual = 4;
      if (lblBadge) {
        lblBadge.textContent = 'Paso 1: Calibración Demo (1/1)';
        lblBadge.style.borderColor = '#f59e0b';
        lblBadge.style.color = '#f59e0b';
        lblBadge.style.background = 'rgba(245, 158, 11, 0.1)';
      }
      if (btnIniciar) {
        btnIniciar.style.display = 'block';
        btnIniciar.textContent = 'INICIAR DEMO (4 ENSAYOS) →';
        btnIniciar.style.background = '#f59e0b';
      }
      if (btnSiguiente) btnSiguiente.style.display = 'none';
    } else {
      esDemo = false;
      modoActual = 'OFICIAL';
      maxEnsayosActual = 8;
      if (lblBadge) {
        lblBadge.textContent = esFlujoDemo ? 'Fase 2: Simulación Demo B2B (1/1)' : 'Fase 2: Simulación Oficial B2B (1/1)';
        lblBadge.style.borderColor = '#00bfff';
        lblBadge.style.color = '#00bfff';
        lblBadge.style.background = 'rgba(0, 191, 255, 0.1)';
      }
      if (btnIniciar) {
        btnIniciar.style.display = 'block';
        btnIniciar.textContent = 'INICIAR SIMULACIÓN OFICIAL B2B (1/1) →';
        btnIniciar.style.background = '#00bfff';
      }
      if (btnSiguiente) btnSiguiente.style.display = 'none';
    }

    if (boxKeypad) boxKeypad.style.display = 'none';
    if (lblFaseExamen) lblFaseExamen.textContent = `0 / ${maxEnsayosActual}`;
    if (lblAciertos) lblAciertos.textContent = `0 / ${maxEnsayosActual}`;
  }

  function initAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function playBeep(freq, duration) {
    try {
      initAudioContext();
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration / 1000);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration / 1000);
    } catch (_e) {}
  }

  function evaluarRangoDistancia() {
    const lblDist = document.getElementById('lblDistancia');
    const overlayBlock = document.getElementById('boxBlockDistancia');
    const lblDetalle = document.getElementById('lblDistDetalleVal');
    const btnsKey = document.querySelectorAll('.btn-key-action');

    if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
      estaBloqueadoPorDistancia = false;
      if (lblDist) {
        lblDist.textContent = `${distanciaMedidaCm} cm (OK)`;
        lblDist.style.color = '#10b981';
      }
      if (overlayBlock) overlayBlock.style.display = 'none';
      btnsKey.forEach((btn) => {
        btn.disabled = false;
      });
    } else {
      estaBloqueadoPorDistancia = true;
      if (lblDist) {
        lblDist.textContent = `${distanciaMedidaCm} cm (BLOQUEADO)`;
        lblDist.style.color = '#ef4444';
      }
      if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
      if (overlayBlock) overlayBlock.style.display = 'flex';
      btnsKey.forEach((btn) => {
        btn.disabled = true;
      });
    }
  }

  function onResultsFaceMesh(results) {
    if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
      distanciaMedidaCm = 70;
      evaluarRangoDistancia();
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
      distanciaMedidaCm = 54;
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
        distanciaMedidaCm = 54;
        evaluarRangoDistancia();
      });
    } catch (_e) {
      distanciaMedidaCm = 54;
      evaluarRangoDistancia();
    }
  }

  function actualizarTablero() {
    const lblFaseExamen = document.getElementById('lblFaseExamen');
    const lblAciertos = document.getElementById('lblAciertos');
    if (lblFaseExamen) lblFaseExamen.textContent = `${ensayoActual} / ${maxEnsayosActual}`;
    if (lblAciertos) lblAciertos.textContent = `${aciertosReales} / ${maxEnsayosActual}`;
  }

  function mostrarFeedback(esCorrecto) {
    const toast = document.getElementById('feedbackToast');
    if (!toast) return;
    if (toastTimeout) clearTimeout(toastTimeout);

    if (esCorrecto) {
      toast.textContent = '¡CORRECTO!';
      toast.className = 'feedback-toast toast-ok';
    } else {
      toast.textContent = 'INCORRECTO';
      toast.className = 'feedback-toast toast-fail';
    }
    toast.style.opacity = '1';
    toastTimeout = setTimeout(() => {
      toast.style.opacity = '0';
    }, 350);
  }

  function iniciarTemporizador() {
    if (timerInterval) clearInterval(timerInterval);
    const fill = document.getElementById('timerFill');
    if (fill) fill.style.width = '100%';
    let transcurrido = 0;

    timerInterval = setInterval(() => {
      if (estaBloqueadoPorDistancia) return;

      transcurrido += 50;
      const pct = Math.max(0, 100 - (transcurrido / TIEMPO_MAX_MS) * 100);
      if (fill) fill.style.width = `${pct}%`;

      if (transcurrido >= TIEMPO_MAX_MS) {
        clearInterval(timerInterval);
        playBeep(220, 200);
        mostrarFeedback(false);
        latenciasMs.push(TIEMPO_MAX_MS);
        ensayoActual++;
        siguienteEstimulo();
      }
    }, 50);
  }

  function siguienteEstimulo() {
    if (ensayoActual >= maxEnsayosActual) {
      concluirPruebaVisual();
      return;
    }

    if (timerInterval) clearInterval(timerInterval);

    const idx = Math.floor(Math.random() * direcciones.length);
    direccionCorrecta = direcciones[idx];

    const elemE = document.getElementById('boxOptotipo');
    if (elemE) {
      elemE.className = `optotipo-e ${clasesRotacion[direccionCorrecta]}`;
      elemE.style.fontSize = tamaniosExigentes[ensayoActual] || '0.85rem';
    }

    horaInicioEstimulo = performance.now();
    actualizarTablero();
    iniciarTemporizador();
  }

  function concluirPruebaVisual() {
    examenEnProceso = false;
    if (timerInterval) clearInterval(timerInterval);
    const boxKeypad = document.getElementById('boxKeypad');
    if (boxKeypad) boxKeypad.style.display = 'none';

    window.finalizarFase();
  }

  function configurarTecladoFisico() {
    document.addEventListener('keydown', (e) => {
      if (!examenEnProceso || estaBloqueadoPorDistancia) return;
      if (e.key === 'ArrowUp') window.responderDireccion('ARRIBA');
      if (e.key === 'ArrowDown') window.responderDireccion('ABAJO');
      if (e.key === 'ArrowLeft') window.responderDireccion('IZQUIERDA');
      if (e.key === 'ArrowRight') window.responderDireccion('DERECHA');
    });
  }

  window.iniciarExamenVisual = function () {
    if (modoActual === 'BLOQUEADO' || estaBloqueadoPorDistancia) return;

    initAudioContext();
    const btnIniciar = document.getElementById('btnIniciarExamen');
    const boxKeypad = document.getElementById('boxKeypad');
    if (btnIniciar) btnIniciar.style.display = 'none';
    if (boxKeypad) boxKeypad.style.display = 'grid';

    ensayoActual = 0;
    aciertosReales = 0;
    latenciasMs = [];
    examenEnProceso = true;

    siguienteEstimulo();
  };

  window.responderDireccion = function (dirSeleccionada) {
    if (!examenEnProceso || estaBloqueadoPorDistancia) return;
    if (timerInterval) clearInterval(timerInterval);

    const lat = Math.max(50, Math.round(performance.now() - horaInicioEstimulo));
    latenciasMs.push(lat);

    if (dirSeleccionada === direccionCorrecta) {
      aciertosReales++;
      playBeep(880, 100);
      mostrarFeedback(true);
    } else {
      playBeep(220, 200);
      mostrarFeedback(false);
    }

    ensayoActual++;
    siguienteEstimulo();
  };

  window.finalizarFase = function () {
    const porcentaje = Math.round((aciertosReales / Math.max(1, maxEnsayosActual)) * 100);
    let agudezaTexto = '20/20 (1.0 - Sobresaliente)';
    let dictamen = 'APROBADO';

    if (porcentaje < 70) {
      agudezaTexto = `20/50 (${(porcentaje / 100).toFixed(1)} Deficiente)`;
      dictamen = 'REPROBADO';
    } else if (porcentaje < 85) {
      agudezaTexto = '20/25 (0.8 - Norma D.S. 170 OK)';
      dictamen = 'APROBADO';
    }

    const promLat = latenciasMs.length > 0
      ? Math.round(latenciasMs.reduce((a, b) => a + b, 0) / latenciasMs.length)
      : 310;

    if (esDemo) {
      localStorage.setItem(`visual_demo_completada_${cleanRut}_${sessionId}`, 'true');

      mostrarModal(
        'CALIBRACIÓN DEMO COMPLETADA',
        `Aciertos: <b>${aciertosReales} / 4</b><br>Agudeza Estimada: <b>${agudezaTexto}</b><br>Latencia Media: <b>${promLat} ms</b><br><br>Has completado la calibración demo. Presiona continuar para rendir la <b>Simulación Oficial B2B</b>.`,
        () => {
          actualizarEstadoUI();
        }
      );
    } else {
      const registroData = {
        agudeza: agudezaTexto,
        aciertos: aciertosReales,
        score: porcentaje,
        precision: porcentaje,
        efectividad: porcentaje,
        latenciaMs: promLat,
        distanciaAvg: distanciaMedidaCm,
        dictamen,
        aprobado: dictamen === 'APROBADO',
        colores: aciertosReales >= 5 ? 'NORMAL (8/8)' : 'OBSERVADO',
        fecha: new Date().toISOString()
      };

      localStorage.setItem(`sensometrika_visual_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
      localStorage.setItem(`sensometrika_last_visual_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
      localStorage.setItem('sensometrika_visual', JSON.stringify(registroData));
      marcarCompletadoDemo();

      let modulosRendidos = {};
      try {
        modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
      } catch (_e) {}
      modulosRendidos.visual = true;
      localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

      mostrarModal(
        'SIMULACIÓN OFICIAL B2B REGISTRADA',
        `Aciertos: <b>${aciertosReales} / 8</b><br>Agudeza Visual: <b>${agudezaTexto}</b><br>Latencia Media: <b>${promLat} ms</b><br><br><b>Resultado guardado con éxito.</b>`,
        () => {
          window.volverPortal();
        }
      );
    }
  };

  window.volverPortal = function () {
    if (timerInterval) clearInterval(timerInterval);
    if (toastTimeout) clearTimeout(toastTimeout);
    window.location.href = resolverDestinoScreeningVisual();
  };

  window.volverMenu = function () {
    window.volverPortal();
  };

  document.addEventListener('DOMContentLoaded', () => {
    asegurarLogoScreeningVisual();

    if (esFlujoDemo) {
      const btnNav = document.getElementById('btnVolverScreening');
      const sub = document.getElementById('subtituloScreeningVisual');
      if (btnNav) btnNav.textContent = '← Menú Demo';
      if (sub) sub.textContent = 'MÓDULO SCREENING VISUAL • DEMO B2B';
    }

    evaluarRangoDistancia();
    actualizarEstadoUI();
    iniciarMediaPipeFaceMesh();
    configurarTecladoFisico();
  });
})();