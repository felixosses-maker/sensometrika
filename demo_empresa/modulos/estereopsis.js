(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const modeParam = urlParams.get('mode') || 'b2b';
  const esFlujoDemo =
    urlParams.get('flujo') === 'demo' ||
    modeParam === 'demo' ||
    localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
  const claveModulo = urlParams.get('modulo') || 'estereopsis';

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

  const btnIniciar = document.getElementById('btnIniciarEstereo');
  const statusText = document.getElementById('statusText');
  const badgeFase = document.getElementById('badgeFase');
  const lblRonda = document.getElementById('lblRonda');
  const lblAciertos = document.getElementById('lblAciertos');
  const lblLatencia = document.getElementById('lblLatencia');
  const matrizGrid = document.getElementById('matrizGrid');
  const barraFill = document.getElementById('barraFill');

  let distanciaMedidaCm = 55;
  let estaBloqueadoPorDistancia = false;
  let modoActual = 'OFICIAL';

  let rondaActual = 0;
  const totalRondas = 5;
  let aciertos = 0;
  let indiceCorrecto = 0;
  let juegoActivo = false;

  let tiempoInicioRonda = 0;
  let latenciasTiempos = [];
  const tiempoLimiteRonda = 7000;
  let timerRonda = null;
  let timerBarra = null;

  function asegurarLogoEstereopsis() {
    const img = document.getElementById('logoEstereopsis');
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

  function resolverDestinoEstereo() {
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

  function verificarModuloEjecutadoEnSesion() {
    if (urlParams.has('reeval')) return false;
    const dataStr = localStorage.getItem(`sensometrika_estereopsis_${cleanRut}_${sessionId}`);
    return dataStr !== null;
  }

  function actualizarEstadoUI() {
    const ejecutado = verificarModuloEjecutadoEnSesion();

    if (ejecutado) {
      modoActual = 'BLOQUEADO';
      if (badgeFase) {
        badgeFase.innerText = '✓ EVALUACIÓN REGISTRADA (1/1)';
        badgeFase.style.color = '#10b981';
        badgeFase.style.borderColor = '#10b981';
        badgeFase.style.background = 'rgba(16, 185, 129, 0.1)';
      }
      if (btnIniciar) {
        btnIniciar.innerText = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VOLVER AL MENÚ DE EVALUACIONES →';
        btnIniciar.style.backgroundColor = '#10b981';
        btnIniciar.onclick = window.volverAlMenu;
      }
      if (statusText) {
        statusText.innerText = 'Evaluación corporativa B2B registrada exitosamente. Retorna al menú de evaluaciones.';
      }
    } else {
      modoActual = 'OFICIAL';
      if (badgeFase) {
        badgeFase.innerText = esFlujoDemo ? '🎯 Simulación Demo Estereopsis B2B (1/1)' : '🎯 Simulación Oficial Estereopsis B2B (1/1)';
        badgeFase.style.color = '#38bdf8';
        badgeFase.style.borderColor = '#38bdf8';
      }
      if (btnIniciar) {
        btnIniciar.innerText = '▶ INICIAR SIMULACIÓN OFICIAL B2B (5 RONDAS)';
        btnIniciar.style.backgroundColor = 'var(--azul-btn)';
        btnIniciar.onclick = window.iniciarPruebaEstereo;
      }
    }
  }

  function construirMatrizVisual() {
    if (!matrizGrid) return;
    matrizGrid.innerHTML = `
      <div id="boxBlockDistancia" class="distance-block-overlay">
        <span class="distance-block-title">⚠️ DISTANCIA / POSTURA FUERA DE RANGO</span>
        <span id="txtDistanciaDetalle" class="distance-block-desc">
          Ajuste su posición frente a la pantalla.<br>
          Distancia telemétrica actual: <b id="lblDistDetalleVal" style="color:var(--accent-red);">-- cm</b><br>
          (Rango normativo: 45 a 65 cm).
        </span>
      </div>
    `;
    for (let i = 0; i < 16; i++) {
      const nodo = document.createElement('div');
      nodo.className = 'nodo-estereo';
      nodo.dataset.index = i;
      nodo.innerHTML = `<span style="font-size: 0.7rem; color: #475569; font-weight:700;">${i + 1}</span>`;
      nodo.addEventListener('click', () => seleccionarNodo(i));
      matrizGrid.appendChild(nodo);
    }
    evaluarRangoDistancia();
  }

  function mostrarModalResultadoEstereopsis(precisionFinal, latenciaFinal, categoriaLatencia, aprobado) {
    const modalExistente = document.getElementById('modalResultadoEstereopsis');
    if (modalExistente) modalExistente.remove();

    const modalHtml = `
      <div id="modalResultadoEstereopsis" style="position: fixed; inset: 0; background: rgba(5, 8, 18, 0.9); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 16px;">
        <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 18px; width: 100%; max-width: 380px; padding: 24px 20px; text-align: center; box-shadow: 0 20px 30px rgba(0,0,0,0.7); color: #f8fafc;">
          <h3 style="color: #ffffff; margin: 0 0 4px 0; font-size: 1.25rem; font-weight: 800;">Simulación Registrada</h3>
          <p style="color: #38bdf8; margin: 0 0 16px 0; font-size: 0.85rem; font-weight: 600;">Estereopsis Industrial 3D + Rangos de Latencia</p>

          <div style="margin-bottom: 18px;">
            <span style="display: inline-block; padding: 5px 14px; border-radius: 6px; font-size: 0.7rem; font-weight: 800; letter-spacing: 0.03em; background: ${aprobado ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)'}; border: 1px solid ${aprobado ? '#10b981' : '#ef4444'}; color: ${aprobado ? '#34d399' : '#f87171'};">
              ${aprobado ? 'APROBADO - APTO FAENA CRÍTICA' : 'OBSERVADO - FALLO POR LENTITUD ESPACIAL'}
            </span>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; background: #070b14; border: 1px solid #1e293b; border-radius: 12px; padding: 14px 10px; margin-bottom: 14px; text-align: left;">
            <div>
              <span style="display: block; font-size: 0.65rem; color: #94a3b8; font-weight: 600;">Precisión Lograda</span>
              <strong style="color: #ffffff; font-size: 1rem; font-weight: 800;">${precisionFinal}%</strong>
            </div>
            <div>
              <span style="display: block; font-size: 0.65rem; color: #94a3b8; font-weight: 600;">Latencia Promedio</span>
              <strong style="color: #38bdf8; font-size: 0.95rem; font-weight: 800;">${latenciaFinal} ms</strong>
            </div>
          </div>

          <div style="background: #070b14; border: 1px solid #1e293b; border-radius: 10px; padding: 8px 10px; margin-bottom: 20px; text-align: center;">
            <span style="display: block; font-size: 0.62rem; color: #94a3b8; text-transform: uppercase; font-weight: 700;">Evaluación de Desempeño</span>
            <span style="font-size: 0.78rem; font-weight: 800; color: #f8fafc;">${categoriaLatencia}</span>
          </div>

          <button type="button" onclick="volverAlMenu()" style="width: 100%; background: #0284c7; color: #ffffff; border: none; border-radius: 10px; padding: 12px; font-weight: 700; cursor: pointer; font-size: 0.9rem; text-transform: uppercase; box-shadow: 0 4px 14px rgba(2, 132, 199, 0.4);">
            ${esFlujoDemo ? '← Volver al Menú Demo' : '← Volver al Menú de Evaluaciones'}
          </button>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  }

  function finalizarPruebaEstereo() {
    juegoActivo = false;
    clearTimeout(timerRonda);
    clearInterval(timerBarra);

    const precisionFinal = Math.round((aciertos / totalRondas) * 100);
    const sumaLatencia = latenciasTiempos.reduce((a, b) => a + b, 0);
    const latenciaFinal = Math.round(sumaLatencia / (latenciasTiempos.length || 1));

    let categoriaLatencia = '';
    let aprobadoLatencia = false;

    if (latenciaFinal <= 2000) {
      categoriaLatencia = 'Óptimo (Alta Velocidad ≤ 2.0s)';
      aprobadoLatencia = true;
    } else if (latenciaFinal <= 3500) {
      categoriaLatencia = 'Normal (Aceptable 2.0s - 3.5s)';
      aprobadoLatencia = true;
    } else if (latenciaFinal <= 5000) {
      categoriaLatencia = 'Lento (Margen de Atención 3.5s - 5.0s)';
      aprobadoLatencia = true;
    } else {
      categoriaLatencia = 'Observado - Fallo por lentitud en procesamiento espacial';
      aprobadoLatencia = false;
    }

    const aprobado = precisionFinal >= 80 && aprobadoLatencia;

    const registroData = {
      precision: precisionFinal,
      score: precisionFinal,
      efectividad: precisionFinal,
      aciertos,
      total: totalRondas,
      latenciaPromedio: latenciaFinal,
      tiempoReaccion: latenciaFinal,
      categoriaLatencia,
      distanciaPromedioCm: distanciaMedidaCm,
      aprobado,
      dictamen: aprobado ? 'APROBADO' : 'OBSERVADO',
      fecha: new Date().toISOString()
    };

    localStorage.setItem(`sensometrika_estereopsis_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
    localStorage.setItem(`sensometrika_last_estereopsis_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
    localStorage.setItem('sensometrika_estereopsis', JSON.stringify(registroData));
    marcarCompletadoDemo();

    let modulosRendidos = {};
    try {
      modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
    } catch (_e) {}
    modulosRendidos.estereopsis = true;
    localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

    actualizarEstadoUI();
    mostrarModalResultadoEstereopsis(precisionFinal, latenciaFinal, categoriaLatencia, aprobado);
  }

  function siguienteRonda() {
    if (rondaActual >= totalRondas) {
      finalizarPruebaEstereo();
      return;
    }
    rondaActual++;
    if (lblRonda) lblRonda.innerText = `${rondaActual} / ${totalRondas}`;
    indiceCorrecto = Math.floor(Math.random() * 16);

    const nodos = matrizGrid ? Array.from(matrizGrid.children).filter((el) => el.classList.contains('nodo-estereo')) : [];
    for (let i = 0; i < nodos.length; i++) {
      nodos[i].className = 'nodo-estereo';
      nodos[i].innerHTML = `<span style="font-size: 0.7rem; color: #475569; font-weight:700;">${i + 1}</span>`;
      if (i === indiceCorrecto) {
        nodos[i].classList.add('flotante');
      }
    }
    if (statusText) statusText.innerText = `Ronda ${rondaActual}: Localice el nodo 3D antes que expire el tiempo.`;

    tiempoInicioRonda = Date.now();
    if (barraFill) {
      barraFill.style.width = '100%';
      barraFill.style.backgroundColor = 'var(--verde-destacado)';
    }

    const inicioAnim = Date.now();
    clearInterval(timerBarra);
    timerBarra = setInterval(() => {
      if (!estaBloqueadoPorDistancia && barraFill) {
        const transcurrido = Date.now() - inicioAnim;
        const porcentaje = Math.max(0, 100 - (transcurrido / tiempoLimiteRonda) * 100);
        barraFill.style.width = `${porcentaje}%`;
        if (porcentaje < 30) barraFill.style.backgroundColor = '#ef4444';
      }
    }, 50);

    clearTimeout(timerRonda);
    timerRonda = setTimeout(() => {
      if (juegoActivo) {
        latenciasTiempos.push(tiempoLimiteRonda);
        if (statusText) statusText.innerText = `⚠️ Ronda ${rondaActual}: Fallo por lentitud en procesamiento espacial.`;
        if ('vibrate' in navigator) navigator.vibrate(100);
        setTimeout(() => {
          siguienteRonda();
        }, 1000);
      }
    }, tiempoLimiteRonda);
  }

  function seleccionarNodo(index) {
    if (!juegoActivo || estaBloqueadoPorDistancia) return;
    clearTimeout(timerRonda);
    clearInterval(timerBarra);

    const tiempoReaccion = Date.now() - tiempoInicioRonda;
    latenciasTiempos.push(tiempoReaccion);

    if (index === indiceCorrecto) {
      aciertos++;
      if (lblAciertos) lblAciertos.innerText = aciertos;
      if ('vibrate' in navigator) navigator.vibrate(35);
    }

    const sumaLatencia = latenciasTiempos.reduce((a, b) => a + b, 0);
    const promedioLatencia = Math.round(sumaLatencia / latenciasTiempos.length);
    if (lblLatencia) lblLatencia.innerText = `${promedioLatencia} ms`;

    setTimeout(() => {
      siguienteRonda();
    }, 350);
  }

  window.volverAlMenu = function () {
    window.location.href = resolverDestinoEstereo();
  };

  window.mostrarModalAyudaEstereo = function () {
    const modalExistente = document.getElementById('modalAyudaEstereo');
    if (modalExistente) modalExistente.remove();

    const modalHtml = `
      <div id="modalAyudaEstereo" style="position: fixed; inset: 0; background: rgba(5, 8, 18, 0.9); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 16px;">
        <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 18px; width: 100%; max-width: 380px; padding: 24px 20px; text-align: left; box-shadow: 0 20px 30px rgba(0,0,0,0.7); color: #f8fafc;">
          <h3 style="color: #ffffff; margin: 0 0 6px 0; font-size: 1.15rem; font-weight: 800; text-align: center;">Estereopsis y Latencia 3D</h3>
          <p style="color: #38bdf8; margin: 0 0 16px 0; font-size: 0.8rem; font-weight: 600; text-align: center;">Profundidad y Tiempo de Respuesta (5 Rondas)</p>
          <div style="font-size: 0.82rem; color: #94a3b8; line-height: 1.5; display: flex; flex-direction: column; gap: 8px; margin-bottom: 20px;">
            <p>1. <strong>Rangos Industriales:</strong> Óptimo (≤ 2.0s), Normal (2.0s - 3.5s) y Lento/Observado (3.5s - 5.0s).</p>
            <p>2. <strong>Tolerancia:</strong> Superar los 7 segundos genera un <em>fallo por lentitud en procesamiento espacial</em>.</p>
            <p style="color: var(--verde-destacado);">3. <strong>Biometría:</strong> Mantenga su postura entre 45 y 65 cm durante el test.</p>
          </div>
          <button type="button" onclick="document.getElementById('modalAyudaEstereo').remove()" style="width: 100%; background: #0284c7; color: #ffffff; border: none; border-radius: 10px; padding: 12px; font-weight: 700; cursor: pointer;">
            Entendido · Volver al Test
          </button>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  };

  window.iniciarPruebaEstereo = function () {
    if (modoActual === 'BLOQUEADO' || estaBloqueadoPorDistancia) return;

    juegoActivo = true;
    rondaActual = 0;
    aciertos = 0;
    latenciasTiempos = [];
    if (lblAciertos) lblAciertos.innerText = '0';
    if (lblLatencia) lblLatencia.innerText = '0 ms';
    if (btnIniciar) btnIniciar.style.display = 'none';
    construirMatrizVisual();
    siguienteRonda();
  };

  document.addEventListener('DOMContentLoaded', () => {
    asegurarLogoEstereopsis();

    if (esFlujoDemo) {
      const btnTop = document.getElementById('btnVolverTop');
      if (btnTop) btnTop.textContent = '← Menú Demo';
    }

    iniciarMediaPipeFaceMesh();
    actualizarEstadoUI();
    construirMatrizVisual();
  });
})();