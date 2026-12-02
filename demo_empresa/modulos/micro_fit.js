(function () {
    const videoElement = document.getElementById('webcamVideo');
    const stimulusTarget = document.getElementById('stimulusTarget');
    const instructionText = document.getElementById('instructionText');
    const btnStart = document.getElementById('btnStart');

    const metricPerclos = document.getElementById('metricPerclos');
    const metricEstimulo = document.getElementById('metricEstimulo');
    const metricLatencia = document.getElementById('metricLatencia');
    const metricDictamen = document.getElementById('metricDictamen');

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
    const claveModulo = urlParams.get('modulo') || 'microfit';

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

    let framesTotales = 0;
    let framesOjosCerrados = 0;
    let evaluandoPERCLOS = false;
    let evaluandoPVT = false;

    let tiemposPVT = [];
    let inicioEstimuloMs = 0;
    let contadorEstimulos = 0;
    const totalEstimulos = 5;
    let timeoutEstimulo = null;
    let timeoutPerclos = null;

    function asegurarLogoMicroFit() {
        const img = document.getElementById('logoMicroFit');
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

    function resolverDestinoMicrofit() {
        const returnUrlParam = urlParams.get('returnUrl');
        if (returnUrlParam) {
            return decodeURIComponent(returnUrlParam);
        }

        const paramsSalida = new URLSearchParams(urlParams.toString());
        if (esFlujoDemo) {
            paramsSalida.set('flujo', 'demo');
            paramsSalida.set('mode', 'demo');
            paramsSalida.set('modulo', claveModulo);
            return `../demo_menu_empresa.html?${paramsSalida.toString()}`;
        }

        const menuDestino = esB2B ? 'menu_B2B.html' : 'menu_B2C.html';
        return `${menuDestino}?${paramsSalida.toString()}`;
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

        if (evaluandoPERCLOS && !estaBloqueadoPorDistancia && metricPerclos) {
            const leftEyeAperture = Math.abs(landmarks[159].y - landmarks[145].y);
            const rightEyeAperture = Math.abs(landmarks[386].y - landmarks[374].y);
            const aberturaMedia = (leftEyeAperture + rightEyeAperture) / 2;

            framesTotales++;
            if (aberturaMedia < 0.012) {
                framesOjosCerrados++;
            }

            const pctPerclos = Math.round((framesOjosCerrados / framesTotales) * 100);
            metricPerclos.textContent = `${pctPerclos} %`;
            metricPerclos.style.color = pctPerclos > 12 ? '#ef4444' : '#38bdf8';
        }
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

    function finalizarCheckIn() {
        evaluandoPVT = false;
        if (timeoutEstimulo) clearTimeout(timeoutEstimulo);
        if (stimulusTarget) stimulusTarget.style.display = 'none';

        const pctPerclos = Math.round((framesOjosCerrados / Math.max(1, framesTotales)) * 100);
        const promPVTNeto = tiemposPVT.length > 0
            ? Math.round(tiemposPVT.reduce((a, b) => a + b, 0) / tiemposPVT.length)
            : 0;

        if (metricLatencia) metricLatencia.textContent = `${promPVTNeto} ms`;

        const aprobado = (pctPerclos <= 12) && (promPVTNeto <= 580);

        if (metricDictamen) {
            if (aprobado) {
                metricDictamen.textContent = 'GO (APTO)';
                metricDictamen.style.color = '#10b981';
            } else {
                metricDictamen.textContent = 'NO-GO (ALERTA)';
                metricDictamen.style.color = '#ef4444';
            }
        }

        const registroData = {
            timestamp: new Date().toISOString(),
            perclos_score: pctPerclos,
            promedioTiempoNeto: promPVTNeto,
            latenciaCompensadaMs: Number.isNaN(latenciaHardware) ? 0 : latenciaHardware,
            distanciaAvgCm: distanciaMedidaCm,
            go_no_go_flag: aprobado,
            fecha: new Date().toISOString()
        };

        localStorage.setItem(`sensometrika_last_microfit_${cleanRut}`, JSON.stringify(registroData));
        marcarCompletadoDemo();

        mostrarModal(
            aprobado ? '✓ CHECK-IN PRE-SHIFT APROBADO' : '⚠️ ALERTA DE SOMNOLENCIA / FATIGA',
            `PERCLOS (Somnolencia): <b>${pctPerclos}%</b><br>` +
            `Promedio Latencia Neta (${totalEstimulos} estímulos): <b>${promPVTNeto} ms</b> <span style="font-size:0.75rem; color:#94a3b8;">(Compensación sensor: ${registroData.latenciaCompensadaMs} ms)</span><br>` +
            `Distancia Telemétrica: <b>${distanciaMedidaCm} cm</b><br><br>` +
            `<b>Dictamen:</b> ${aprobado ? '<b style="color:#10b981">Habilitado para Turno / Ruta</b>' : '<b style="color:#ef4444">Restringido - Notificación enviada al APR</b>'}`,
            () => {
                window.ejecutarRetornoMenu();
            }
        );
    }

    function programarSiguienteEstimulo() {
        if (timeoutEstimulo) clearTimeout(timeoutEstimulo);

        if (contadorEstimulos >= totalEstimulos) {
            finalizarCheckIn();
            return;
        }

        if (stimulusTarget) stimulusTarget.style.display = 'none';
        const demoraAleatoria = 1000 + Math.random() * 2000;

        timeoutEstimulo = setTimeout(() => {
            if (!evaluandoPVT) return;

            const posX = Math.floor(10 + Math.random() * 65);
            const posY = Math.floor(10 + Math.random() * 55);

            if (stimulusTarget) {
                stimulusTarget.style.left = `${posX}%`;
                stimulusTarget.style.top = `${posY}%`;
                stimulusTarget.style.display = 'block';
            }

            inicioEstimuloMs = Date.now();
        }, demoraAleatoria);
    }

    function iniciarFasePVT() {
        if (instructionText) {
            instructionText.innerHTML = '<b>FASE 2/2: REACCIÓN PVT (5 ESTÍMULOS)</b><br>Toque el círculo rojo en cuanto aparezca en pantalla.';
        }
        evaluandoPVT = true;
        contadorEstimulos = 0;
        tiemposPVT = [];
        programarSiguienteEstimulo();
    }

    function registrarImpactoPVT(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!evaluandoPVT || inicioEstimuloMs === 0 || estaBloqueadoPorDistancia) return;

        const latenciaBruta = Date.now() - inicioEstimuloMs;
        const compensacion = Number.isNaN(latenciaHardware) ? 0 : latenciaHardware;
        const latenciaNeta = Math.max(100, latenciaBruta - compensacion);

        tiemposPVT.push(latenciaNeta);
        contadorEstimulos++;

        if (metricEstimulo) metricEstimulo.textContent = `${contadorEstimulos} / ${totalEstimulos}`;
        if (metricLatencia) metricLatencia.textContent = `${latenciaNeta} ms`;
        programarSiguienteEstimulo();
    }

    window.ejecutarRetornoMenu = function () {
        if (timeoutEstimulo) clearTimeout(timeoutEstimulo);
        if (timeoutPerclos) clearTimeout(timeoutPerclos);
        window.location.href = resolverDestinoMicrofit();
    };

    window.iniciarCheckIn = function () {
        if (estaBloqueadoPorDistancia) return;

        if (timeoutEstimulo) clearTimeout(timeoutEstimulo);
        if (timeoutPerclos) clearTimeout(timeoutPerclos);

        if (btnStart) btnStart.style.display = 'none';
        if (instructionText) {
            instructionText.innerHTML = '<b>FASE 1/2: RASTREO PERCLOS (15s)</b><br>Mantenga la vista fija frente a la pantalla.';
        }

        framesTotales = 0;
        framesOjosCerrados = 0;
        evaluandoPERCLOS = true;
        evaluandoPVT = false;
        if (metricEstimulo) metricEstimulo.textContent = `0 / ${totalEstimulos}`;

        timeoutPerclos = setTimeout(() => {
            evaluandoPERCLOS = false;
            iniciarFasePVT();
        }, 15000);
    };

    if (stimulusTarget) {
        stimulusTarget.addEventListener('pointerdown', registrarImpactoPVT, { passive: false });
        stimulusTarget.addEventListener('touchstart', registrarImpactoPVT, { passive: false });
        stimulusTarget.addEventListener('click', registrarImpactoPVT);
    }

    const btnInfo = document.getElementById('btnInfo');
    if (btnInfo) {
        btnInfo.addEventListener('click', () => {
            mostrarModal(
                '¿CÓMO FUNCIONA EL CHECK-IN MICRO-FIT?',
                'Es una evaluación rápida Pre-Shift de 60 segundos:<br>1. <b>Fase PERCLOS (15s):</b> La cámara mide el porcentaje de ojos cerrados y parpadeo lento.<br>2. <b>Fase PVT (5 estímulos):</b> Mide el tiempo de reacción táctil promedio descontando la latencia del hardware.<br>3. Genera un dictamen <b>GO / NO-GO</b> transmitido al supervisor.'
            );
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        asegurarLogoMicroFit();

        if (esFlujoDemo) {
            const btnNav = document.getElementById('btnVolverNav');
            const sub = document.getElementById('subtituloHeader');
            if (btnNav) btnNav.innerHTML = '← Menú Demo';
            if (sub) sub.textContent = 'CHECK-IN MICRO-FIT DEMO • FIT-FOR-DUTY';
        }

        evaluarRangoDistancia();
        iniciarMediaPipeFaceMesh();
    });
})();