module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const accessToken = process.env.MP_ACCESS_TOKEN;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!accessToken || !supabaseUrl || !serviceKey) {
    console.error('Faltan variables de entorno en /api/webhook-pago.');
    return res.status(500).json({ error: 'Configuración incompleta en servidor.' });
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const topic = req.query.topic || req.query.type || body.type || '';
    const paymentId =
      req.query['data.id'] ||
      req.query.id ||
      body?.data?.id ||
      body?.id ||
      '';

    if (topic && String(topic) !== 'payment' && !paymentId) {
      return res.status(200).json({ ok: true, ignored: topic });
    }

    if (!paymentId) {
      return res.status(200).json({ ok: true, ignored: 'sin_payment_id' });
    }

    // Consultar estado real del pago en Mercado Pago
    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    const pago = await mpRes.json();

    if (!mpRes.ok || !pago || !pago.id) {
      console.error('Error consultando pago en MP:', pago);
      return res.status(502).json({ error: 'No se pudo verificar el pago en Mercado Pago.' });
    }

    const meta = pago.metadata || {};
    const ordenId = String(pago.external_reference || meta.orden_id || `MP-${pago.id}`).trim();
    const montoTotal = Math.round(Number(pago.transaction_amount || 0));
    const montoNeto = Math.round(montoTotal / 1.19);
    const montoIva = montoTotal - montoNeto;

    let estadoPago = 'PENDIENTE';
    if (pago.status === 'approved') estadoPago = 'APROBADO';
    else if (pago.status === 'rejected' || pago.status === 'cancelled') estadoPago = 'RECHAZADO';
    else if (pago.status === 'refunded' || pago.status === 'charged_back') estadoPago = 'REEMBOLSADO';

    const docTrib = String(meta.tipo_documento || (meta.segmento === 'b2b' ? 'FACTURA' : 'BOLETA')).toUpperCase();
    const tipoDte = docTrib === 'BOLETA' ? 39 : 33;

    const registro = {
      orden_id: ordenId,
      pasarela: 'mercadopago',
      referencia_externa: String(pago.id),
      segmento: meta.segmento === 'b2b' ? 'b2b' : 'b2c',
      rama: meta.env || meta.segmento || 'b2b',
      session_id: meta.session_id || null,
      codigo_compra: ordenId,
      plan_id: meta.plan_id || null,
      nombre_plan: meta.nombre_plan || null,
      cupos: Number(meta.cupos || 0) || 0,
      estado_pago: estadoPago,
      moneda: pago.currency_id || 'CLP',
      monto_neto: montoNeto,
      monto_iva: montoIva,
      monto_total: montoTotal,
      pagado_en: estadoPago === 'APROBADO' ? (pago.date_approved || new Date().toISOString()) : null,
      tipo_dte: tipoDte,
      receptor_rut: meta.receptor_rut || null,
      receptor_razon_social: meta.receptor_razon_social || null,
      receptor_giro: meta.receptor_giro || null,
      receptor_direccion: meta.receptor_direccion || null,
      receptor_comuna: meta.receptor_comuna || null,
      receptor_email: meta.receptor_correo || pago.payer?.email || null,
      estado_sii: estadoPago === 'APROBADO' ? 'PENDIENTE_EMISION' : 'NO_APLICA',
      sii_verificacion_folio: '18082536',
      metadata: {
        ...meta,
        mp_status: pago.status,
        mp_status_detail: pago.status_detail,
        mp_payment_method: pago.payment_method_id
      }
    };

    const sbRes = await fetch(`${supabaseUrl}/rest/v1/ordenes_pago?on_conflict=orden_id`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(registro)
    });

    if (!sbRes.ok) {
      const errTxt = await sbRes.text();
      console.error('Error guardando orden en Supabase:', errTxt);
      return res.status(500).json({ error: 'Error al persistir orden en Supabase.' });
    }

    return res.status(200).json({ ok: true, orden_id: ordenId, estado_pago: estadoPago });
  } catch (err) {
    console.error('Excepción en /api/webhook-pago:', err);
    return res.status(500).json({ error: 'Error interno en webhook.' });
  }
};