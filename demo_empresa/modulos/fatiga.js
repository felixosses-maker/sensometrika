(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || 'b2b';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'fatiga';

  let datosUsuario = {};
  try {
    datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
  } catch (_e) {}

  const rawNombre = urlParams.get('nombre') || datosUsuario.nombre || localStorage.getItem('sensometrika_nombre') || '';
  const rawCargo = urlParams.get('cargo') || datosUsuario.cargo || localStorage.getItem('sensometrika_cargo') || '';
  const rawEmpresa = urlParams.get('empresa') || datosUsuario.empresa || localStorage.getItem('sensometrika_b2b_empresa') || '';
  const planActivo = (urlParams.get('plan') || localStorage.getItem('sensometrika_b2b_plan') || 'BASICO').toUpperCase();
  const rutEvaluado = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || '12345678-K';
  const cleanRut = rutEvaluado.replace(/[^0-9Kk]/g, '').toUpperCase() || '12345678K';
  const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_B2B_${cleanRut}_${Date.now()}`;

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;
  let modoActual = 'DEMO';

  let fase = 0;
  let tInicio = 0;
  let timerEstimulo = null;
  let timerContador = null;
  let activo = false;
  let esperando = false;
  let tiemposOficialesBrutos = [];
  let tiemposOficialesNetos = [];
  let lapsosCount = 0;

  function asegurarLogoFatiga() {
    const img = document.getElementById('logoFatiga');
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

  function resolverDestinoFatiga() {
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

  function mostrarModalInterno(titulo, mensaje, callback) {
    const modalContainer = document.getElementById('modalContainer');
    if (!modalContainer) return;

    modalContainer.innerHTML = `
      <div style="position: fixed; inset: 0; background: rgba(3, 7, 18, 0.85); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 16px;">
        <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 16px; width: 100%; max-width: 360px; padding: 22px; text-align: center; box-shadow: 0 20px 30px rgba(0,0,0,0.7); color: #f8fafc;">
          <h3 style="font-size: 1.15rem; font-weight: 800; color: #38bdf8; margin-bottom: 6px;">${titulo}</h3>
          <p style="font-size: 0.82rem; color: #94a3b8; line-height: 1.4; margin-bottom: 18px;">${mensaje}</p>
          <button type="button" id="btnCerrarModalInterno" style="width: 100%; background: #0284c7; color: #fff; border: none; border-radius: 10px; padding: 10px; font-weight: 700; cursor: pointer; font-size: 0.85rem; text-transform: uppercase;">Continuar</button>
        </div>
      </div>
    `;
    const btnCerrar = document.getElementById('btnCerrarModalInterno');
    if (btnCerrar) {
      btnCerrar.onclick = () => {
        modalContainer.innerHTML = '';
        if (callback) callback();
      };
    }
  }

  function verificarModuloEjecutadoEnSesion() {
    if (urlParams.has('reeval')) return false;
    const dataStr = localStorage.getItem(`sensometrika_fatiga_${cleanRut}_${sessionId}`);
    return dataStr !== null;
  }

  function actualizarEstadoUI() {
    const ejecutado = verificarModuloEjecutadoEnSesion();
    const tituloFase = document.getElementById('titulo-fase');
    const badgeModo = document.getElementById('badge-modo');
    const panelEstado = document.getElementById('panel-estado');
    const btn = document.getElementById('btn-accion');

    if (ejecutado) {
      modoActual = 'BLOQUEADO';
      if (tituloFase) tituloFase.innerText = '✓ EVALUACIÓN REGISTRADA (1/1)';
      if (badgeModo) {
        badgeModo.innerText = '✓ REGISTRADO EN INFORME B2B';
        badgeModo.style.borderColor = '#10b981';
        badgeModo.style.color = '#10b981';
        badgeModo.style.background = 'rgba(16, 185, 129, 0.1)';
      }
      if (panelEstado) {
        panelEstado.innerText = 'Evaluación corporativa B2B registrada exitosamente. Retorna al menú de evaluaciones.';
      }
      if (btn) {
        btn.innerText = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VOLVER AL MENÚ DE EVALUACIONES →';
        btn.style.backgroundColor = '#10b981';
        btn.onclick = window.volverMenu;
      }
    } else {
      const demoRealizada = localStorage.getItem(`fatiga_demo_completada_${cleanRut}_${sessionId}`) === 'true';
      if (demoRealizada) {
        fase = 1;
        modoActual = 'OFICIAL';
        if (tituloFase) tituloFase.innerText = 'Test de Fatiga y Vigilancia (Ensayo Oficial 1 de 3)';
        if (btn) {
          btn.innerText = '▶ INICIAR SIMULACIÓN OFICIAL B2B (3 ENSAYOS)';
          btn.style.backgroundColor = '#10b981';
        }
      } else {
        fase = 0;
        modoActual = 'DEMO';
        if (tituloFase) tituloFase.innerText = 'Test de Fatiga y Vigilancia (Demo de Práctica)';
        if (btn) {
          btn.innerText = '▶ INICIAR DEMO DE FATIGA';
          btn.style.backgroundColor = 'var(--azul-btn)';
        }
      }
    }
  }

  function iniciarEstimulo() {
    if (estaBloqueadoPorDistancia) return;

    const display = document.getElementById('displayPvt');
    if (display) {
      display.innerText = 'ESPERE...';
      display.style.color = '#64748b';
    }
    activo = false;
    esperando = true;

    const tiempoEspera = Math.floor(Math.random() * 2000) + 1500;
    timerEstimulo = setTimeout(() => {
      if (estaBloqueadoPorDistancia) return;

      esperando = false;
      if (display) {
        display.innerText = '0 ms';
        display.style.color = '#10b981';
      }
      tInicio = performance.now();
      activo = true;

      if (timerContador) clearInterval(timerContador);
      timerContador = setInterval(() => {
        if (!estaBloqueadoPorDistancia && display) {
          const actual = Math.round(performance.now() - tInicio);
          display.innerText = `${actual} ms`;
        }
      }, 30);
    }, tiempoEspera);
  }

  function finalizarPruebaFatiga(promedioFinalNeto, latenciaHardware) {
    const aprobado = promedioFinalNeto <= 450 && lapsosCount <= 1;
    const efectividadCalc = Math.max(10, Math.round(100 - (promedioFinalNeto / 6)));

    const registroData = {
      tiempoReaccion: promedioFinalNeto,
      promedioTiempo: promedioFinalNeto,
      score: efectividadCalc,
      efectividad: efectividadCalc,
      precision: efectividadCalc,
      tiempos: tiemposOficialesNetos,
      tiemposBrutos: tiemposOficialesBrutos,
      latenciaCompensadaMs: latenciaHardware,
      lapsos: lapsosCount,
      aprobado,
      dictamen: aprobado ? 'APROBADO' : 'OBSERVADO',
      distanciaAvgCm: distanciaMedidaCm,
      fecha: new Date().toISOString()
    };

    localStorage.setItem(`sensometrika_fatiga_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
    localStorage.setItem(`sensometrika_last_fatiga_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
    localStorage.setItem('sensometrika_fatiga', JSON.stringify(registroData));
    marcarCompletadoDemo();

    let modulosRendidos = {};
    try {
      modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
    } catch (_e) {}
    modulosRendidos.fatiga = true;
    localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

    mostrarModalInterno(
      'Evaluación de Fatiga Finalizada',
      `Promedio Neto de Vigilancia: <strong>${promedioFinalNeto} ms</strong>.<br>` +
      `Lapsos de micro-sueño (>500ms): <strong>${lapsosCount}</strong><br><br>` +
      `Estado: <strong>${aprobado ? '✓ APROBADO' : '⚠ OBSERVADO'}</strong>`,
      () => {
        window.volverMenu();
      }
    );
  }

  window.abrirModalGuia = function () {
    const modal = document.getElementById('modalGuia');
    if (modal) modal.style.display = 'flex';
  };

  window.cerrarModalGuia = function () {
    const modal = document.getElementById('modalGuia');
    if (modal) modal.style.display = 'none';
  };

  window.volverMenu = function () {
    window.location.href = resolverDestinoFatiga();
  };

  window.manejarAccionBtn = function () {
    if (estaBloqueadoPorDistancia) return;

    if (verificarModuloEjecutadoEnSesion()) {
      window.volverMenu();
      return;
    }

    const btn = document.getElementById('btn-accion');
    if (btn) btn.style.display = 'none';
    iniciarEstimulo();
  };

  window.registrarReaccion = function () {
    if (estaBloqueadoPorDistancia) return;

    if (esperando && !activo) {
      clearTimeout(timerEstimulo);
      esperando = false;
      const display = document.getElementById('displayPvt');
      if (display) {
        display.innerText = '¡ANTICIPACIÓN!';
        display.style.color = '#ef4444';
      }

      setTimeout(() => {
        const btn = document.getElementById('btn-accion');
        if (btn) btn.style.display = 'block';
      }, 1000);
      return;
    }

    if (!activo) return;
    activo = false;
    clearTimeout(timerEstimulo);
    if (timerContador) clearInterval(timerContador);

    const tBruto = Math.round(performance.now() - tInicio);
    const latenciaHardware = parseInt(localStorage.getItem('sensometrika_latencia_ms') || '0', 10);
    const tNeto = Math.max(100, tBruto - (Number.isNaN(latenciaHardware) ? 0 : latenciaHardware));

    if (tNeto > 500) {
      lapsosCount++;
    }

    const display = document.getElementById('displayPvt');
    if (display) {
      display.innerText = `${tNeto} ms`;
      display.style.color = '#38bdf8';
    }

    if (fase === 0) {
      localStorage.setItem(`fatiga_demo_completada_${cleanRut}_${sessionId}`, 'true');

      mostrarModalInterno(
        'Demo de Fatiga Completada',
        `Tiempo neto de práctica: <strong>${tNeto} ms</strong>.<br><br>A continuación, darán inicio las 3 Evaluaciones Oficiales de Vigilancia.`,
        () => {
          fase = 1;
          modoActual = 'OFICIAL';
          const tituloFase = document.getElementById('titulo-fase');
          const btn = document.getElementById('btn-accion');
          if (tituloFase) tituloFase.innerText = 'Test de Fatiga y Vigilancia (Ensayo Oficial 1 de 3)';
          if (btn) {
            btn.innerText = '▶ Iniciar Ensayo Oficial 1 de 3';
            btn.style.backgroundColor = '#10b981';
            btn.style.display = 'block';
          }
        }
      );
    } else {
      tiemposOficialesBrutos.push(tBruto);
      tiemposOficialesNetos.push(tNeto);

      const sumaNetos = tiemposOficialesNetos.reduce((a, b) => a + b, 0);
      const promedioNeto = Math.round(sumaNetos / tiemposOficialesNetos.length);
      const txtResultado = document.getElementById('txt-resultado-actual');
      if (txtResultado) txtResultado.innerText = `${promedioNeto} ms`;

      if (fase < 3) {
        fase++;
        const tituloFase = document.getElementById('titulo-fase');
        const btn = document.getElementById('btn-accion');
        if (tituloFase) tituloFase.innerText = `Test de Fatiga y Vigilancia (Ensayo Oficial ${fase} de 3)`;
        if (btn) {
          btn.innerText = `▶ Iniciar Ensayo Oficial ${fase} de 3`;
          btn.style.display = 'block';
        }
      } else {
        finalizarPruebaFatiga(promedioNeto, latenciaHardware);
      }
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    asegurarLogoFatiga();

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverMenu');
      if (btnTop) btnTop.textContent = '← Menú Demo';
    }

    evaluarRangoDistancia();
    iniciarMediaPipeFaceMesh();
    actualizarEstadoUI();
  });
})();