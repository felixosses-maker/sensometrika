(function () {
  const params = new URLSearchParams(window.location.search);
  const mode = (params.get('mode') || '').toLowerCase();
  const isInvite = mode === 'invite' || Boolean(params.get('invite_id'));

  if (!isInvite) return;

  const INVITE_KEY = 'sensometrika_b2b_invitaciones_v1';
  const MOD_RENDERED_KEY = 'sensometrika_modulos_rendidos';
  const DEMO_TRACK_PREFIX = 'sensometrika_invite_demo_';

  const BLOQUE_META = {
    sensometricos: {
      label: '1. Sensométricos',
      menuRel: 'planes_b2b/menu_b2b_planes.html',
      informeRel: 'planes_b2b/informe_b2b_planes.html',
      modules: ['reactimetro', 'palancas', 'punteo', 'audicion', 'visual', 'memoria_trabajo']
    },
    psicosensometrico: {
      label: '2. Psicosensométrico',
      menuRel: 'psicosensometrico/menu.html',
      informeRel: 'psicosensometrico/informe.html',
      modules: ['reactimetro', 'palancas', 'punteo', 'anticipacion', 'estereopsis', 'fatiga']
    },
    riesgo_operacional: {
      label: '3. Riesgo Operacional',
      menuRel: 'riesgo_operacional/menu.html',
      informeRel: 'riesgo_operacional/informe.html',
      modules: ['riesgo', 'atencion', 'decision', 'fatiga', 'visual']
    }
  };

  const inviteId = params.get('invite_id') || params.get('session') || 'INV_DEMO';
  const empresa = (params.get('empresa') || 'Empresa Invitada').trim();
  const maxMod = Math.max(1, parseInt(params.get('max_mod') || '2', 10) || 2);
  const rawBlocks = (params.get('blocks') || 'sensometricos,psicosensometrico,riesgo_operacional')
    .split(',')
    .map((b) => b.trim().toLowerCase())
    .filter((b) => Boolean(BLOQUE_META[b]));

  const blocks = rawBlocks.length ? rawBlocks : ['sensometricos'];

  function getRootUrl() {
    const pathname = window.location.pathname || '/';
    const markers = ['/planes_b2b/', '/psicosensometrico/', '/riesgo_operacional/', '/b2c/', '/admin/'];
    for (const m of markers) {
      const idx = pathname.indexOf(m);
      if (idx !== -1) {
        return `${window.location.origin}${pathname.slice(0, idx + 1)}`;
      }
    }
    const lastSlash = pathname.lastIndexOf('/');
    return `${window.location.origin}${pathname.slice(0, lastSlash + 1)}`;
  }

  function detectarBloqueActual() {
    const p = (window.location.pathname || '').toLowerCase();
    if (p.includes('/psicosensometrico/')) return 'psicosensometrico';
    if (p.includes('/riesgo_operacional/')) return 'riesgo_operacional';
    if (p.includes('/planes_b2b/')) return 'sensometricos';
    return blocks[0];
  }

  function esPantallaInforme() {
    const p = (window.location.pathname || '').toLowerCase();
    return p.includes('informe');
  }

  function leerEstadoDemo() {
    try {
      const raw = JSON.parse(localStorage.getItem(`${DEMO_TRACK_PREFIX}${inviteId}`) || '{}');
      return {
        porBloque: raw.porBloque || {},
        aperturaRegistrada: Boolean(raw.aperturaRegistrada)
      };
    } catch (_e) {
      return { porBloque: {}, aperturaRegistrada: false };
    }
  }

  function guardarEstadoDemo(state) {
    localStorage.setItem(`${DEMO_TRACK_PREFIX}${inviteId}`, JSON.stringify(state));
  }

  function contarModulosCompletadosEnBloque(bloqueKey, state) {
    const registrados = state.porBloque[bloqueKey] || [];
    return registrados.length;
  }

  function construirUrlConContexto(relPath, extraParams = {}) {
    const root = getRootUrl();
    const url = new URL(`${root}${relPath}`);
    url.searchParams.set('mode', 'invite');
    url.searchParams.set('invite_id', inviteId);
    url.searchParams.set('session', inviteId);
    url.searchParams.set('empresa', empresa);
    url.searchParams.set('blocks', blocks.join(','));
    url.searchParams.set('max_mod', String(maxMod));
    Object.entries(extraParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    });
    return url.toString();
  }

  function obtenerSiguienteDestino(bloqueActual, state) {
    const idxActual = blocks.indexOf(bloqueActual);
    for (let i = idxActual + 1; i < blocks.length; i++) {
      const nextBlock = blocks[i];
      if (contarModulosCompletadosEnBloque(nextBlock, state) < maxMod) {
        return {
          tipo: 'bloque',
          bloque: nextBlock,
          url: construirUrlConContexto(BLOQUE_META[nextBlock].menuRel)
        };
      }
    }
    const metaInforme = BLOQUE_META[bloqueActual] || BLOQUE_META[blocks[0]];
    return {
      tipo: 'informe',
      bloque: bloqueActual,
      url: construirUrlConContexto(metaInforme.informeRel, {
        demo_blocks: blocks.join(','),
        demo_max_mod: maxMod
      })
    };
  }

  function marcarUsoEnConsolaAdmin() {
    try {
      const lista = JSON.parse(localStorage.getItem(INVITE_KEY) || '[]');
      if (!Array.isArray(lista)) return;
      const actualizada = lista.map((inv) => {
        if (inv.id === inviteId) {
          return {
            ...inv,
            usosActuales: (inv.usosActuales || 0) + 1,
            estado: inv.estado === 'ACTIVA' ? 'EN_CURSO' : inv.estado
          };
        }
        return inv;
      });
      localStorage.setItem(INVITE_KEY, JSON.stringify(actualizada));
    } catch (_e) {}
  }

  function sincModulosCompletados() {
    const bloqueActual = detectarBloqueActual();
    const state = leerEstadoDemo();
    const prevCount = contarModulosCompletadosEnBloque(bloqueActual, state);

    let rendidos = {};
    try {
      rendidos = JSON.parse(localStorage.getItem(MOD_RENDERED_KEY) || '{}') || {};
    } catch (_e) {}

    const modulosBloque = BLOQUE_META[bloqueActual]?.modules || [];
    const completadosDetectados = new Set(state.porBloque[bloqueActual] || []);

    modulosBloque.forEach((mod) => {
      const marcadoObj = Boolean(rendidos[mod]);
      const tieneClaveSession = Boolean(localStorage.getItem(`sensometrika_${mod}_${inviteId}`));
      const tieneClaveGenerica = Boolean(localStorage.getItem(`sensometrika_${mod}`));
      if (marcadoObj || tieneClaveSession || tieneClaveGenerica) {
        completadosDetectados.add(mod);
      }
    });

    const arr = Array.from(completadosDetectados).slice(0, maxMod);
    if (arr.length > prevCount) {
      state.porBloque[bloqueActual] = arr;
      guardarEstadoDemo(state);
    }
    return state;
  }

  function renderBanner(bloqueActual, state) {
    const existing = document.getElementById('sensometrikaInviteBanner');
    if (existing) existing.remove();

    const usados = contarModulosCompletadosEnBloque(bloqueActual, state);
    const cupoAgotado = usados >= maxMod;
    const siguiente = obtenerSiguienteDestino(bloqueActual, state);
    const metaBloque = BLOQUE_META[bloqueActual] || { label: bloqueActual };

    const banner = document.createElement('div');
    banner.id = 'sensometrikaInviteBanner';
    banner.style.cssText = [
      'position:sticky',
      'top:0',
      'z-index:9999',
      'width:100%',
      'background:linear-gradient(90deg, rgba(8,23,48,0.98) 0%, rgba(12,35,68,0.98) 100%)',
      'border-bottom:1px solid rgba(0,229,255,0.45)',
      'color:#f8fafc',
      'padding:8px 14px',
      'display:flex',
      'flex-wrap:wrap',
      'align-items:center',
      'justify-content:space-between',
      'gap:10px',
      'font-size:12px',
      'font-family:system-ui,-apple-system,sans-serif',
      'box-shadow:0 6px 24px rgba(0,0,0,0.5)'
    ].join(';');

    const infoTxt = document.createElement('div');
    infoTxt.innerHTML =
      `<strong style="color:#00e5ff;">MODO INVITACIÓN DEMO</strong> • ` +
      `<strong>${escapar(empresa)}</strong> • ` +
      `Bloque: <strong>${escapar(metaBloque.label)}</strong> • ` +
      `Módulos probados: <strong style="color:${cupoAgotado ? '#34d399' : '#38bdf8'};">${usados} / ${maxMod}</strong>`;

    const actionsWrap = document.createElement('div');
    actionsWrap.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;';

    if (!esPantallaInforme()) {
      const btnAvanzar = document.createElement('a');
      btnAvanzar.href = siguiente.url;
      btnAvanzar.textContent = siguiente.tipo === 'bloque'
        ? `Siguiente Bloque (${BLOQUE_META[siguiente.bloque]?.label || ''}) →`
        : 'Ir al Informe Final →';
      btnAvanzar.style.cssText = [
        'background:' + (cupoAgotado ? '#10b981' : '#0284c7'),
        'color:' + (cupoAgotado ? '#02130c' : '#ffffff'),
        'font-weight:800',
        'font-size:11px',
        'padding:6px 11px',
        'border-radius:8px',
        'text-decoration:none'
      ].join(';');
      actionsWrap.appendChild(btnAvanzar);
    }

    banner.appendChild(infoTxt);
    banner.appendChild(actionsWrap);
    document.body.prepend(banner);

    if (cupoAgotado && !esPantallaInforme()) {
      aplicarBloqueoCupoCompleto(bloqueActual, siguiente);
    }
  }

  function aplicarBloqueoCupoCompleto(bloqueActual, siguiente) {
    if (document.getElementById('sensometrikaInviteLimitOverlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'sensometrikaInviteLimitOverlay';
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:9990',
      'background:rgba(3,7,18,0.88)',
      'backdrop-filter:blur(5px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:16px'
    ].join(';');

    const modal = document.createElement('div');
    modal.style.cssText = [
      'max-width:420px',
      'width:100%',
      'background:#091122',
      'border:1px solid rgba(0,229,255,0.45)',
      'border-radius:16px',
      'padding:20px',
      'color:#f8fafc',
      'display:flex',
      'flex-direction:column',
      'gap:12px',
      'box-shadow:0 20px 50px rgba(0,0,0,0.75)'
    ].join(';');

    const nombreBloque = BLOQUE_META[bloqueActual]?.label || bloqueActual;
    const textoBoton = siguiente.tipo === 'bloque'
      ? `Continuar a ${BLOQUE_META[siguiente.bloque]?.label || 'Siguiente Bloque'} →`
      : 'Ver Informe Final de la Demo →';

    modal.innerHTML =
      `<div style="font-size:12px;font-weight:800;color:#00e5ff;letter-spacing:0.06em;text-transform:uppercase;">Cupo Demo Completado (${maxMod}/${maxMod})</div>` +
      `<div style="font-size:15px;font-weight:800;">Ha completado los ${maxMod} módulos de ${escapar(nombreBloque)}</div>` +
      `<p style="font-size:12.5px;color:#cbd5e1;line-height:1.45;">Para mantener el recorrido guiado de <strong>${escapar(empresa)}</strong>, el siguiente paso es avanzar al siguiente bloque habilitado o revisar el informe final.</p>` +
      `<a href="${siguiente.url}" style="display:block;text-align:center;background:#10b981;color:#02130c;font-weight:900;font-size:12.5px;padding:11px 14px;border-radius:10px;text-decoration:none;text-transform:uppercase;">${textoBoton}</a>`;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
  }

  function escapar(str) {
    return String(str || '')
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"');
  }

  document.addEventListener('DOMContentLoaded', () => {
    const state = leerEstadoDemo();
    if (!state.aperturaRegistrada) {
      state.aperturaRegistrada = true;
      guardarEstadoDemo(state);
      marcarUsoEnConsolaAdmin();
    }
    const actualizado = sincModulosCompletados();
    renderBanner(detectarBloqueActual(), actualizado);
  });

  window.addEventListener('storage', () => {
    const actualizado = sincModulosCompletados();
    renderBanner(detectarBloqueActual(), actualizado);
  });
})();