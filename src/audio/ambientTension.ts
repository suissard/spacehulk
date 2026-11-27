export type TensionTier = 'CALM' | 'TENSION' | 'ASSAULT';

export interface AmbientParams {
  tier: TensionTier;
  /** Intensité normalisée [0..1] proportionnelle au nombre de Genestealers actifs. */
  intensity: number;
  bpm: number;
  filterCutoffHz: number;
  bassGainDb: number;
  padGainDb: number;
  arpGainDb: number;
  pulseGainDb: number;
  arpActive: boolean;
  pulseActive: boolean;
}

/**
 * Calcule les paramètres dynamiques de la boucle dark ambient 8-bit en fonction
 * du nombre de Genestealers visibles sur le plateau et de `prefers-reduced-motion`.
 *
 * 3 paliers audibles :
 * - CALM (0 Genestealer) : basse pulsée sourde + nappe dissonante discrète (72 BPM)
 * - TENSION (1–3 Genestealers) : accélération, ouverture du filtre, entrée de l'arpège mineur
 * - ASSAULT (4+ Genestealers) : tempo rapide, filtre ouvert, arpège plein + pulsation percussive 8-bit
 */
export function computeAmbientParams(
  visibleStealers: number,
  reducedMotion = false,
): AmbientParams {
  const count = Math.max(0, Math.floor(visibleStealers));

  let tier: TensionTier;
  let intensity: number;
  let bpm: number;
  let filterCutoffHz: number;
  let bassGainDb: number;
  let padGainDb: number;
  let arpGainDb: number;
  let pulseGainDb: number;
  let arpActive: boolean;
  let pulseActive: boolean;

  if (count === 0) {
    tier = 'CALM';
    intensity = 0;
    bpm = 72;
    filterCutoffHz = 420;
    bassGainDb = -18;
    padGainDb = -24;
    arpGainDb = -60;
    pulseGainDb = -60;
    arpActive = false;
    pulseActive = false;
  } else if (count <= 3) {
    tier = 'TENSION';
    const t = (count - 1) / 2; // 0, 0.5, 1
    intensity = Number((0.35 + t * 0.3).toFixed(3));
    bpm = Math.round(86 + t * 14); // 86 -> 100
    filterCutoffHz = Math.round(820 + t * 480); // 820 -> 1300 Hz
    bassGainDb = Number((-16 + t * 1.5).toFixed(1));
    padGainDb = Number((-21 + t * 2).toFixed(1));
    arpGainDb = Number((-23 + t * 3).toFixed(1));
    pulseGainDb = -60;
    arpActive = true;
    pulseActive = false;
  } else {
    tier = 'ASSAULT';
    const t = Math.min(1, (count - 4) / 4); // sature proprement à 8+ Genestealers
    intensity = Number((0.72 + t * 0.28).toFixed(3));
    bpm = Math.round(108 + t * 16); // 108 -> 124
    filterCutoffHz = Math.round(1550 + t * 750); // 1550 -> 2300 Hz
    bassGainDb = Number((-14 + t * 1.5).toFixed(1));
    padGainDb = Number((-18 + t * 1.5).toFixed(1));
    arpGainDb = Number((-18 + t * 2).toFixed(1));
    pulseGainDb = Number((-24 + t * 3).toFixed(1));
    arpActive = true;
    pulseActive = true;
  }

  // Respect strict de prefers-reduced-motion : pas de pulsation rapide ni d'attaque agressive
  if (reducedMotion) {
    bpm = Math.min(bpm, 76);
    filterCutoffHz = Math.min(filterCutoffHz, 620);
    bassGainDb -= 4;
    padGainDb -= 3;
    arpGainDb = arpActive ? Math.min(arpGainDb - 6, -26) : -60;
    pulseGainDb = -60;
    pulseActive = false;
  }

  return {
    tier,
    intensity,
    bpm,
    filterCutoffHz,
    bassGainDb,
    padGainDb,
    arpGainDb,
    pulseGainDb,
    arpActive,
    pulseActive,
  };
}
