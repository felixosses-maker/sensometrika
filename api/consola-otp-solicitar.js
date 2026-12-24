const crypto = require('crypto');

function normRut(v = '') {
  return String(v).toUpperCase().replace(/[^0-9K]/g, '');
}

function normEmail(v = '') {
  return String(v).trim().toLowerCase();
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

async function sbRest(baseUrl, serviceKey, path, { method = 'GET', body = null, prefer = null } = {}) {
  const url = `${baseUrl.replace(/\/+$/, '')}/rest/v1/${path}`;
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json'
  };
  if (prefer) headers.Prefer = prefer;

  const resp = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_) {}

  return { ok: resp.ok, status: resp.status, data: json, raw: text };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const SUPABASE_URL =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    '';
  const SUPABASE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    '';
  const RESEND_API_KEY = process.env.RESEND_API_KEY || '';

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return res.status(500).json({
      error: 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el servidor.'
    });
  }

  try {
    const body = req.body || {};
    const rutNorm = normRut(body.rutEmpresa || body.rut);
    const emailNorm = normEmail(body.email || body.correo);
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;

    if (!rutNorm || !emailNorm) {
      return res.status(400).json({ error: 'Ingresa RUT empresa y correo autorizado.' });
    }

    const qAcceso =
      `empresa_accesos?select=id,nombre_usuario,rol,estado,expira_en` +
      `&rut_empresa_norm=eq.${encodeURIComponent(rutNorm)}` +
      `&email_norm=eq.${encodeURIComponent(emailNorm)}` +
      `&estado=eq.ACTIVO&limit=1`;

    const accesoResp = await sbRest(SUPABASE_URL, SUPABASE_KEY, qAcceso);
    if (!accesoResp.ok) {
      console.error('[otp-solicitar] sb acceso error:', accesoResp.status, accesoResp.raw);
      return res.status(500).json({
        error: 'Error consultando permisos de empresa.',
        status: accesoResp.status,
        detail: String(accesoResp.raw || '').slice(0, 300)
      });
    }

    const acceso = Array.isArray(accesoResp.data) ? accesoResp.data[0] : null;

    await sbRest(SUPABASE_URL, SUPABASE_KEY, 'empresa_auditoria_acceso', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        rut_empresa_norm: rutNorm,
        email_actor: emailNorm,
        evento: 'OTP_SOLICITADO',
        detalle: { autorizado: Boolean(acceso) },
        ip_origen: ip
      }
    });

    if (!acceso || (acceso.expira_en && new Date(acceso.expira_en) < new Date())) {
      return res.status(200).json({
        success: true,
        message: 'Si el RUT y correo están autorizados, enviamos un código de 6 dígitos.'
      });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const codigoHash = sha256(`${rutNorm}:${emailNorm}:${otp}`);
    const expiraEn = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const insOtp = await sbRest(SUPABASE_URL, SUPABASE_KEY, 'empresa_otp_desafios', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        rut_empresa_norm: rutNorm,
        email_norm: emailNorm,
        codigo_hash: codigoHash,
        expira_en: expiraEn,
        ip_origen: ip
      }
    });

    if (!insOtp.ok) {
      console.error('[otp-solicitar] sb otp error:', insOtp.status, insOtp.raw);
      return res.status(500).json({
        error: 'No se pudo registrar el código OTP.',
        status: insOtp.status,
        detail: String(insOtp.raw || '').slice(0, 300)
      });
    }

    if (RESEND_API_KEY) {
      const remitente = process.env.EMAIL_FROM || 'Sensometrika <notificaciones@sensometrika.com>';
      const resendResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: remitente,
          to: [emailNorm],
          subject: `Código de acceso Consola APR: ${otp}`,
          html: `
            <div style="font-family:Arial,sans-serif;background:#040810;color:#f1f5f9;padding:24px;border-radius:10px;">
              <h2 style="color:#38bdf8;margin:0 0 8px;">Verificación de Reingreso APR</h2>
              <p>Hola ${acceso.nombre_usuario || 'Encargado APR'}, tu código de un solo uso para ingresar a las consolas del RUT <strong>${body.rutEmpresa || rutNorm}</strong> es:</p>
              <div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#4ade80;margin:16px 0;">${otp}</div>
              <p style="font-size:12px;color:#94a3b8;">Válido por 10 minutos. Si no solicitaste este ingreso, ignora este correo.</p>
            </div>
          `
        })
      });

      if (!resendResp.ok) {
        const errTxt = await resendResp.text();
        console.error('[otp-solicitar] Resend error:', resendResp.status, errTxt);
        return res.status(502).json({
          error: 'No se pudo despachar el correo OTP.',
          status: resendResp.status,
          detail: String(errTxt || '').slice(0, 300)
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Si el RUT y correo están autorizados, enviamos un código de 6 dígitos.'
    });
  } catch (err) {
    console.error('[otp-solicitar] excepción:', err);
    return res.status(500).json({
      error: 'Error al solicitar código de acceso.',
      detail: err && err.message ? err.message : String(err)
    });
  }
};