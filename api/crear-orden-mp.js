module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,POST');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido. Utilice POST.' });
  }

  try {
    const accessToken = process.env.MP_ACCESS_TOKEN;
    if (!accessToken) {
      console.error('Falta la variable de entorno MP_ACCESS_TOKEN en Vercel.');
      return res.status(500).json({ error: 'Configuración de pasarela incompleta en el servidor.' });
    }

    const {
      planId,
      nombrePlan,
      monto,
      email,
      rut,
      nombre,
      rol,
      tipoDte,
      tipoDocumento,
      razonSocial,
      rutEmpresa,
      giro,
      direccion,
      comuna,
      cargo,
      datosTributarios,
      metadata: extraMetadata
    } = req.body || {};

    const montoNumerico = Math.round(Number(monto));
    if (!Number.isFinite(montoNumerico) || montoNumerico <= 0 || !email) {
      return res.status(400).json({ error: 'Faltan parámetros obligatorios válidos: monto y email.' });
    }

    const ordenId = `SMK-${Date.now()}`;

    const host = req.headers.host || 'www.sensometrika.com';
    const esLocal = host.includes('localhost') || host.includes('127.0.0.1');
    const baseUrl = esLocal ? `http://${host}` : 'https://www.sensometrika.com';

    const segmento = (
      rol === 'empresa' ||
      rol === 'b2b' ||
      extraMetadata?.env === 'psicosensometrico' ||
      extraMetadata?.env === 'riesgo_operacional' ||
      extraMetadata?.env === 'b2b' ||
      (planId && String(planId).toLowerCase().includes('b2b'))
    ) ? 'b2b' : 'b2c';

    const rawDoc = tipoDocumento || tipoDte || datosTributarios?.tipoDocumento || datosTributarios?.tipoDte || (segmento === 'b2b' ? 'FACTURA' : 'BOLETA');
    const docTrib = String(rawDoc).toUpperCase();
    const tipoDteNum = docTrib === 'BOLETA' ? 39 : 33;

    const tribRut = datosTributarios?.rut || datosTributarios?.rutEmpresa || rutEmpresa || rut || '';
    const tribRazon = datosTributarios?.razonSocial || razonSocial || nombre || '';
    const tribGiro = datosTributarios?.giro || giro || (docTrib === 'FACTURA' ? '' : 'Consumidor Final');
    const tribDireccion = datosTributarios?.direccion || direccion || '';
    const tribComuna = datosTributarios?.comuna || comuna || '';

    const qsExtra = new URLSearchParams();
    if (extraMetadata?.session) qsExtra.set('session', String(extraMetadata.session));
    if (extraMetadata?.cupos) qsExtra.set('cupos', String(extraMetadata.cupos));
    const extraSuffix = qsExtra.toString() ? `&${qsExtra.toString()}` : '';

    const rutLimpio = rut ? String(rut).replace(/[^0-9kK]/g, '') : '';
    const payer = {
      email: String(email).trim(),
      ...(nombre ? { name: String(nombre).trim() } : {}),
      ...(rutLimpio ? { identification: { type: 'RUT', number: rutLimpio } } : {})
    };

    const metadataOrden = {
      orden_id: ordenId,
      segmento,
      env: extraMetadata?.env || segmento,
      perfil_cargo: extraMetadata?.perfilCargo || '',
      cargo_evaluado: extraMetadata?.cargo || cargo || '',
      cupos: Number(extraMetadata?.cupos || 0) || 0,
      session_id: extraMetadata?.session || '',
      plan_id: planId || '',
      nombre_plan: nombrePlan || '',
      tipo_documento: docTrib,
      receptor_rut: tribRut,
      receptor_razon_social: tribRazon,
      receptor_giro: tribGiro,
      receptor_direccion: tribDireccion,
      receptor_comuna: tribComuna,
      cargo_responsable: cargo || '',
      receptor_correo: String(email).trim()
    };

    const preferencia = {
      items: [
        {
          id: ordenId,
          title: `Sensometrika: ${nombrePlan || 'Evaluación Psicomotriz'}`,
          description: `Modalidad ${segmento.toUpperCase()} • Documento SII: ${docTrib}`,
          quantity: 1,
          currency_id: 'CLP',
          unit_price: montoNumerico
        }
      ],
      payer,
      external_reference: ordenId,
      metadata: metadataOrden,
      ...(esLocal ? {} : { notification_url: `${baseUrl}/api/webhook-pago` }),
      back_urls: {
        success: `${baseUrl}/pago_resultado.html?status=approved&orden=${ordenId}&seg=${segQuery(segmento)}&doc=${docTrib}${extraSuffix}`,
        failure: `${baseUrl}/pago_resultado.html?status=failure&orden=${ordenId}&seg=${segQuery(segmento)}`,
        pending: `${baseUrl}/pago_resultado.html?status=pending&orden=${ordenId}&seg=${segQuery(segmento)}`
      },
      ...(esLocal ? {} : { auto_return: 'approved' }),
      statement_descriptor: 'SENSOMETRIKA'
    };

    const mpResponse = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(preferencia)
    });

    const data = await mpResponse.json();

    if (!mpResponse.ok || !data.init_point) {
      console.error('Error desde API Mercado Pago:', data);
      return res.status(400).json({
        error: data.message || 'No se pudo generar la orden en Mercado Pago.',
        detalle: data.cause || null
      });
    }

    // Registro inicial en Supabase (no bloquea el checkout si falla)
    await registrarOrdenInicialSupabase({
      ordenId,
      segmento,
      metadataOrden,
      montoTotal: montoNumerico,
      tipoDte: tipoDteNum,
      preferenceId: data.id
    });

    return res.status(200).json({
      url: data.init_point,
      init_point: data.init_point,
      preferenceId: data.id,
      ordenId
    });
  } catch (error) {
    console.error('Excepción interna en /api/crear-orden-mp:', error);
    return res.status(500).json({ error: 'Error interno al conectar con Mercado Pago.' });
  }
};

function segQuery(seg) {
  return seg === 'b2b' ? 'b2b' : 'b2c';
}

async function registrarOrdenInicialSupabase({ ordenId, segmento, metadataOrden, montoTotal, tipoDte, preferenceId }) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return;

  const montoNeto = Math.round(montoTotal / 1.19);
  const montoIva = montoTotal - montoNeto;

  try {
    await fetch(`${supabaseUrl}/rest/v1/ordenes_pago?on_conflict=orden_id`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal'
      },
      body: JSON.stringify({
        orden_id: ordenId,
        pasarela: 'mercadopago',
        segmento,
        rama: metadataOrden.env || segmento,
        session_id: metadataOrden.session_id || null,
        codigo_compra: ordenId,
        plan_id: metadataOrden.plan_id || null,
        nombre_plan: metadataOrden.nombre_plan || null,
        cupos: metadataOrden.cupos || 0,
        estado_pago: 'PENDIENTE',
        moneda: 'CLP',
        monto_neto: montoNeto,
        monto_iva: montoIva,
        monto_total: montoTotal,
        tipo_dte: tipoDte,
        receptor_rut: metadataOrden.receptor_rut || null,
        receptor_razon_social: metadataOrden.receptor_razon_social || null,
        receptor_giro: metadataOrden.receptor_giro || null,
        receptor_direccion: metadataOrden.receptor_direccion || null,
        receptor_comuna: metadataOrden.receptor_comuna || null,
        receptor_email: metadataOrden.receptor_correo || null,
        estado_sii: 'PENDIENTE_EMISION',
        sii_verificacion_folio: '18082536',
        metadata: { ...metadataOrden, preference_id: preferenceId }
      })
    });
  } catch (err) {
    console.warn('No se pudo pre-registrar orden en Supabase:', err.message);
  }
}