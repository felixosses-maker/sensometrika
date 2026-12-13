// ro-common.js
export function getSessionContext(defaultModuloId = "modulo") {
  const params = new URLSearchParams(window.location.search);
  const sessionId =
    params.get("session") ||
    localStorage.getItem("smk_ro_session_id") ||
    "sesion_default";

  const cleanRut = (
    params.get("rut") ||
    localStorage.getItem("smk_ro_rut") ||
    ""
  ).replace(/[^0-9kK]/g, "");

  return {
    sessionId,
    cleanRut,
    cargo: params.get("cargo") || localStorage.getItem("smk_ro_cargo") || "",
    nombre: params.get("nombre") || localStorage.getItem("smk_ro_nombre") || "",
    empresa: params.get("empresa") || localStorage.getItem("smk_ro_empresa") || "",
    mode: params.get("mode") || "oficial",
    moduloId: params.get("modulo") || defaultModuloId,
  };
}

// Fórmula unificada de distancia (cm) con landmarks oculares (33 y 263) de FaceMesh
export function estimateDistanceCmFromEyes(landmarks) {
  if (!landmarks || !landmarks[33] || !landmarks[263]) return null;
  const eyeDistNorm = Math.hypot(
    landmarks[33].x - landmarks[263].x,
    landmarks[33].y - landmarks[263].y
  );
  if (!eyeDistNorm || eyeDistNorm <= 0) return null;
  return Number((9.5 / eyeDistNorm).toFixed(1));
}

export function isDistanceValid(distanceCm, minCm = 45, maxCm = 65) {
  return typeof distanceCm === "number" && distanceCm >= minCm && distanceCm <= maxCm;
}

export function stopCameraStream(videoEl) {
  if (!videoEl || !videoEl.srcObject) return;
  const stream = videoEl.srcObject;
  if (typeof stream.getTracks === "function") {
    stream.getTracks().forEach((track) => track.stop());
  }
  videoEl.srcObject = null;
}

export function saveModuleResult(ctx, resultKey, payload) {
  const moduleKey = `smk_ro_${ctx.sessionId}_modulo_${resultKey}`;
  localStorage.setItem(moduleKey, JSON.stringify(payload));

  const summaryKey = `smk_ro_resultados_${ctx.sessionId}`;
  let currentSummary = {};
  try {
    currentSummary = JSON.parse(localStorage.getItem(summaryKey) || "{}");
  } catch (_) {
    currentSummary = {};
  }
  currentSummary[resultKey] = payload;
  localStorage.setItem(summaryKey, JSON.stringify(currentSummary));
}