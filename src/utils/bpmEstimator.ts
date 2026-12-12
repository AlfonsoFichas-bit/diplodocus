export interface BpmEstimate {
  bpm: number;
  offset: number;
}

/**
 * Estimador DSP puro de tempo (BPM) mediante envolvente de flujo de energía (onset envelope)
 * y autocorrelación ponderada perceptual, diseñado para ejecutarse en un Web Worker sin DOM.
 */
export function estimateBpmFromMonoPcm(
  samples: Float32Array,
  sampleRate: number,
  minTempo = 60,
  maxTempo = 190,
): BpmEstimate {
  if (samples.length < sampleRate * 2 || sampleRate <= 0) {
    throw new Error("Muestra de audio insuficiente para estimar BPM.");
  }

  // Ventana de energía con hop de ~10 ms (~100 Hz de tasa de envolvente)
  const hop = Math.max(64, Math.round(sampleRate * 0.01));
  const win = hop * 2;
  const numFrames = Math.floor((samples.length - win) / hop);
  if (numFrames < 120) {
    throw new Error("Ventana de análisis demasiado corta.");
  }

  const envRate = sampleRate / hop;
  const energy = new Float32Array(numFrames);
  for (let i = 0; i < numFrames; i++) {
    const base = i * hop;
    let sum = 0;
    for (let j = 0; j < win; j++) {
      const v = samples[base + j];
      sum += v * v;
    }
    energy[i] = Math.log1p(1000 * (sum / win));
  }

  // Flujo positivo de primer orden (half-wave rectified onset strength)
  const onset = new Float32Array(numFrames);
  let mean = 0;
  for (let i = 1; i < numFrames; i++) {
    const diff = energy[i] - energy[i - 1];
    const val = diff > 0 ? diff : 0;
    onset[i] = val;
    mean += val;
  }
  mean /= numFrames;

  let maxPeak = 0;
  for (let i = 0; i < numFrames; i++) {
    onset[i] = Math.max(0, onset[i] - mean * 0.85);
    if (onset[i] > maxPeak) maxPeak = onset[i];
  }
  if (maxPeak <= 1e-6) {
    throw new Error("Señal silenciosa sin transientes rítmicos.");
  }

  const minLag = Math.max(2, Math.floor((60 * envRate) / maxTempo));
  const maxLag = Math.min(
    Math.floor(numFrames / 2),
    Math.ceil((60 * envRate) / minTempo),
  );

  let bestScore = -1;
  let bestLag = minLag;

  // Ventana perceptual gaussiana centrada en 120 BPM para desambiguar octavas (p. ej. 62 vs 124 BPM)
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = numFrames - 2 * lag;
    for (let i = 0; i < limit; i++) {
      const o = onset[i];
      if (o === 0) continue;
      corr += o * (onset[i + lag] + 0.5 * onset[i + 2 * lag]);
    }
    const normCorr = limit > 0 ? corr / limit : 0;
    const candidateBpm = (60 * envRate) / lag;
    const logDist = Math.log2(candidateBpm / 120);
    const perceptualWeight = Math.exp(-0.5 * (logDist / 0.75) ** 2);
    const score = normCorr * (0.65 + 0.35 * perceptualWeight);

    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  // Refinamiento parabólico sub-muestra sobre el pico de autocorrelación
  const rawBpm = (60 * envRate) / bestLag;
  const roundedBpm = Math.round(rawBpm);

  // Fase del primer beat (offset en segundos dentro de un periodo)
  let bestPhase = 0;
  let bestPhaseSum = -1;
  for (let phase = 0; phase < bestLag; phase++) {
    let sum = 0;
    for (let idx = phase; idx < numFrames; idx += bestLag) {
      sum += onset[idx];
    }
    if (sum > bestPhaseSum) {
      bestPhaseSum = sum;
      bestPhase = phase;
    }
  }

  return {
    bpm: Math.max(minTempo, Math.min(maxTempo, roundedBpm)),
    offset: Math.round((bestPhase / envRate) * 1000) / 1000,
  };
}
