const crypto = require('crypto');

function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

function normRut(v = '') {
  return String(v).toUpperCase().replace(/[^0-9K]/g, '');
}

function parseBody(req) {
  if (!req || !req.body) return {};
  if (typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return {};
}

async function sbRest(baseUrl, serviceKey, path) {
  const url = `${baseUrl.replace(/\/+$/, '')}/rest/v1/${path}`;
  const resp = await fetch(url, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json'
    }
  });
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {}
  return { ok: resp.ok, status: resp.status, data };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();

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
    return res.status(500).json({ valid: false, error: 'Faltan credenciales de servidor.' });
  }

  try {
    const authHeader = String(req.headers.authorization || '');
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const bearer = bearerMatch ? bearerMatch[1].trim() : '';

    const body = parseBody(req);
    const query = req.query || {};

    const token = String(body.token || query.token || bearer || '').trim();
    const consolaReq = String(body.consola || query.consola || '').toUpperCase().trim();
    const rutReq = normRut(body.rutEmpresa || query.rutEmpresa || '');

    if (!token) {
      return res.status(401).json({ valid: false, error: 'Sesión requerida.' });
    }

    const tokenHash = sha256(token);
    const q =
      `empresa_sesiones_consola?select=id,rut_empresa_norm,email_norm,rol,consolas_permitidas,expira_en,revocado_en` +
      `&token_hash=eq.${encodeURIComponent(tokenHash)}&limit=1`;

    const resp = await sbRest(SUPABASE_URL, SUPABASE_KEY, q);

    if (!resp.ok) {
      console.error('[sesion-validar] supabase error:', resp.status, resp.data);
      return res.status(502).json({ valid: false, error: 'Error consultando sesión.' });
    }

    const sesion = Array.isArray(resp.data) ? resp.data[0] : null;
    const expMs = sesion && sesion.expira_en ? Date.parse(sesion.expira_en) : NaN;

    if (!sesion || sesion.revocado_en || Number.isNaN(expMs) || expMs <= Date.now()) {
      return res.status(401).json({ valid: false, error: 'Sesión expirada o inválida.' });
    }

    const rutSesionNorm = normRut(sesion.rut_empresa_norm);
    if (rutReq && rutSesionNorm !== rutReq) {
      return res.status(403).json({ valid: false, error: 'La sesión no corresponde a este RUT.' });
    }

    const permitidas = Array.isArray(sesion.consolas_permitidas)
      ? sesion.consolas_permitidas.map((c) => String(c).toUpperCase().trim()).filter(Boolean)
      : [];

    const rol = String(sesion.rol || '').toLowerCase().trim();
    if (consolaReq && rol !== 'superadmin') {
      if (!permitidas.length || !permitidas.includes(consolaReq)) {
        return res.status(403).json({ valid: false, error: 'Sin permiso para esta consola.' });
      }
    }

    return res.status(200).json({
      valid: true,
      actor: {
        email: sesion.email_norm,
        rol: sesion.rol,
        consolasPermitidas: permitidas,
        rutEmpresaNorm: rutSesionNorm,
        expiraEn: sesion.expira_en
      }
    });
  } catch (err) {
    console.error('[sesion-validar] excepción:', err);
    return res.status(500).json({ valid: false, error: 'Error validando sesión.' });
  }
};