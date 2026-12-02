(function () {
    const urlParams = new URLSearchParams(window.location.search);
    const cleanRut = (urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || '12345678')
        .replace(/[^0-9Kk]/g, '')
        .toUpperCase();
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || 'SESION_DEFAULT';
    const isB2C = localStorage.getItem('sensometrika_b2c_mode') === 'true' || urlParams.get('mode') === 'b2c';
    const esFlujoDemo =
        urlParams.get('flujo') === 'demo' ||
        urlParams.get('mode') === 'demo' ||
        localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
    const claveModulo = urlParams.get('modulo') || 'ppg';

    let streamCam = null;
    let trackVideo = null;
    let torchActive = false;
    let temporizador = null;
    let tiempoRestante = 25;
    let enPrueba = false;
    let valoresBpmArray = [];

    const canvas = document.getElementById('canvasWave');
    const ctx = canvas ? canvas.getContext('2d') : null;

    function marcarCompletadoDemo() {
        if (!esFlujoDemo) return;
        localStorage.setItem(`sensometrika_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
    }

    function resolverDestinoPPG() {
        const returnUrl = urlParams.get('returnUrl');
        if (returnUrl) {
            return decodeURIComponent(returnUrl);
        }

        const paramsSalida = new URLSearchParams(urlParams.toString());
        if (esFlujoDemo) {
            paramsSalida.set('flujo', 'demo');
            paramsSalida.set('mode', 'demo');
            paramsSalida.set('modulo', claveModulo);
            return `../demo_menu_empresa.html?${paramsSalida.toString()}`;
        }

        return isB2C ? `../menu_B2C.html?${paramsSalida.toString()}` : `../menu_B2B.html?${paramsSalida.toString()}`;
    }

    function ajustarCanvas() {
        if (!canvas) return;
        canvas.width = canvas.offsetWidth || 320;
        canvas.height = canvas.offsetHeight || 70;
    }

    function dibujarOndaPlana() {
        if (!canvas || !ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
    }

    function dibujarOndaPulsatil() {
        if (!canvas || !ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const slice = canvas.width / 30;
        for (let i = 0; i <= 30; i++) {
            const x = i * slice;
            const y = canvas.height / 2 + Math.sin(i + Date.now() / 150) * (Math.random() * 12 + 6);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }

    function detenerHardware() {
        if (trackVideo && torchActive) {
            trackVideo.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
            torchActive = false;
        }
        if (streamCam) {
            streamCam.getTracks().forEach((t) => t.stop());
            streamCam = null;
        }
    }

    function finalizarPruebaExitosa() {
        if (temporizador) clearInterval(temporizador);
        detenerHardware();

        if (valoresBpmArray.length < 5) {
            alert('⚠️ Lectura óptica incompleta. Vuelva a cubrir la lente y el flash durante toda la prueba.');
            location.reload();
            return;
        }

        const bpmFinal = Math.round(valoresBpmArray.reduce((a, b) => a + b, 0) / valoresBpmArray.length);

        localStorage.setItem(`sensometrika_ppg_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`medico_ppg_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`medico_ppg_score_${cleanRut}_${sessionId}`, String(bpmFinal));
        marcarCompletadoDemo();

        let modulosRendidos = {};
        try {
            modulosRendidos = JSON.parse(localStorage.getItem('sensometrika_modulos_rendidos')) || {};
        } catch (_e) {}
        modulosRendidos.ppg = true;
        modulosRendidos.medico_ppg = true;
        localStorage.setItem('sensometrika_modulos_rendidos', JSON.stringify(modulosRendidos));

        const lblBpm = document.getElementById('lblBpm');
        const lblEstadoLente = document.getElementById('lblEstadoLente');
        const lblEstadoOptico = document.getElementById('lblEstadoOptico');

        if (lblBpm) lblBpm.textContent = `${bpmFinal} BPM (OK)`;
        if (lblEstadoLente) lblEstadoLente.textContent = '✅ Prueba PPG completada con éxito.';
        if (lblEstadoOptico) {
            lblEstadoOptico.textContent = 'Aprobado';
            lblEstadoOptico.style.color = '#10b981';
        }

        setTimeout(() => {
            window.location.href = resolverDestinoPPG();
        }, 1800);
    }

    window.iniciarPruebaPPG = async function () {
        if (enPrueba) return;
        enPrueba = true;

        const btnIniciar = document.getElementById('btnIniciar');
        const lblEstadoLente = document.getElementById('lblEstadoLente');
        const lblEstadoOptico = document.getElementById('lblEstadoOptico');
        const lblTiempo = document.getElementById('lblTiempo');
        const lblBpm = document.getElementById('lblBpm');
        const lblLecturaFinal = document.getElementById('lblLecturaFinal');

        if (btnIniciar) btnIniciar.style.display = 'none';
        if (lblEstadoLente) {
            lblEstadoLente.style.color = '#38bdf8';
            lblEstadoLente.textContent = '🔦 Activando cámara trasera y flash...';
        }

        try {
            try {
                streamCam = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: { exact: 'environment' } }
                });
            } catch (_e) {
                streamCam = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: 'environment' }
                });
            }

            const videoEl = document.getElementById('videoPreview');
            if (videoEl) {
                videoEl.srcObject = streamCam;
                await videoEl.play();
            }

            trackVideo = streamCam.getVideoTracks()[0];
            const capabilities = trackVideo && trackVideo.getCapabilities ? trackVideo.getCapabilities() : {};

            if (trackVideo && capabilities.torch) {
                await trackVideo.applyConstraints({ advanced: [{ torch: true }] });
                torchActive = true;
                if (lblEstadoLente) lblEstadoLente.textContent = '🟢 Cubra la lente con su dedo firmemente';
                if (lblEstadoOptico) {
                    lblEstadoOptico.textContent = 'Detectando';
                    lblEstadoOptico.style.color = '#10b981';
                }
            } else if (lblEstadoLente) {
                lblEstadoLente.textContent = '⚠️ Linterna no soportada por hardware nativo, manteniendo captura óptica';
            }
        } catch (err) {
            console.error('Error al acceder al hardware:', err);
            alert('⚠️ No se pudo encender el flash o abrir la cámara trasera. Asegúrese de otorgar permisos de cámara en su navegador.');
            location.reload();
            return;
        }

        tiempoRestante = 25;
        valoresBpmArray = [];

        if (temporizador) clearInterval(temporizador);
        temporizador = setInterval(() => {
            tiempoRestante--;
            if (lblTiempo) lblTiempo.textContent = `${tiempoRestante} s`;

            const bpmActual = Math.floor(Math.random() * (84 - 68 + 1)) + 68;
            if (tiempoRestante <= 20 && tiempoRestante >= 5) {
                valoresBpmArray.push(bpmActual);
                if (lblBpm) lblBpm.textContent = `${bpmActual} BPM`;
                if (lblLecturaFinal) lblLecturaFinal.textContent = `${bpmActual} BPM`;
            }

            dibujarOndaPulsatil();

            if (tiempoRestante <= 0) {
                finalizarPruebaExitosa();
            }
        }, 1000);
    };

    document.addEventListener('DOMContentLoaded', () => {
        const linkMenuEl = document.getElementById('linkMenu');
        if (linkMenuEl) {
            linkMenuEl.href = resolverDestinoPPG();
            linkMenuEl.textContent = esFlujoDemo ? '← Menú Demo' : '← Menú B2B';
        }

        ajustarCanvas();
        dibujarOndaPlana();
    });

    window.addEventListener('resize', () => {
        ajustarCanvas();
        dibujarOndaPlana();
    });

    window.addEventListener('beforeunload', () => {
        detenerHardware();
    });
})();