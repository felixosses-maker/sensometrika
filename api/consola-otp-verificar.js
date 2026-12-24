import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function normRut(v = '') {
  return String(v).toUpperCase().replace(/[^0-9K]/g, '');
}
function normEmail(v = '') {
  return String(v).trim().toLowerCase();
}
function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  try {
    const rutNorm = normRut(req.body?.rutEmpresa || req.body?.rut);
    const emailNorm = normEmail(req.body?.email || req.body?.correo);
    const codigo = String(req.body?.codigo || '').trim();
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;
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

    // Marcar OTP consumido
    await supabase
      .from('empresa_otp_desafios')
      .update({ consumido_en: new Date().toISOString() })
      .eq('id', desafio.id);

    // Confirmar membresía activa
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

    // Crear sesión de 12 horas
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

    // Ahora sí, devolver las compras/habilitaciones del RUT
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
    return res.status(500).json({ error: 'Error al verificar código.' });
  }
}