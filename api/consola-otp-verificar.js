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

function filtrarComprasPorConsola(comprasRaw, consolasPermitidas) {
  const permitidas = Array.isArray(consolasPermitidas)
    ? consolasPermitidas.map((c) => String(c).toUpperCase().trim()).filter(Boolean)
    : [];

  if (!permitidas.length) return comprasRaw;

  return comprasRaw.filter((row) => {
    const tipo = String(row.tipo_evaluacion || '').toUpperCase();
    if (tipo.includes('RIESGO')) return permitidas.includes('RO');
    if (tipo.includes('PSICO')) return permitidas.includes('PSICO');
    if (tipo.includes('SENSOMETRICA')) {
      return permitidas.includes('B2B') || permitidas.includes('SENSOMETRICA');
    }
    return true;
  });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });

  const SUPABASE_URL =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    '';
  const SUPABASE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    '';

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return res.status(500).json({
      error: 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el servidor.'
    });
  }

  try {
    const body = req.body || {};
    const rutNorm = normRut(body.rutEmpresa || body.rut);
    const emailNorm = normEmail(body.email || body.correo);
    const codigo = String(body.codigo || '').trim();
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;
    const ua = String(req.headers['user-agent'] || '').slice(0, 300);

    if (!rutNorm || !emailNorm || !/^\d{6}$/.test(codigo)) {
      return res.status(400).json({ error: 'Datos inválidos. Ingresa el código de 6 dígitos.' });
    }

    const qDesafio =
      `empresa_otp_desafios?select=*` +
      `&rut_empresa_norm=eq.${encodeURIComponent(rutNorm)}` +
      `&email_norm=eq.${encodeURIComponent(emailNorm)}` +
      `&consumido_en=is.null&order=creado_en.desc&limit=1`;

    const desafioResp = await sbRest(SUPABASE_URL, SUPABASE_KEY, qDesafio);
    const desafio = Array.isArray(desafioResp.data) ? desafioResp.data[0] : null;

    if (
      !desafio ||
      new Date(desafio.expira_en) < new Date() ||
      Number(desafio.intentos || 0) >= Number(desafio.max_intentos || 5)
    ) {
      await sbRest(SUPABASE_URL, SUPABASE_KEY, 'empresa_auditoria_acceso', {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          rut_empresa_norm: rutNorm,
          email_actor: emailNorm,
          evento: 'OTP_FALLIDO',
          detalle: { motivo: !desafio ? 'sin_desafio' : 'expirado_o_bloqueado' },
          ip_origen: ip
        }
      });
      return res.status(401).json({ error: 'Código inválido o expirado. Solicita uno nuevo.' });
    }

    const esperadoHash = sha256(`${rutNorm}:${emailNorm}:${codigo}`);
    if (esperadoHash !== desafio.codigo_hash) {
      const nuevosIntentos = Number(desafio.intentos || 0) + 1;
      await sbRest(
        SUPABASE_URL,
        SUPABASE_KEY,
        `empresa_otp_desafios?id=eq.${encodeURIComponent(desafio.id)}`,
        {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { intentos: nuevosIntentos }
        }
      );

      await sbRest(SUPABASE_URL, SUPABASE_KEY, 'empresa_auditoria_acceso', {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          rut_empresa_norm: rutNorm,
          email_actor: emailNorm,
          evento: 'OTP_FALLIDO',
          detalle: { motivo: 'codigo_incorrecto', intento: nuevosIntentos },
          ip_origen: ip
        }
      });
      return res.status(401).json({ error: 'Código incorrecto.' });
    }

    await sbRest(
      SUPABASE_URL,
      SUPABASE_KEY,
      `empresa_otp_desafios?id=eq.${encodeURIComponent(desafio.id)}`,
      {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { consumido_en: new Date().toISOString() }
      }
    );

    const qAcceso =
      `empresa_accesos?select=rol,consolas_permitidas,nombre_usuario,expira_en` +
      `&rut_empresa_norm=eq.${encodeURIComponent(rutNorm)}` +
      `&email_norm=eq.${encodeURIComponent(emailNorm)}` +
      `&estado=eq.ACTIVO&limit=1`;

    const accesoResp = await sbRest(SUPABASE_URL, SUPABASE_KEY, qAcceso);
    const acceso = Array.isArray(accesoResp.data) ? accesoResp.data[0] : null;

    if (!acceso || (acceso.expira_en && new Date(acceso.expira_en) < new Date())) {
      return res.status(403).json({ error: 'Acceso revocado, expirado o no autorizado.' });
    }

    const sessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(sessionToken);
    const expiraEn = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

    const insSesion = await sbRest(SUPABASE_URL, SUPABASE_KEY, 'empresa_sesiones_consola', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        token_hash: tokenHash,
        rut_empresa_norm: rutNorm,
        email_norm: emailNorm,
        rol: acceso.rol,
        consolas_permitidas: acceso.consolas_permitidas,
        expira_en: expiraEn,
        ip_origen: ip,
        user_agent: ua
      }
    });

    if (!insSesion.ok) {
      console.error('[otp-verificar] error creando sesión:', insSesion.status, insSesion.raw);
      return res.status(500).json({ error: 'No se pudo crear la sesión de consola.' });
    }

    await sbRest(SUPABASE_URL, SUPABASE_KEY, 'empresa_auditoria_acceso', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        rut_empresa_norm: rutNorm,
        email_actor: emailNorm,
        evento: 'LOGIN_OK',
        detalle: { rol: acceso.rol, consolas: acceso.consolas_permitidas },
        ip_origen: ip
      }
    });

    const qCompras =
      `habilitaciones_evaluaciones?select=id,empresa,codigo_compra,tipo_evaluacion,estado,rut_empresa_normalizado,rut_empresa_display,session_id,created_at` +
      `&rut_empresa_normalizado=eq.${encodeURIComponent(rutNorm)}` +
      `&estado=in.(DISPONIBLE,EN_CURSO)` +
      `&order=created_at.desc`;

    const comprasResp = await sbRest(SUPABASE_URL, SUPABASE_KEY, qCompras);
    if (!comprasResp.ok) {
      console.error('[otp-verificar] error habilitaciones:', comprasResp.status, comprasResp.raw);
    }

    const comprasRaw = Array.isArray(comprasResp.data) ? comprasResp.data : [];
    const compras = filtrarComprasPorConsola(comprasRaw, acceso.consolas_permitidas);

    return res.status(200).json({
      success: true,
      sessionToken,
      expiraEn,
      actor: {
        email: emailNorm,
        nombre: acceso.nombre_usuario,
        rol: acceso.rol,
        consolasPermitidas: acceso.consolas_permitidas
      },
      compras
    });
  } catch (err) {
    console.error('[otp-verificar] excepción:', err);
    return res.status(500).json({
      error: 'Error al verificar código.',
      detail: err && err.message ? err.message : String(err)
    });
  }
};