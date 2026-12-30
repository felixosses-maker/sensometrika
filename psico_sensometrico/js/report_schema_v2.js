(function (global) {
  'use strict';

  function crearPlantillaBaseV2() {
    return {
      schema_version: 'smk.psico.report.v2',
      modalidad: 'simulacion_b2b',
      folio: '',
      session_id: '',
      codigo_compra: '',
      perfil_cargo: 'conductor_combustible_a5',
      consolidado: {
        aptitud_pct: null,
        riesgo_pct: null,
        cobertura_pct: 0,
        dictamen: 'PENDIENTE',
        validez_sesion: 'PENDIENTE'
      },
      modulos: [
        {
          id: 'test_cargo',
          titulo: 'Test Conductual y de Criterio por Cargo',
          categoria: 'tamizaje_conductual',
          estado: 'PENDIENTE',
          score: null,
          umbral_minimo: 75,
          semaforo: 'NEUTRO',
          metricas: {},
          subescalas: [],
          observacion: ''
        },
        {
          id: 'reactimetro',
          titulo: 'Tiempo de Reacción y Atención',
          categoria: 'psicomotor',
          estado: 'PENDIENTE',
          score: null,
          umbral_minimo: 70,
          semaforo: 'NEUTRO',
          metricas: {},
          observacion: ''
        },
        {
          id: 'epworth_fatiga',
          titulo: 'Tamizaje de Somnolencia y Fatiga',
          categoria: 'fatiga',
          estado: 'PENDIENTE',
          score: null,
          umbral_minimo: 70,
          semaforo: 'NEUTRO',
          metricas: {},
          observacion: ''
        },
        {
          id: 'complemento_clinico',
          titulo: 'Visión y Audiometría Clínica',
          categoria: 'derivacion_externa',
          estado: 'NO_APLICABLE_SIMULADOR',
          score: null,
          umbral_minimo: null,
          semaforo: 'NEUTRO',
          metricas: {},
          observacion: 'Requiere examen presencial en centro acreditado (Snellen, campo visual y audiometría).'
        }
      ]
    };
  }

  function construirReportePsicoV2(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const base = crearPlantillaBaseV2();

    return {
      ...base,
      modalidad: src.modalidad || base.modalidad,
      folio: src.folio || '',
      session_id: src.session_id || src.sessionId || '',
      codigo_compra: src.codigo_compra || src.codigoCompra || '',
      perfil_cargo: src.perfil_cargo || base.perfil_cargo,
      consolidado: {
        ...base.consolidado,
        ...(src.consolidado || {})
      },
      modulos: Array.isArray(src.modulos) && src.modulos.length ? src.modulos : base.modulos
    };
  }

  global.SMK_REPORT_SCHEMA_V2 = {
    crearPlantillaBaseV2,
    construirReportePsicoV2
  };
})(typeof window !== 'undefined' ? window : globalThis);