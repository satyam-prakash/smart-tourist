/**
 * Paper Section V.B: Contextual Logistic Risk Fusion (Eq. 1) & 4 Escalation Tiers (Table II)
 * R_t = sigmoid(1.8*z_t + 0.9*tau(t) + 1.4*d_dev + 1.3*a_kin + 1.0*c_t - 2.6)
 */

const ALPHA = { z: 1.8, tau: 0.9, dDev: 1.4, aKin: 1.3, c: 1.0 };
const BETA = 2.6;

// Rolling 3-minute kinematic window per tourist
const kinematicHistory = new Map();

function sigmoid(x) {
  return 1 / (1 + Math.exp(-x));
}

export async function fetchWeatherRiskFactor(lat, lon) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=precipitation,wind_speed_10m,weather_code`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { penalty: 0, condition: "Clear" };
    const data = await res.json();
    const current = data.current || {};
    const rain = Number(current.precipitation || 0);
    const wind = Number(current.wind_speed_10m || 0);
    let penalty = 0;
    let condition = "Normal";
    if (rain > 5 || wind > 40) {
      penalty = 0.5;
      condition = "Heavy Rain / High Wind";
    } else if (rain > 1 || wind > 25) {
      penalty = 0.25;
      condition = "Moderate Rain / Gusts";
    }
    return { penalty, condition };
  } catch {
    return { penalty: 0, condition: "Weather unavailable" };
  }
}

export function computeKinematicAnomaly(userId, { speedMps, headingDeg, nowMs = Date.now() }) {
  const windowMs = 3 * 60 * 1000;
  const history = (kinematicHistory.get(userId) || []).filter((p) => nowMs - p.nowMs <= windowMs);
  history.push({ speedMps, headingDeg, nowMs });
  kinematicHistory.set(userId, history);

  if (history.length < 3) return { aKin: 0, flags: [] };

  const flags = [];
  let score = 0;

  // Prolonged stationary dwell check
  const allSlow = history.every((p) => p.speedMps < 0.35);
  const spanMin = (nowMs - history[0].nowMs) / 60000;
  if (allSlow && spanMin >= 2.0) {
    score += 0.45;
    flags.push("Prolonged stationary dwell detected");
  }

  // Sudden erratic heading reversals
  let sharpTurns = 0;
  for (let i = 1; i < history.length; i++) {
    const diff = Math.abs(history[i].headingDeg - history[i - 1].headingDeg);
    const wrapped = diff > 180 ? 360 - diff : diff;
    if (wrapped > 110) sharpTurns++;
  }
  if (sharpTurns >= 2) {
    score += 0.35;
    flags.push("Erratic heading reversals");
  }

  // Abrupt speed drop after brisk movement
  const prevSpeed = history[history.length - 2].speedMps;
  if (prevSpeed > 4.0 && speedMps < 0.3) {
    score += 0.35;
    flags.push("Abrupt motion halt");
  }

  return { aKin: Math.min(1.0, score), flags };
}

export function evaluateContextualRisk({
  zoneWeight = 0.0,
  zoneName = "Unzoned Area",
  routeDeviationMeters = 0,
  aKin = 0,
  kinematicFlags = [],
  signalLossFactor = 0,
  weatherPenalty = 0,
  localHour = new Date().getHours(),
}) {
  const reasons = [];

  // tau(t): nighttime (21:00 - 05:00) + weather advisory factor
  const isNight = localHour >= 21 || localHour < 5;
  const tau = Math.min(1.0, (isNight ? 0.65 : 0.0) + weatherPenalty);
  if (isNight) reasons.push("Nighttime travel hours (21:00–05:00)");
  if (weatherPenalty > 0) reasons.push("Adverse weather advisory");

  // d_dev = min(distance_km / 2.0, 1.5)
  const dDev = Math.min(routeDeviationMeters / 2000, 1.5);
  if (routeDeviationMeters > 250) {
    reasons.push(`Off planned route by ${Math.round(routeDeviationMeters)}m`);
  }

  if (zoneWeight >= 1.0) reasons.push(`Entered RESTRICTED zone: ${zoneName}`);
  else if (zoneWeight >= 0.5) reasons.push(`Entered CAUTION zone: ${zoneName}`);

  if (signalLossFactor > 0.3) reasons.push("Weak or dropped cellular signal");
  reasons.push(...kinematicFlags);

  const zLinear =
    ALPHA.z * zoneWeight +
    ALPHA.tau * tau +
    ALPHA.dDev * dDev +
    ALPHA.aKin * aKin +
    ALPHA.c * signalLossFactor -
    BETA;

  const rScore = Number(sigmoid(zLinear).toFixed(4));
  const safetyScore = Math.max(0, Math.min(100, Math.round((1 - rScore) * 100)));

  let escalationTier = "NORMAL";
  let recommendedAction = "PASSIVE_30S_TELEMETRY";
  if (rScore >= 0.75) {
    escalationTier = "TIER3_CRITICAL";
    recommendedAction = "AUTO_ARM_SOS_AND_ALERT_AUTHORITY";
  } else if (rScore >= 0.65) {
    escalationTier = "TIER2_HIGH";
    recommendedAction = "PROMPT_60S_CHECKIN";
  } else if (rScore >= 0.4) {
    escalationTier = "TIER1_CAUTION";
    recommendedAction = "VOICE_VISUAL_ADVISORY_SAFE_DETOUR";
  }

  return {
    risk_r: rScore,
    safety_score: safetyScore,
    escalation_tier: escalationTier,
    recommended_action: recommendedAction,
    reasons,
    terms: { z_t: zoneWeight, tau_t: tau, d_dev: Number(dDev.toFixed(3)), a_kin: aKin, c_t: signalLossFactor },
  };
}
