(function () {
    const btnStart = document.getElementById('btnStart');
    const btnNext = document.getElementById('btnNext');
    const badgeDot = document.getElementById('badgeDot');
    const badgeText = document.getElementById('badgeText');
    const instructionText = document.getElementById('instructionText');
    const luzDisplay = document.getElementById('luzDisplay');
    const areaTacto = document.getElementById('areaTacto');

    const metricPromedio = document.getElementById('metricPromedio');
    const metricEstimulo = document.getElementById('metricEstimulo');
    const metricDistancia = document.getElementById('metricDistancia');

    const modal = document.getElementById('modalSistema');
    const modalTitle = document.getElementById('modalTitle');
    const modalBody = document.getElementById('modalBody');
    const modalBtnClose = document.getElementById('modalBtnClose');

    const urlParams = new URLSearchParams(window.location.search);
    const modeParam = urlParams.get('mode') || 'b2b';
    const esFlujoDemo =
        urlParams.get('flujo') === 'demo' ||
        modeParam === 'demo' ||
        localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
    const claveModulo = urlParams.get('modulo') || 'reactimetro';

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
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_B2B_${cleanRut}_${Date.now()}`;

    let modoActual = 'DEMO';
    let evaluacionEnCurso = false;
    let estadoLuz = 'APAGADO';
    let tiemposReaccion = [];
    let estimuloActual = 0;
    let totalEstimulosActual = 3;
    let tiempoInicioEstimuloMs = 0;
    let timerEsperaLuz = null;
    let timerTransicion = null;

    let distanciaMedidaCm = 55;
    let estaBloqueadoPorDistancia = false;

    function asegurarLogoReactimetro() {
        const img = document.getElementById('logoReactimetro');
        if (!img) return;
        const rutas = ['sensometrica.jpg', '../sensometrica.jpg', '../../sensometrica.jpg'];
        let idx = 0;
        img.addEventListener('error', function () {
            idx++;
            if (idx < rutas.length) {
                img.src = rutas[idx];
            } else {
                img.style.display = 'none';
            }
        });
    }

    function marcarCompletadoDemo() {
        if (!esFlujoDemo) return;
        localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    }

    function resolverDestinoReactimetro() {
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

        if (metricDistancia) metricDistancia.textContent = `${distanciaMedidaCm} cm`;

        if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
            estaBloqueadoPorDistancia = false;
            if (metricDistancia) metricDistancia.style.color = '#10b981';
            if (overlayBlock) overlayBlock.style.display = 'none';
        } else {
            estaBloqueadoPorDistancia = true;
            if (metricDistancia) metricDistancia.style.color = '#ef4444';
            if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
            if (overlayBlock) overlayBlock.style.display = 'flex';
        }
    }

    function onResultsFaceMesh(results) {
        if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
            distanciaMedidaCm = 70;
            evaluarRangoDistancia();
            return;
        }

        const landmarks = results.multiFaceLandmarks[0];
        const leftEye = landmarks[33];
        const rightEye = landmarks[263];

        const dx = leftEye.x - rightEye.x;
        const dy = leftEye.y - rightEye.y;
        const eyeDistanceNormalized = Math.sqrt(dx * dx + dy * dy);
        if (!eyeDistanceNormalized) return;

        const distCalculada = Math.round(9.5 / eyeDistanceNormalized);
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
                    await faceMesh.send({ image: videoElement });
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

    function verificarModuloEjecutadoEnSesion() {
        if (urlParams.has('reeval')) return false;
        const dataStr = localStorage.getItem(`sensometrika_reactimetro_${cleanRut}_${sessionId}`);
        return dataStr !== null;
    }

    function actualizarEstadoUI() {
        const ejecucionOficialConcluida = verificarModuloEjecutadoEnSesion();
        const demoRealizada = localStorage.getItem(`reactimetro_demo_completada_${cleanRut}_${sessionId}`) === 'true';

        if (ejecucionOficialConcluida) {
            modoActual = 'BLOQUEADO';
        } else if (!demoRealizada) {
            modoActual = 'DEMO';
            totalEstimulosActual = 3;
        } else {
            modoActual = 'OFICIAL';
            totalEstimulosActual = 6;
        }

        if (metricEstimulo) metricEstimulo.textContent = `0 / ${totalEstimulosActual}`;

        if (modoActual === 'BLOQUEADO') {
            if (badgeText) badgeText.textContent = 'EVALUACIÓN REGISTRADA (1/1)';
            if (badgeDot) badgeDot.style.backgroundColor = '#10b981';
            if (btnStart) btnStart.style.display = 'none';
            if (btnNext) {
                btnNext.textContent = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VOLVER AL MENÚ DE PRUEBAS →';
                btnNext.style.display = 'block';
            }
            if (instructionText) instructionText.textContent = 'Evaluación de Tiempo de Reacción finalizada con éxito. Retorna al menú.';
        } else if (modoActual === 'DEMO') {
            if (badgeText) badgeText.textContent = 'Paso 1: Calibración Demo (1/1)';
            if (badgeDot) badgeDot.style.backgroundColor = '#e5b324';
            if (btnStart) {
                btnStart.textContent = 'INICIAR CALIBRACIÓN DEMO (3 ESTÍMULOS)';
                btnStart.style.backgroundColor = '#e5b324';
                btnStart.style.display = 'block';
            }
            if (btnNext) btnNext.style.display = 'none';
            if (instructionText) instructionText.textContent = 'Modo Demo: Inducción táctil libre para habituarse al estímulo visual de frenado.';
        } else {
            if (badgeText) {
                badgeText.textContent = esFlujoDemo ? 'Fase 2: Simulación Demo B2B (1/1)' : 'Fase 2: Simulación Oficial B2B (1/1)';
            }
            if (badgeDot) badgeDot.style.backgroundColor = '#10b981';
            if (btnStart) {
                btnStart.textContent = 'INICIAR SIMULACIÓN OFICIAL B2B (6 ESTÍMULOS)';
                btnStart.style.backgroundColor = '#10b981';
                btnStart.style.display = 'block';
            }
            if (btnNext) btnNext.style.display = 'none';
            if (instructionText) instructionText.textContent = 'Evaluación Oficial D.S. N° 170: Registra la mayor velocidad de reacción ante la señal verde.';
        }
    }

    function mostrarModal(titulo, cuerpo, callback) {
        if (!modal || !modalTitle || !modalBody || !modalBtnClose) return;
        modalTitle.textContent = titulo;
        modalBody.innerHTML = cuerpo;
        modal.style.display = 'flex';
        modalBtnClose.onclick = () => {
            modal.style.display = 'none';
            if (callback) callback();
        };
    }

    function finalizarPruebaReactimetro() {
        evaluacionEnCurso = false;
        if (timerEsperaLuz) clearTimeout(timerEsperaLuz);
        if (timerTransicion) clearTimeout(timerTransicion);

        if (luzDisplay) {
            luzDisplay.className = 'luz-indicadora';
            luzDisplay.style.backgroundColor = '';
            luzDisplay.textContent = 'COMPLETADO';
        }

        const suma = tiemposReaccion.reduce((a, b) => a + b, 0);
        const promLatencia = tiemposReaccion.length > 0 ? Math.round(suma / tiemposReaccion.length) : 400;
        const esAprobado = promLatencia <= 450;

        if (modoActual === 'DEMO') {
            localStorage.setItem(`reactimetro_demo_completada_${cleanRut}_${sessionId}`, 'true');

            mostrarModal(
                'CALIBRACIÓN DEMO COMPLETADA',
                `Tiempo Promedio: <b>${promLatencia} ms</b><br>Estímulos: <b>3 / 3</b><br><br>Has completado la inducción libre. Presiona continuar para rendir la <b>Simulación Oficial B2B</b>.`,
                () => {
                    actualizarEstadoUI();
                }
            );
        } else {
            const registroData = {
                tiempoReaccionMs: promLatencia,
                latencia: promLatencia,
                promedio: promLatencia,
                score: promLatencia <= 450 ? 100 : 60,
                precision: promLatencia <= 450 ? 100 : 60,
                efectividad: promLatencia <= 450 ? 100 : 60,
                distanciaAvgCm: distanciaMedidaCm,
                aprobado: esAprobado,
                dictamen: esAprobado ? 'APROBADO' : 'OBSERVADO',
                fecha: new Date().toISOString()
            };

            localStorage.setItem(`sensometrika_reactimetro_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
            localStorage.setItem(`sensometrika_last_reactimetro_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
            localStorage.setItem('sensometrika_reactimetro', JSON.stringify(registroData));
            marcarCompletadoDemo();

            let modulosRendidos = {};
            try {
                modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
            } catch (_e) {}
            modulosRendidos.reactimetro = true;
            localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

            mostrarModal(
                'SIMULACIÓN OFICIAL B2B REGISTRADA',
                `Tiempo de Reacción: <b>${promLatencia} ms</b><br>Estándar D.S. N° 170: <b>${esAprobado ? 'CONFORME (≤ 450 ms)' : 'OBSERVADO (> 450 ms)'}</b><br><br><b>Resultado guardado con éxito.</b>`,
                () => {
                    window.ejecutarRetornoMenu();
                }
            );
        }
    }

    function lanzarSiguienteEstimulo() {
        if (timerEsperaLuz) clearTimeout(timerEsperaLuz);
        if (timerTransicion) clearTimeout(timerTransicion);

        if (estimuloActual >= totalEstimulosActual) {
            finalizarPruebaReactimetro();
            return;
        }

        estadoLuz = 'ROJO';
        if (luzDisplay) {
            luzDisplay.className = 'luz-indicadora espera';
            luzDisplay.style.backgroundColor = '';
            luzDisplay.textContent = '¡ESPERA!';
        }

        const tiempoRandomMs = 1500 + Math.random() * 2500;

        timerEsperaLuz = setTimeout(() => {
            if (!evaluacionEnCurso || estaBloqueadoPorDistancia) return;

            estadoLuz = 'VERDE';
            if (luzDisplay) {
                luzDisplay.className = 'luz-indicadora reaccionar';
                luzDisplay.style.backgroundColor = '';
                luzDisplay.textContent = '¡FRENA AHORA!';
            }
            tiempoInicioEstimuloMs = Date.now();
        }, tiempoRandomMs);
    }

    function registrarReaccion(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!evaluacionEnCurso || estaBloqueadoPorDistancia) return;

        if (estadoLuz === 'ROJO') {
            if (timerEsperaLuz) clearTimeout(timerEsperaLuz);
            if (timerTransicion) clearTimeout(timerTransicion);
            estadoLuz = 'APAGADO';

            if (luzDisplay) {
                luzDisplay.className = 'luz-indicadora';
                luzDisplay.style.backgroundColor = '#ef4444';
                luzDisplay.textContent = '¡ANTICIPADO!';
            }

            timerTransicion = setTimeout(() => {
                lanzarSiguienteEstimulo();
            }, 1000);
        } else if (estadoLuz === 'VERDE') {
            const latencia = Math.max(50, Date.now() - tiempoInicioEstimuloMs);
            tiemposReaccion.push(latencia);
            estimuloActual++;

            if (metricEstimulo) metricEstimulo.textContent = `${estimuloActual} / ${totalEstimulosActual}`;
            const suma = tiemposReaccion.reduce((a, b) => a + b, 0);
            const prom = Math.round(suma / tiemposReaccion.length);
            if (metricPromedio) metricPromedio.textContent = `${prom} ms`;

            estadoLuz = 'APAGADO';
            if (luzDisplay) {
                luzDisplay.className = 'luz-indicadora';
                luzDisplay.style.backgroundColor = '';
                luzDisplay.textContent = `${latencia} ms`;
            }

            timerTransicion = setTimeout(() => {
                lanzarSiguienteEstimulo();
            }, 800);
        }
    }

    function iniciarPruebaReactimetro() {
        if (modoActual === 'BLOQUEADO' || estaBloqueadoPorDistancia) return;

        tiemposReaccion = [];
        estimuloActual = 0;
        evaluacionEnCurso = true;
        if (btnStart) btnStart.style.display = 'none';

        if (metricPromedio) metricPromedio.textContent = '0 ms';
        if (metricEstimulo) metricEstimulo.textContent = `0 / ${totalEstimulosActual}`;

        lanzarSiguienteEstimulo();
    }

    window.ejecutarRetornoMenu = function () {
        if (timerEsperaLuz) clearTimeout(timerEsperaLuz);
        if (timerTransicion) clearTimeout(timerTransicion);
        window.location.href = resolverDestinoReactimetro();
    };

    if (areaTacto) {
        areaTacto.addEventListener('pointerdown', registrarReaccion, { passive: false });
    }
    if (btnStart) {
        btnStart.addEventListener('click', iniciarPruebaReactimetro);
    }

    const btnInfo = document.getElementById('btnInfo');
    if (btnInfo) {
        btnInfo.addEventListener('click', () => {
            mostrarModal(
                '¿CÓMO FUNCIONA?',
                "Al momento de aparecer el indicador en verde ('FRENA AHORA'), debes tocar la pantalla lo más rápido posible para registrar tu latencia de respuesta en milisegundos."
            );
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        asegurarLogoReactimetro();

        if (esFlujoDemo) {
            const btnNav = document.getElementById('btnVolverNav');
            const sub = document.getElementById('subtituloReactimetro');
            if (btnNav) btnNav.textContent = '← Menú Demo';
            if (sub) sub.textContent = 'MÓDULO REACTÍMETRO • DEMO B2B';
        }

        evaluarRangoDistancia();
        iniciarMediaPipeFaceMesh();
        actualizarEstadoUI();
    });
})();