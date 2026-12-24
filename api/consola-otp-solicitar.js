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
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;

    if (!rutNorm || !emailNorm) {
      return res.status(400).json({ error: 'Ingresa RUT empresa y correo autorizado.' });
    }

    // Buscar membresía activa
    const { data: acceso } = await supabase
      .from('empresa_accesos')
      .select('id, nombre_usuario, rol, estado, expira_en')
      .eq('rut_empresa_norm', rutNorm)
      .eq('email_norm', emailNorm)
      .eq('estado', 'ACTIVO')
      .maybeSingle();

    // Registrar auditoría
    await supabase.from('empresa_auditoria_acceso').insert({
      rut_empresa_norm: rutNorm,
      email_actor: emailNorm,
      evento: 'OTP_SOLICITADO',
      detalle: { autorizado: Boolean(acceso) },
      ip_origen: ip
    });

    // Respuesta neutra si no existe o expiró (evita enumeración de correos/RUT)
    if (!acceso || (acceso.expira_en && new Date(acceso.expira_en) < new Date())) {
      return res.status(200).json({
        success: true,
        message: 'Si el RUT y correo están autorizados, enviamos un código de 6 dígitos.'
      });
    }

    // Generar OTP 6 dígitos
    const otp = String(crypto.randomInt(100000, 999999));
    const codigoHash = sha256(`${rutNorm}:${emailNorm}:${otp}`);
    const expiraEn = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await supabase.from('empresa_otp_desafios').insert({
      rut_empresa_norm: rutNorm,
      email_norm: emailNorm,
      codigo_hash: codigoHash,
      expira_en: expiraEn,
      ip_origen: ip
    });

    // Enviar correo con Resend
    if (process.env.RESEND_API_KEY) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: 'Sensometrika <contacto@sensometrika.com>',
          to: [emailNorm],
          subject: `Código de acceso Consola APR: ${otp}`,
          html: `
            <div style="font-family:Arial,sans-serif;background:#040810;color:#f1f5f9;padding:24px;border-radius:10px;">
              <h2 style="color:#38bdf8;margin:0 0 8px;">Verificación de Reingreso APR</h2>
              <p>Hola ${acceso.nombre_usuario || 'Encargado APR'}, tu código de un solo uso para ingresar a las consolas del RUT <strong>${req.body?.rutEmpresa || rutNorm}</strong> es:</p>
              <div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#4ade80;margin:16px 0;">${otp}</div>
              <p style="font-size:12px;color:#94a3b8;">Válido por 10 minutos. Si no solicitaste este ingreso, ignora este correo.</p>
            </div>
          `
        })
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Si el RUT y correo están autorizados, enviamos un código de 6 dígitos.'
    });
  } catch (err) {
    return res.status(500).json({ error: 'Error al solicitar código de acceso.' });
  }
}