(function () {
    const canvas = document.getElementById('lienzo-visual');
    const ctx = canvas ? canvas.getContext('2d') : null;
    const videoElement = document.getElementById('webcamVideo');
    const instructionText = document.getElementById('instructionText');
    const btnStartVisual = document.getElementById('btnStartVisual');
    const gridOpciones = document.getElementById('gridOpciones');
    const badgeText = document.getElementById('badgeText');

    const metricaFase = document.getElementById('metricaFase');
    const metricaLamina = document.getElementById('metricaLamina');
    const metricaAciertos = document.getElementById('metricaAciertos');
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
    const claveModulo = urlParams.get('modulo') || 'visual';

    let datosUsuario = {};
    try {
        datosUsuario = JSON.parse(localStorage.getItem('sensometrika_datos_usuario')) || {};
    } catch (_e) {}

    const rutEvaluado = urlParams.get('rut') || datosUsuario.rut || localStorage.getItem('sensometrika_rut') || 'GENERICO';
    const cleanRut = rutEvaluado.replace(/[^0-9Kk]/g, '').toUpperCase() || 'GENERICO';
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || `SESION_${cleanRut}_${Date.now()}`;

    let distanciaMedidaCm = 55;
    let estaBloqueadoPorDistancia = false;

    let pasoActual = 0;
    let aciertosCromatica = 0;
    let aciertosAgudeza = 0;
    let simulacionActiva = false;

    let bancoPruebas = [];

    function asegurarLogoVisual() {
        const img = document.getElementById('logoVisualTransporte');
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

    function resolverDestinoVisual() {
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

    function mezclarArray(arr) {
        return [...arr].sort(() => Math.random() - 0.5);
    }

    function generarBancoPruebasAleatorio() {
        const laminasIshihara = [
            { tipo: 'ishihara', valor: '12', opciones: ['12', '74', '8', 'Ninguno'] },
            { tipo: 'ishihara', valor: '8', opciones: ['3', '8', '6', 'Ninguno'] },
            { tipo: 'ishihara', valor: '74', opciones: ['21', '74', '71', 'Ninguno'] }
        ];

        const laminasSnellen = [
            { tipo: 'snellen', rotacion: 0, valor: 'Derecha', opciones: ['Derecha', 'Izquierda', 'Arriba', 'Abajo'] },
            { tipo: 'snellen', rotacion: Math.PI, valor: 'Izquierda', opciones: ['Derecha', 'Izquierda', 'Arriba', 'Abajo'] },
            { tipo: 'snellen', rotacion: -Math.PI / 2, valor: 'Arriba', opciones: ['Derecha', 'Izquierda', 'Arriba', 'Abajo'] }
        ];

        laminasIshihara.forEach((l) => {
            l.opciones = mezclarArray(l.opciones);
        });
        laminasSnellen.forEach((l) => {
            l.opciones = mezclarArray(l.opciones);
        });

        bancoPruebas = [...mezclarArray(laminasIshihara), ...mezclarArray(laminasSnellen)];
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

    function dibujarPlacaIshiharaCanvas(numeroStr) {
        if (!canvas || !ctx) return;
        const centroX = canvas.width / 2;
        const centroY = canvas.height / 2;
        const radioPlaca = 95;

        ctx.fillStyle = '#0a1322';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.beginPath();
        ctx.arc(centroX, centroY, radioPlaca, 0, Math.PI * 2);
        ctx.fillStyle = '#080d19';
        ctx.fill();

        const coloresFondo = ['#15803d', '#16a34a', '#22c55e', '#4ade80', '#14532d', '#65a30d'];

        for (let a = 0; a < Math.PI * 2; a += 0.20) {
            for (let r = 16; r < radioPlaca - 6; r += 13) {
                const x = centroX + Math.cos(a) * r + (Math.sin(r) * 3);
                const y = centroY + Math.sin(a) * r + (Math.cos(r) * 3);
                ctx.beginPath();
                ctx.arc(x, y, 4.2 + (r % 3.5), 0, Math.PI * 2);
                ctx.fillStyle = coloresFondo[(Math.floor(x + y)) % coloresFondo.length];
                ctx.fill();
            }
        }

        ctx.save();
        ctx.font = '900 62px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ea580c';
        ctx.shadowColor = 'rgba(234, 88, 12, 0.4)';
        ctx.shadowBlur = 6;
        ctx.fillText(numeroStr, centroX, centroY + 2);
        ctx.restore();
    }

    function dibujarOptotipoSnellenCanvas(rotacionRad) {
        if (!canvas || !ctx) return;
        const centroX = canvas.width / 2;
        const centroY = canvas.height / 2;

        ctx.fillStyle = '#050a12';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.save();
        ctx.translate(centroX, centroY);
        ctx.rotate(rotacionRad);

        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(56, 189, 248, 0.7)';
        ctx.shadowBlur = 12;

        ctx.fillRect(-32, -32, 13, 64);
        ctx.fillRect(-32, -32, 64, 13);
        ctx.fillRect(-32, -6, 44, 13);
        ctx.fillRect(-32, 19, 64, 13);

        ctx.restore();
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

    function finalizarPruebaVisual() {
        simulacionActiva = false;
        if (gridOpciones) gridOpciones.innerHTML = '';

        const totalAciertos = aciertosCromatica + aciertosAgudeza;
        const pctAcierto = Math.round((totalAciertos / Math.max(1, bancoPruebas.length)) * 100);

        const aprobado = pctAcierto >= 80 && aciertosCromatica >= 2;

        const registroData = {
            timestamp: new Date().toISOString(),
            aciertos_cromatica: aciertosCromatica,
            aciertos_agudeza: aciertosAgudeza,
            aciertos_totales: totalAciertos,
            efectividad_pct: pctAcierto,
            distanciaAvgCm: distanciaMedidaCm,
            go_no_go_flag: aprobado,
            fecha: new Date().toISOString()
        };

        localStorage.setItem(`sensometrika_last_visual_${cleanRut}`, JSON.stringify(registroData));
        marcarCompletadoDemo();

        mostrarModal(
            aprobado ? '✓ TAMIZAJE VISUAL APROBADO' : '⚠️ EVALUACIÓN VISUAL OBSERVADA',
            `Aciertos Cromáticos (Ishihara): <b>${aciertosCromatica} de 3</b><br>` +
            `Aciertos Agudeza (Snellen): <b>${aciertosAgudeza} de 3</b><br>` +
            `Efectividad Global: <b>${pctAcierto}%</b> (Exigencia ≥ 80%)<br>` +
            `Distancia Telemétrica: <b>${distanciaMedidaCm} cm</b><br><br>` +
            `<b>Dictamen:</b> ${aprobado ? '<b style="color:#10b981">Visión Compatible con Conducción/Operación</b>' : '<b style="color:#ef4444">Requiere Evaluación Oftalmológica de Gabinete</b>'}`,
            () => {
                window.ejecutarRetornoMenu();
            }
        );
    }

    function procesarRespuestaOpcion(esCorrecta, tipoPaso) {
        if (!simulacionActiva || estaBloqueadoPorDistancia) return;

        if (esCorrecta) {
            if (tipoPaso === 'ishihara') aciertosCromatica++;
            else aciertosAgudeza++;
        }

        pasoActual++;
        cargarLaminaEstimulo();
    }

    function cargarLaminaEstimulo() {
        if (pasoActual >= bancoPruebas.length) {
            finalizarPruebaVisual();
            return;
        }

        const p = bancoPruebas[pasoActual];
        if (metricaLamina) metricaLamina.textContent = `${pasoActual + 1} / ${bancoPruebas.length}`;
        if (metricaAciertos) metricaAciertos.textContent = aciertosCromatica + aciertosAgudeza;

        if (ctx && canvas) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        if (p.tipo === 'ishihara') {
            if (metricaFase) {
                metricaFase.textContent = 'Cromática';
                metricaFase.style.color = '#e5b324';
            }
            if (badgeText) badgeText.textContent = `Fase Cromática (Lámina ${pasoActual + 1})`;
            if (instructionText) {
                instructionText.innerHTML = '<b>Test Cromático:</b> ¿Qué número identifica dentro de la tarjeta de color?';
            }
            dibujarPlacaIshiharaCanvas(p.valor);
        } else {
            if (metricaFase) {
                metricaFase.textContent = 'Agudeza (E)';
                metricaFase.style.color = '#38bdf8';
            }
            if (badgeText) badgeText.textContent = `Agudeza Visual (Lámina ${pasoActual + 1})`;
            if (instructionText) {
                instructionText.innerHTML = '<b>Optotipo Snellen:</b> ¿Hacia dónde apuntan las barras abiertas de la letra <b>E</b>?';
            }
            dibujarOptotipoSnellenCanvas(p.rotacion);
        }

        if (gridOpciones) {
            gridOpciones.innerHTML = '';
            p.opciones.forEach((opc) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'btn-opt';
                btn.textContent = opc;
                btn.onclick = () => procesarRespuestaOpcion(opc === p.valor, p.tipo);
                gridOpciones.appendChild(btn);
            });
        }
    }

    window.ejecutarRetornoMenu = function () {
        window.location.href = resolverDestinoVisual();
    };

    window.iniciarTamizajeVisual = function () {
        if (estaBloqueadoPorDistancia) return;

        simulacionActiva = true;
        pasoActual = 0;
        aciertosCromatica = 0;
        aciertosAgudeza = 0;

        generarBancoPruebasAleatorio();
        if (btnStartVisual) btnStartVisual.style.display = 'none';

        cargarLaminaEstimulo();
    };

    const btnInfo = document.getElementById('btnInfo');
    if (btnInfo) {
        btnInfo.addEventListener('click', () => {
            mostrarModal(
                '¿CÓMO FUNCIONA EL TAMIZAJE VISUAL?',
                'Evalúa la capacidad visual mínima requerida para el trabajo en ruta/faena:<br>1. <b>Fase Cromática (Ishihara):</b> Identifica el número inmerso en las tarjetas de puntos de color.<br>2. <b>Fase Agudeza (Snellen):</b> Indica la dirección hacia la que abren los brazos de la letra <b>E</b>.<br>3. Mantenga el rostro entre 45 cm y 65 cm del lente.'
            );
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        asegurarLogoVisual();

        if (esFlujoDemo) {
            const btnNav = document.getElementById('btnVolverNav');
            const sub = document.getElementById('subtituloVisual');
            if (btnNav) btnNav.innerHTML = '← Menú Demo';
            if (sub) sub.textContent = 'TAMIZAJE VISUAL TRANSPORTE • DEMO ISHIHARA & SNELLEN';
        }

        evaluarRangoDistancia();
        iniciarMediaPipeFaceMesh();

        if (ctx && canvas) {
            ctx.fillStyle = '#050a12';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#38bdf8';
            ctx.font = 'bold 14px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('SENSOMETRIKA • VISOR DE SCREENING VISUAL', canvas.width / 2, canvas.height / 2);
        }
    });
})();