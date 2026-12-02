/* ==========================================================================
   SENSOMETRIKA - MÓDULO: VELOCIDAD DE ANTICIPACIÓN (anticipacion.js)
   • Aislado dentro de demo_empresa/modulos/ con soporte SMK_ENV
   • 1 Demo de calibración -> Simulaciones Oficiales según modo/plan
   ========================================================================== */
(function () {
  'use strict';

  const env = window.SMK_ENV || null;
  const urlParams = new URLSearchParams(window.location.search || '');

  const objetoMovil = document.getElementById('objetoMovil') || document.getElementById('vehiculo');
  const btnAccion = document.getElementById('btnAccion') || document.getElementById('btn-accion');
  const statusText = document.getElementById('statusText') || document.getElementById('panel-estado');
  const displayIntento = document.getElementById('displayIntento');
  const displayDesfase = document.getElementById('displayDesfase') || document.getElementById('txt-resultado-actual');
  const displayPrecision = document.getElementById('displayPrecision');
  const badgeFase = document.getElementById('simulacionActualBadge') || document.getElementById('badge-modo');

  const esModoDemo =
    Boolean(env && env.isDemoB2B) ||
    urlParams.get('demo') === 'true' ||
    urlParams.get('single') === 'true' ||
    urlParams.get('flujo') === 'demo';

  const returnUrl = urlParams.get('returnUrl') ? decodeURIComponent(urlParams.get('returnUrl')) : null;
  const rutEvalAnticipacion = urlParams.get('rut') || 'GENERICO';
  const cleanRutAnticipacion = rutEvalAnticipacion.replace(/[^0-9Kk]/g, '').toUpperCase();
  const sessionParamAnticipacion = env
    ? env.getSessionId()
    : (urlParams.get('session') || `SESION_${cleanRutAnticipacion}`);

  const claveHistorialAnticipacion = `historial_anticipacion_${cleanRutAnticipacion}_${sessionParamAnticipacion}`;
  const claveLastAnticipacion = `last_anticipacion_${cleanRutAnticipacion}_${sessionParamAnticipacion}`;
  const claveConsumidasAnticipacion = `consumidas_anticipacion_${cleanRutAnticipacion}_${sessionParamAnticipacion}`;

  function readItem(key, fallback = null) {
    if (env) return env.getItem(key, fallback);
    const raw = localStorage.getItem(`smk_demo_b2b_${key}`);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_e) {
      return raw;
    }
  }

  function writeItem(key, value) {
    if (env) {
      env.setItem(key, value);
    } else {
      localStorage.setItem(`smk_demo_b2b_${key}`, JSON.stringify(value));
    }
  }

  function obtenerMaximoSimulacionesAnticipacion() {
    if (esModoDemo) return 2; // 2 simulaciones oficiales en Demo

    let sesion = {};
    try {
      sesion = JSON.parse(localStorage.getItem('sensometrika_sesion')) || {};
    } catch (_e) {}

    const planId = String(sesion.planId || urlParams.get('plan') || '').toLowerCase();
    if (planId.includes('full')) return 8;
    if (planId.includes('plus')) return 5;
    return 3;
  }

  let fase = 'DEMO';
  let intentoActual = 0;
  let totalIntentosTanda = 3;
  let erroresTanda = [];
  let isRunning = false;
  let tiempoInicioMovimiento = 0;
  let tiempoEsperadoLlegada = 0;
  let animacionTimeout = null;

  document.addEventListener('DOMContentLoaded', () => {
    const max = obtenerMaximoSimulacionesAnticipacion();
    const consumidas = parseInt(readItem(claveConsumidasAnticipacion, 0), 10) || 0;

    if (consumidas >= max) {
      bloquearModulo(max);
      return;
    }
    prepararFaseDemo();
  });

  function bloquearModulo(max) {
    if (btnAccion) {
      btnAccion.disabled = true;
      btnAccion.innerText = `Cupo Completado (${max}/${max})`;
      btnAccion.style.backgroundColor = '#1e293b';
    }
    if (badgeFase) {
      badgeFase.innerText = `🔴 Simulación Oficial ${max} de ${max} (Bloqueado)`;
      badgeFase.style.color = '#ef4444';
    }
    if (statusText) {
      statusText.innerText = `Has completado el límite de ${max} simulaciones oficiales.`;
      statusText.style.color = '#ef4444';
    }
  }

  function prepararFaseDemo() {
    fase = 'DEMO';
    intentoActual = 0;
    totalIntentosTanda = esModoDemo ? 2 : 3;
    erroresTanda = [];
    isRunning = false;

    if (badgeFase) {
      badgeFase.innerText = esModoDemo ? '🟡 Ensayo de Calibración (Demo)' : '🟡 Calibración Anticipación (Demo)';
      badgeFase.style.color = '#facc15';
    }
    if (statusText) {
      statusText.innerText = 'Fase de Inducción: Presiona cuando el móvil cruce la meta.';
      statusText.style.color = '#94a3b8';
    }
    if (btnAccion) {
      btnAccion.disabled = false;
      btnAccion.style.backgroundColor = '#0284c7';
      btnAccion.innerText = 'Iniciar Calibración Demo';
    }

    if (displayIntento) displayIntento.innerText = `0 / ${totalIntentosTanda}`;
    if (displayDesfase) displayDesfase.innerText = '-- ms';
    if (displayPrecision) displayPrecision.innerText = '--';
  }

  function prepararFaseOficial() {
    fase = 'OFICIAL';
    intentoActual = 0;
    totalIntentosTanda = esModoDemo ? 3 : 5;
    erroresTanda = [];
    isRunning = false;

    const max = obtenerMaximoSimulacionesAnticipacion();
    const consumidas = parseInt(readItem(claveConsumidasAnticipacion, 0), 10) || 0;
    const actual = Math.min(consumidas + 1, max);

    if (badgeFase) {
      badgeFase.innerText = `🔴 Simulación Oficial ${actual} de ${max}`;
      badgeFase.style.color = '#38bdf8';
    }
    if (statusText) {
      statusText.innerText = 'Evaluación Oficial en curso: Estima con precisión el tiempo de llegada.';
      statusText.style.color = '#fbbf24';
    }
    if (btnAccion) {
      btnAccion.disabled = false;
      btnAccion.style.backgroundColor = '#10b981';
      btnAccion.innerText = `Iniciar Simulación Oficial (${actual}/${max})`;
    }

    if (displayIntento) displayIntento.innerText = `0 / ${totalIntentosTanda}`;
    if (displayDesfase) displayDesfase.innerText = '-- ms';
    if (displayPrecision) displayPrecision.innerText = '--';
  }

  if (btnAccion) {
    btnAccion.addEventListener('click', () => {
      if (!isRunning && intentoActual === 0) {
        btnAccion.innerText = '¡MARCAR LLEGADA!';
        btnAccion.style.backgroundColor = '#0284c7';
        iniciarSiguienteIntento();
      } else if (isRunning) {
        registrarImpacto();
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    if (!btnAccion) return;
    if (e.code === 'Space' || e.key === ' ' || e.code === 'Enter') {
      e.preventDefault();
      if (!isRunning && intentoActual === 0 && !btnAccion.disabled) {
        btnAccion.click();
      } else if (isRunning) {
        registrarImpacto();
      }
    }
  });

  function iniciarSiguienteIntento() {
    if (intentoActual >= totalIntentosTanda) {
      finalizarTanda();
      return;
    }

    intentoActual++;
    if (displayIntento) displayIntento.innerText = `${intentoActual} / ${totalIntentosTanda}`;
    if (statusText) statusText.innerText = 'Atento... el móvil se desplaza tras la zona ciega.';

    if (objetoMovil) {
      objetoMovil.style.transition = 'none';
      objetoMovil.style.left = '0%';
      void objetoMovil.offsetWidth;

      const duracionTrayectoMs = 2800;
      objetoMovil.style.transition = `left ${duracionTrayectoMs}ms linear`;
      objetoMovil.style.left = '92%';

      tiempoInicioMovimiento = performance.now();
      tiempoEsperadoLlegada = tiempoInicioMovimiento + duracionTrayectoMs;
      isRunning = true;

      animacionTimeout = setTimeout(() => {
        if (isRunning) {
          registrarImpacto(450);
        }
      }, duracionTrayectoMs + 600);
    }
  }

  function registrarImpacto(desfaseForzado = null) {
    if (!isRunning) return;
    isRunning = false;
    clearTimeout(animacionTimeout);

    const tiempoClick = performance.now();
    const desfaseMs = desfaseForzado !== null ? desfaseForzado : Math.round(tiempoClick - tiempoEsperadoLlegada);
    erroresTanda.push(Math.abs(desfaseMs));

    if (displayDesfase) displayDesfase.innerText = `${desfaseMs > 0 ? '+' : ''}${desfaseMs} ms`;

    if (displayPrecision) {
      if (Math.abs(desfaseMs) <= 150) {
        displayPrecision.innerText = 'Excelente';
      } else if (Math.abs(desfaseMs) <= 250) {
        displayPrecision.innerText = 'Aceptable';
      } else {
        displayPrecision.innerText = 'Desviado';
      }
    }

    if (statusText) statusText.innerText = `Intento registrado. Desfase: ${desfaseMs} ms.`;

    setTimeout(() => {
      iniciarSiguienteIntento();
    }, 1200);
  }

  function finalizarTanda() {
    const promedioError = Math.round(erroresTanda.reduce((a, b) => a + b, 0) / (erroresTanda.length || 1));

    if (fase === 'DEMO') {
      if (statusText) {
        statusText.innerText = `Calibración finalizada (Error promedio: ${promedioError} ms). Listo para oficial.`;
      }
      prepararFaseOficial();
    } else {
      procesarCierreOficialAnticipacion(promedioError);
    }
  }

  function procesarCierreOficialAnticipacion(promedioError) {
    const max = obtenerMaximoSimulacionesAnticipacion();
    const consumidas = (parseInt(readItem(claveConsumidasAnticipacion, 0), 10) || 0) + 1;
    writeItem(claveConsumidasAnticipacion, consumidas);

    const aprobado = promedioError <= 220;
    const registro = {
      simulacion: consumidas,
      promedioError,
      aprobado,
      go_no_go_flag: aprobado,
      fecha: new Date().toISOString()
    };

    const historialActual = readItem(claveHistorialAnticipacion, []);
    historialActual.push(registro);
    writeItem(claveHistorialAnticipacion, historialActual);
    writeItem(claveLastAnticipacion, registro);

    const modulosRendidos = readItem('modulos_rendidos', {});
    modulosRendidos.anticipacion = true;
    writeItem('modulos_rendidos', modulosRendidos);

    mostrarModalResultadoAnticipacion(consumidas, max, promedioError, aprobado);
  }

  function mostrarModalResultadoAnticipacion(consumidas, max, promedioError, aprobado) {
    const modalPrevio = document.getElementById('modal-fin-anticipacion');
    if (modalPrevio) modalPrevio.remove();

    const urlDestino = returnUrl || (env ? env.buildUrl('../demo_menu_empresa.html') : '../demo_menu_empresa.html');

    const modalHtml = `
      <div id="modal-fin-anticipacion" style="position: fixed; inset: 0; background: rgba(3, 7, 18, 0.9); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 16px;">
        <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 18px; width: 100%; max-width: 380px; padding: 24px 20px; text-align: center; box-shadow: 0 20px 30px rgba(0,0,0,0.7); color: #f8fafc;">
          <h3 style="color: #ffffff; margin: 0 0 4px 0; font-size: 1.25rem; font-weight: 800;">Simulación Finalizada</h3>
          <p style="color: #38bdf8; margin: 0 0 16px 0; font-size: 0.85rem; font-weight: 600;">
            ${esModoDemo ? `Evaluación Demo (${consumidas}/${max})` : `Simulación Oficial ${consumidas} de ${max}`}
          </p>

          <div style="margin-bottom: 18px;">
            <span style="display: inline-block; padding: 5px 20px; border-radius: 6px; font-size: 0.75rem; font-weight: 800; background: ${aprobado ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)'}; border: 1px solid ${aprobado ? '#10b981' : '#ef4444'}; color: ${aprobado ? '#34d399' : '#f87171'};">
              ${aprobado ? 'APROBADO' : 'OBSERVADO'}
            </span>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; background: #070b14; border: 1px solid #1e293b; border-radius: 12px; padding: 14px 10px; margin-bottom: 20px; text-align: left;">
            <div><span style="display: block; font-size: 0.68rem; color: #94a3b8;">Error Promedio</span><strong style="color: #ffffff;">${promedioError} ms</strong></div>
            <div><span style="display: block; font-size: 0.68rem; color: #94a3b8;">Restantes</span><strong style="color: #34d399;">${Math.max(0, max - consumidas)}</strong></div>
          </div>

          <button type="button" id="btn-volver-menu-antic" style="width: 100%; background: #10b981; color: #000000; border: none; border-radius: 10px; padding: 12px; font-weight: 800; cursor: pointer; font-size: 0.88rem; text-transform: uppercase;">
            Volver al Menú de Pruebas →
          </button>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);
    const btnVolver = document.getElementById('btn-volver-menu-antic');
    if (btnVolver) {
      btnVolver.addEventListener('click', () => {
        window.location.href = urlDestino;
      });
    }
  }
})(); 