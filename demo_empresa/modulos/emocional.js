(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || '';
  const isB2C = localStorage.getItem('sensometrika_b2c_mode') === 'true' || modeParam === 'b2c';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'emocional';

  let distanciaMedidaCm = 55;
  let estaBloqueado = false;

  let ensayoActual = 0;
  const totalEnsayos = 10;
  let aciertos = 0;
  let impulsosFalsos = 0;
  let tipoEstimuloActual = '';
  let estadoActivo = false;
  let timeoutEstimulo = null;
  let timeoutVentana = null;
  let timeoutSiguiente = null;

  function asegurarLogoEmocional() {
    const img = document.getElementById('logoEmocional');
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

  function obtenerDatosSesion() {
    const rut = urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || 'S/RUT';
    const cleanRut = rut.replace(/[^0-9Kk]/g, '').toUpperCase() || 'SRUT';
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${Date.now()}`;
    return { rut, cleanRut, sessionId };
  }

  function marcarCompletadoDemo(cleanRut, sessionId) {
    if (!esFlujoDemo) return;
    localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
  }

  function resolverDestinoGoNoGo() {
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

    return isB2C ? `menu_B2C.html?${paramsSalida.toString()}` : `menu_B2B.html?${paramsSalida.toString()}`;
  }

  function limpiarTimers() {
    if (timeoutEstimulo) clearTimeout(timeoutEstimulo);
    if (timeoutVentana) clearTimeout(timeoutVentana);
    if (timeoutSiguiente) clearTimeout(timeoutSiguiente);
  }

  function actualizarDistanciaUI() {
    const overlay = document.getElementById('boxBlockDistancia');
    const mDist = document.getElementById('m-distancia');
    const lblDistVal = document.getElementById('lblDistVal');

    if (mDist) mDist.textContent = `${distanciaMedidaCm} cm`;

    if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
      estaBloqueado = false;
      if (mDist) mDist.style.color = '#10b981';
      if (overlay) overlay.style.display = 'none';
    } else {
      estaBloqueado = true;
      if (mDist) mDist.style.color = '#ef4444';
      if (lblDistVal) lblDistVal.textContent = `${distanciaMedidaCm} cm`;
      if (overlay) overlay.style.display = 'flex';
    }
  }

  function iniciarMediaPipe() {
    const videoEl = document.getElementById('webcamVideo');
    if (!videoEl || typeof FaceMesh === 'undefined' || typeof Camera === 'undefined') {
      distanciaMedidaCm = 55;
      actualizarDistanciaUI();
      return;
    }

    try {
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
        const distNorm = Math.sqrt(dx * dx + dy * dy);
        if (!distNorm) return;
        distanciaMedidaCm = Math.round(Math.round(9.5 / distNorm) * 0.5 + distanciaMedidaCm * 0.5);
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
    } catch (_e) {
      distanciaMedidaCm = 55;
      actualizarDistanciaUI();
    }
  }

  function finalizarTest() {
    limpiarTimers();
    estadoActivo = false;

    const caja = document.getElementById('cajaAccion');
    const txt = document.getElementById('txtIndicador');
    if (caja) caja.style.backgroundColor = '#0c182e';
    if (txt) {
      txt.textContent = 'TEST COMPLETADO';
      txt.style.color = '#00bfff';
    }

    const aprobado = impulsosFalsos <= 2;
    const { cleanRut, sessionId } = obtenerDatosSesion();

    localStorage.setItem(`sensometrika_emocional_${cleanRut}_${sessionId}`, 'true');
    localStorage.setItem(`sensometrika_last_emocional_${cleanRut}_${sessionId}`, JSON.stringify({
      aprobado,
      score: `${aciertos} Aciertos / ${impulsosFalsos} Errores de Impulso`,
      aciertos,
      impulsosFalsos,
      distanciaAvgCm: distanciaMedidaCm
    }));
    marcarCompletadoDemo(cleanRut, sessionId);

    setTimeout(() => {
      window.location.href = resolverDestinoGoNoGo();
    }, 1500);
  }

  function siguienteCiclo() {
    if (ensayoActual >= totalEnsayos) {
      finalizarTest();
      return;
    }

    ensayoActual++;
    const lblEnsayo = document.getElementById('lblEnsayo');
    if (lblEnsayo) lblEnsayo.textContent = `${ensayoActual}/${totalEnsayos}`;

    estadoActivo = false;
    const caja = document.getElementById('cajaAccion');
    const txt = document.getElementById('txtIndicador');
    if (caja) caja.style.backgroundColor = '#050a14';
    if (txt) {
      txt.textContent = 'Preparando...';
      txt.style.color = '#00bfff';
    }

    const delayAparicion = Math.random() * 1000 + 1000;

    timeoutEstimulo = setTimeout(() => {
      if (estaBloqueado) {
        siguienteCiclo();
        return;
      }

      tipoEstimuloActual = Math.random() < 0.7 ? 'GO' : 'NOGO';
      estadoActivo = true;

      if (tipoEstimuloActual === 'GO') {
        if (caja) caja.style.backgroundColor = '#065f46';
        if (txt) {
          txt.textContent = '¡TOCA AHORA!';
          txt.style.color = '#34d399';
        }
      } else {
        if (caja) caja.style.backgroundColor = '#7f1d1d';
        if (txt) {
          txt.textContent = '¡ALTO / NO TOCAR!';
          txt.style.color = '#fca5a5';
        }
      }

      timeoutVentana = setTimeout(() => {
        if (estadoActivo) {
          if (tipoEstimuloActual === 'GO') {
            impulsosFalsos++;
            const lblImpulsos = document.getElementById('lblImpulsos');
            if (lblImpulsos) lblImpulsos.textContent = impulsosFalsos;
          } else {
            aciertos++;
            const lblAciertos = document.getElementById('lblAciertos');
            if (lblAciertos) lblAciertos.textContent = aciertos;
          }
          estadoActivo = false;
          if (caja) caja.style.backgroundColor = '#050a14';
          if (txt) txt.textContent = '...';
          timeoutSiguiente = setTimeout(siguienteCiclo, 600);
        }
      }, 900);
    }, delayAparicion);
  }

  window.iniciarTestGoNoGo = function () {
    if (estaBloqueado) return;
    limpiarTimers();

    const btnIniciar = document.getElementById('btnIniciar');
    if (btnIniciar) btnIniciar.style.display = 'none';

    ensayoActual = 0;
    aciertos = 0;
    impulsosFalsos = 0;

    const lblAciertos = document.getElementById('lblAciertos');
    const lblImpulsos = document.getElementById('lblImpulsos');
    if (lblAciertos) lblAciertos.textContent = '0';
    if (lblImpulsos) lblImpulsos.textContent = '0';

    siguienteCiclo();
  };

  window.registrarToqueOperativo = function () {
    if (!estadoActivo || estaBloqueado) return;
    estadoActivo = false;
    clearTimeout(timeoutEstimulo);
    clearTimeout(timeoutVentana);

    const caja = document.getElementById('cajaAccion');
    const txt = document.getElementById('txtIndicador');

    if (tipoEstimuloActual === 'GO') {
      aciertos++;
      const lblAciertos = document.getElementById('lblAciertos');
      if (lblAciertos) lblAciertos.textContent = aciertos;
      if (caja) caja.style.backgroundColor = '#047857';
      if (txt) txt.textContent = '✓ BIEN';
    } else {
      impulsosFalsos++;
      const lblImpulsos = document.getElementById('lblImpulsos');
      if (lblImpulsos) lblImpulsos.textContent = impulsosFalsos;
      if (caja) caja.style.backgroundColor = '#991b1b';
      if (txt) txt.textContent = '✕ ERROR DE IMPULSO';
    }

    timeoutSiguiente = setTimeout(() => {
      if (caja) caja.style.backgroundColor = '#050a14';
      if (txt) txt.textContent = '...';
      timeoutSiguiente = setTimeout(siguienteCiclo, 600);
    }, 600);
  };

  window.volverMenu = function () {
    limpiarTimers();
    window.location.href = resolverDestinoGoNoGo();
  };

  window.mostrarAyuda = function () {
    alert('Instrucciones: Toque la pantalla únicamente cuando se muestre el color verde (GO). Evite tocar cuando se encienda el color rojo de parada (NO-GO).');
  };

  document.addEventListener('DOMContentLoaded', () => {
    asegurarLogoEmocional();

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverTop');
      const pill = document.getElementById('pillModo');
      if (btnTop) btnTop.textContent = '← Menú Demo';
      if (pill) pill.textContent = '• Inhibición Motora Demo B2B PRO';
    }

    actualizarDistanciaUI();
    iniciarMediaPipe();
  });
})();