/* ==========================================================================
   SENSOMETRIKA - MÓDULO: TAMIZAJE AUDITIVO TONAL BINAURAL (auditivo.js)
   • Aislado dentro de demo_empresa/modulos/ mediante SMK_ENV
   ========================================================================== */
(function () {
  'use strict';

  const env = window.SMK_ENV || null;
  const urlParams = new URLSearchParams(window.location.search || '');
  const sessionId = env ? env.getSessionId() : (urlParams.get('session') || 'DEMO_B2B_SESION');

  const videoElement = document.getElementById('webcamVideo');
  const instructionText = document.getElementById('instructionText');
  const btnStartAuditivo = document.getElementById('btnStartAuditivo');
  const chkAudifonos = document.getElementById('chkAudifonos');
  const badgeText = document.getElementById('badgeText');

  const btnOidoIzq = document.getElementById('btnOidoIzq');
  const btnOidoDer = document.getElementById('btnOidoDer');

  const metricaFrecuencia = document.getElementById('metricaFrecuencia');
  const metricaSenal = document.getElementById('metricaSenal');
  const metricaAciertos = document.getElementById('metricaAciertos');
  const metricaDistancia = document.getElementById('metricaDistancia');

  const modal = document.getElementById('modalSistema');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalBtnClose = document.getElementById('modalBtnClose');

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;

  let audioCtx = null;
  let simulacionActiva = false;
  let pasoActual = 0;
  let aciertosIzq = 0;
  let aciertosDer = 0;
  let tonoEsperandoRespuesta = false;
  let canalActivo = null;
  let timerTono = null;

  const BATERIA_TONOS = [
    { canal: 'IZQ', freq: 500 },
    { canal: 'DER', freq: 1000 },
    { canal: 'IZQ', freq: 2000 },
    { canal: 'DER', freq: 4000 },
    { canal: 'DER', freq: 500 },
    { canal: 'IZQ', freq: 1000 },
    { canal: 'DER', freq: 2000 },
    { canal: 'IZQ', freq: 4000 }
  ];

  function saveDemoItem(k, val) {
    if (env) {
      env.setItem(k, val);
    } else {
      localStorage.setItem(`smk_demo_b2b_${k}`, JSON.stringify(val));
    }
  }

  function getDemoItem(k, fallback = null) {
    if (env) return env.getItem(k, fallback);
    const raw = localStorage.getItem(`smk_demo_b2b_${k}`);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_e) {
      return raw;
    }
  }

  function resolverDestinoAuditivo() {
    const returnUrlParam = urlParams.get('returnUrl');
    if (returnUrlParam) return decodeURIComponent(returnUrlParam);
    if (env) {
      return env.buildUrl('../demo_menu_empresa.html', { modulo: 'auditivo' });
    }
    return `../demo_menu_empresa.html?session=${encodeURIComponent(sessionId)}&modulo=auditivo`;
  }

  function ejecutarRetornoMenu() {
    window.location.href = resolverDestinoAuditivo();
  }

  function validarGatekeeperAudifonos() {
    if (!chkAudifonos || !btnStartAuditivo || !badgeText) return;
    if (chkAudifonos.checked && !estaBloqueadoPorDistancia) {
      btnStartAuditivo.disabled = false;
      badgeText.textContent = 'Listo para iniciar evaluación';
    } else {
      btnStartAuditivo.disabled = true;
      badgeText.textContent = 'Verificación de Audífonos Requerida';
    }
  }

  function evaluarRangoDistancia() {
    const overlayBlock = document.getElementById('boxBlockDistancia');
    const lblDetalle = document.getElementById('lblDistDetalleVal');

    if (metricaDistancia) metricaDistancia.textContent = `${distanciaMedidaCm} cm`;

    if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
      estaBloqueadoPorDistancia = false;
      if (metricaDistancia) metricaDistancia.style.color = 'var(--accent-green)';
      if (overlayBlock) overlayBlock.style.display = 'none';
      validarGatekeeperAudifonos();
    } else {
      estaBloqueadoPorDistancia = true;
      if (btnStartAuditivo) btnStartAuditivo.disabled = true;
      if (metricaDistancia) metricaDistancia.style.color = 'var(--accent-red)';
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
    const eyeDistanceNormalized = Math.sqrt(dx * dx + dy * dy) || 0.15;
    const distCalculada = Math.round(9.5 / eyeDistanceNormalized);
    distanciaMedidaCm = Math.round(distanciaMedidaCm * 0.5 + distCalculada * 0.5);
    evaluarRangoDistancia();
  }

  function iniciarMediaPipeFaceMesh() {
    if (!videoElement || typeof FaceMesh === 'undefined' || typeof Camera === 'undefined') {
      evaluarRangoDistancia();
      return;
    }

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
  }

  function iniciarTamizajeAuditivo() {
    if (!chkAudifonos || !chkAudifonos.checked || estaBloqueadoPorDistancia) return;

    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor) audioCtx = new AudioContextCtor();
    }

    simulacionActiva = true;
    pasoActual = 0;
    aciertosIzq = 0;
    aciertosDer = 0;

    if (btnStartAuditivo) btnStartAuditivo.style.display = 'none';
    if (btnOidoIzq) btnOidoIzq.disabled = false;
    if (btnOidoDer) btnOidoDer.disabled = false;

    programarSiguienteTono();
  }

  function programarSiguienteTono() {
    if (pasoActual >= BATERIA_TONOS.length) {
      finalizarPruebaAuditiva();
      return;
    }

    const item = BATERIA_TONOS[pasoActual];
    if (metricaSenal) metricaSenal.textContent = `${pasoActual + 1} / ${BATERIA_TONOS.length}`;
    if (metricaFrecuencia) metricaFrecuencia.textContent = `${item.freq} Hz`;
    if (badgeText) badgeText.textContent = `Auditivo: Tono ${pasoActual + 1} de ${BATERIA_TONOS.length}`;
    if (instructionText) instructionText.innerHTML = 'Escuchando... Seleccione el oído al percibir el tono.';

    tonoEsperandoRespuesta = false;

    const esperaMs = 1500 + Math.random() * 2000;
    timerTono = setTimeout(() => {
      if (!simulacionActiva) return;

      emitirTonoStereo(item.freq, item.canal === 'IZQ' ? -1 : 1);
      canalActivo = item.canal;
      tonoEsperandoRespuesta = true;

      timerTono = setTimeout(() => {
        if (tonoEsperandoRespuesta) {
          tonoEsperandoRespuesta = false;
          pasoActual++;
          programarSiguienteTono();
        }
      }, 2500);
    }, esperaMs);
  }

  function emitirTonoStereo(frecuencia, panValue) {
    if (!audioCtx) return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(frecuencia, audioCtx.currentTime);

    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.45);

    if (audioCtx.createStereoPanner) {
      const panner = audioCtx.createStereoPanner();
      panner.pan.value = panValue;
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(audioCtx.destination);
    } else {
      osc.connect(gain);
      gain.connect(audioCtx.destination);
    }

    osc.start();
    osc.stop(audioCtx.currentTime + 0.45);
  }

  function registrarRespuestaBinaural(canalPulsado) {
    if (!simulacionActiva || !tonoEsperandoRespuesta) return;

    clearTimeout(timerTono);
    tonoEsperandoRespuesta = false;

    if (canalPulsado === canalActivo) {
      if (canalActivo === 'IZQ') aciertosIzq++;
      if (canalActivo === 'DER') aciertosDer++;
    }

    if (metricaAciertos) metricaAciertos.textContent = aciertosIzq + aciertosDer;
    pasoActual++;
    programarSiguienteTono();
  }

  function mostrarModal(titulo, cuerpo, callback) {
    if (!modal || !modalTitle || !modalBody || !modalBtnClose) {
      if (typeof callback === 'function') callback();
      return;
    }

    modalTitle.textContent = titulo;
    modalBody.innerHTML = cuerpo;
    modal.style.display = 'flex';
    modalBtnClose.onclick = () => {
      modal.style.display = 'none';
      if (typeof callback === 'function') callback();
    };
  }

  function finalizarPruebaAuditiva() {
    simulacionActiva = false;
    if (btnOidoIzq) btnOidoIzq.disabled = true;
    if (btnOidoDer) btnOidoDer.disabled = true;

    const totalAciertos = aciertosIzq + aciertosDer;
    const pctAcierto = Math.round((totalAciertos / BATERIA_TONOS.length) * 100);
    const aprobado = pctAcierto >= 75 && aciertosIzq >= 3 && aciertosDer >= 3;

    const registroData = {
      modulo: 'auditivo',
      sessionId,
      timestamp: new Date().toISOString(),
      aciertos_izq: aciertosIzq,
      aciertos_der: aciertosDer,
      aciertos_totales: totalAciertos,
      efectividad_pct: pctAcierto,
      distanciaAvgCm: distanciaMedidaCm,
      go_no_go_flag: aprobado,
      fecha: new Date().toISOString()
    };

    saveDemoItem(`auditivo_${sessionId}`, registroData);
    saveDemoItem('ultimo_resultado_auditivo', registroData);

    const modulosRendidos = getDemoItem('modulos_rendidos', {});
    modulosRendidos.auditivo = true;
    saveDemoItem('modulos_rendidos', modulosRendidos);

    if (modalBtnClose) {
      modalBtnClose.textContent = 'Volver al Menú Demo';
    }

    mostrarModal(
      aprobado ? '✓ TAMIZAJE AUDITIVO APROBADO' : '⚠️ EVALUACIÓN AUDITIVA OBSERVADA',
      `Aciertos Oído Izquierdo: <b>${aciertosIzq} de 4</b><br>` +
      `Aciertos Oído Derecho: <b>${aciertosDer} de 4</b><br>` +
      `Efectividad Global: <b>${pctAcierto}%</b> (Exigencia ≥ 75%)<br>` +
      `Distancia Telemétrica: <b>${distanciaMedidaCm} cm</b><br><br>` +
      `<b>Dictamen:</b> ${aprobado ? '<b style="color:#10b981">Agudeza Auditiva Compatible con Operación</b>' : '<b style="color:#ef4444">Requiere Audiometría en Gabinete</b>'}`,
      () => { ejecutarRetornoMenu(); }
    );
  }

  window.ejecutarRetornoMenu = ejecutarRetornoMenu;
  window.validarGatekeeperAudifonos = validarGatekeeperAudifonos;
  window.iniciarTamizajeAuditivo = iniciarTamizajeAuditivo;
  window.registrarRespuestaBinaural = registrarRespuestaBinaural;

  const btnInfo = document.getElementById('btnInfo');
  if (btnInfo) {
    btnInfo.addEventListener('click', () => {
      mostrarModal(
        '¿CÓMO FUNCIONA EL TAMIZAJE AUDITIVO?',
        'Evalúa la capacidad de percepción y separación binaural en frecuencias ocupacionales (500Hz - 4000Hz):<br>1. Conecte sus <b>audífonos estéreo</b> obligatoriamente.<br>2. Presione <b>👂 Oído Izquierdo</b> u <b>Oído Derecho 👂</b> al escuchar el tono corto.<br>3. Mantenga la postura recomendada frente a la cámara.'
      );
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    iniciarMediaPipeFaceMesh();
  });
})();