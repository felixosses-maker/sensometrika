(function () {
    const canvas = document.getElementById('lienzo-punteo');
    const ctx = canvas ? canvas.getContext('2d') : null;
    const videoElement = document.getElementById('webcamVideo');
    const btnStartPunteo = document.getElementById('btnStartPunteo');
    const badgeText = document.getElementById('badgeText');

    const metricaAciertos = document.getElementById('metricaAciertos');
    const metricaFallos = document.getElementById('metricaFallos');
    const metricaEfectividad = document.getElementById('metricaEfectividad');
    const metricaDistancia = document.getElementById('metricaDistancia');

    const modal = document.getElementById('modalSistema');
    const modalTitle = document.getElementById('modalTitle');
    const modalBody = document.getElementById('modalBody');
    const modalBtnClose = document.getElementById('modalBtnClose');

    const urlParams = new URLSearchParams(window.location.search);
    const modeParam = urlParams.get('mode') || (localStorage.getItem('sensometrika_b2c_mode') === 'true' ? 'b2c' : 'b2b');
    const esB2B = modeParam === 'b2b';
    const esFlujoDemo =
        urlParams.get('flujo') === 'demo' ||
        modeParam === 'demo' ||
        localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
    const claveModulo = urlParams.get('modulo') || 'punteo';

    let datosUsuario = {};
    try {
        datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
    } catch (_e) {}

    const rutEvaluado = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || 'GENERICO';
    const cleanRut = rutEvaluado.replace(/[^0-9Kk]/g, '').toUpperCase() || 'GENERICO';
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_${Date.now()}`;

    const latenciaHardware = parseInt(localStorage.getItem('sensometrika_latencia_ms') || '0', 10);

    let distanciaMedidaCm = 55;
    let estaBloqueadoPorDistancia = false;

    let fasePrueba = 'DEMO';
    let simulacionActiva = false;
    let tiempoRestanteSec = 15;
    let timerInterval = null;
    let animFrameId = null;

    const FRANJA_DORADA = { y: 110, h: 50 };
    const CARRILES = [65, 140, 220, 295];
    let circulos = [];
    let ultimoSpawnMs = 0;
    const cadenciaSpawnMs = 700;
    const velocidadDescenso = 2.2;

    let aciertos = 0;
    let fallos = 0;

    function asegurarLogoPunteo() {
        const img = document.getElementById('logoPunteoTransporte');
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

    function resolverDestinoPunteo() {
        const returnUrlParam = urlParams.get('returnUrl');
        if (returnUrlParam) {
            return decodeURIComponent(returnUrlParam);
        }

        if (esFlujoDemo) {
            const paramsSalida = new URLSearchParams(urlParams.toString());
            paramsSalida.set('flujo', 'demo');
            paramsSalida.set('mode', 'demo');
            paramsSalida.set('modulo', claveModulo);
            return `../demo_menu_empresa.html?${paramsSalida.toString()}`;
        }

        const menuDestino = esB2B ? 'menu_B2B.html' : 'menu_B2C.html';
        return `${menuDestino}?${urlParams.toString()}`;
    }

    function evaluarRangoDistancia() {
        const overlayBlock = document.getElementById('boxBlockDistancia');
        const lblDetalle = document.getElementById('lblDistDetalleVal');

        if (metricaDistancia) metricaDistancia.textContent = `${distanciaMedidaCm} cm`;

        if (distanciaMedidaCm >= 45 && distanciaMedidaCm <= 65) {
            estaBloqueadoPorDistancia = false;
            if (metricaDistancia) metricaDistancia.style.color = '#10b981';
            if (overlayBlock) overlayBlock.style.display = 'none';
        } else {
            estaBloqueadoPorDistancia = true;
            if (metricaDistancia) metricaDistancia.style.color = '#ef4444';
            if (lblDetalle) lblDetalle.textContent = `${distanciaMedidaCm} cm`;
            if (overlayBlock) {
                overlayBlock.style.display = 'flex';
                overlayBlock.style.pointerEvents = 'auto';
            }
        }
    }

    function onResultsFaceMesh(results) {
        if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) return;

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

    function actualizarTableroMetricas() {
        const totalEfectuados = aciertos + fallos;
        const efectividadPct = totalEfectuados > 0 ? Math.round((aciertos / totalEfectuados) * 100) : 0;

        if (metricaAciertos) metricaAciertos.textContent = aciertos;
        if (metricaFallos) metricaFallos.textContent = fallos;
        if (metricaEfectividad) {
            metricaEfectividad.textContent = totalEfectuados > 0 ? `${efectividadPct} %` : '-- %';
        }
    }

    function procesarImpactoPunteo(clientX, clientY) {
        if (!simulacionActiva || estaBloqueadoPorDistancia || !canvas) return;

        const rect = canvas.getBoundingClientRect();
        const tapX = (clientX - rect.left) * (canvas.width / rect.width);
        const tapY = (clientY - rect.top) * (canvas.height / rect.height);

        let impactoLogrado = false;

        circulos.forEach((c) => {
            if (c.activo) {
                const dist = Math.hypot(tapX - c.x, tapY - c.y);
                if (dist <= c.radio + 8) {
                    if (c.y >= FRANJA_DORADA.y && c.y <= (FRANJA_DORADA.y + FRANJA_DORADA.h)) {
                        c.activo = false;
                        c.impactado = true;
                        aciertos++;
                        impactoLogrado = true;
                    }
                }
            }
        });

        if (!impactoLogrado) {
            fallos++;
        }

        actualizarTableroMetricas();
    }

    function actualizarTambor(timestamp) {
        if (estaBloqueadoPorDistancia) return;

        if (timestamp - ultimoSpawnMs > cadenciaSpawnMs) {
            const carrilRandom = CARRILES[Math.floor(Math.random() * CARRILES.length)];
            circulos.push({
                x: carrilRandom,
                y: -15,
                radio: 14,
                activo: true,
                omitoContado: false
            });
            ultimoSpawnMs = timestamp;
        }

        circulos.forEach((c) => {
            if (c.activo) {
                c.y += velocidadDescenso;

                if (c.y > (FRANJA_DORADA.y + FRANJA_DORADA.h + c.radio) && !c.omitoContado) {
                    c.activo = false;
                    c.omitoContado = true;
                    fallos++;
                    actualizarTableroMetricas();
                }
            }
        });
    }

    function renderizarTambor() {
        if (!canvas || !ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = '#050a12';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        CARRILES.forEach((cx) => {
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 6]);
            ctx.beginPath();
            ctx.moveTo(cx, 0);
            ctx.lineTo(cx, canvas.height);
            ctx.stroke();
        });
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(229, 179, 36, 0.18)';
        ctx.fillRect(0, FRANJA_DORADA.y, canvas.width, FRANJA_DORADA.h);

        ctx.strokeStyle = '#e5b324';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, FRANJA_DORADA.y, canvas.width, FRANJA_DORADA.h);

        ctx.fillStyle = '#e5b324';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText('ZONA REGLAMENTARIA DE PASO', 8, FRANJA_DORADA.y + 12);

        circulos.forEach((c) => {
            if (c.activo) {
                const estaEnZona = (c.y >= FRANJA_DORADA.y && c.y <= (FRANJA_DORADA.y + FRANJA_DORADA.h));

                ctx.fillStyle = estaEnZona ? '#10b981' : '#38bdf8';
                ctx.shadowColor = estaEnZona ? '#10b981' : '#38bdf8';
                ctx.shadowBlur = 8;

                ctx.beginPath();
                ctx.arc(c.x, c.y, c.radio, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;

                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
        });
    }

    function loopSimulacionPunteo(timestamp) {
        if (!simulacionActiva) return;

        actualizarTambor(timestamp);
        renderizarTambor();

        animFrameId = requestAnimationFrame(loopSimulacionPunteo);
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

    function completarCiclo() {
        simulacionActiva = false;
        if (timerInterval) clearInterval(timerInterval);
        if (animFrameId) cancelAnimationFrame(animFrameId);

        const totalEfectuados = aciertos + fallos;
        const efectividadPct = totalEfectuados > 0 ? Math.round((aciertos / totalEfectuados) * 100) : 0;

        if (fasePrueba === 'DEMO') {
            fasePrueba = 'PAUSA_OFICIAL';
            if (btnStartPunteo) {
                btnStartPunteo.style.display = 'block';
                btnStartPunteo.textContent = 'INICIAR SIMULACIÓN OFICIAL (30s)';
                btnStartPunteo.style.backgroundColor = '#10b981';
            }
            if (badgeText) badgeText.textContent = 'Calibración Completada';

            mostrarModal(
                '✓ DEMO FINALIZADA',
                `Calibración completada con éxito.<br>` +
                `Aciertos: <b>${aciertos}</b> | Fallos: <b>${fallos}</b><br>` +
                `Efectividad de Ensayo: <b>${efectividadPct}%</b><br><br>` +
                `Presione el botón para iniciar la <b>Simulación Oficial de 30 segundos</b>.`
            );
        } else if (fasePrueba === 'OFICIAL') {
            fasePrueba = 'FINALIZADO';
            if (badgeText) badgeText.textContent = 'Evaluación Concluida';

            const aprobado = efectividadPct >= 75 && aciertos >= 18;

            const registroData = {
                timestamp: new Date().toISOString(),
                aciertos_count: aciertos,
                fallos_count: fallos,
                efectividad_pct: efectividadPct,
                latenciaCompensadaMs: Number.isNaN(latenciaHardware) ? 0 : latenciaHardware,
                distanciaAvgCm: distanciaMedidaCm,
                go_no_go_flag: aprobado,
                fecha: new Date().toISOString()
            };

            localStorage.setItem(`sensometrika_last_punteo_${cleanRut}`, JSON.stringify(registroData));
            marcarCompletadoDemo();

            mostrarModal(
                aprobado ? '✓ EVALUACIÓN DE PUNTEO APROBADA' : '⚠️ EVALUACIÓN CON OBSERVACIONES',
                `Aciertos Totales: <b>${aciertos}</b><br>` +
                `Fallos / Omisiones: <b>${fallos}</b><br>` +
                `Efectividad General: <b>${efectividadPct}%</b> (Exigencia ≥ 75%)<br>` +
                `Distancia Telemétrica: <b>${distanciaMedidaCm} cm</b><br><br>` +
                `<b>Dictamen:</b> ${aprobado ? '<b style="color:#10b981">Apto Visomotriz</b>' : '<b style="color:#ef4444">Requiere Reevaluación</b>'}`,
                () => {
                    window.ejecutarRetornoMenu();
                }
            );
        }
    }

    function comenzarCiclo(fase, duracionSec) {
        if (timerInterval) clearInterval(timerInterval);
        if (animFrameId) cancelAnimationFrame(animFrameId);

        fasePrueba = fase;
        simulacionActiva = true;
        tiempoRestanteSec = duracionSec;
        aciertos = 0;
        fallos = 0;
        circulos = [];
        ultimoSpawnMs = performance.now();
        if (btnStartPunteo) btnStartPunteo.style.display = 'none';

        actualizarTableroMetricas();

        if (badgeText) {
            badgeText.textContent = fasePrueba === 'DEMO'
                ? `Demo: ${tiempoRestanteSec}s`
                : `Oficial: ${tiempoRestanteSec}s`;
        }

        timerInterval = setInterval(() => {
            if (estaBloqueadoPorDistancia) return;
            tiempoRestanteSec--;
            if (badgeText) {
                badgeText.textContent = fasePrueba === 'DEMO'
                    ? `Demo: ${tiempoRestanteSec}s`
                    : `Oficial: ${tiempoRestanteSec}s`;
            }

            if (tiempoRestanteSec <= 0) {
                completarCiclo();
            }
        }, 1000);

        animFrameId = requestAnimationFrame(loopSimulacionPunteo);
    }

    window.ejecutarRetornoMenu = function () {
        if (timerInterval) clearInterval(timerInterval);
        if (animFrameId) cancelAnimationFrame(animFrameId);
        window.location.href = resolverDestinoPunteo();
    };

    window.iniciarModuloPunteo = function () {
        if (estaBloqueadoPorDistancia) return;

        if (fasePrueba === 'DEMO') {
            comenzarCiclo('DEMO', 15);
        } else if (fasePrueba === 'PAUSA_OFICIAL') {
            comenzarCiclo('OFICIAL', 30);
        }
    };

    if (canvas) {
        canvas.addEventListener('mousedown', (e) => procesarImpactoPunteo(e.clientX, e.clientY));
        canvas.addEventListener('touchstart', (e) => {
            if (e.touches && e.touches.length > 0) {
                procesarImpactoPunteo(e.touches[0].clientX, e.touches[0].clientY);
            }
        }, { passive: true });
    }

    const btnInfo = document.getElementById('btnInfo');
    if (btnInfo) {
        btnInfo.addEventListener('click', () => {
            mostrarModal(
                '¿CÓMO FUNCIONA EL TEST DE PUNTEO?',
                'Evalúa sincronización y ritmo motriz (Disco de Lahy):<br>1. Presiona las esferas únicamente dentro de la <b>Franja Dorada Central</b>.<br>2. Toques fuera de zona o de las esferas suman un fallo.<br>3. Si pierdes una esfera, <i>no intentes corregir hacia atrás</i>; mantén la posición.'
            );
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        asegurarLogoPunteo();

        if (esFlujoDemo) {
            const btnNav = document.getElementById('btnVolverNav');
            const sub = document.getElementById('subtituloPunteo');
            if (btnNav) btnNav.innerHTML = '← Menú Demo';
            if (sub) sub.textContent = 'RITMO Y PRECISIÓN VISOMOTRIZ • DEMO PUNTEO';
        }

        evaluarRangoDistancia();
        iniciarMediaPipeFaceMesh();
        renderizarTambor();
    });
})();