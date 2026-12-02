/* ==========================================================================
   SENSOMETRIKA - MÓDULO 2: ATENCIÓN SOSTENIDA CPT (atencion.js)
   • Aislado dentro de demo_empresa/modulos/ mediante SMK_ENV
   ========================================================================== */
(function () {
  'use strict';

  const env = window.SMK_ENV || null;
  const urlParams = new URLSearchParams(window.location.search || '');
  const sessionId = env ? env.getSessionId() : (urlParams.get('session') || 'DEMO_B2B_SESION');

  let distanciaMedidaCm = 55;
  let estaBloqueado = false;

  let ensayo = 0;
  const totalEnsayos = 15;
  let aciertos = 0;
  let errores = 0;
  let letraActual = '';
  let activoParaPulsar = false;
  let timeoutCiclo = null;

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

  function resolverDestinoCPT() {
    const returnUrl = urlParams.get('returnUrl');
    if (returnUrl) return decodeURIComponent(returnUrl);
    if (env) {
      return env.buildUrl('../demo_menu_empresa.html', { modulo: 'atencion' });
    }
    return `../demo_menu_empresa.html?session=${encodeURIComponent(sessionId)}&modulo=atencion`;
  }

  function actualizarDistanciaUI() {
    const overlay = document.getElementById('boxBlockDistancia');
    const mDist = document.getElementById('m-distancia');
    const lblDist = document.getElementById('lblDistVal');

    if (mDist) mDist.textContent = `${distanciaMedidaCm} cm`;

    if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
      estaBloqueado = false;
      if (mDist) mDist.style.color = 'var(--accent-green)';
      if (overlay) overlay.style.display = 'none';
    } else {
      estaBloqueado = true;
      if (mDist) mDist.style.color = 'var(--accent-red)';
      if (lblDist) lblDist.textContent = `${distanciaMedidaCm} cm`;
      if (overlay) overlay.style.display = 'flex';
    }
  }

  function iniciarMediaPipe() {
    const videoEl = document.getElementById('webcamVideo');
    if (!videoEl || typeof FaceMesh === 'undefined' || typeof Camera === 'undefined') {
      actualizarDistanciaUI();
      return;
    }

    const fm = new FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
    });

    fm.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    fm.onResults((results) => {
      if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) return;
      const l = results.multiFaceLandmarks[0];
      const dx = l[33].x - l[263].x;
      const dy = l[33].y - l[263].y;
      const distNorm = Math.sqrt(dx * dx + dy * dy) || 0.15;
      const distCalc = Math.round(9.5 / distNorm);
      distanciaMedidaCm = Math.round(distCalc * 0.5 + distanciaMedidaCm * 0.5);
      actualizarDistanciaUI();
    });

    const cam = new Camera(videoEl, {
      onFrame: async () => {
        await fm.send({ image: videoEl });
      },
      width: 320,
      height: 240
    });

    cam.start().catch(() => {
      distanciaMedidaCm = 55;
      actualizarDistanciaUI();
    });
  }

  function iniciarCPT() {
    if (estaBloqueado) return;
    const btn = document.getElementById('btnIniciar');
    if (btn) btn.style.display = 'none';
    ensayo = 0;
    aciertos = 0;
    errores = 0;
    siguienteEstimulo();
  }

  function siguienteEstimulo() {
    if (ensayo >= totalEnsayos) {
      finalizarCPT();
      return;
    }

    ensayo++;
    const lblEnsayo = document.getElementById('lblEnsayo');
    if (lblEnsayo) lblEnsayo.textContent = `${ensayo}/${totalEnsayos}`;

    const setLetras = ['A', 'C', 'X', 'E', 'M', 'X', 'P', 'S', 'X', 'F', 'H', 'X', 'T', 'N', 'X'];
    letraActual = setLetras[ensayo - 1];

    const txt = document.getElementById('txtEstimulo');
    if (txt) {
      txt.textContent = letraActual;
      txt.style.color = letraActual === 'X' ? '#34d399' : 'var(--accent-cyan)';
    }

    activoParaPulsar = true;

    timeoutCiclo = setTimeout(() => {
      if (activoParaPulsar && letraActual === 'X') {
        errores++;
        const lblErrores = document.getElementById('lblErrores');
        if (lblErrores) lblErrores.textContent = errores;
      }
      activoParaPulsar = false;
      if (txt) txt.textContent = '-';
      setTimeout(siguienteEstimulo, 600);
    }, 1000);
  }

  function registrarImpacto() {
    if (!activoParaPulsar) return;
    activoParaPulsar = false;
    clearTimeout(timeoutCiclo);

    if (letraActual === 'X') {
      aciertos++;
      const lblAciertos = document.getElementById('lblAciertos');
      if (lblAciertos) lblAciertos.textContent = aciertos;
    } else {
      errores++;
      const lblErrores = document.getElementById('lblErrores');
      if (lblErrores) lblErrores.textContent = errores;
    }

    const txt = document.getElementById('txtEstimulo');
    if (txt) txt.textContent = '✓';
    setTimeout(siguienteEstimulo, 600);
  }

  function finalizarCPT() {
    const txt = document.getElementById('txtEstimulo');
    if (txt) txt.textContent = 'FIN';

    const aprobado = errores <= 3;
    const registro = {
      modulo: 'atencion',
      sessionId,
      aprobado,
      aciertos,
      errores,
      totalEnsayos,
      distanciaAvgCm: distanciaMedidaCm,
      score: `${aciertos} Aciertos / ${errores} Errores`,
      fecha: new Date().toISOString()
    };

    saveDemoItem(`atencion_${sessionId}`, registro);
    saveDemoItem('ultimo_resultado_atencion', registro);

    const modulosRendidos = getDemoItem('modulos_rendidos', {});
    modulosRendidos.atencion = true;
    saveDemoItem('modulos_rendidos', modulosRendidos);

    setTimeout(() => {
      window.location.href = resolverDestinoCPT();
    }, 1500);
  }

  function volverMenu() {
    window.location.href = resolverDestinoCPT();
  }

  function mostrarAyuda() {
    alert('Instrucciones: Toque la pantalla únicamente cuando la letra sea X. Evite pulsar ante cualquier otra letra.');
  }

  window.iniciarCPT = iniciarCPT;
  window.registrarImpacto = registrarImpacto;
  window.volverMenu = volverMenu;
  window.mostrarAyuda = mostrarAyuda;

  document.addEventListener('DOMContentLoaded', iniciarMediaPipe);
})();