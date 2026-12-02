(function () {
    const canvas = document.getElementById('punteoCanvas');
    const ctx = canvas ? canvas.getContext('2d') : null;
    const canvasContainer = document.getElementById('canvasContainer');
    const btnStart = document.getElementById('btnStart');
    const btnNext = document.getElementById('btnNext');
    const badgeDot = document.getElementById('badgeDot');
    const badgeText = document.getElementById('badgeText');
    const instructionText = document.getElementById('instructionText');

    const metricAciertos = document.getElementById('metricAciertos');
    const metricErrores = document.getElementById('metricErrores');
    const metricLatencia = document.getElementById('metricLatencia');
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
    const claveModulo = urlParams.get('modulo') || 'punteo';

    let datosUsuario = {};
    try {
        datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
    } catch (_e) {}

    const rutEvaluado = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || '12345678-K';
    const cleanRut = rutEvaluado.replace(/[^0-9Kk]/g, '').toUpperCase() || '12345678K';
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_${Date.now()}`;

    let modoActual = 'DEMO';

    let evaluacionActiva = false;
    let aciertos = 0;
    let errores = 0;
    let tiemposReaccion = [];
    let tiempoRestante = 15;
    let timerInterval = null;
    let animFrameId = null;

    let ultimoToqueMs = 0;
    let aparicionZonaMs = null;
    let yaEntroEnZona = false;

    const bola = { x: 200, y: -20, r: 18, vy: 3.2 };
    const targetZone = { yMin: 200, yMax: 270 };

    let distanciaMedidaCm = 55;
    let estaBloqueadoPorDistancia = false;

    function asegurarLogoPunteoPro() {
        const img = document.getElementById('logoPunteoPro');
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

    function resolverDestinoPunteoPro() {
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
            nombre: urlParams.get('nombre') || datosUsuario.nombre || '',
            cargo: urlParams.get('cargo') || datosUsuario.cargo || '',
            empresa: urlParams.get('empresa') || datosUsuario.empresa || '',
            plan: urlParams.get('plan') || localStorage.getItem('sensometrika_b2b_plan') || 'PLUS',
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
        const dataStr = localStorage.getItem(`sensometrika_punteo_${cleanRut}_${sessionId}`);
        return dataStr !== null;
    }

    function actualizarEstadoUI() {
        const ejecucionOficialConcluida = verificarModuloEjecutadoEnSesion();
        const demoRealizada = localStorage.getItem(`punteo_demo_completada_${cleanRut}_${sessionId}`) === 'true';

        if (ejecucionOficialConcluida) {
            modoActual = 'BLOQUEADO';
        } else if (!demoRealizada) {
            modoActual = 'DEMO';
        } else {
            modoActual = 'OFICIAL';
        }

        if (modoActual === 'BLOQUEADO') {
            if (badgeText) badgeText.textContent = 'EVALUACIÓN REGISTRADA (1/1)';
            if (badgeDot) badgeDot.style.backgroundColor = '#10b981';
            if (btnStart) btnStart.style.display = 'none';
            if (btnNext) {
                btnNext.textContent = esFlujoDemo ? 'VOLVER AL MENÚ DEMO →' : 'VOLVER AL MENÚ DE PRUEBAS →';
                btnNext.style.display = 'block';
            }
            if (instructionText) instructionText.textContent = 'Evaluación Viso-Motriz finalizada con éxito. Retorna al menú.';
        } else if (modoActual === 'DEMO') {
            if (badgeText) badgeText.textContent = 'Paso 1: Calibración Demo (1/1)';
            if (badgeDot) badgeDot.style.backgroundColor = '#e5b324';
            if (btnStart) {
                btnStart.textContent = 'INICIAR CALIBRACIÓN DEMO (15 s)';
                btnStart.style.backgroundColor = '#e5b324';
                btnStart.style.display = 'block';
            }
            if (btnNext) btnNext.style.display = 'none';
            if (instructionText) instructionText.textContent = 'Modo Demo: Inducción táctil libre para habituarse al tiempo de caída del objetivo.';
        } else {
            if (badgeText) {
                badgeText.textContent = esFlujoDemo ? 'Fase 2: Simulación Demo B2B (1/1)' : 'Fase 2: Simulación Oficial B2B (1/1)';
            }
            if (badgeDot) badgeDot.style.backgroundColor = '#10b981';
            if (btnStart) {
                btnStart.textContent = 'INICIAR SIMULACIÓN OFICIAL B2B (1/1)';
                btnStart.style.backgroundColor = '#10b981';
                btnStart.style.display = 'block';
            }
            if (btnNext) btnNext.style.display = 'none';
            if (instructionText) instructionText.textContent = 'Evaluación Oficial D.S. N° 170: Registra la mayor precisión rítmica posible ante los impactos.';
        }
    }

    function resetearBola() {
        bola.x = 50 + Math.random() * 300;
        bola.y = -20;
        bola.vy = 2.8 + Math.random() * 1.4;
        yaEntroEnZona = false;
        aparicionZonaMs = null;
    }

    function actualizarMetricas() {
        if (metricAciertos) metricAciertos.textContent = aciertos;
        if (metricErrores) metricErrores.textContent = errores;

        let promLatencia = 0;
        if (tiemposReaccion.length > 0) {
            const suma = tiemposReaccion.reduce((a, b) => a + b, 0);
            promLatencia = Math.round(suma / tiemposReaccion.length);
        }
        if (metricLatencia) metricLatencia.textContent = `${promLatencia} ms`;
    }

    function renderLoop() {
        if (!canvas || !ctx) return;

        ctx.fillStyle = '#050a12';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.strokeStyle = evaluacionActiva ? '#f59e0b' : '#e5b324';
        ctx.lineWidth = 2;
        ctx.strokeRect(15, targetZone.yMin, 370, targetZone.yMax - targetZone.yMin);

        ctx.fillStyle = '#e5b324';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('ZONA DE IMPACTO RÍTMICO', 25, targetZone.yMin + 18);

        if (evaluacionActiva) {
            if (!estaBloqueadoPorDistancia) {
                bola.y += bola.vy;
            }

            const yBolaInf = bola.y + bola.r;
            if (yBolaInf >= targetZone.yMin && !yaEntroEnZona) {
                yaEntroEnZona = true;
                aparicionZonaMs = Date.now();
            }

            if (bola.y > canvas.height + bola.r) {
                errores++;
                resetearBola();
                actualizarMetricas();
            }

            ctx.beginPath();
            ctx.arc(bola.x, bola.y, bola.r, 0, Math.PI * 2);
            ctx.fillStyle = '#38bdf8';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
        } else {
            ctx.beginPath();
            ctx.arc(200, 130, 22, 0, Math.PI * 2);
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        animFrameId = requestAnimationFrame(renderLoop);
    }

    function evaluarImpacto(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!evaluacionActiva || estaBloqueadoPorDistancia) return;

        const ahora = Date.now();
        if (ahora - ultimoToqueMs < 180) return;
        ultimoToqueMs = ahora;

        const yBolaInf = bola.y + bola.r;
        const yBolaSup = bola.y - bola.r;

        if ((yBolaInf >= targetZone.yMin && bola.y <= targetZone.yMax) ||
            (yBolaSup <= targetZone.yMax && bola.y >= targetZone.yMin)) {
            aciertos++;

            if (aparicionZonaMs) {
                const latencia = Math.max(80, ahora - aparicionZonaMs);
                tiemposReaccion.push(latencia);
            }
        } else {
            errores++;
        }

        resetearBola();
        actualizarMetricas();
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

    function finalizarPrueba() {
        evaluacionActiva = false;
        if (timerInterval) clearInterval(timerInterval);

        const total = aciertos + errores;
        const precisionVal = total > 0 ? Math.round((aciertos / total) * 100) : 0;
        const latenciaMediaVal = tiemposReaccion.length > 0
            ? Math.round(tiemposReaccion.reduce((a, b) => a + b, 0) / tiemposReaccion.length)
            : 0;

        if (modoActual === 'DEMO') {
            localStorage.setItem(`punteo_demo_completada_${cleanRut}_${sessionId}`, 'true');

            mostrarModal(
                'CALIBRACIÓN DEMO COMPLETADA',
                `Aciertos: <b>${aciertos}</b><br>Pérdidas: <b>${errores}</b><br>Latencia Media: <b>${latenciaMediaVal} ms</b><br><br>Has completado la inducción libre. Presiona continuar para rendir la <b>Simulación Oficial B2B</b>.`,
                () => {
                    actualizarEstadoUI();
                }
            );
        } else {
            const registroData = {
                aciertos,
                errores,
                perdidas: errores,
                efectividad: precisionVal,
                score: precisionVal,
                precision: precisionVal,
                latencia: latenciaMediaVal,
                desviacionMs: latenciaMediaVal,
                latenciaRitmoMs: latenciaMediaVal,
                distanciaAvgCm: distanciaMedidaCm,
                aprobado: precisionVal >= 75 && aciertos >= 4,
                fecha: new Date().toISOString()
            };

            localStorage.setItem(`sensometrika_punteo_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
            localStorage.setItem(`sensometrika_last_punteo_${cleanRut}_${sessionId}`, JSON.stringify(registroData));
            localStorage.setItem('sensometrika_punteo', JSON.stringify(registroData));
            marcarCompletadoDemo();

            let modulosRendidos = {};
            try {
                modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
            } catch (_e) {}
            modulosRendidos.punteo = true;
            localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

            mostrarModal(
                'SIMULACIÓN OFICIAL B2B REGISTRADA',
                `Aciertos: <b>${aciertos}</b><br>Pérdidas: <b>${errores}</b><br>Latencia Media: <b>${latenciaMediaVal} ms</b><br>Precisión Rítmica: <b>${precisionVal}%</b><br><br><b>Resultado guardado con éxito.</b>`,
                () => {
                    window.ejecutarRetornoMenu();
                }
            );
        }
    }

    function iniciarPrueba() {
        if (modoActual === 'BLOQUEADO' || estaBloqueadoPorDistancia) return;
        if (timerInterval) clearInterval(timerInterval);

        aciertos = 0;
        errores = 0;
        tiemposReaccion = [];
        tiempoRestante = 15;
        evaluacionActiva = true;
        ultimoToqueMs = 0;

        actualizarMetricas();
        resetearBola();

        if (btnStart) btnStart.style.display = 'none';

        timerInterval = setInterval(() => {
            if (!estaBloqueadoPorDistancia) {
                tiempoRestante--;
            }
            if (tiempoRestante <= 0) {
                finalizarPrueba();
            }
        }, 1000);
    }

    window.ejecutarRetornoMenu = function () {
        if (timerInterval) clearInterval(timerInterval);
        if (animFrameId) cancelAnimationFrame(animFrameId);
        window.location.href = resolverDestinoPunteoPro();
    };

    if (canvasContainer) {
        canvasContainer.addEventListener('pointerdown', evaluarImpacto, { passive: false });
    }
    if (btnStart) {
        btnStart.addEventListener('click', iniciarPrueba);
    }

    const btnInfo = document.getElementById('btnInfo');
    if (btnInfo) {
        btnInfo.addEventListener('click', () => {
            mostrarModal(
                '¿CÓMO FUNCIONA?',
                'Toca la pantalla o haz clic cuando el círculo cruce dentro de la <b>ZONA DE IMPACTO RÍTMICO</b> para registrar aciertos y medir tu latencia viso-motriz.'
            );
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        asegurarLogoPunteoPro();

        if (esFlujoDemo) {
            const btnNav = document.getElementById('btnVolverNav');
            const sub = document.getElementById('subtituloPunteoPro');
            if (btnNav) btnNav.textContent = '← Menú Demo';
            if (sub) sub.textContent = 'MÓDULO PUNTEO VISO-MOTRIZ • DEMO B2B';
        }

        iniciarMediaPipeFaceMesh();
        actualizarEstadoUI();
        renderLoop();
    });
})();