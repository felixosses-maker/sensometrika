/**
 * Sensometrika - Servicio Serverless de Despacho de Correos (Resend API)
 * Archivo: api/enviar-correo.js
 */
const crypto = require('crypto');

function normalizarListaModulos(modulosRaw, fallbackTexto) {
  if (Array.isArray(modulosRaw) && modulosRaw.length) {
    return modulosRaw.map((m) => String(m).trim()).filter(Boolean);
  }
  if (typeof modulosRaw === 'string' && modulosRaw.trim()) {
    return modulosRaw
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
  }
  return fallbackTexto ? [String(fallbackTexto).trim()] : ['Solución a medida'];
}

function normalizarTipoCorreo(tipo) {
  return String(tipo || '').trim().toLowerCase();
}

function esCorreoEncargadoOSimulador(tipoNorm, soloEncargado) {
  return Boolean(
    soloEncargado ||
      tipoNorm === 'presentacion_simulador' ||
      tipoNorm === 'encargado_demo' ||
      tipoNorm === 'correo_encargado'
  );
}

function esTipoEnlaceTrabajador(tipoNorm, { soloEncargado } = {}) {
  if (esCorreoEncargadoOSimulador(tipoNorm, soloEncargado)) return false;
  return (
    tipoNorm === 'enlace_trabajador_ro' ||
    tipoNorm === 'enlace_trabajador_psico' ||
    tipoNorm === 'b2b_trabajador_link' ||
    tipoNorm.includes('trabajador') ||
    tipoNorm.includes('invitacion')
  );
}

function esTipoInformePericial(tipoNorm) {
  return (
    tipoNorm === 'b2b_dictamen' ||
    tipoNorm === 'b2b_dictamen_apr' ||
    tipoNorm === 'ro_dictamen_apr' ||
    tipoNorm === 'ro_informe_pericial' ||
    tipoNorm === 'informe_pericial_ro' ||
    tipoNorm === 'psico_dictamen_apr' ||
    tipoNorm === 'psico_informe_pericial' ||
    tipoNorm === 'informe_pericial_psico'
  );
}

function esContextoRiesgoOperacional({ tipoNorm, plan, planNombre, detalles, enlaceEntrante }) {
  if (
    tipoNorm === 'riesgo_operacional' ||
    tipoNorm === 'dashboard_riesgo_operacional' ||
    tipoNorm === 'dashboard_empresa_ro' ||
    tipoNorm === 'enlace_trabajador_ro' ||
    tipoNorm === 'ro_dictamen_apr' ||
    tipoNorm === 'ro_informe_pericial' ||
    tipoNorm === 'informe_pericial_ro'
  ) {
    return true;
  }
  if (
    tipoNorm === 'psico_dictamen_apr' ||
    tipoNorm === 'psico_informe_pericial' ||
    tipoNorm === 'informe_pericial_psico' ||
    tipoNorm === 'enlace_trabajador_psico' ||
    tipoNorm === 'consola_empresa'
  ) {
    return false;
  }
  const combinado = [
    plan,
    planNombre,
    detalles && detalles.plan,
    detalles && detalles.planId,
    detalles && detalles.nombrePlan,
    detalles && detalles.env,
    detalles && detalles.rama,
    detalles && detalles.tipo_evaluacion,
    enlaceEntrante
  ]
    .filter(Boolean)
    .join(' ')
    .toUpperCase();
  return (
    combinado.includes('RIESGO_OPERACIONAL') ||
    combinado.includes('RIESGO OPERACIONAL') ||
    combinado.includes('RIESGO') ||
    combinado.includes('/RIESGO_OPERACIONAL/') ||
    combinado.includes('RO_INFORME')
  );
}

function esContextoPsicosensometrico({ tipoNorm, plan, planNombre, detalles, enlaceEntrante }) {
  if (
    tipoNorm === 'consola_empresa' ||
    tipoNorm === 'enlace_trabajador_psico' ||
    tipoNorm === 'psico_dictamen_apr' ||
    tipoNorm === 'psico_informe_pericial' ||
    tipoNorm === 'informe_pericial_psico'
  ) {
    return true;
  }
  const combinado = [
    plan,
    planNombre,
    detalles && detalles.plan,
    detalles && detalles.planId,
    detalles && detalles.nombrePlan,
    detalles && detalles.env,
    detalles && detalles.rama,
    detalles && detalles.tipo_evaluacion,
    enlaceEntrante
  ]
    .filter(Boolean)
    .join(' ')
    .toUpperCase();
  return (
    combinado.includes('PSICOSENSOMETRICO') ||
    combinado.includes('PSICOSENSOMÉTRICO') ||
    combinado.includes('PSICO_SENSOMETRICO') ||
    combinado.includes('/PSICO_SENSOMETRICO/') ||
    combinado.includes('PSICO')
  );
}

function describirPlanB2B(planRaw, { esPsico = false, esRiesgo = false } = {}) {
  const p = String(planRaw || '').toUpperCase().trim();
  if (esRiesgo || p.includes('RIESGO')) {
    return { codigo: 'RIESGO_OPERACIONAL', etiqueta: 'Evaluación de Riesgo Operacional (B2B)' };
  }
  if (esPsico || p.includes('PSICO') || p.includes('SENSOMETRICO')) {
    if (p.includes('FULL') || p.includes('COMPLETO')) {
      return { codigo: 'PSICO_FULL', etiqueta: 'Pase Psicosensométrico Full (B2B)' };
    }
    if (p.includes('PLUS') || p.includes('AVANZADO')) {
      return { codigo: 'PSICO_PLUS', etiqueta: 'Pase Psicosensométrico Plus (B2B)' };
    }
    if (p && p !== 'BASICO' && p !== 'BÁSICO') {
      return { codigo: p, etiqueta: `Pase Psicosensométrico · ${String(planRaw).trim()}` };
    }
    return { codigo: 'PSICO_SENSOMETRICO', etiqueta: 'Pase Psicosensométrico B2B' };
  }
  if (p.includes('ALTO') || p.includes('COMPLEJIDAD')) {
    return { codigo: 'ALTO_DESEMPENO', etiqueta: 'Plan Alto Desempeño (Evaluación Sensométrica B2B)' };
  }
  if (p.includes('FULL')) {
    return { codigo: 'FULL', etiqueta: 'Plan Full Integral (Evaluación Sensométrica B2B)' };
  }
  if (p.includes('PLUS')) {
    return { codigo: 'PLUS', etiqueta: 'Plan Plus Laboral (Evaluación Sensométrica B2B)' };
  }
  return { codigo: 'BASICO', etiqueta: 'Plan Básico Laboral (Evaluación Sensométrica B2B)' };
}

function sanearEnlaceInvitacion(rawUrl) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.pathname.includes('/planes_b2b/verificacion_trabajador.html')) {
      parsed.pathname = parsed.pathname.replace(
        '/planes_b2b/verificacion_trabajador.html',
        '/psico_sensometrico/verificacion_trabajador.html'
      );
    }
    const modeActual = String(parsed.searchParams.get('mode') || '').toLowerCase();
    if (modeActual.includes('demo')) {
      parsed.searchParams.set('mode', 'b2b');
    }
    parsed.searchParams.delete('demo_b2b');
    parsed.searchParams.delete('full_flow');
    if (!parsed.searchParams.has('nueva_evaluacion')) {
      parsed.searchParams.set('nueva_evaluacion', '1');
    }
    return parsed.toString();
  } catch (_err) {
    return String(rawUrl)
      .replace(/([?&])mode=demo_b2b(&|$)/gi, '$1mode=b2b$2')
      .replace(/([?&])demo_b2b=[^&]*(&|$)/gi, '$1')
      .replace(/([?&])full_flow=[^&]*(&|$)/gi, '$1');
  }
}

function enriquecerEnlaceConParametros(rawUrl, extras = {}) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    Object.entries(extras).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== '' && !parsed.searchParams.has(key)) {
        parsed.searchParams.set(key, String(val).trim());
      }
    });
    return parsed.toString();
  } catch (_err) {
    const sep = rawUrl.includes('?') ? '&' : '?';
    const qs = new URLSearchParams();
    Object.entries(extras).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== '' && !rawUrl.includes(`${key}=`)) {
        qs.set(key, String(val).trim());
      }
    });
    const extraStr = qs.toString();
    return extraStr ? `${rawUrl}${sep}${extraStr}` : rawUrl;
  }
}

function renderizarHtmlTicketB2B({
  ticketId,
  razonSocial,
  destinatarioNombre,
  correoFinal,
  telefonoContacto,
  dotacionTexto,
  modulosArr,
  refMensual,
  modalidadReunion,
  horarioReunion
}) {
  const itemsModulosHtml = modulosArr
    .map(
      (mod) => `
        <li style="padding: 5px 0; border-bottom: 1px solid rgba(30, 41, 59, 0.65); color: #e2e8f0; font-size: 12px; line-height: 1.4;">
          <span style="color: #38bdf8; font-weight: 700; margin-right: 6px;">•</span>${mod}
        </li>`
    )
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="es">
    <head><meta charset="utf-8"></head>
    <body style="background-color: #040810; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #f8fafc; padding: 26px 14px; margin: 0;">
      <div style="max-width: 600px; margin: 0 auto; background: #091120; border: 1px solid #15263e; border-radius: 16px; overflow: hidden; box-shadow: 0 16px 38px rgba(0, 0, 0, 0.65);">
        <div style="padding: 24px 20px; text-align: center; background: #060d19; border-bottom: 1px solid #15263e;">
          <div style="font-size: 19px; font-weight: 900; letter-spacing: 2px; color: #ffffff;">
            SENSOMETRIKA <span style="color: #38bdf8; font-size: 13px;">B2B</span>
          </div>
          <div style="font-size: 10px; font-weight: 700; letter-spacing: 1.8px; color: #38bdf8; text-transform: uppercase; margin-top: 4px;">
            Calibration Technology • Soluciones Corporativas a Medida
          </div>
        </div>

        <div style="padding: 24px 22px;">
          <span style="display: inline-block; padding: 4px 12px; background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.38); border-radius: 999px; color: #38bdf8; font-size: 11px; font-weight: 800; letter-spacing: 0.6px; text-transform: uppercase; margin-bottom: 12px;">
            Solicitud / Ticket B2B
          </span>

          <h1 style="margin: 0 0 6px 0; font-size: 19px; font-weight: 900; color: #ffffff;">
            Ticket <span style="color: #34d399;">${ticketId}</span>
          </h1>
          <p style="margin: 0 0 18px 0; font-size: 12px; color: #94a3b8; line-height: 1.45;">
            Resumen estructurado registrado en Sensometrika para <strong style="color: #ffffff;">${razonSocial}</strong>.
          </p>

          <div style="background: #060d19; border: 1px solid #15263e; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px; font-size: 12.5px; line-height: 1.55;">
            <div style="padding: 5px 0; border-bottom: 1px solid #132238;">
              <span style="color: #94a3b8; font-weight: 700;">Empresa:</span>
              <strong style="color: #ffffff; margin-left: 6px;">${razonSocial}</strong>
            </div>
            <div style="padding: 5px 0; border-bottom: 1px solid #132238;">
              <span style="color: #94a3b8; font-weight: 700;">Contacto:</span>
              <strong style="color: #ffffff; margin-left: 6px;">${destinatarioNombre}</strong>
              <span style="color: #38bdf8;">(${correoFinal})</span>
            </div>
            <div style="padding: 5px 0; border-bottom: 1px solid #132238;">
              <span style="color: #94a3b8; font-weight: 700;">Teléfono:</span>
              <strong style="color: #e2e8f0; margin-left: 6px;">${telefonoContacto}</strong>
            </div>
            <div style="padding: 5px 0; border-bottom: 1px solid #132238;">
              <span style="color: #94a3b8; font-weight: 700;">Dotación declarada:</span>
              <strong style="color: #34d399; margin-left: 6px;">${dotacionTexto}</strong>
            </div>
            <div style="padding: 5px 0; border-bottom: 1px solid #132238;">
              <span style="color: #94a3b8; font-weight: 700;">Estimación referencial:</span>
              <strong style="color: #ffffff; margin-left: 6px;">${refMensual}</strong>
            </div>
            <div style="padding: 5px 0;">
              <span style="color: #94a3b8; font-weight: 700;">Modalidad / Reunión:</span>
              <strong style="color: #e2e8f0; margin-left: 6px;">${modalidadReunion}</strong>
              <span style="color: #94a3b8;">(${horarioReunion})</span>
            </div>
          </div>

          <div style="background: #060d19; border: 1px solid #15263e; border-radius: 12px; padding: 14px 16px;">
            <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.7px; text-transform: uppercase; color: #38bdf8; margin-bottom: 8px;">
              Módulos / Alcance Seleccionado (${modulosArr.length})
            </div>
            <ul style="list-style: none; margin: 0; padding: 0;">
              ${itemsModulosHtml}
            </ul>
          </div>
        </div>

        <div style="padding: 15px 18px; text-align: center; background: #060d19; border-top: 1px solid #15263e; font-size: 10.5px; color: #64748b;">
          Sensometrika SpA • Chile • <a href="mailto:contacto@sensometrika.com" style="color: #38bdf8; text-decoration: none;">contacto@sensometrika.com</a>
        </div>
      </div>
    </body>
    </html>
  `;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido. Utilice POST.' });
  }

  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  if (!RESEND_API_KEY) {
    return res.status(500).json({ error: 'Falta configurar RESEND_API_KEY en el servidor.' });
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const rawUrl = String(process.env.FRONTEND_URL || 'https://www.sensometrika.com').trim();
  const matchUrl = rawUrl.match(/https?:\/\/[^\s\]\)\'\"]+/);
  const cleanDomain = (matchUrl ? matchUrl[0] : 'https://www.sensometrika.com').replace(/\/+$/, '');

  try {
    const {
      tipo,
      email,
      emailDestino,
      correo_apr,
      soloEncargado,
      to,
      nombre,
      nombreApr,
      nombreTrabajador,
      trabajador,
      encargado,
      rut,
      rutTrabajador,
      rutEmpresa,
      cargo,
      plan,
      empresa,
      planNombre,
      cupos,
      codigo,
      codigoEmpresa,
      codigoCompra,
      sessionId,
      token,
      tipoDocumento,
      montoTotal,
      monto,
      vigencia,
      fechaVencimiento,
      dictamen,
      pctAptitudFinal,
      pctRiesgoFinal,
      folio,
      enlace,
      linkAcceso,
      linkInforme,
      urlValidacion,
      subject: customSubject,
      text: customText,
      detalles,
      duracion_minutos
    } = req.body || {};

    const tipoNorm = normalizarTipoCorreo(tipo);
    const rutCandidato = rutTrabajador || rut || (detalles && detalles.rutTrabajador) || '';
    const esCorreoEncargado = esCorreoEncargadoOSimulador(tipoNorm, soloEncargado);
    const esTrabajadorLink = esTipoEnlaceTrabajador(tipoNorm, { soloEncargado });
    const esDictamenB2B = esTipoInformePericial(tipoNorm);

    const rawDestinatario = esDictamenB2B || esCorreoEncargado
      ? (correo_apr || emailDestino || email || (Array.isArray(to) ? to[0] : to) || '')
      : (emailDestino || email || (esTrabajadorLink ? '' : correo_apr) || correo_apr || (Array.isArray(to) ? to[0] : to) || '');
    const correoFinal = String(rawDestinatario).trim();

    if (!correoFinal) {
      return res.status(400).json({ error: 'Falta parámetro obligatorio: email, emailDestino o correo_apr.' });
    }

    const enlaceEntrante = linkInforme || enlace || linkAcceso || urlValidacion;
    const destinatarioNombre =
      trabajador ||
      nombreTrabajador ||
      nombre ||
      encargado ||
      nombreApr ||
      (esTrabajadorLink
        ? 'Trabajador(a)'
        : (tipoNorm === 'b2b' ||
          tipoNorm === 'b2b_apr_acceso' ||
          tipoNorm === 'b2b_acceso' ||
          tipoNorm === 'consola_empresa' ||
          tipoNorm === 'riesgo_operacional' ||
          tipoNorm === 'dashboard_empresa_ro' ||
          esDictamenB2B ||
          esCorreoEncargado
          ? 'Supervisión Técnica / APR'
          : 'Evaluado'));
    const rutFinal = rutCandidato || 'N/A';

    if (esTrabajadorLink && !esCorreoEncargado && (!rutCandidato || String(rutCandidato).trim().toUpperCase() === 'N/A')) {
      return res.status(400).json({
        success: false,
        error: 'Falta RUT del trabajador para emitir una invitación nominal.'
      });
    }

    const esFlujoRiesgo = esContextoRiesgoOperacional({
      tipoNorm,
      plan,
      planNombre,
      detalles,
      enlaceEntrante
    });

    const esFlujoSensometrico =
      !esFlujoRiesgo &&
      esContextoPsicosensometrico({
        tipoNorm,
        plan,
        planNombre,
        detalles,
        enlaceEntrante
      });

    const esFlujoB2B =
      esFlujoRiesgo ||
      esFlujoSensometrico ||
      esTrabajadorLink ||
      esCorreoEncargado ||
      tipoNorm === 'b2b' ||
      tipoNorm === 'b2b_apr_acceso' ||
      tipoNorm === 'b2b_acceso' ||
      tipoNorm === 'consola_empresa' ||
      esDictamenB2B;

    const tipoToken = tipoNorm === 'demo' ? 'demo' : (esFlujoB2B ? 'b2b' : 'b2c');

    let minutosVigencia = 2880;
    if (tipoToken === 'demo') {
      minutosVigencia = 6;
    } else if (tipoToken === 'b2b') {
      minutosVigencia = 4320;
    }

    if (duracion_minutos && Number(duracion_minutos) > 0) {
      minutosVigencia = Number(duracion_minutos);
    }

    let enlaceFinal = '';
    const enlaceEntranteLimpio = typeof enlaceEntrante === 'string' ? enlaceEntrante.trim() : '';
    const enlaceApuntaAPsico = enlaceEntranteLimpio.includes('psico_sensometrico/consola_empresa');
    const codCompraConsolidado = codigoCompra || codigoEmpresa || codigo || '';
    const generatedToken = token || crypto.randomUUID();

    if (enlaceEntranteLimpio.length > 5 && !(esFlujoRiesgo && enlaceApuntaAPsico)) {
      const matchCustom = enlaceEntranteLimpio.match(/https?:\/\/[^\s\]\)\'\"]+/);
      let baseEnlace = matchCustom ? matchCustom[0] : enlaceEntranteLimpio;
      if (esTrabajadorLink) {
        baseEnlace = sanearEnlaceInvitacion(baseEnlace);
      }
      enlaceFinal = enriquecerEnlaceConParametros(baseEnlace, {
        ...(codCompraConsolidado ? { codigoCompra: String(codCompraConsolidado) } : {}),
        ...(sessionId ? { session: String(sessionId) } : {}),
        ...(empresa ? { empresa: String(empresa) } : {}),
        ...(rutEmpresa ? { rutEmpresa: String(rutEmpresa) } : {}),
        ...(cargo ? { cargo: String(cargo) } : {}),
        ...(cupos != null ? { cupos: String(cupos) } : {}),
        ...(correo_apr ? { correo_apr: String(correo_apr) } : {})
      });
    } else {
      const expiresAt = new Date(Date.now() + minutosVigencia * 60 * 1000).toISOString();

      if (SUPABASE_URL && SUPABASE_KEY) {
        try {
          const tokenResp = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/access_tokens`, {
            method: 'POST',
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${SUPABASE_KEY}`,
              'Content-Type': 'application/json',
              Prefer: 'return=representation'
            },
            body: JSON.stringify({
              token: generatedToken,
              type: tipoToken,
              email: correoFinal,
              metadata: {
                ...(detalles || {}),
                ...(codCompraConsolidado ? { codigoCompra: String(codCompraConsolidado), codigoEmpresa: String(codCompraConsolidado) } : {}),
                ...(sessionId ? { sessionId: String(sessionId) } : {}),
                ...(cargo ? { cargo: String(cargo) } : {}),
                ...(rutEmpresa ? { rutEmpresa: String(rutEmpresa) } : {}),
                ...(empresa ? { empresa: String(empresa) } : {}),
                ...(plan || planNombre ? { plan: String(plan || planNombre) } : {}),
                ...(cupos != null ? { cupos: Number(cupos) || cupos } : {})
              },
              expires_at: expiresAt
            })
          });
          if (!tokenResp.ok) {
            const errTxt = await tokenResp.text();
            console.error('Supabase rechazó inserción de token:', tokenResp.status, errTxt);
          }
        } catch (tokenErr) {
          console.error('Error insertando token en Supabase:', tokenErr);
        }
      }

      if (esTrabajadorLink && esFlujoRiesgo) {
        const qsTrabajadorRo = new URLSearchParams({
          mode: 'b2b',
          rama: 'riesgo_operacional',
          token: String(generatedToken),
          ...(sessionId ? { session: String(sessionId) } : {}),
          ...(rutFinal && rutFinal !== 'N/A' ? { rut: String(rutFinal) } : {}),
          ...(destinatarioNombre ? { nombre: String(destinatarioNombre), trabajador: String(destinatarioNombre) } : {}),
          ...(cargo ? { cargo: String(cargo) } : {}),
          ...(empresa ? { empresa: String(empresa) } : {}),
          ...(rutEmpresa ? { rutEmpresa: String(rutEmpresa) } : {}),
          ...(codCompraConsolidado ? { codigoCompra: String(codCompraConsolidado) } : {}),
          ...(correo_apr ? { correo_apr: String(correo_apr) } : {}),
          nueva_evaluacion: '1'
        });
        enlaceFinal = `${cleanDomain}/riesgo_operacional/verificacion_trabajador.html?${qsTrabajadorRo.toString()}`;
      } else if (esTrabajadorLink && esFlujoSensometrico) {
        const qsTrabajadorPsico = new URLSearchParams({
          env: 'psicosensometrico',
          mode: 'b2b',
          rama: 'psico_sensometrico',
          token: String(generatedToken),
          ...(sessionId ? { session: String(sessionId) } : {}),
          ...(rutFinal && rutFinal !== 'N/A' ? { rut: String(rutFinal) } : {}),
          ...(destinatarioNombre ? { nombre: String(destinatarioNombre), trabajador: String(destinatarioNombre) } : {}),
          ...(cargo ? { cargo: String(cargo) } : {}),
          ...(empresa ? { empresa: String(empresa) } : {}),
          ...(rutEmpresa ? { rutEmpresa: String(rutEmpresa) } : {}),
          ...(codCompraConsolidado ? { codigoCompra: String(codCompraConsolidado) } : {}),
          ...(correo_apr ? { correo_apr: String(correo_apr) } : {}),
          nueva_evaluacion: '1'
        });
        enlaceFinal = `${cleanDomain}/psico_sensometrico/verificacion_trabajador.html?${qsTrabajadorPsico.toString()}`;
      } else if (tipoToken === 'b2b') {
        if (esFlujoRiesgo) {
          const qsRiesgo = new URLSearchParams({
            rama: 'riesgo_operacional',
            mode: 'b2b',
            validado: '1',
            token: String(generatedToken),
            ...(sessionId ? { session: String(sessionId) } : {}),
            ...(empresa ? { empresa: String(empresa) } : {}),
            ...(rutEmpresa ? { rutEmpresa: String(rutEmpresa), rut: String(rutEmpresa) } : {}),
            ...(destinatarioNombre ? { apr: String(destinatarioNombre) } : {}),
            ...(correoFinal ? { correo_apr: correoFinal, correo: correoFinal } : {}),
            ...(plan || planNombre ? { plan: String(plan || planNombre) } : {}),
            ...(cupos ? { cupos: String(cupos) } : {}),
            ...(codCompraConsolidado ? { codigoCompra: String(codCompraConsolidado), orden: String(codCompraConsolidado) } : {})
          });
          enlaceFinal = `${cleanDomain}/riesgo_operacional/dashboard_empresa.html?${qsRiesgo.toString()}`;
        } else if (esFlujoSensometrico) {
          const qsSensometrico = new URLSearchParams({
            env: 'psicosensometrico',
            mode: 'b2b',
            validado: '1',
            token: String(generatedToken),
            ...(sessionId ? { session: String(sessionId) } : {}),
            ...(empresa ? { empresa: String(empresa) } : {}),
            ...(rutEmpresa ? { rut: String(rutEmpresa), rutEmpresa: String(rutEmpresa) } : {}),
            ...(destinatarioNombre ? { apr: String(destinatarioNombre) } : {}),
            ...(correoFinal ? { correo_apr: correoFinal, correo: correoFinal } : {}),
            ...(plan || planNombre ? { plan: String(plan || planNombre) } : {}),
            ...(cupos ? { cupos: String(cupos) } : {}),
            ...(codCompraConsolidado ? { codigoCompra: String(codCompraConsolidado), orden: String(codCompraConsolidado) } : {})
          });
          enlaceFinal = `${cleanDomain}/psico_sensometrico/consola_empresa.html?${qsSensometrico.toString()}`;
        } else {
          const qsConsola = new URLSearchParams({
            token: String(generatedToken),
            mode: 'b2b',
            ...(sessionId ? { session: String(sessionId) } : {}),
            ...(empresa ? { empresa: String(empresa) } : {}),
            ...(rutEmpresa ? { rut: String(rutEmpresa), rutEmpresa: String(rutEmpresa) } : {}),
            ...(destinatarioNombre ? { apr: String(destinatarioNombre) } : {}),
            ...(correoFinal ? { correo_apr: correoFinal, correo: correoFinal } : {}),
            ...(plan || planNombre ? { plan: String(plan || planNombre) } : {}),
            ...(cupos ? { cupos: String(cupos) } : {}),
            ...(codCompraConsolidado ? { codigoCompra: String(codCompraConsolidado), orden: String(codCompraConsolidado) } : {})
          });
          enlaceFinal = `${cleanDomain}/planes_b2b/consola_empresa_b2b.html?${qsConsola.toString()}`;
        }
      } else {
        enlaceFinal = `${cleanDomain}/b2c/menu_b2c.html?token=${generatedToken}&rut=${encodeURIComponent(rutFinal)}`;
      }
    }

    let asunto = '';
    let htmlContent = '';
    let plantillaUsada = 'fallback_b2c';

    if (tipoNorm === 'cotizacion_b2b') {
      plantillaUsada = 'cotizacion_b2b';
      const ticketId = (detalles && detalles.ticketId) || codigoEmpresa || codigo || `SMK-COT-${Date.now()}`;
      const razonSocial = empresa || (detalles && detalles.empresa) || 'Empresa por definir';
      const modulosArr = normalizarListaModulos(detalles && detalles.modulos, planNombre || 'Solución a medida');
      const modalidadReunion = (detalles && detalles.reunion) || 'Sin reunión';
      const horarioReunion = (detalles && detalles.horario) || 'No aplica';
      const refMensual = (detalles && detalles.referenciaMensual) || montoTotal || monto || 'A cotizar';
      const dotacionTexto = (detalles && (detalles.dotacion || detalles.cupos)) || cupos || 'Por definir';
      const telefonoContacto = (detalles && (detalles.telefono || detalles.tel)) || 'N/A';

      asunto = customSubject || `Cotización B2B ${ticketId}: ${razonSocial} — Sensometrika`;
      htmlContent = renderizarHtmlTicketB2B({
        ticketId,
        razonSocial,
        destinatarioNombre,
        correoFinal,
        telefonoContacto,
        dotacionTexto,
        modulosArr,
        refMensual,
        modalidadReunion,
        horarioReunion
      });
    } else if (esDictamenB2B) {
      plantillaUsada = 'dictamen_b2b';
      const razonSocial = empresa || (detalles && detalles.empresa) || 'Empresa Mandante';
      const rutEmpTexto = rutEmpresa || (detalles && detalles.rutEmpresa) || '--';
      const trabajadorNombre = nombreTrabajador || trabajador || nombre || 'Trabajador Evaluado';
      const cargoTexto = cargo || (detalles && detalles.cargo) || 'Operador / Conductor';
      const planInfo = describirPlanB2B(plan, { esPsico: esFlujoSensometrico, esRiesgo: esFlujoRiesgo });
      const planTexto = planNombre || planInfo.etiqueta;
      const folioTexto = folio || codigo || token || `SMK-B2B-${Date.now()}`;
      const dictamenTexto =
        dictamen ||
        (esFlujoRiesgo
          ? 'INFORME PERICIAL DE RIESGO OPERACIONAL EMITIDO'
          : (esFlujoSensometrico ? 'PASE PSICOSENSOMÉTRICO EVALUADO Y REGISTRADO' : 'EVALUACIÓN SENSOMÉTRICA REGISTRADA'));
      const esApto =
        (String(dictamenTexto).toUpperCase().includes('APTO') ||
          String(dictamenTexto).toUpperCase().includes('CONTROLADO') ||
          String(dictamenTexto).toUpperCase().includes('APROBADO')) &&
        !String(dictamenTexto).toUpperCase().includes('NO APTO') &&
        !String(dictamenTexto).toUpperCase().includes('CRÍTICO');
      const colorBadge = esApto ? '#34d399' : '#f87171';

      const metricaExtraHtml =
        pctAptitudFinal != null || pctRiesgoFinal != null
          ? `<div><span style="color: #94a3b8;">Aptitud / Riesgo:</span> <strong style="color: #e2e8f0;">${pctAptitudFinal ?? '--%'} Aptitud / ${pctRiesgoFinal ?? '--%'} Riesgo</strong></div>`
          : '';
      const vigenciaExtraHtml = fechaVencimiento || vigencia
        ? `<div><span style="color: #94a3b8;">Vigencia:</span> <strong style="color: #e2e8f0;">${fechaVencimiento || vigencia}</strong></div>`
        : '';
      const sesionExtraHtml = sessionId
        ? `<div><span style="color: #94a3b8;">Sesión:</span> <strong style="color: #94a3b8;">${sessionId}</strong></div>`
        : '';
      const validarExtraHtml = urlValidacion && urlValidacion !== enlaceFinal
        ? `<p style="font-size: 11px; color: #64748b; margin: 12px 0 0 0; word-break: break-all;">
             Verificación oficial (QR):<br>
             <a href="${urlValidacion}" target="_blank" style="color: #34d399; text-decoration: underline;">${urlValidacion}</a>
           </p>`
        : '';

      asunto =
        customSubject ||
        (esFlujoRiesgo
          ? `Informe Pericial de Riesgo Operacional · ${trabajadorNombre} (${rutFinal})`
          : (esFlujoSensometrico
            ? `Informe Psicosensométrico ${folioTexto} · ${trabajadorNombre} (${razonSocial})`
            : `Dictamen Sensométrico ${folioTexto} · ${trabajadorNombre} (${razonSocial})`));

      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"></head>
        <body style="background-color: #040810; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #f8fafc; padding: 30px 15px; margin:0;">
          <div style="max-width: 580px; margin: 0 auto; background: #091120; border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 16px; overflow: hidden; box-shadow: 0 15px 35px rgba(0,0,0,0.65);">
            <div style="padding: 24px; text-align: center; border-bottom: 1px solid #15263e; background: #060d19;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 900; letter-spacing: 2px; color: #ffffff;">SENSOMETRIKA <span style="color: #38bdf8; font-size: 14px;">B2B</span></h1>
              <p style="margin: 4px 0 0 0; font-size: 10px; color: #38bdf8; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 700;">${esFlujoRiesgo ? 'Informe Pericial · Riesgo Operacional' : (esFlujoSensometrico ? 'Notificación Pericial · Pase Psicosensométrico' : 'Notificación Pericial Sensométrica')}</p>
            </div>
            <div style="padding: 28px 24px;">
              <span style="display: inline-block; padding: 4px 12px; background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.38); border-radius: 20px; color: #38bdf8; font-size: 11px; font-weight: 800; text-transform: uppercase; margin-bottom: 14px;">
                ${esFlujoRiesgo ? 'Informe Pericial de Riesgo Operacional' : (esFlujoSensometrico ? 'Informe Psicosensométrico Consolidado' : 'Informe Sensométrico Consolidado')}
              </span>

              <h2 style="font-size: 18px; margin: 0 0 12px 0; color: #ffffff;">Informe pericial emitido para ${trabajadorNombre}</h2>
              <p style="font-size: 13px; line-height: 1.6; color: #cbd5e1; margin: 0 0 18px 0;">
                Se encuentra disponible el <strong style="color: #38bdf8;">${esFlujoRiesgo ? 'Informe Pericial de Riesgo Operacional' : (esFlujoSensometrico ? 'Informe Psicosensométrico' : 'Dictamen Sensométrico')}</strong> correspondiente a <strong style="color: #ffffff;">${razonSocial} (${rutEmpTexto})</strong>.
              </p>

              <div style="background: #060d19; border: 1px solid #15263e; border-radius: 12px; padding: 14px 16px; margin-bottom: 20px; text-align: left; font-size: 12.5px; line-height: 1.65;">
                <div><span style="color: #94a3b8;">Folio Certificado:</span> <strong style="color: #38bdf8;">${folioTexto}</strong></div>
                <div><span style="color: #94a3b8;">Trabajador / RUT:</span> <strong style="color: #ffffff;">${trabajadorNombre} (${rutFinal})</strong></div>
                <div><span style="color: #94a3b8;">Cargo Operativo:</span> <strong style="color: #e2e8f0;">${cargoTexto}</strong></div>
                <div><span style="color: #94a3b8;">Empresa / RUT:</span> <strong style="color: #ffffff;">${razonSocial} (${rutEmpTexto})</strong></div>
                <div><span style="color: #94a3b8;">Alcance:</span> <strong style="color: #e2e8f0;">${planTexto}${codCompraConsolidado ? ` · ${codCompraConsolidado}` : ''}</strong></div>
                <div><span style="color: #94a3b8;">Dictamen:</span> <strong style="color: ${colorBadge};">${dictamenTexto}</strong></div>
                ${metricaExtraHtml}
                ${vigenciaExtraHtml}
                ${sesionExtraHtml}
              </div>

              <div style="background: #0b1320; border: 1px solid #1e293b; border-radius: 12px; padding: 22px; text-align: center; margin-bottom: 18px;">
                <a href="${enlaceFinal}" target="_blank" style="display: inline-block; background: #10b981; color: #04101d; text-decoration: none; font-weight: 900; font-size: 14px; padding: 13px 28px; border-radius: 10px;">
                  ${esFlujoRiesgo ? 'Ver Informe Pericial RO →' : (esFlujoSensometrico ? 'Abrir Informe Psicosensométrico →' : 'Abrir Informe →')}
                </a>
                <p style="font-size: 11px; color: #64748b; margin: 14px 0 0 0; word-break: break-all;">
                  Enlace directo al informe pericial:<br>
                  <a href="${enlaceFinal}" target="_blank" style="color: #38bdf8; text-decoration: underline;">${enlaceFinal}</a>
                </p>
                ${validarExtraHtml}
              </div>
            </div>
            <div style="padding: 16px; text-align: center; border-top: 1px solid #15263e; background: #060d19; font-size: 10px; color: #64748b;">
              Sensometrika SpA • Evaluación Laboral • Chile • contacto@sensometrika.com
            </div>
          </div>
        </body>
        </html>
      `;
    } else if (esTrabajadorLink) {
      plantillaUsada = 'trabajador_link';
      const razonSocial = empresa || (detalles && detalles.empresa) || 'Empresa Mandante';
      const cargoTexto = cargo || (detalles && detalles.cargo) || 'Operador / Conductor';
      const planRawValor = plan || (detalles && detalles.plan) || planNombre || '';
      const planInfo = describirPlanB2B(planRawValor, { esPsico: esFlujoSensometrico, esRiesgo: esFlujoRiesgo });
      const planEtiquetaVisible =
        planNombre && !String(planNombre).toUpperCase().includes('BASICO') && !String(planNombre).toUpperCase().includes('BÁSICO')
          ? String(planNombre).trim()
          : planInfo.etiqueta;
      const planCodigoVisible = esFlujoRiesgo
        ? 'RIESGO_OPERACIONAL'
        : (esFlujoSensometrico && (!planRawValor || String(planRawValor).toUpperCase() === 'BASICO')
          ? (planNombre ? String(planNombre).trim().toUpperCase() : 'PASE_PSICOSENSOMETRICO')
          : planInfo.codigo);
      const vigenciaTexto = vigencia || '72 horas o según vigencia de sesión B2B';

      const etiquetaEvaluacion = esFlujoRiesgo
        ? 'Evaluación de Riesgo Operacional'
        : (esFlujoSensometrico ? 'Pase Psicosensométrico' : 'Evaluación Sensométrica');
      const etiquetaEvaluacionMayus = esFlujoRiesgo
        ? 'EVALUACIÓN DE RIESGO OPERACIONAL'
        : (esFlujoSensometrico ? 'PASE PSICOSENSOMÉTRICO' : 'EVALUACIÓN SENSOMÉTRICA');

      const asuntoSeguro =
        customSubject && !/demo|pase psicosensométrico — sensometrika/i.test(String(customSubject))
          ? customSubject
          : `${etiquetaEvaluacion} · ${destinatarioNombre} (${razonSocial})`;
      asunto = asuntoSeguro;

      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"></head>
        <body style="background-color: #040810; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #f8fafc; padding: 30px 15px; margin:0;">
          <div style="max-width: 580px; margin: 0 auto; background: #091120; border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 16px; overflow: hidden; box-shadow: 0 15px 35px rgba(0,0,0,0.65);">
            <div style="padding: 24px; text-align: center; border-bottom: 1px solid #15263e; background: #060d19;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 900; letter-spacing: 2px; color: #ffffff;">SENSOMETRIKA <span style="color: #38bdf8; font-size: 14px;">B2B</span></h1>
              <p style="margin: 4px 0 0 0; font-size: 10px; color: #38bdf8; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 700;">${etiquetaEvaluacionMayus} CORPORATIVO</p>
            </div>
            <div style="padding: 28px 24px;">
              <span style="display: inline-block; padding: 4px 12px; background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.38); border-radius: 20px; color: #38bdf8; font-size: 11px; font-weight: 800; text-transform: uppercase; margin-bottom: 14px;">
                ${etiquetaEvaluacion} Habilitado
              </span>

              <h2 style="font-size: 18px; margin: 0 0 12px 0; color: #ffffff;">Estimado(a) ${destinatarioNombre}:</h2>
              <p style="font-size: 13px; line-height: 1.6; color: #cbd5e1; margin: 0 0 18px 0;">
                Hemos habilitado su <strong style="color: #38bdf8;">${etiquetaEvaluacion}</strong> asignado por <strong style="color: #ffffff;">${razonSocial}</strong> (${planEtiquetaVisible} · ${vigenciaTexto}).
              </p>

              <div style="background: #060d19; border: 1px solid #15263e; border-radius: 12px; padding: 14px 16px; margin-bottom: 20px; text-align: left; font-size: 12.5px; line-height: 1.6;">
                <div><span style="color: #94a3b8;">Trabajador / RUT:</span> <strong style="color: #ffffff;">${destinatarioNombre} (${rutFinal})</strong></div>
                <div><span style="color: #94a3b8;">Cargo Asignado:</span> <strong style="color: #e2e8f0;">${cargoTexto}</strong></div>
                <div><span style="color: #94a3b8;">Empresa Mandante:</span> <strong style="color: #ffffff;">${razonSocial}</strong></div>
                <div><span style="color: #94a3b8;">Alcance / Código:</span> <strong style="color: #34d399;">${planCodigoVisible}${codCompraConsolidado ? ` · ${codCompraConsolidado}` : ''}</strong></div>
              </div>

              <div style="background: #0b1320; border: 1px solid #1e293b; border-radius: 12px; padding: 22px; text-align: center; margin-bottom: 18px;">
                <a href="${enlaceFinal}" target="_blank" style="display: inline-block; background: #10b981; color: #04101d; text-decoration: none; font-weight: 900; font-size: 14px; padding: 13px 28px; border-radius: 10px;">
                  Iniciar ${etiquetaEvaluacion} →
                </a>
                <p style="font-size: 11px; color: #64748b; margin: 14px 0 0 0; word-break: break-all;">
                  Enlace directo de respaldo:<br>
                  <a href="${enlaceFinal}" target="_blank" style="color: #38bdf8; text-decoration: underline;">${enlaceFinal}</a>
                </p>
              </div>
            </div>
            <div style="padding: 16px; text-align: center; border-top: 1px solid #15263e; background: #060d19; font-size: 10px; color: #64748b;">
              Sensometrika SpA • ${etiquetaEvaluacion} Laboral • Chile • contacto@sensometrika.com
            </div>
          </div>
        </body>
        </html>
      `;
    } else if (
      esCorreoEncargado ||
      esFlujoRiesgo ||
      tipoNorm === 'b2b' ||
      tipoNorm === 'b2b_apr_acceso' ||
      tipoNorm === 'b2b_acceso' ||
      tipoNorm === 'consola_empresa'
    ) {
      plantillaUsada = esCorreoEncargado ? 'encargado_simulador' : 'consola_b2b';
      const razonSocial = empresa || (detalles && detalles.razonSocial) || 'Empresa Acreditada';
      const rutEmpFinal = rutEmpresa || (detalles && detalles.rutEmpresa) || '--';
      const planTexto = esFlujoRiesgo
        ? (planNombre || 'Evaluación de Riesgo Operacional por Cargo (B2B)')
        : (planNombre || describirPlanB2B(plan, { esPsico: esFlujoSensometrico }).etiqueta);
      const codigoFinal = codCompraConsolidado || 'SENSE-B2B-ACTIVO';
      const docSiiTexto = tipoDocumento === 'BOLETA' ? 'Boleta Electrónica (DTE 39)' : 'Factura Electrónica (DTE 33)';
      const totalTexto = montoTotal || monto || 'Confirmado';
      const nombreConsola = esFlujoRiesgo
        ? 'Dashboard de Empresa (Riesgo Operacional)'
        : (esFlujoSensometrico ? 'Consola de Evaluación Psicosensométrica de Empresa' : 'Consola Empresa B2B');

      asunto = customSubject || `${nombreConsola} Activada: ${razonSocial} (${codigoFinal}) — Sensometrika`;
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"></head>
        <body style="background-color: #0b0f19; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #ffffff; padding: 30px 15px; margin:0;">
          <div style="max-width: 580px; margin: 0 auto; background: #0f172a; border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 16px; overflow: hidden; box-shadow: 0 15px 35px rgba(0,0,0,0.6);">
            <div style="padding: 24px; text-align: center; border-bottom: 1px solid #1e293b; background: #070d18;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 900; letter-spacing: 2px; color: #ffffff;">SENSOMETRIKA <span style="color: #10b981; font-size: 14px;">B2B</span></h1>
              <p style="margin: 4px 0 0 0; font-size: 10px; color: #94a3b8; letter-spacing: 1.5px; text-transform: uppercase;">${nombreConsola}</p>
            </div>
            <div style="padding: 28px 24px;">
              <span style="display: inline-block; padding: 4px 12px; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 20px; color: #34d399; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 14px;">
                ${esCorreoEncargado ? 'Presentación & Acceso Simulador' : 'Credenciales Corporativas Activas'}
              </span>
              <h2 style="font-size: 18px; margin: 0 0 12px 0; color: #ffffff;">Estimado(a) ${destinatarioNombre}:</h2>
              <p style="font-size: 13px; line-height: 1.6; color: #94a3b8; margin: 0 0 18px 0;">
                ${
                  typeof customText === 'string' && customText.trim()
                    ? customText.trim().replace(/\n/g, '<br>')
                    : `Hemos habilitado su <strong style="color: #ffffff;">${nombreConsola}</strong> para <strong style="color: #ffffff;">${razonSocial}</strong>.`
                }
              </p>

              <div style="background: #0b1320; border: 1px solid #1e293b; border-radius: 12px; padding: 16px; margin-bottom: 22px; text-align: left;">
                <div style="font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700;">Código de Acceso / Compra:</div>
                <div style="font-size: 16px; font-weight: 900; color: #34d399; letter-spacing: 1px; margin: 2px 0 10px 0;">${codigoFinal}</div>

                <div style="font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700;">Empresa / RUT:</div>
                <div style="font-size: 13px; font-weight: 700; color: #ffffff; margin: 2px 0 10px 0;">${razonSocial} (${rutEmpFinal})</div>

                <div style="font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700;">Plan Contratado:</div>
                <div style="font-size: 13px; font-weight: 700; color: #ffffff; margin: 2px 0 10px 0;">${planTexto}${cupos ? ` (${cupos} cupos)` : ''}</div>

                <div style="font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700;">Respaldo Tributario SII & Total:</div>
                <div style="font-size: 13px; font-weight: 700; color: #38bdf8; margin-top: 2px;">${docSiiTexto} — ${totalTexto} (IVA Inc.)</div>
              </div>

              <div style="background: #131b2e; border: 1px solid #1e293b; border-radius: 12px; padding: 22px; text-align: center; margin-bottom: 18px;">
                <p style="font-size: 12px; color: #cbd5e1; margin: 0 0 14px 0; font-weight: 600;">
                  Acceso directo a su ${nombreConsola}:
                </p>
                <a href="${enlaceFinal}" target="_blank" style="display: inline-block; background: #10b981; color: #000000; text-decoration: none; font-weight: 900; font-size: 14px; padding: 13px 28px; border-radius: 10px; box-shadow: 0 4px 15px rgba(16, 185, 129, 0.35);">
                  Ir a ${nombreConsola} →
                </a>
                <p style="font-size: 11px; color: #64748b; margin: 14px 0 0 0; word-break: break-all;">
                  Enlace directo de respaldo:<br>
                  <a href="${enlaceFinal}" target="_blank" style="color: #34d399; text-decoration: underline;">${enlaceFinal}</a>
                </p>
              </div>
            </div>
            <div style="padding: 16px; text-align: center; border-top: 1px solid #1e293b; background: #070d18; font-size: 10px; color: #64748b;">
              Sensometrika SpA • Plataforma de Calibración & Gestión Sensométrica • Chile • contacto@sensometrika.com
            </div>
          </div>
        </body>
        </html>
      `;
    } else {
      plantillaUsada = 'fallback_b2c';
      const nombrePlanTexto = planNombre || (detalles && detalles.nombrePlan) || 'Pase Psicosensométrico';
      const planUpper = String(nombrePlanTexto).toUpperCase();
      let vigenciaPorDefecto = '48 horas o hasta completar el plan';
      if (planUpper.includes('FULL')) {
        vigenciaPorDefecto = '5 días (120 hrs) o hasta completar el plan';
      } else if (planUpper.includes('PLUS')) {
        vigenciaPorDefecto = '3 días (72 hrs) o hasta completar el plan';
      }
      const vigenciaTexto = vigencia || (detalles && detalles.vigencia) || vigenciaPorDefecto;

      asunto = customSubject || `Acceso Habilitado: ${nombrePlanTexto} — Sensometrika`;
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"></head>
        <body style="background-color: #0b0f19; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #ffffff; padding: 30px 15px; margin:0;">
          <div style="max-width: 580px; margin: 0 auto; background: #0f172a; border: 1px solid rgba(56, 189, 248, 0.3); border-radius: 16px; overflow: hidden; box-shadow: 0 15px 35px rgba(0,0,0,0.6);">
            <div style="padding: 24px; text-align: center; border-bottom: 1px solid #1e293b; background: #070d18;">
              <h1 style="margin: 0; font-size: 20px; font-weight: 900; letter-spacing: 2px; color: #ffffff;">SENSOMETRIKA <span style="color: #38bdf8; font-size: 14px;">SpA</span></h1>
              <p style="margin: 4px 0 0 0; font-size: 10px; color: #94a3b8; letter-spacing: 1.5px; text-transform: uppercase;">Gabinete Sensotécnico Laboral • D.S. Nº 170 MTT</p>
            </div>
            <div style="padding: 28px 24px;">
              <span style="display: inline-block; padding: 4px 12px; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 20px; color: #34d399; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 14px;">
                Acceso Habilitado
              </span>

              <h2 style="font-size: 18px; margin: 0 0 12px 0; color: #ffffff;">¡Hola, ${destinatarioNombre}!</h2>
              <p style="font-size: 13px; line-height: 1.6; color: #94a3b8; margin: 0 0 16px 0;">
                Tu acceso para <strong style="color: #ffffff;">${nombrePlanTexto}</strong> ha sido activado exitosamente (vigencia: ${vigenciaTexto}). Ya puedes ingresar al simulador para realizar tus evaluaciones o retomar tu sesión en cualquier momento.
              </p>

              <div style="background: #0b1320; border: 1px solid #1e293b; border-radius: 10px; padding: 14px; margin-bottom: 20px; text-align: left;">
                <div style="font-size: 11px; color: #94a3b8; text-transform: uppercase; font-weight: 700; margin-bottom: 4px;">RUT Evaluado:</div>
                <div style="font-size: 13px; font-weight: 800; color: #ffffff;">${rutFinal}</div>
              </div>

              <div style="background: #131b2e; border: 1px solid #1e293b; border-radius: 12px; padding: 22px; text-align: center; margin-bottom: 24px;">
                <a href="${enlaceFinal}" target="_blank" style="display: inline-block; background: #10b981; color: #000000; text-decoration: none; font-weight: 900; font-size: 14px; padding: 13px 28px; border-radius: 10px; box-shadow: 0 4px 15px rgba(16, 185, 129, 0.35);">
                  Ingresar a Pase Psicosensométrico →
                </a>
                <p style="font-size: 11px; color: #64748b; margin: 14px 0 0 0; word-break: break-all;">
                  Si el botón no abre, haz clic directo en este enlace seguro:<br>
                  <a href="${enlaceFinal}" target="_blank" style="color: #38bdf8; text-decoration: underline;">${enlaceFinal}</a>
                </p>
              </div>
            </div>
            <div style="padding: 16px; text-align: center; border-top: 1px solid #1e293b; background: #070d18; font-size: 10px; color: #64748b;">
              Sensometrika SpA • Plataforma de Calibración & Gestión Sensométrica • Chile • contacto@sensometrika.com
            </div>
          </div>
        </body>
        </html>
      `;
    }

    const remitente = process.env.EMAIL_FROM || 'Sensometrika <notificaciones@sensometrika.com>';
    const listaBcc = correoFinal.toLowerCase() === 'contacto@sensometrika.com' ? [] : ['contacto@sensometrika.com'];

    const emailPayload = {
      from: remitente,
      to: [correoFinal],
      ...(listaBcc.length ? { bcc: listaBcc } : {}),
      subject: asunto,
      html: htmlContent,
      ...(typeof customText === 'string' && customText.trim() ? { text: customText.trim() } : {})
    };

    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(emailPayload)
    });

    const data = await resendResponse.json();

    if (!resendResponse.ok) {
      console.error('Error desde Resend:', data);
      return res.status(resendResponse.status).json({
        success: false,
        error: data.message || 'Error al enviar correo mediante Resend.',
        details: data
      });
    }

    return res.status(200).json({
      success: true,
      id: data.id,
      plantillaUsada,
      destinatario: correoFinal,
      bcc: listaBcc,
      enlaceGenerado: enlaceFinal
    });
  } catch (error) {
    console.error('Excepción al despachar correo:', error);
    return res.status(500).json({ success: false, error: error.message || 'Error interno del servidor.' });
  }
};