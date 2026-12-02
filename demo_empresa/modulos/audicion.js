/* ==========================================================================
   SENSOMETRIKA - MÓDULO: TAMIZAJE AUDITIVO OCUPACIONAL (audicion.js)
   • Aislado dentro de demo_empresa/modulos/ mediante SMK_ENV
   • Paso 1: Calibración Demo (4 tonos) -> Paso 2: Simulación Oficial (8 tonos)
   ========================================================================== */
(function () {
  'use strict';

  const env = window.SMK_ENV || null;
  const urlParams = new URLSearchParams(window.location.search || '');
  const sessionId = env
    ? env.getSessionId()
    : (urlParams.get('session') || 'DEMO_B2B_SESION');

  let modoActual = 'DEMO';
  let totalTonosActual = 4;
  let audioCtx = null;
  let oscilador = null;
  let gainNode = null;
  let timeoutTono = null;

  const frecuenciasBase = [250, 500, 1000, 1500, 2000, 3000, 4000, 6000];
  let secuenciaTest = [];
  let pasoActual = 0;
  let aciertosTotales = 0;
  let testActivo = false;

  const checkAudifonos = document.getElementById('checkAudifonos');
  const cajaCheck = document.getElementById('cajaCheckAudifonos');
  const badgeFase = document.getElementById('badgeFase');
  const statusText = document.getElementById('statusText');
  const btnIniciar = document.getElementById('btnIniciarAudio');
  const btnEmitirTono = document.getElementById('btnEmitirTono');
  const btnRetornarMenu = document.getElementById('btnRetornarMenu');
  const panelOidos = document.getElementById('panelOidos');
  const lblOido = document.getElementById('lblOido');
  const lblFrecuencia = document.getElementById('lblFrecuencia');
  const lblUmbral = document.getElementById('lblUmbral');
  const mProgreso = document.getElementById('mProgreso');
  const mAciertos = document.getElementById('mAciertos');
  const mEstado = document.getElementById('mEstado');

  function saveDemoItem(k, val) {
    if (env && typeof env.setItem === 'function') {
      env.setItem(k, val);
    } else {
      localStorage.setItem(`smk_demo_b2b_${k}`, JSON.stringify(val));
    }
  }

  function getDemoItem(k, fallback = null) {
    if (env && typeof env.getItem === 'function') {
      return env.getItem(k, fallback);
    }
    const raw = localStorage.getItem(`smk_demo_b2b_${k}`);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_e) {
      return raw;
    }
  }

  function resolverDestinoMenu() {
    const returnUrl = urlParams.get('returnUrl');
    if (returnUrl) return decodeURIComponent(returnUrl);
    if (env && typeof env.buildUrl === 'function') {
      return env.buildUrl('../demo_menu_empresa.html', { modulo: 'audicion' });
    }
    return `../demo_menu_empresa.html?session=${encodeURIComponent(sessionId)}&modulo=audicion`;
  }

  function ejecutarRetornoMenu() {
    window.location.href = resolverDestinoMenu();
  }

  function verificarModuloEjecutadoEnSesion() {
    if (urlParams.has('reeval')) return false;
    return getDemoItem(`audicion_${sessionId}`, null) !== null;
  }

  function actualizarEstadoUI() {
    const ejecucionOficialConcluida = verificarModuloEjecutadoEnSesion();
    const demoRealizada = Boolean(getDemoItem(`audicion_demo_${sessionId}`, false));

    if (ejecucionOficialConcluida) {
      modoActual = 'BLOQUEADO';
    } else if (!demoRealizada) {
      modoActual = 'DEMO';
      totalTonosActual = 4;
    } else {
      modoActual = 'OFICIAL';
      totalTonosActual = 8;
    }

    if (mProgreso) mProgreso.innerText = `0 / ${totalTonosActual}`;

    if (modoActual === 'BLOQUEADO') {
      if (cajaCheck) cajaCheck.style.display = 'none';
      if (btnIniciar) btnIniciar.style.display = 'none';
      if (btnEmitirTono) btnEmitirTono.style.display = 'none';
      if (panelOidos) panelOidos.style.display = 'none';
      if (btnRetornarMenu) btnRetornarMenu.style.display = 'block';
      if (badgeFase) {
        badgeFase.innerText = '✓ EVALUACIÓN REGISTRADA (1/1)';
        badgeFase.style.color = '#10b981';
        badgeFase.style.borderColor = '#10b981';
        badgeFase.style.background = 'rgba(16, 185, 129, 0.1)';
      }
      if (lblOido) lblOido.innerText = '✓ MÓDULO REGISTRADO';
      if (lblFrecuencia) lblFrecuencia.innerText = 'Completado';
      if (lblUmbral) lblUmbral.innerText = 'Evaluación auditiva registrada en la sesión demo';
      if (mEstado) {
        mEstado.innerText = 'Completado';
        mEstado.style.color = '#10b981';
      }
      if (statusText) statusText.innerText = 'Evaluación demo finalizada con éxito. Retorna al menú demo.';
    } else if (modoActual === 'DEMO') {
      if (cajaCheck) {
        cajaCheck.style.display = 'flex';
        cajaCheck.classList.remove('activo');
      }
      if (checkAudifonos) checkAudifonos.checked = false;
      if (btnIniciar) {
        btnIniciar.style.display = 'block';
        btnIniciar.disabled = true;
        btnIniciar.innerText = 'INICIAR CALIBRACIÓN DEMO (4 TONOS)';
        btnIniciar.style.backgroundColor = '#e5b324';
        btnIniciar.style.color = '#000000';
      }
      if (btnRetornarMenu) btnRetornarMenu.style.display = 'none';
      if (badgeFase) {
        badgeFase.innerText = 'Paso 1: Calibración Demo (4 Tonos)';
        badgeFase.style.borderColor = '#e5b324';
        badgeFase.style.color = '#e5b324';
        badgeFase.style.background = 'rgba(229, 179, 36, 0.1)';
      }
      if (lblOido) lblOido.innerText = 'Bloqueado · Requiere Audífonos';
      if (lblFrecuencia) lblFrecuencia.innerText = '-- Hz';
      if (lblUmbral) lblUmbral.innerText = 'Marque la casilla superior para habilitar';
      if (statusText) statusText.innerText = 'Debe confirmar el uso de auriculares antes de iniciar el test de 4 tonos demo.';
    } else {
      if (cajaCheck) {
        cajaCheck.style.display = 'flex';
        cajaCheck.classList.remove('activo');
      }
      if (checkAudifonos) checkAudifonos.checked = false;
      if (btnIniciar) {
        btnIniciar.style.display = 'block';
        btnIniciar.disabled = true;
        btnIniciar.innerText = 'INICIAR SIMULACIÓN OFICIAL (8 TONOS)';
        btnIniciar.style.backgroundColor = '#10b981';
        btnIniciar.style.color = '#000000';
      }
      if (btnRetornarMenu) btnRetornarMenu.style.display = 'none';
      if (badgeFase) {
        badgeFase.innerText = 'Paso 2: Simulación Oficial (8 Tonos)';
        badgeFase.style.borderColor = '#10b981';
        badgeFase.style.color = '#10b981';
        badgeFase.style.background = 'rgba(16, 185, 129, 0.1)';
      }
      if (lblOido) lblOido.innerText = 'Bloqueado · Requiere Audífonos';
      if (lblFrecuencia) lblFrecuencia.innerText = '-- Hz';
      if (lblUmbral) lblUmbral.innerText = 'Marque la casilla superior para habilitar';
      if (statusText) statusText.innerText = 'Debe confirmar el uso de auriculares antes de iniciar el test de 8 tonos oficial.';
    }
  }

  function actualizarEstadoAudifonos() {
    if (modoActual === 'BLOQUEADO' || !checkAudifonos) return;

    if (checkAudifonos.checked) {
      if (cajaCheck) cajaCheck.classList.add('activo');
      if (btnIniciar) btnIniciar.disabled = false;
      if (lblOido) lblOido.innerText = 'Listo para Iniciar';
      if (lblUmbral) lblUmbral.innerText = `Secuencia de ${totalTonosActual} Tonos Aleatorios`;
      if (statusText) statusText.innerText = 'Audífonos confirmados. Pulse el botón para comenzar.';
      if (mEstado) mEstado.innerText = 'Habilitado';
    } else {
      if (cajaCheck) cajaCheck.classList.remove('activo');
      if (btnIniciar) btnIniciar.disabled = true;
      if (lblOido) lblOido.innerText = 'Bloqueado · Requiere Audífonos';
      if (lblUmbral) lblUmbral.innerText = 'Marque la casilla superior para habilitar';
      if (statusText) statusText.innerText = `Debe confirmar el uso de auriculares antes de iniciar el test de ${totalTonosActual} tonos.`;
      if (mEstado) mEstado.innerText = 'Bloqueado';
    }
  }

  function mostrarModalAyudaAudio() {
    const existente = document.getElementById('modalAyudaAudio');
    if (existente) existente.remove();

    const modalHtml = `
      <div id="modalAyudaAudio" style="position: fixed; inset: 0; background: rgba(5, 8, 18, 0.9); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 16px;">
        <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 18px; width: 100%; max-width: 380px; padding: 24px 20px; text-align: center; color: #f8fafc;">
          <h3 style="color: #ffffff; margin-bottom: 6px; font-size: 1.15rem; font-weight: 800;">Tamizaje Auditivo Avanzado</h3>
          <p style="color: #38bdf8; margin-bottom: 14px; font-size: 0.8rem; font-weight: 600;">Audiometría de Tonos Aleatorios</p>
          <div style="font-size: 0.82rem; color: #94a3b8; line-height: 1.5; display: flex; flex-direction: column; gap: 8px; margin-bottom: 20px; text-align: left;">
            <p>1. <strong>Recuadro Obligatorio:</strong> Debe marcar la confirmación de audífonos estéreo para desbloquear el sistema.</p>
            <p>2. <strong>Estímulos Aleatorios:</strong> El sistema emitirá tonos desordenados (250 Hz a 6000 Hz) en el oído izquierdo o derecho.</p>
            <p>3. <strong>Estándar de Exigencia:</strong> En la fase oficial, requiere al menos 7 de 8 aciertos (87.5%) para obtener dictamen APROBADO.</p>
          </div>
          <button type="button" id="btnCerrarAyudaAudio" style="width: 100%; background: #0284c7; color: #ffffff; border: none; border-radius: 10px; padding: 12px; font-weight: 700; cursor: pointer;">
            Entendido · Volver al Test
          </button>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const btnCerrar = document.getElementById('btnCerrarAyudaAudio');
    if (btnCerrar) {
      btnCerrar.addEventListener('click', () => {
        const el = document.getElementById('modalAyudaAudio');
        if (el) el.remove();
      });
    }
  }

  function generarSecuenciaAleatoria(cantidad) {
    const secuencia = [];
    for (let i = 0; i < cantidad; i++) {
      const freq = frecuenciasBase[Math.floor(Math.random() * frecuenciasBase.length)];
      const oido = Math.random() < 0.5 ? 'IZQUIERDO' : 'DERECHO';
      secuencia.push({ freq, oido });
    }
    return secuencia;
  }

  function detenerTonoActivo() {
    if (timeoutTono) {
      clearTimeout(timeoutTono);
      timeoutTono = null;
    }
    if (oscilador) {
      try {
        oscilador.stop();
        oscilador.disconnect();
      } catch (_e) {}
      oscilador = null;
    }
    if (gainNode) {
      try {
        gainNode.disconnect();
      } catch (_e) {}
      gainNode = null;
    }
  }

  function iniciarTamizajeAuditivo() {
    if (modoActual === 'BLOQUEADO') return;
    if (!checkAudifonos || !checkAudifonos.checked) return;

    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    secuenciaTest = generarSecuenciaAleatoria(totalTonosActual);
    pasoActual = 0;
    aciertosTotales = 0;
    testActivo = true;

    if (btnIniciar) btnIniciar.style.display = 'none';
    if (cajaCheck) cajaCheck.style.display = 'none';
    if (btnEmitirTono) btnEmitirTono.style.display = 'block';
    if (panelOidos) panelOidos.style.display = 'none';
    if (mEstado) mEstado.innerText = 'En Curso';
    if (statusText) statusText.innerText = 'Pulse "Reproducir Tono Acústico" y seleccione el oído donde lo perciba.';

    if (lblOido) lblOido.innerText = 'Listo para emitir tono';
    if (lblFrecuencia) lblFrecuencia.innerText = `Tono 1 / ${totalTonosActual}`;
    if (lblUmbral) lblUmbral.innerText = 'Pulse el botón verde para escuchar';
    if (mAciertos) mAciertos.innerText = '0';
    if (mProgreso) mProgreso.innerText = `0 / ${totalTonosActual}`;
  }

  function reproducirSiguienteTono() {
    if (!testActivo) return;
    if (pasoActual >= secuenciaTest.length) {
      finalizarPruebaAuditiva();
      return;
    }

    if (btnEmitirTono) btnEmitirTono.style.display = 'none';
    if (panelOidos) panelOidos.style.display = 'grid';

    const item = secuenciaTest[pasoActual];
    if (mProgreso) mProgreso.innerText = `${pasoActual + 1} / ${totalTonosActual}`;
    if (lblOido) lblOido.innerText = 'Emitiendo sonido en audífonos...';
    if (lblFrecuencia) lblFrecuencia.innerText = `${item.freq} Hz`;
    if (lblUmbral) lblUmbral.innerText = 'Escuche atentamente';

    detenerTonoActivo();

    try {
      if (!audioCtx) return;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }

      oscilador = audioCtx.createOscillator();
      gainNode = audioCtx.createGain();

      oscilador.type = 'sine';
      oscilador.frequency.setValueAtTime(item.freq, audioCtx.currentTime);

      const panner = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
      if (panner) {
        panner.pan.setValueAtTime(item.oido === 'IZQUIERDO' ? -1 : 1, audioCtx.currentTime);
        oscilador.connect(panner);
        panner.connect(gainNode);
      } else {
        oscilador.connect(gainNode);
      }

      gainNode.connect(audioCtx.destination);
      gainNode.gain.setValueAtTime(0.001, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.2, audioCtx.currentTime + 0.05);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 1.45);

      oscilador.start();

      timeoutTono = setTimeout(() => {
        if (oscilador && testActivo) {
          try {
            oscilador.stop();
          } catch (_e) {}
        }
      }, 1500);
    } catch (e) {
      console.error('Error reproduciendo audio:', e);
    }
  }

  function responderOido(oidoElegido) {
    if (!testActivo) return;
    detenerTonoActivo();

    const itemReal = secuenciaTest[pasoActual];
    if (itemReal && oidoElegido === itemReal.oido) {
      aciertosTotales++;
      if (mAciertos) mAciertos.innerText = aciertosTotales;
      if (navigator.vibrate) {
        try { navigator.vibrate(30); } catch (_e) {}
      }
    }

    if (panelOidos) panelOidos.style.display = 'none';
    pasoActual++;

    if (pasoActual >= secuenciaTest.length) {
      finalizarPruebaAuditiva();
    } else {
      if (btnEmitirTono) btnEmitirTono.style.display = 'block';
      if (lblOido) lblOido.innerText = 'Respuesta registrada';
      if (lblFrecuencia) lblFrecuencia.innerText = `Paso ${pasoActual + 1} de ${totalTonosActual}`;
      if (lblUmbral) lblUmbral.innerText = 'Pulse para siguiente tono';
    }
  }

  function mostrarModalResultadoAudio(aciertos, aprobado, esDemo) {
    const modalExistente = document.getElementById('modalResultadoAudio');
    if (modalExistente) modalExistente.remove();

    const tituloModal = esDemo ? 'CALIBRACIÓN DEMO COMPLETADA' : 'SIMULACIÓN OFICIAL REGISTRADA';
    const mensajeModal = esDemo
      ? 'Has finalizado la calibración de 4 tonos. Presiona continuar para rendir la <b>Simulación Oficial (8 tonos)</b>.'
      : '<b>¡Resultado guardado con éxito en la sesión demo!</b>';

    const modalHtml = `
      <div id="modalResultadoAudio" style="position: fixed; inset: 0; background: rgba(5, 8, 18, 0.9); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 16px;">
        <div style="background: #0f172a; border: 1px solid #1e293b; border-radius: 18px; width: 100%; max-width: 380px; padding: 24px 20px; text-align: center; box-shadow: 0 20px 30px rgba(0,0,0,0.7); color: #f8fafc;">
          <h3 style="color: #ffffff; margin-bottom: 4px; font-size: 1.15rem; font-weight: 800;">${tituloModal}</h3>
          <p style="color: #38bdf8; margin-bottom: 16px; font-size: 0.85rem; font-weight: 600;">Módulo: Tamizaje Auditivo Ocupacional</p>

          <div style="margin-bottom: 18px;">
            <span style="display: inline-block; padding: 4px 18px; border-radius: 6px; font-size: 0.75rem; font-weight: 800; letter-spacing: 0.05em; background: ${aprobado ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)'}; border: 1px solid ${aprobado ? '#10b981' : '#ef4444'}; color: ${aprobado ? '#34d399' : '#f87171'};">
              ${aprobado ? 'APROBADO' : 'OBSERVADO'}
            </span>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; background: #070b14; border: 1px solid #1e293b; border-radius: 12px; padding: 14px 10px; margin-bottom: 20px; text-align: left;">
            <div>
              <span style="display: block; font-size: 0.68rem; color: #94a3b8; font-weight: 600;">Aciertos Correctos</span>
              <strong style="color: #ffffff; font-size: 1rem; font-weight: 800;">${aciertos} / ${totalTonosActual}</strong>
            </div>
            <div>
              <span style="display: block; font-size: 0.68rem; color: #94a3b8; font-weight: 600;">Efectividad</span>
              <strong style="color: ${aprobado ? '#10b981' : '#ef4444'}; font-size: 1rem; font-weight: 800;">${Math.round((aciertos / totalTonosActual) * 100)}%</strong>
            </div>
          </div>

          <p style="font-size: 0.8rem; color: #cbd5e1; margin-bottom: 16px;">${mensajeModal}</p>

          <button type="button" id="btnContinuarModal" style="width: 100%; background: #0284c7; color: #ffffff; border: none; border-radius: 10px; padding: 12px; font-weight: 700; cursor: pointer; font-size: 0.9rem; text-transform: uppercase; box-shadow: 0 4px 14px rgba(2, 132, 199, 0.4);">
            ${esDemo ? 'CONTINUAR A SIMULACIÓN OFICIAL →' : '← VOLVER AL MENÚ DEMO'}
          </button>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const btnContinuar = document.getElementById('btnContinuarModal');
    if (btnContinuar) {
      btnContinuar.onclick = () => {
        const modalEl = document.getElementById('modalResultadoAudio');
        if (modalEl) modalEl.remove();
        if (esDemo) {
          actualizarEstadoUI();
        } else {
          ejecutarRetornoMenu();
        }
      };
    }
  }

  function finalizarPruebaAuditiva() {
    testActivo = false;
    detenerTonoActivo();

    if (btnEmitirTono) btnEmitirTono.style.display = 'none';
    if (panelOidos) panelOidos.style.display = 'none';
    if (mEstado) mEstado.innerText = 'Completado';

    const precisionVal = Math.round((aciertosTotales / totalTonosActual) * 100);
    const aprobado = modoActual === 'DEMO' ? precisionVal >= 50 : aciertosTotales >= 7;

    if (modoActual === 'DEMO') {
      saveDemoItem(`audicion_demo_${sessionId}`, true);
      mostrarModalResultadoAudio(aciertosTotales, aprobado, true);
      return;
    }

    const registroData = {
      modulo: 'audicion',
      sessionId,
      aciertos: aciertosTotales,
      total: totalTonosActual,
      score: precisionVal,
      precision: precisionVal,
      efectividad: precisionVal,
      dictamen: aprobado ? 'APROBADO' : 'OBSERVADO',
      aprobado,
      fecha: new Date().toISOString()
    };

    saveDemoItem(`audicion_${sessionId}`, registroData);
    saveDemoItem('ultimo_resultado_audicion', registroData);

    const modulosRendidos = getDemoItem('modulos_rendidos', {});
    modulosRendidos.audicion = true;
    saveDemoItem('modulos_rendidos', modulosRendidos);

    mostrarModalResultadoAudio(aciertosTotales, aprobado, false);
  }

  window.ejecutarRetornoMenu = ejecutarRetornoMenu;
  window.actualizarEstadoAudifonos = actualizarEstadoAudifonos;
  window.mostrarModalAyudaAudio = mostrarModalAyudaAudio;
  window.iniciarTamizajeAuditivo = iniciarTamizajeAuditivo;
  window.reproducirSiguienteTono = reproducirSiguienteTono;
  window.responderOido = responderOido;

  document.addEventListener('DOMContentLoaded', () => {
    actualizarEstadoUI();
  });
})();