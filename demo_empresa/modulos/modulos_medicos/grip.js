(function () {
    const urlParams = new URLSearchParams(window.location.search);
    const rut = urlParams.get('rut') || localStorage.getItem('sensometrika_rut') || '12.345.678-K';
    const cleanRut = rut.replace(/[^0-9Kk]/g, '').toUpperCase();
    const sessionId = urlParams.get('session') || localStorage.getItem('sensometrika_session_activa') || 'SESION_DEFAULT';
    const isB2C = localStorage.getItem('sensometrika_b2c_mode') === 'true' || urlParams.get('mode') === 'b2c';
    const esFlujoDemo =
        urlParams.get('flujo') === 'demo' ||
        urlParams.get('mode') === 'demo' ||
        localStorage.getItem('sensometrika_flujo_demo_activo') === 'true';
    const claveModulo = urlParams.get('modulo') || 'grip';

    let tiempoRestante = 20;
    let intervalo = null;
    let testActivo = false;
    let totalMuestras = 0;
    let muestrasExitosasDual = 0;

    const gripPad = document.getElementById('gripPad');
    const zoneLeft = document.getElementById('zoneLeft');
    const zoneRight = document.getElementById('zoneRight');
    const statusLeft = document.getElementById('statusLeft');
    const statusRight = document.getElementById('statusRight');

    function marcarDual(izq, der) {
        totalMuestras++;
        if (izq) {
            if (zoneLeft) zoneLeft.classList.add('active-touch');
            if (statusLeft) {
                statusLeft.textContent = 'Presionando ✓';
                statusLeft.style.color = '#10b981';
            }
        } else {
            if (zoneLeft) zoneLeft.classList.remove('active-touch');
            if (statusLeft) {
                statusLeft.textContent = 'Sin contacto';
                statusLeft.style.color = 'var(--text-muted)';
            }
        }

        if (der) {
            if (zoneRight) zoneRight.classList.add('active-touch');
            if (statusRight) {
                statusRight.textContent = 'Presionando ✓';
                statusRight.style.color = '#10b981';
            }
        } else {
            if (zoneRight) zoneRight.classList.remove('active-touch');
            if (statusRight) {
                statusRight.textContent = 'Sin contacto';
                statusRight.style.color = 'var(--text-muted)';
            }
        }

        if (izq && der) {
            muestrasExitosasDual++;
        }
    }

    function procesarToques(e) {
        if (!testActivo || !gripPad) return;
        e.preventDefault();

        const rect = gripPad.getBoundingClientRect();
        const mitadAncho = rect.width / 2;

        let tocaIzquierda = false;
        let tocaDerecha = false;

        for (let i = 0; i < e.touches.length; i++) {
            const touchX = e.touches[i].clientX - rect.left;
            if (touchX < mitadAncho) tocaIzquierda = true;
            else tocaDerecha = true;
        }

        marcarDual(tocaIzquierda, tocaDerecha);
    }

    function terminarPrueba() {
        testActivo = false;
        if (zoneLeft) zoneLeft.classList.remove('active-touch');
        if (zoneRight) zoneRight.classList.remove('active-touch');

        const porcentajeSimetria = totalMuestras > 0 ? Math.round((muestrasExitosasDual / totalMuestras) * 100) : 100;
        const aprobado = porcentajeSimetria >= 60;

        localStorage.setItem(`medico_grip_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`sensometrika_grip_${cleanRut}_${sessionId}`, 'true');
        localStorage.setItem(`sensometrika_last_grip_${cleanRut}_${sessionId}`, JSON.stringify({
            aprobado,
            porcentajeSimetria,
            timestamp: Date.now()
        }));

        if (esFlujoDemo) {
            localStorage.setItem(`sensometrika_demo_completado_${claveModulo}_${cleanRut}_${sessionId}`, 'true');
            const btnGuardarVolver = document.getElementById('btnGuardarVolver');
            if (btnGuardarVolver) btnGuardarVolver.textContent = 'GUARDAR Y VOLVER AL MENÚ DEMO';
        }

        const txtResumen = document.getElementById('txtResumenGrip');
        if (txtResumen) {
            txtResumen.innerHTML = `
                Estabilidad Bilateral Sostenida: <strong>${porcentajeSimetria}%</strong><br>
                Resultado Clínico: <strong style="color:${aprobado ? '#10b981' : '#ef4444'}">${aprobado ? 'APTO / FUERZA ESTABLE' : 'OBSERVADO'}</strong>
            `;
        }

        const modalResultado = document.getElementById('modalResultado');
        if (modalResultado) modalResultado.style.display = 'flex';
    }

    function resolverDestinoGrip() {
        const returnUrl = urlParams.get('returnUrl');
        if (returnUrl) {
            return decodeURIComponent(returnUrl);
        }

        const paramsRedir = new URLSearchParams(window.location.search);
        if (esFlujoDemo) {
            paramsRedir.set('flujo', 'demo');
            paramsRedir.set('mode', 'demo');
            paramsRedir.set('modulo', claveModulo);
            return `../demo_empresa/demo_menu_b2b.html?${paramsRedir.toString()}`;
        }

        return isB2C ? `../menu_B2C.html?${paramsRedir.toString()}` : `../menu_B2B.html?${paramsRedir.toString()}`;
    }

    window.iniciarPruebaGrip = function () {
        if (intervalo) clearInterval(intervalo);
        const btnIniciar = document.getElementById('btnIniciar');
        if (btnIniciar) btnIniciar.style.display = 'none';

        tiempoRestante = 20;
        totalMuestras = 0;
        muestrasExitosasDual = 0;
        testActivo = true;

        const lblTimer = document.getElementById('lblTimer');
        if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;

        intervalo = setInterval(() => {
            tiempoRestante--;
            if (lblTimer) lblTimer.textContent = `${tiempoRestante}s`;

            if (tiempoRestante <= 0) {
                clearInterval(intervalo);
                terminarPrueba();
            }
        }, 1000);
    };

    window.finalizarYVolver = function () {
        if (intervalo) clearInterval(intervalo);
        window.location.href = resolverDestinoGrip();
    };

    if (gripPad) {
        gripPad.addEventListener('touchstart', procesarToques, { passive: false });
        gripPad.addEventListener('touchmove', procesarToques, { passive: false });
        gripPad.addEventListener('touchend', procesarToques, { passive: false });

        gripPad.addEventListener('mousedown', () => {
            if (testActivo) marcarDual(true, true);
        });
        gripPad.addEventListener('mouseup', () => {
            if (testActivo) marcarDual(false, false);
        });
    }
})();