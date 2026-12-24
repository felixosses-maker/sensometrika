const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

function normRut(v = '') {
  return String(v).toUpperCase().replace(/[^0-9K]/g, '');
}
function normEmail(v = '') {
  return String(v).trim().toLowerCase();
}
function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return res.status(500).json({ error: 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el servidor.' });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const body = req.body || {};
    const rutNorm = normRut(body.rutEmpresa || body.rut);
    const emailNorm = normEmail(body.email || body.correo);
    const codigo = String(body.codigo || '').trim();
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;
    const ua = String(req.headers['user-agent'] || '').slice(0, 300);

    if (!rutNorm || !emailNorm || !/^\d{6}$/.test(codigo)) {
      return res.status(400).json({ error: 'Datos inválidos. Ingresa el código de 6 dígitos.' });
    }

    const { data: desafio } = await supabase
      .from('empresa_otp_desafios')
      .select('*')
      .eq('rut_empresa_norm', rutNorm)
      .eq('email_norm', emailNorm)
      .is('consumido_en', null)
      .order('creado_en', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!desafio || new Date(desafio.expira_en) < new Date() || desafio.intentos >= desafio.max_intentos) {
      await supabase.from('empresa_auditoria_acceso').insert({
        rut_empresa_norm: rutNorm,
        email_actor: emailNorm,
        evento: 'OTP_FALLIDO',
        detalle: { motivo: !desafio ? 'sin_desafio' : 'expirado_o_bloqueado' },
        ip_origen: ip
      });
      return res.status(401).json({ error: 'Código inválido o expirado. Solicita uno nuevo.' });
    }

    const esperadoHash = sha256(`${rutNorm}:${emailNorm}:${codigo}`);
    if (esperadoHash !== desafio.codigo_hash) {
      await supabase
        .from('empresa_otp_desafios')
        .update({ intentos: desafio.intentos + 1 })
        .eq('id', desafio.id);

      await supabase.from('empresa_auditoria_acceso').insert({
        rut_empresa_norm: rutNorm,
        email_actor: emailNorm,
        evento: 'OTP_FALLIDO',
        detalle: { motivo: 'codigo_incorrecto', intento: desafio.intentos + 1 },
        ip_origen: ip
      });
      return res.status(401).json({ error: 'Código incorrecto.' });
    }

    await supabase
      .from('empresa_otp_desafios')
      .update({ consumido_en: new Date().toISOString() })
      .eq('id', desafio.id);

    const { data: acceso } = await supabase
      .from('empresa_accesos')
      .select('rol, consolas_permitidas, nombre_usuario')
      .eq('rut_empresa_norm', rutNorm)
      .eq('email_norm', emailNorm)
      .eq('estado', 'ACTIVO')
      .maybeSingle();

    if (!acceso) {
      return res.status(403).json({ error: 'Acceso revocado o no autorizado.' });
    }

    const sessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(sessionToken);
    const expiraEn = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

    await supabase.from('empresa_sesiones_consola').insert({
      token_hash: tokenHash,
      rut_empresa_norm: rutNorm,
      email_norm: emailNorm,
      rol: acceso.rol,
      consolas_permitidas: acceso.consolas_permitidas,
      expira_en: expiraEn,
      ip_origen: ip,
      user_agent: ua
    });

    await supabase.from('empresa_auditoria_acceso').insert({
      rut_empresa_norm: rutNorm,
      email_actor: emailNorm,
      evento: 'LOGIN_OK',
      detalle: { rol: acceso.rol, consolas: acceso.consolas_permitidas },
      ip_origen: ip
    });

    const { data: compras } = await supabase
      .from('habilitaciones_evaluaciones')
      .select('id, empresa, codigo_compra, tipo_evaluacion, estado, session_id, created_at')
      .eq('rut_empresa_normalizado', rutNorm)
      .order('created_at', { ascending: false });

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
      compras: compras || []
    });
  } catch (err) {
    console.error('[otp-verificar] excepción:', err);
    return res.status(500).json({ error: 'Error al verificar código.' });
  }
};