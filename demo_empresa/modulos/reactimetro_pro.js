(function () {
    'use strict';

    const ESTIMULOS_DEMO = 4;
    const ESTIMULOS_OFICIAL = 8;
    const VENTANA_FRENO_ROJO_MS = 2200;
    const VENTANA_INHIBICION_AMARILLO_MS = 1400;

    const btnStart = document.getElementById('btnStart');
    const btnNext = document.getElementById('btnNext');
    const btnAvanzar = document.getElementById('btnAvanzar');
    const btnFrenar = document.getElementById('btnFrenar');
    const btnInfo = document.getElementById('btnInfo');
    const zonaSemaforo = document.getElementById('zonaSemáforoPro');

    const luzVerde = document.getElementById('luzVerde');
    const luzAmarillo = document.getElementById('luzAmarillo');
    const luzRojo = document.getElementById('luzRojo');
    const alertaEvento = document.getElementById('alertaEvento');

    const badgeDot = document.getElementById('badgeDot');
    const badgeText = document.getElementById('badgeText');
    const instructionText = document.getElementById('instructionText');

    const metricPromedio = document.getElementById('metricPromedio');
    const metricEstimulo = document.getElementById('metricEstimulo');
    const metricOmisiones = document.getElementById('metricOmisiones');
    const metricErrorAmar = document.getElementById('metricErrorAmar');
    const metricAnticip = document.getElementById('metricAnticip');

    const modal = document.getElementById('modalSistema');
    const modalTitle = document.getElementById('modalTitle');
    const modalBody = document.getElementById('modalBody');
    const modalBtnClose = document.getElementById('modalBtnClose');

    const urlParams = new URLSearchParams(window.location.search);
    const modeParam = urlParams.get('mode') || 'b2b';
    const esFlujoDemo =
        urlParams.get('flujo') === 'demo' ||
        modeParam === 'demo' ||
        window.location.pathname.toLowerCase().includes('/demo_') ||
        localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
    const claveModulo = urlParams.get('modulo') || 'reactimetro_pro';

    let datosUsuario = {};
    try {
        datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
    } catch (_e) {}

    const rawNombre = urlParams.get('nombre') || datosUsuario.nombre || localStorage.getItem('sensometrika_nombre') || '';
    const rawCargo = urlParams.get('cargo') || datosUsuario.cargo || localStorage.getItem('sensometrika_cargo') || '';
    const rawEmpresa = urlParams.get('empresa') || datosUsuario.empresa || localStorage.getItem('sensometrika_b2b_empresa') || '';
    const planActivo = (urlParams.get('plan') || localStorage.getItem('sensometrika_b2b_plan') || 'BASICO').toUpperCase();
    const rutEvaluado = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || '12345678-K';
    const cleanRut = rutEvaluado.replace(/[^0-9Kk]/g, '').toUpperCase() || '12345678K';
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_PRO_${cleanRut}_${Date.now()}`;

    let modoActual = 'DEMO';
    let evaluacionEnCurso = false;
    let estadoLuz = 'APAGADO';
    let colaEstimulos = [];
    let estimuloActual = 0;
    let totalEstimulosActual = ESTIMULOS_DEMO;

    let latencias = [];
    let anticipaciones = 0;
    let erroresAmarillo = 0;
    let omisionesFreno = 0;
    let inhibicionesCorrectas = 0;
    let totalRojos = 0;
    let totalAmarillos = 0;

    let tiempoAparicionRojoMs = 0;
    let timerEsperaLuz = null;
    let timerVentanaRespuesta = null;
    let timerSiguienteEstimulo = null;

    let distanciaMedidaCm = 55;
    let estaBloqueadoPorDistancia = false;
    let avanzandoActivo = false;
    let ultimoPulsoMs = 0;

    function emitirAlerta(mensaje, tipo) {
        if (!alertaEvento) return;
        alertaEvento.textContent = mensaje;
        alertaEvento.className = 'alerta-pro';
        if (tipo === 'rojo') alertaEvento.classList.add('alerta-roja');
        else if (tipo === 'amarillo') alertaEvento.classList.add('alerta-amarilla');
        else if (tipo === 'verde') alertaEvento.classList.add('alerta-verde');
    }

    function apagarLuces() {
        if (luzVerde) luzVerde.classList.remove('activa');
        if (luzAmarillo) luzAmarillo.classList.remove('activa');
        if (luzRojo) luzRojo.classList.remove('activa');
    }

    function encenderLuz(color) {
        apagarLuces();
        estadoLuz = color;
        if (color === 'VERDE' && luzVerde) luzVerde.classList.add('activa');
        else if (color === 'AMARILLO' && luzAmarillo) luzAmarillo.classList.add('activa');
        else if (color === 'ROJO' && luzRojo) luzRojo.classList.add('activa');
    }

    function limpiarTimers() {
        if (timerEsperaLuz) { clearTimeout(timerEsperaLuz); timerEsperaLuz = null; }
        if (timerVentanaRespuesta) { clearTimeout(timerVentanaRespuesta); timerVentanaRespuesta = null; }
        if (timerSiguienteEstimulo) { clearTimeout(timerSiguienteEstimulo); timerSiguienteEstimulo = null; }
    }

    function asegurarLogoReactimetroPro() {
        const img = document.getElementById('logoReactimetroPro');
        if (!img) return;
        const rutas = [
            './sensometrika.jpg',
            'sensometrika.jpg',
            '../sensometrika.jpg',
            '../../sensometrika.jpg'
        ];
        let idx = 0;
        img.src = rutas[0];
        img.addEventListener('error', function () {
            idx++;
            if (idx < rutas.length) {
                img.src = rutas[idx];
            } else {
                img.style.display = 'none';
            }
        });
    }

    function resolverDestinoRetorno() {
        const returnUrl = urlParams.get('returnUrl');
        if (returnUrl) {
            return decodeURIComponent(returnUrl);
        }

        if (esFlujoDemo) {
            const paramsSalida = new URLSearchParams(urlParams.toString());
            paramsSalida.set('flujo', 'demo');
            paramsSalida.set('mode', 'demo');
            paramsSalida.set('modulo', claveModulo);
            return `../demo_menu_empresa.html?${paramsSalida.toString()}`;
        }

        const paramsRegreso = new URLSearchParams({
            rut: rutEvaluado,
            nombre: rawNombre,
            cargo: rawCargo,
            empresa: rawEmpresa,
            plan: planActivo,
            session: sessionId,
            mode: 'b2b'
        });
        return `menu_b2b_planes.html?${paramsRegreso.toString()}`;
    }

    function evaluarRangoDistancia() {
        const overlayBlock = document.getElementById('boxBlockDistancia');
        const lblDetalle = document.getElementById('lblDistDetalleVal');

        if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
            estaBloqueadoPorDistancia = false;
            if (overlayBlock) overlayBlock.style.display = 'none';
        } else {
            estaBloqueadoPorDistancia = true;
            if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
            if (overlayBlock) overlayBlock.style.display = 'flex';
        }
    }

    function onResultsFaceMesh(results) {
        if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
            return;
        }

        const landmarks = results.multiFaceLandmarks[0];
        const leftEye = landmarks[33];
        const rightEye = landmarks[263];
        const dx = leftEye.x - rightEye.x;
        const dy = leftEye.y - rightEye.y;
        const eyeDist = Math.sqrt(dx * dx + dy * dy);
        if (!eyeDist) return;

        const distCalculada = Math.round(9.5 / eyeDist);
        distanciaMedidaCm = Math.round(distanciaMedidaCm * 0.5 + distCalculada * 0.5);
        evaluarRangoDistancia();
    }

    function iniciarMediaPipeFaceMesh() {
        const videoElement = document.getElementById('webcamVideo');
        if (!videoElement || typeof FaceMesh === 'undefined' || typeof Camera === 'undefined') {
            distanciaMedidaCm = 55;
            evaluarRangoDistancia();
            return;
        }

        try {
            const faceMesh = new FaceMesh({
                locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
            });
            faceMesh.setOptions({
                maxNumFaces: 1,
                refineLandmarks: true,
                minDetectionConfidence: 0.5,
                minTrackingConfidence: 0.5
            });
            faceMesh.onResults(onResultsFaceMesh);

            const camera = new Camera(videoElement, {
                onFrame: async () => {
                    try {
                        await faceMesh.send({ image: videoElement });
                    } catch (_err) {}
                },
                width: 320,
                height: 240
            });
            camera.start().catch(() => {
                distanciaMedidaCm = 55;
                evaluarRangoDistancia();
            });
        } catch (_e) {
            distanciaMedidaCm = 55;
            evaluarRangoDistancia();
        }
    }

    function construirSecuencia(cantidad) {
        const seq = [];
        const cantidadAmarillos = Math.max(1, Math.round(cantidad * 0.35));
        for (let i = 0; i < cantidad; i++) {
            seq.push(i < cantidadAmarillos ? 'AMARILLO' : 'ROJO');
        }
        for (let i = seq.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = seq[i];
            seq[i] = seq[j];
            seq[j] = tmp;
        }
        return seq;
    }

    function actualizarMetricasUI() {
        if (metricEstimulo) metricEstimulo.textContent = `${Math.min(estimuloActual, totalEstimulosActual)} / ${totalEstimulosActual}`;
        if (metricOmisiones) metricOmisiones.textContent = String(omisionesFreno);
        if (metricErrorAmar) metricErrorAmar.textContent = String(erroresAmarillo);
        if (metricAnticip) metricAnticip.textContent = String(anticipaciones);

        if (metricPromedio) {
            if (latencias.length > 0) {
                const prom = Math.round(latencias.reduce((a, b) => a + b, 0) / latencias.length);
                metricPromedio.textContent = `${prom} ms`;
            } else {
                metricPromedio.textContent = '0 ms';
            }
        }
    }

    function verificarEjecutadoEnSesion() {
        if (urlParams.has('reeval')) return false;
        return localStorage.getItem(`sensometrika_reactimetro_pro_${cleanRut}_${sessionId}`) !== null;
    }

    function actualizarEstadoUI() {
        const yaEjecutado = verificarEjecutadoEnSesion();
        const demoHecha = localStorage.getItem(`reactimetro_pro_demo_ok_${cleanRut}_${sessionId}`) === 'true';

        if (yaEjecutado) {
            modoActual = 'BLOQUEADO';
        } else if (!demoHecha) {
            modoActual = 'DEMO';
            totalEstimulosActual = ESTIMULOS_DEMO;
        } else {
            modoActual = 'OFICIAL';
            totalEstimulosActual = ESTIMULOS_OFICIAL;
        }

        actualizarMetricasUI();

        if (modoActual === 'BLOQUEADO') {
            if (badgeText) badgeText.textContent = 'REACTÍMETRO PRO REGISTRADO (1/1)';
            if (badgeDot) badgeDot.style.backgroundColor = '#10b981';
            if (btnStart) btnStart.style.display = 'none';
            if (btnNext) {
                btnNext.textContent = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VOLVER AL MENÚ DE PRUEBAS →';
                btnNext.style.display = 'block';
            }
            if (instructionText) instructionText.textContent = 'Evaluación Pro completada y guardada.';
        } else if (modoActual === 'DEMO') {
            if (badgeText) badgeText.textContent = 'Paso 1: Calibración Demo Pro';
            if (badgeDot) badgeDot.style.backgroundColor = '#eab308';
            if (btnStart) {
                btnStart.textContent = `INICIAR CALIBRACIÓN DEMO (${ESTIMULOS_DEMO} ESTÍMULOS)`;
                btnStart.style.backgroundColor = '#eab308';
                btnStart.style.color = '#0f172a';
                btnStart.style.display = 'block';
            }
            if (btnNext) btnNext.style.display = 'none';
        } else {
            if (badgeText) badgeText.textContent = 'Paso 2: Simulación Oficial Pro';
            if (badgeDot) badgeDot.style.backgroundColor = '#10b981';
            if (btnStart) {
                btnStart.textContent = `INICIAR SIMULACIÓN OFICIAL PRO (${ESTIMULOS_OFICIAL} ESTÍMULOS)`;
                btnStart.style.backgroundColor = '#10b981';
                btnStart.style.color = '#ffffff';
                btnStart.style.display = 'block';
            }
            if (btnNext) btnNext.style.display = 'none';
        }
    }

    function mostrarModal(titulo, cuerpoHtml, callback) {
        if (!modal || !modalTitle || !modalBody || !modalBtnClose) return;
        modalTitle.textContent = titulo;
        modalBody.innerHTML = cuerpoHtml;
        modal.style.display = 'flex';
        modalBtnClose.onclick = () => {
            modal.style.display = 'none';
            if (typeof callback === 'function') callback();
        };
    }

    function avanzarAlSiguientePaso() {
        if (!evaluacionEnCurso) return;
        estimuloActual++;
        actualizarMetricasUI();

        if (estimuloActual >= totalEstimulosActual) {
            finalizarRonda();
            return;
        }

        timerSiguienteEstimulo = setTimeout(iniciarEstimulo, 650);
    }

    function activarSenalObjetivo() {
        if (!evaluacionEnCurso || estaBloqueadoPorDistancia) return;
        const senal = colaEstimulos[estimuloActual] || 'ROJO';

        if (senal === 'ROJO') {
            encenderLuz('ROJO');
            tiempoAparicionRojoMs = performance.now();
            emitirAlerta('¡LUZ ROJA! FRENA AHORA.', 'rojo');

            timerVentanaRespuesta = setTimeout(() => {
                if (!evaluacionEnCurso || estadoLuz !== 'ROJO') return;
                omisionesFreno++;
                emitirAlerta('⚠️ ALERTA DE NO FRENADO: No frenaste a tiempo ante la luz ROJA.', 'rojo');
                apagarLuces();
                estadoLuz = 'APAGADO';
                avanzarAlSiguientePaso();
            }, VENTANA_FRENO_ROJO_MS);
        } else {
            encenderLuz('AMARILLO');
            emitirAlerta('⚠️ LUZ AMARILLA: NO FRENES (señal de inhibición).', 'amarillo');

            timerVentanaRespuesta = setTimeout(() => {
                if (!evaluacionEnCurso || estadoLuz !== 'AMARILLO') return;
                inhibicionesCorrectas++;
                emitirAlerta('✓ Inhibición correcta: mantuviste control sin frenar en amarillo.', 'verde');
                apagarLuces();
                estadoLuz = 'APAGADO';
                avanzarAlSiguientePaso();
            }, VENTANA_INHIBICION_AMARILLO_MS);
        }
    }

    function iniciarEstimulo() {
        if (!evaluacionEnCurso || estaBloqueadoPorDistancia) return;
        limpiarTimers();

        encenderLuz('VERDE');
        emitirAlerta(`Estímulo ${estimuloActual + 1} de ${totalEstimulosActual}: Luz VERDE, espera la señal ROJA o AMARILLA.`, 'verde');

        const esperaAleatoriaMs = 1100 + Math.floor(Math.random() * 1200);
        timerEsperaLuz = setTimeout(activarSenalObjetivo, esperaAleatoriaMs);
    }

    function setAvanzarEstado(activo) {
        avanzandoActivo = activo;
        if (btnAvanzar) btnAvanzar.classList.toggle('activo-avanzar', activo);
    }

    function manejarAccionFrenar(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        const ahora = performance.now();
        if (ahora - ultimoPulsoMs < 110) return;
        ultimoPulsoMs = ahora;

        if (btnFrenar) {
            btnFrenar.classList.add('activo-frenar');
            setTimeout(() => btnFrenar.classList.remove('activo-frenar'), 130);
        }

        if (!evaluacionEnCurso || estaBloqueadoPorDistancia) return;

        if (estadoLuz === 'VERDE') {
            anticipaciones++;
            actualizarMetricasUI();
            emitirAlerta('⚠️ ALERTA DE ANTICIPACIÓN: Frenaste en VERDE; pasando directo a la señal...', 'amarillo');
            if (timerEsperaLuz) { clearTimeout(timerEsperaLuz); timerEsperaLuz = null; }
            timerEsperaLuz = setTimeout(activarSenalObjetivo, 450);
            return;
        }

        if (estadoLuz === 'AMARILLO') {
            if (timerVentanaRespuesta) { clearTimeout(timerVentanaRespuesta); timerVentanaRespuesta = null; }
            erroresAmarillo++;
            apagarLuces();
            estadoLuz = 'APAGADO';
            actualizarMetricasUI();
            emitirAlerta('⚠️ ALERTA DE INHIBICIÓN: Frenaste en AMARILLO (no debías frenar).', 'amarillo');
            avanzarAlSiguientePaso();
            return;
        }

        if (estadoLuz === 'ROJO') {
            if (timerVentanaRespuesta) { clearTimeout(timerVentanaRespuesta); timerVentanaRespuesta = null; }
            const latenciaMs = Math.max(80, Math.round(performance.now() - tiempoAparicionRojoMs));
            latencias.push(latenciaMs);
            apagarLuces();
            estadoLuz = 'APAGADO';
            actualizarMetricasUI();
            emitirAlerta(`✓ Frenado registrado en ROJO: ${latenciaMs} ms.`, 'verde');
            avanzarAlSiguientePaso();
        }
    }

    function finalizarRonda() {
        limpiarTimers();
        apagarLuces();
        estadoLuz = 'APAGADO';
        evaluacionEnCurso = false;

        const promedioMs = latencias.length > 0
            ? Math.round(latencias.reduce((a, b) => a + b, 0) / latencias.length)
            : 0;

        const aprobado =
            promedioMs > 0 &&
            promedioMs <= 450 &&
            omisionesFreno === 0 &&
            erroresAmarillo <= 1;

        if (modoActual === 'DEMO') {
            localStorage.setItem(`reactimetro_pro_demo_ok_${cleanRut}_${sessionId}`, 'true');
            emitirAlerta('Calibración Demo Pro completada. Ya puedes iniciar la Simulación Oficial Pro.', 'verde');

            mostrarModal(
                'CALIBRACIÓN DEMO PRO COMPLETADA',
                `
                    <p><b>Latencia promedio:</b> ${promedioMs > 0 ? promedioMs + ' ms' : 'Sin frenados en rojo'}</p>
                    <p><b>Alertas de no frenado (Rojo):</b> ${omisionesFreno}</p>
                    <p><b>Errores en amarillo (No frenar):</b> ${erroresAmarillo}</p>
                    <p><b>Anticipaciones (Verde):</b> ${anticipaciones}</p>
                `,
                () => actualizarEstadoUI()
            );
            return;
        }

        const resumenPro = {
            modulo: 'reactimetro_pro',
            promedioMs,
            latencia: promedioMs,
            promedio: promedioMs,
            latencias,
            omisionesFreno,
            erroresAmarillo,
            anticipaciones,
            inhibicionesCorrectas,
            totalRojos,
            totalAmarillos,
            distanciaAvgCm: distanciaMedidaCm,
            aprobado,
            dictamen: aprobado ? 'APROBADO' : 'OBSERVADO',
            fecha: new Date().toISOString()
        };

        localStorage.setItem('sensometrika_reactimetro_pro', JSON.stringify(resumenPro));
        localStorage.setItem(`sensometrika_reactimetro_pro_${cleanRut}_${sessionId}`, JSON.stringify(resumenPro));

        let rendidos = {};
        try {
            rendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
        } catch (_e) {}
        rendidos.reactimetro_pro = true;
        localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(rendidos));

        if (esFlujoDemo) {
            localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
            localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
        }

        actualizarEstadoUI();

        mostrarModal(
            'SIMULACIÓN OFICIAL PRO REGISTRADA',
            `
                <p><b>Latencia promedio:</b> ${promedioMs > 0 ? promedioMs + ' ms' : '--'}</p>
                <p><b>Alertas de no frenado (Rojo):</b> ${omisionesFreno}</p>
                <p><b>Errores en amarillo (No frenar):</b> ${erroresAmarillo}</p>
                <p><b>Anticipaciones (Verde):</b> ${anticipaciones}</p>
                <p><b>Dictamen:</b> ${resumenPro.dictamen}</p>
            `,
            () => window.ejecutarRetornoMenu()
        );
    }

    function iniciarPruebaPro() {
        if (modoActual === 'BLOQUEADO' || estaBloqueadoPorDistancia) return;
        limpiarTimers();

        latencias = [];
        anticipaciones = 0;
        erroresAmarillo = 0;
        omisionesFreno = 0;
        inhibicionesCorrectas = 0;
        estimuloActual = 0;
        colaEstimulos = construirSecuencia(totalEstimulosActual);
        totalRojos = colaEstimulos.filter((c) => c === 'ROJO').length;
        totalAmarillos = colaEstimulos.filter((c) => c === 'AMARILLO').length;
        evaluacionEnCurso = true;

        if (btnStart) btnStart.style.display = 'none';
        actualizarMetricasUI();
        iniciarEstimulo();
    }

    window.ejecutarRetornoMenu = function () {
        limpiarTimers();
        apagarLuces();
        window.location.href = resolverDestinoRetorno();
    };

    if (btnStart) {
        btnStart.addEventListener('click', iniciarPruebaPro);
    }

    if (btnAvanzar) {
        btnAvanzar.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            setAvanzarEstado(true);
        });
        window.addEventListener('pointerup', () => setAvanzarEstado(false));
        window.addEventListener('pointercancel', () => setAvanzarEstado(false));
    }

    if (btnFrenar) {
        btnFrenar.addEventListener('pointerdown', manejarAccionFrenar);
    }

    if (zonaSemaforo) {
        zonaSemaforo.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            manejarAccionFrenar(e);
        });
    }

    window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
            e.preventDefault();
            setAvanzarEstado(true);
        } else if (e.code === 'Space' || e.code === 'ArrowRight' || e.code === 'Enter') {
            if (modal && modal.style.display === 'flex') return;
            e.preventDefault();
            manejarAccionFrenar(e);
        }
    });

    window.addEventListener('keyup', (e) => {
        if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
            setAvanzarEstado(false);
        }
    });

    if (btnInfo) {
        btnInfo.addEventListener('click', () => {
            mostrarModal(
                '¿CÓMO FUNCIONA REACTÍMETRO PRO?',
                `
                    <p><b>Luz ROJA:</b> Debes frenar rápido (Espacio / → / Enter / botón Frenar). Si no frenas a tiempo, se registra alerta de <b>no frenado</b>.</p>
                    <p><b>Luz AMARILLA:</b> Señal de inhibición. <b>No debes frenar</b>; si frenas, se registra error de inhibición.</p>
                    <p><b>Luz VERDE:</b> Mantén alerta sin anticiparte (A / ← para avanzar). Frenar antes de tiempo suma <b>anticipación</b>.</p>
                `
            );
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        asegurarLogoReactimetroPro();

        if (esFlujoDemo) {
            const btnNav = document.getElementById('btnVolverNav');
            const sub = document.getElementById('subtituloReactimetroPro');
            if (btnNav) btnNav.textContent = '← Menú Demo';
            if (sub) sub.textContent = 'MÓDULO REACTÍMETRO PRO • DEMO B2B';
        }

        evaluarRangoDistancia();
        iniciarMediaPipeFaceMesh();
        actualizarEstadoUI();
    });
})();