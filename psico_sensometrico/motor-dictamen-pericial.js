/**
 * SENSOMETRIKA | Motor de Análisis Pericial y Dictamen Psicosensométrico B2B
 * Cruza: Módulos Psicosensométricos + Test Factores Humanos + Biometría (CP1-CP3) + HDV
 */
(function (global) {
  "use strict";

  const UMBRALES_POR_PERFIL = {
    bus_interurbano: {
      etiqueta: "Conductor Bus Interurbano",
      requiereHdv: true,
      pesos: { psicomotriz: 0.45, cognitivoVigilancia: 0.30, factoresHumanos: 0.15, hdvHistorial: 0.10 },
      limites: {
        reactimetroMaxMs: 420,
        palancasMinPct: 75,
        punteoMinPct: 75,
        vigilanciaMaxMs: 430,
        vigilanciaMaxLapsos: 2,
        cargaDualMinPct: 75,
        cargaDualMaxAudioMs: 540,
        testMinGlobalPct: 75
      }
    },
    conductor: {
      etiqueta: "Conductor Profesional / Forestal",
      requiereHdv: true,
      pesos: { psicomotriz: 0.45, cognitivoVigilancia: 0.25, factoresHumanos: 0.20, hdvHistorial: 0.10 },
      limites: {
        reactimetroMaxMs: 450,
        palancasMinPct: 70,
        punteoMinPct: 70,
        vigilanciaMaxMs: 450,
        vigilanciaMaxLapsos: 3,
        cargaDualMinPct: 70,
        cargaDualMaxAudioMs: 580,
        testMinGlobalPct: 70
      }
    },
    maquinaria_forestal: {
      etiqueta: "Operador Maquinaria Forestal",
      requiereHdv: false,
      pesos: { psicomotriz: 0.50, cognitivoVigilancia: 0.30, factoresHumanos: 0.20, hdvHistorial: 0.00 },
      limites: {
        reactimetroMaxMs: 440,
        palancasMinPct: 78,
        punteoMinPct: 78,
        vigilanciaMaxMs: 440,
        vigilanciaMaxLapsos: 2,
        cargaDualMinPct: 78,
        cargaDualMaxAudioMs: 520,
        testMinGlobalPct: 72
      }
    },
    jefe_brigada: {
      etiqueta: "Jefe / Supervisor Brigada",
      requiereHdv: false,
      pesos: { psicomotriz: 0.30, cognitivoVigilancia: 0.40, factoresHumanos: 0.30, hdvHistorial: 0.00 },
      limites: {
        reactimetroMaxMs: 460,
        palancasMinPct: 70,
        punteoMinPct: 70,
        vigilanciaMaxMs: 430,
        vigilanciaMaxLapsos: 2,
        cargaDualMinPct: 74,
        cargaDualMaxAudioMs: 510,
        testMinGlobalPct: 75
      }
    },
    brigadista: {
      etiqueta: "Brigadista Forestal",
      requiereHdv: false,
      pesos: { psicomotriz: 0.40, cognitivoVigilancia: 0.35, factoresHumanos: 0.25, hdvHistorial: 0.00 },
      limites: {
        reactimetroMaxMs: 470,
        palancasMinPct: 68,
        punteoMinPct: 68,
        vigilanciaMaxMs: 460,
        vigilanciaMaxLapsos: 3,
        cargaDualMinPct: 70,
        cargaDualMaxAudioMs: 580,
        testMinGlobalPct: 70
      }
    }
  };

  function numSafe(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(val, min = 0, max = 100) {
    const n = numSafe(val, min);
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function normalizarDimensiones(rawDims) {
    if (!rawDims) return [];
    if (Array.isArray(rawDims)) {
      return rawDims
        .filter((d) => d && typeof d === "object")
        .map((d) => ({
          nombre: String(d.nombre || d.label || d.eje || d.codigo || "Dimensión").trim(),
          porcentaje: numSafe(d.porcentaje ?? d.puntaje ?? d.valor ?? d.score ?? d.pct, 0)
        }));
    }
    if (typeof rawDims === "object") {
      return Object.entries(rawDims).map(([k, v]) => ({
        nombre: k,
        porcentaje: typeof v === "object" && v !== null
          ? numSafe(v.porcentaje ?? v.puntaje ?? v.valor ?? v.score ?? v.pct, 0)
          : numSafe(v, 0)
      }));
    }
    return [];
  }

  function resolverConfigPerfil(perfilRaw, cargoRaw) {
    const txt = `${String(perfilRaw || "")} ${String(cargoRaw || "")}`.toLowerCase();
    if (txt.includes("bus") || txt.includes("interurbano")) return UMBRALES_POR_PERFIL.bus_interurbano;
    if (txt.includes("maquinaria") || txt.includes("operador") || txt.includes("skidder") || txt.includes("harvester")) return UMBRALES_POR_PERFIL.maquinaria_forestal;
    if (txt.includes("jefe") || txt.includes("supervisor")) return UMBRALES_POR_PERFIL.jefe_brigada;
    if (txt.includes("brigadista") || txt.includes("motosierrista")) return UMBRALES_POR_PERFIL.brigadista;
    return UMBRALES_POR_PERFIL.conductor;
  }

  function analizarBiometria(biometria = {}) {
    const bio = biometria && typeof biometria === "object" ? biometria : {};
    const hallazgos = [];
    const alertas = [];
    let puntos = 0;

    const tieneCp1 = Boolean(bio.cp1 && String(bio.cp1).startsWith("data:image"));
    const tieneCp2 = Boolean(bio.cp2 && String(bio.cp2).startsWith("data:image"));
    const tieneCp3 = Boolean(bio.cp3 && String(bio.cp3).startsWith("data:image"));
    const tieneFirma = Boolean(bio.firma && String(bio.firma).startsWith("data:image"));
    const latenciaMs = Math.max(0, numSafe(bio.latenciaEquipoMs, 0));

    if (tieneCp1) {
      puntos += 35;
      hallazgos.push("CP1 (Ingreso): Rostro verificado al inicio de la sesión.");
    } else {
      alertas.push("Falta captura biométrica inicial (CP1).");
    }

    if (tieneCp2) {
      puntos += 20;
      hallazgos.push("CP2 (Desarrollo): Presencia continua validada durante la ejecución.");
    } else {
      alertas.push("Sin captura intermedia (CP2) registrada.");
    }

    if (tieneCp3) {
      puntos += 25;
      hallazgos.push("CP3 (Cierre): Identidad confirmada al término de la batería.");
    } else {
      alertas.push("Falta captura biométrica de cierre (CP3).");
    }

    if (tieneFirma) {
      puntos += 10;
      hallazgos.push("Firma digital del evaluado estampada con consentimiento informado.");
    } else {
      alertas.push("Firma digital del trabajador no registrada.");
    }

    if (latenciaMs > 0) {
      puntos += 10;
      hallazgos.push(`Calibración de hardware aplicada (${latenciaMs} ms descontados).`);
    } else {
      alertas.push("Latencia de equipo en 0 ms (sin compensación táctil/periférica).");
    }

    const integra = tieneCp1 && tieneFirma;
    return {
      score: clamp(puntos),
      integra,
      checkpointsCompletos: [tieneCp1, tieneCp2, tieneCp3].filter(Boolean).length,
      latenciaMs,
      hallazgos,
      alertas
    };
  }

  function analizarModulos(modulos = {}, limites) {
    const mods = modulos && typeof modulos === "object" ? modulos : {};
    const detalle = [];
    const alertasCriticas = [];
    const observaciones = [];
    const scoresPsicomotriz = [];
    const scoresCognitivo = [];

    if (mods.reactimetro && typeof mods.reactimetro === "object") {
      const m = mods.reactimetro;
      const ms = Math.max(0, numSafe(m.promedioMs ?? m.rtNetoMs, 0));
      const errores = Math.max(0, numSafe(m.errores ?? m.anticipaciones, 0));
      const okMs = ms > 0 && ms <= limites.reactimetroMaxMs;
      const okErr = errores <= 2;
      const score = ms > 0 ? clamp(100 - Math.max(0, (ms - 250) * 0.22) - (errores * 8)) : 0;
      scoresPsicomotriz.push(score);

      const estado = okMs && okErr ? "APROBADO" : "OBSERVADO";
      if (!okMs) alertasCriticas.push(`Reactímetro lento (${ms} ms vs límite ≤${limites.reactimetroMaxMs} ms).`);
      if (!okErr) observaciones.push(`Reactímetro con ${errores} anticipaciones/errores de frenado.`);

      detalle.push({
        id: "reactimetro",
        nombre: "Reactímetro Avanzado",
        metricaPrincipal: `${ms} ms`,
        referencia: `≤ ${limites.reactimetroMaxMs} ms`,
        score,
        estado
      });
    }

    if (mods.palancas && typeof mods.palancas === "object") {
      const m = mods.palancas;
      const pct = Math.max(0, numSafe(m.precisionPct ?? m.efectividad ?? m.precision, 0));
      const fueraPista = Math.max(0, numSafe(m.errores ?? m.salidasPista, 0));
      const ok = pct >= limites.palancasMinPct;
      const score = clamp(pct - Math.min(15, fueraPista * 1.5));
      scoresPsicomotriz.push(score);

      if (!ok) alertasCriticas.push(`Coordinación Bimanual bajo umbral (${pct}% vs ≥${limites.palancasMinPct}%).`);
      detalle.push({
        id: "palancas",
        nombre: "Palancas (Coordinación Bimanual)",
        metricaPrincipal: `${pct}%`,
        referencia: `≥ ${limites.palancasMinPct}%`,
        score,
        estado: ok ? "APROBADO" : "OBSERVADO"
      });
    }

    if (mods.punteo && typeof mods.punteo === "object") {
      const m = mods.punteo;
      const pct = Math.max(0, numSafe(m.precisionPct ?? m.efectividad ?? m.precision, 0));
      const ok = pct >= limites.punteoMinPct;
      const score = clamp(pct);
      scoresPsicomotriz.push(score);

      if (!ok) observaciones.push(`Ritmo Visomotriz / Punteo bajo estándar (${pct}% vs ≥${limites.punteoMinPct}%).`);
      detalle.push({
        id: "punteo",
        nombre: "Punteo y Ritmo Visomotriz",
        metricaPrincipal: `${pct}%`,
        referencia: `≥ ${limites.punteoMinPct}%`,
        score,
        estado: ok ? "APROBADO" : "OBSERVADO"
      });
    }

    if (mods.vigilancia && typeof mods.vigilancia === "object") {
      const m = mods.vigilancia;
      const ms = Math.max(0, numSafe(m.promedioMs ?? m.rtNetoMs, 0));
      const lapsos = Math.max(0, numSafe(m.lapsos ?? m.omisiones, 0));
      const okMs = ms > 0 && ms <= limites.vigilanciaMaxMs;
      const okLapsos = lapsos <= limites.vigilanciaMaxLapsos;
      const score = ms > 0 ? clamp(100 - Math.max(0, (ms - 260) * 0.2) - (lapsos * 10)) : 0;
      scoresCognitivo.push(score);

      if (!okLapsos) alertasCriticas.push(`Fatiga atencional detectada en PVT (${lapsos} lapsos >500ms; máx. ${limites.vigilanciaMaxLapsos}).`);
      else if (!okMs) observaciones.push(`Latencia atencional PVT elevada (${ms} ms vs ≤${limites.vigilanciaMaxMs} ms).`);

      detalle.push({
        id: "vigilancia",
        nombre: "Vigilancia y Fatiga (PVT)",
        metricaPrincipal: `${ms} ms (${lapsos} lapsos)`,
        referencia: `≤ ${limites.vigilanciaMaxMs} ms / ≤ ${limites.vigilanciaMaxLapsos} lapsos`,
        score,
        estado: okMs && okLapsos ? "APROBADO" : "OBSERVADO"
      });
    }

    const dualMod = mods.carga_dual || mods.cargadual;
    if (dualMod && typeof dualMod === "object") {
      const m = dualMod;
      const rutaPct = Math.max(0, numSafe(m.bimanual_tracking_pct ?? m.precisionPct ?? m.precision, 0));
      const audioMs = Math.max(0, numSafe(m.audio_rt_neto_ms ?? m.promedioMs, 0));
      const falsas = Math.max(0, numSafe(m.falsas_alarmas_audio, 0));
      const okRuta = rutaPct >= limites.cargaDualMinPct;
      const okAudio = audioMs === 0 || audioMs <= limites.cargaDualMaxAudioMs;
      const scoreAudio = audioMs > 0 ? clamp(100 - Math.max(0, (audioMs - 300) * 0.15)) : 80;
      const score = clamp(rutaPct * 0.65 + scoreAudio * 0.35 - (falsas * 5));
      scoresCognitivo.push(score);

      if (!okRuta) alertasCriticas.push(`Control de trayectoria en Carga Dual bajo umbral (${rutaPct}% vs ≥${limites.cargaDualMinPct}%).`);
      if (!okAudio) observaciones.push(`Respuesta auditiva dual lenta (${audioMs} ms vs ≤${limites.cargaDualMaxAudioMs} ms).`);

      detalle.push({
        id: "carga_dual",
        nombre: "Carga Dual Cognitiva",
        metricaPrincipal: `Ruta ${rutaPct}% · Audio ${audioMs > 0 ? audioMs + " ms" : "N/A"}`,
        referencia: `Ruta ≥ ${limites.cargaDualMinPct}% · Audio ≤ ${limites.cargaDualMaxAudioMs} ms`,
        score,
        estado: okRuta && okAudio ? "APROBADO" : "OBSERVADO"
      });
    }

    const avg = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

    return {
      ejecutadosCount: detalle.length,
      scorePsicomotriz: avg(scoresPsicomotriz),
      scoreCognitivo: avg(scoresCognitivo),
      detalle,
      alertasCriticas,
      observaciones
    };
  }

  function analizarTestFactores(testData = null, minGlobalPct = 70) {
    if (!testData || typeof testData !== "object") {
      return {
        ejecutado: false,
        score: 0,
        dimensiones: [],
        deseabilidadAlerta: false,
        alertasCriticas: ["Test de Factores Humanos (28 ítems) no ejecutado."],
        observaciones: []
      };
    }

    const rawDims = testData.dimensiones ?? testData.subescalas_riesgo ?? testData.subescalasRiesgo ?? [];
    const dimensiones = normalizarDimensiones(rawDims);
    const promedioDims = dimensiones.length
      ? dimensiones.reduce((acc, d) => acc + numSafe(d.porcentaje, 0), 0) / dimensiones.length
      : 0;
    const rawGlobal = testData.puntajeGlobalPct ?? testData.scoreGlobal ?? testData.puntaje;
    const globalPct = rawGlobal !== undefined && rawGlobal !== null && Number.isFinite(Number(rawGlobal))
      ? Number(rawGlobal)
      : promedioDims;

    const deseabilidadAlerta = Boolean(testData.alertaDeseabilidad || testData.inconsistencia);
    const alertasCriticas = [];
    const observaciones = [];

    dimensiones.forEach((d) => {
      const pct = numSafe(d.porcentaje, 0);
      const nomDim = d.nombre || "Dimensión";
      if (pct < 60) {
        alertasCriticas.push(`Dimensión conductual crítica: ${nomDim} (${pct}%).`);
      } else if (pct < minGlobalPct) {
        observaciones.push(`Dimensión conductual a reforzar: ${nomDim} (${pct}%).`);
      }
    });

    if (deseabilidadAlerta) {
      observaciones.push("Se detectó patrón de deseabilidad social / respuestas defensivas en el cuestionario.");
    }
    if (globalPct < minGlobalPct) {
      alertasCriticas.push(`Índice global de Factores Humanos bajo estándar (${clamp(globalPct)}% vs ≥${minGlobalPct}%).`);
    }

    return {
      ejecutado: true,
      score: clamp(globalPct),
      dimensiones,
      deseabilidadAlerta,
      alertasCriticas,
      observaciones
    };
  }

  function analizarHdv(hdv = null, requiereHdv = false) {
    const doc = hdv && typeof hdv === "object" ? hdv : null;

    if (!requiereHdv && (!doc || !doc.requerido)) {
      return {
        aplica: false,
        bloqueante: false,
        score: 100,
        estado: "NO_APLICA",
        resumen: "Cargo no exige Hoja de Vida del Conductor.",
        alertasCriticas: [],
        observaciones: []
      };
    }

    const tieneRespaldo = Boolean(
      doc && (
        (Array.isArray(doc.adjuntos) && doc.adjuntos.length > 0) ||
        doc.archivoNombre ||
        doc.cargadoEnConsola ||
        doc.hdvPendiente === false
      )
    );

    if (!doc || doc.estado === "PENDIENTE_CARGA" || doc.hdvPendiente === true || !tieneRespaldo) {
      return {
        aplica: true,
        bloqueante: true,
        score: 0,
        estado: "PENDIENTE_CARGA",
        resumen: "HDV obligatoria pendiente de carga documental.",
        alertasCriticas: ["Bloqueo normativo: falta adjuntar Hoja de Vida del Conductor (HDV)."],
        observaciones: []
      };
    }

    const estado = String(doc.estado || "SIN_ANOTACIONES").toUpperCase();
    const archivo = doc.archivoNombre || "Documento verificado";
    const gravisimas = Math.max(0, numSafe(doc.infraccionesGravisimas, 0));
    const graves = Math.max(0, numSafe(doc.infraccionesGraves, 0));

    if (gravisimas > 0 || estado === "RECHAZADA_HDV") {
      return {
        aplica: true,
        bloqueante: false,
        score: 25,
        estado,
        resumen: `HDV (${archivo}) con infracciones gravísimas registradas (${gravisimas}).`,
        alertasCriticas: [`Historial vial crítico en HDV: ${gravisimas} infracción(es) gravísima(s).`],
        observaciones: []
      };
    }

    if (estado === "CON_ANOTACIONES" || graves > 0) {
      return {
        aplica: true,
        bloqueante: false,
        score: 68,
        estado,
        resumen: `HDV (${archivo}) cargada con anotaciones menores/graves (${graves}).`,
        alertasCriticas: [],
        observaciones: ["HDV registra anotaciones viales; requiere validación de jefatura/prevención."]
      };
    }

    return {
      aplica: true,
      bloqueante: false,
      score: 100,
      estado: "SIN_ANOTACIONES",
      resumen: `HDV (${archivo}) verificada sin anotaciones viales.`,
      alertasCriticas: [],
      observaciones: []
    };
  }

  function generarDictamen(entrada = {}) {
    const src = entrada && typeof entrada === "object" ? entrada : {};
    const config = resolverConfigPerfil(src.perfilCargo, src.cargo);
    const bio = analizarBiometria(src.biometria);
    const mods = analizarModulos(src.modulos, config.limites);
    const test = analizarTestFactores(src.testFactores, config.limites.testMinGlobalPct);
    const hdv = analizarHdv(src.hdv, config.requiereHdv);

    const w = config.pesos;
    const pesoTotal = w.psicomotriz + w.cognitivoVigilancia + w.factoresHumanos + (hdv.aplica ? w.hdvHistorial : 0);
    const sumaPonderada =
      (mods.scorePsicomotriz * w.psicomotriz) +
      (mods.scoreCognitivo * w.cognitivoVigilancia) +
      (test.score * w.factoresHumanos) +
      (hdv.aplica ? hdv.score * w.hdvHistorial : 0);

    const indiceGlobalAptitud = pesoTotal > 0 ? clamp(sumaPonderada / pesoTotal) : 0;

    const alertasCriticas = [
      ...bio.alertas.filter((a) => a.includes("CP1") || a.includes("Firma")),
      ...mods.alertasCriticas,
      ...test.alertasCriticas,
      ...hdv.alertasCriticas
    ];

    const observaciones = [
      ...bio.alertas.filter((a) => !a.includes("CP1") && !a.includes("Firma")),
      ...mods.observaciones,
      ...test.observaciones,
      ...hdv.observaciones
    ];

    let codigoDictamen = "APTO";
    let tituloDictamen = "APTO PARA EL CARGO OPERATIVO";
    let nivelRiesgo = "BAJO";
    let recomendacion = "Habilitado para desempeñar funciones del cargo bajo protocolo estándar de seguridad.";

    if (hdv.bloqueante || mods.ejecutadosCount === 0 || !test.ejecutado) {
      codigoDictamen = "PENDIENTE_VALIDACION";
      tituloDictamen = "DICTAMEN PENDIENTE DE ANTECEDENTES OBLIGATORIOS";
      nivelRiesgo = "ALTO";
      recomendacion = "Completar módulos faltantes y/o carga documental de HDV antes de autorizar operación.";
    } else if (!bio.integra) {
      codigoDictamen = "OBSERVADO_TRAZABILIDAD";
      tituloDictamen = "OBSERVADO POR TRAZABILIDAD BIOMÉTRICA";
      nivelRiesgo = "ALTO";
      recomendacion = "Repetir verificación biométrica/firma para validar cadena de custodia de la evaluación.";
    } else if (alertasCriticas.length >= 2 || indiceGlobalAptitud < 60) {
      codigoDictamen = "NO_APTO";
      tituloDictamen = "NO APTO / REQUIERE REEVALUACIÓN EN GABINETE";
      nivelRiesgo = "CRÍTICO";
      recomendacion = "No habilitar para operación crítica. Derivar a reevaluación psicosensométrica y revisión preventiva.";
    } else if (alertasCriticas.length === 1 || observaciones.length >= 2 || indiceGlobalAptitud < 75) {
      codigoDictamen = "APTO_CON_OBSERVACIONES";
      tituloDictamen = "APTO CONDICIONADO / CON OBSERVACIONES PREVENTIVAS";
      nivelRiesgo = "MODERADO";
      recomendacion = "Habilitado con seguimiento preventivo: reforzar pausas activas, control de fatiga y supervisión en ruta.";
    }

    return {
      versionAlgoritmo: "SMK-PERICIAL-2.4",
      fechaAnalisisISO: new Date().toISOString(),
      perfilEvaluado: config.etiqueta,
      codigoDictamen,
      tituloDictamen,
      nivelRiesgo,
      indiceGlobalAptitud,
      coberturaBiometricaPct: bio.score,
      subindices: {
        psicomotrizPct: mods.scorePsicomotriz,
        cognitivoVigilanciaPct: mods.scoreCognitivo,
        factoresHumanosPct: test.score,
        historialHdvPct: hdv.score
      },
      resumenEjecutivo: `${tituloDictamen} · Índice Global de Aptitud: ${indiceGlobalAptitud}% · Cobertura Biométrica: ${bio.score}%.`,
      recomendacion,
      alertasCriticas,
      observaciones,
      detalleModulos: mods.detalle,
      detalleTest: test,
      detalleBiometria: bio,
      detalleHdv: hdv
    };
  }

  global.SmkDictamenPericial = {
    UMBRALES_POR_PERFIL,
    generarDictamen,
    analizarBiometria,
    analizarModulos,
    analizarTestFactores,
    analizarHdv
  };
})(window);