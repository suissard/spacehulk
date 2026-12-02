import type { LoadoutId, RangedWeapon, Salvager } from './types';
import { LOADOUT_TO_UNIT_ID, UNIT_PRESETS } from './catalog/units';
import { RANGED_WEAPONS } from './weapons';

/**
 * Profils de tir : l'apparence d'une salve, totalement indépendante de la capacité à
 * toucher (dés, seuils et portée restent dans `rules.ts` / `combat.ts`).
 *
 * Chaque arme du catalogue (`equipment.ts`) a son profil, indexé par son identifiant.
 * Ce module reste pur (aucun import d'asset) pour pouvoir être lu par le moteur.
 */

/** Famille visuelle du projectile : choisit le moteur de rendu dans `render/effects.ts`. */
export type ShotKind =
  /** Traceurs balistiques : traits courts et rapides avec traînée. */
  | 'BULLET'
  /** Faisceau continu instantané qui reste allumé puis s'éteint. */
  | 'LASER'
  /** Arc électrique en zigzag qui crépite entre le canon et la cible. */
  | 'LIGHTNING'
  /** Globes d'énergie lents et lumineux, gros éclat à l'impact. */
  | 'PLASMA'
  /** Jet thermique (gabarit de section). */
  | 'FLAME'
  /** Projectile magnétique hypervéloce : trait instantané + sillage hélicoïdal. */
  | 'RAIL'
  /** Nuée de fléchettes très fines et très rapides. */
  | 'NEEDLE'
  /** Ondes de choc concentriques qui se propagent vers la cible. */
  | 'SONIC'
  /** Sphère sombre lente qui déforme l'espace et implose à l'impact. */
  | 'GRAVITY'
  /** Micro-missiles à trajectoire courbe et traînée de fumée. */
  | 'MISSILE';

/** Rendu de l'impact (sur cible ou sur cloison). */
export type ShotImpact = 'SPARKS' | 'SPLASH' | 'SCORCH' | 'ARC' | 'SHOCKWAVE' | 'IMPLOSION' | 'EXPLOSION';

export interface ShotFxProfile {
  id: string;
  /** Nom de l'arme (affichage Manuel / atelier). */
  name: string;
  kind: ShotKind;
  /** Projectiles par salve (1 = tir unique ; un faisceau compte pour 1 rayon). */
  count: number;
  /** Dispersion : écart latéral maximal autour du point visé, en cases. */
  spread: number;
  /** Largeur du tracé, en fraction de case (0.08 ≈ 2,5 px sur une case de 32 px). */
  width: number;
  /** Couleur principale du projectile. */
  color: string;
  /** Couleur du cœur (centre surexposé). Par défaut : blanc chaud. */
  coreColor?: string;
  /** Intensité du halo lumineux [0..1] (0 = aucun). */
  glow: number;
  /** Cadence : écart entre deux projectiles de la salve, en ms. */
  cadenceMs: number;
  /** Temps de vol d'un projectile jusqu'à la cible, en ms (≈ 0 pour un faisceau). */
  travelMs: number;
  /** Durée de l'impact / de l'extinction après l'arrivée, en ms. */
  impactMs: number;
  /** Longueur de la traînée, en fraction du trajet [0..1]. */
  trail: number;
  /** Taille du flash de bouche, en fraction de case (0 = aucun). */
  muzzle: number;
  impact: ShotImpact;
  /** Ondulation latérale du projectile (courbe, zigzag), en cases. */
  wobble: number;
  /** Secousse d'écran supplémentaire à chaque salve (0 = aucune). */
  shake: number;
}

/** Données visuelles transportées par l'effet (sous-ensemble sérialisable du profil). */
export type ShotFxSpec = Omit<ShotFxProfile, 'name' | 'count' | 'spread' | 'shake'>;

const P = (p: ShotFxProfile): ShotFxProfile => p;

/** Registre des profils, indexé par identifiant d'arme (`EQUIPMENT_CATALOG`). */
export const SHOT_FX_PROFILES: Readonly<Record<string, ShotFxProfile>> = {
  // --- Armes de base --------------------------------------------------------
  heavy_riveter: P({
    id: 'heavy_riveter',
    name: 'Rivetier Lourd',
    kind: 'BULLET',
    count: 5,
    spread: 0.34,
    width: 0.09,
    color: '#fbbf24',
    coreColor: '#fef9c3',
    glow: 0.3,
    cadenceMs: 27,
    travelMs: 150,
    // 4 × 27 + 150 + 82 = 340 ms : durée de la rafale du Rivetier.
    impactMs: 82,
    trail: 0.36,
    muzzle: 0.18,
    impact: 'SPARKS',
    wobble: 0,
    shake: 0,
  }),
  rotary_autocannon: P({
    id: 'rotary_autocannon',
    name: 'Autocanon Rotatif',
    kind: 'BULLET',
    count: 12,
    spread: 0.5,
    width: 0.07,
    color: '#22d3ee',
    coreColor: '#ecfeff',
    glow: 0.45,
    cadenceMs: 18,
    travelMs: 110,
    impactMs: 90,
    trail: 0.28,
    muzzle: 0.26,
    impact: 'SPARKS',
    wobble: 0,
    shake: 2,
  }),
  rivet_carbine: P({
    id: 'rivet_carbine',
    name: 'Carabine de Reconnaissance',
    kind: 'BULLET',
    count: 3,
    spread: 0.18,
    width: 0.06,
    color: '#e2e8f0',
    coreColor: '#ffffff',
    glow: 0.15,
    cadenceMs: 45,
    travelMs: 120,
    impactMs: 70,
    trail: 0.3,
    muzzle: 0.12,
    impact: 'SPARKS',
    wobble: 0,
    shake: 0,
  }),
  torch_purger: P({
    id: 'torch_purger',
    name: 'Chalumeau Purgeur',
    kind: 'FLAME',
    count: 1,
    spread: 0,
    width: 0.5,
    color: '#f97316',
    coreColor: '#fef08a',
    glow: 0.6,
    cadenceMs: 0,
    travelMs: 320,
    impactMs: 200,
    trail: 1,
    muzzle: 0.3,
    impact: 'SCORCH',
    wobble: 0,
    shake: 0,
  }),

  // --- Arsenal expérimental (voir `weapons.ts`) ------------------------------
  arc_projector: P({
    id: 'arc_projector',
    name: 'Projecteur à Arc « Voltigeur »',
    kind: 'LIGHTNING',
    count: 2,
    spread: 0.2,
    width: 0.06,
    color: '#7dd3fc',
    coreColor: '#f0f9ff',
    glow: 0.8,
    cadenceMs: 90,
    travelMs: 40,
    impactMs: 220,
    trail: 1,
    muzzle: 0.2,
    impact: 'ARC',
    wobble: 0.35,
    shake: 1,
  }),
  coherent_beam: P({
    id: 'coherent_beam',
    name: 'Faisceau Cohérent L-9',
    kind: 'LASER',
    count: 1,
    spread: 0.05,
    width: 0.07,
    color: '#f97316',
    coreColor: '#fff7ed',
    glow: 0.7,
    cadenceMs: 0,
    travelMs: 30,
    impactMs: 300,
    trail: 1,
    muzzle: 0.16,
    impact: 'SCORCH',
    wobble: 0,
    shake: 0,
  }),
  pulse_carbine: P({
    id: 'pulse_carbine',
    name: 'Carabine à Impulsions « Lyre »',
    kind: 'LASER',
    count: 4,
    spread: 0.15,
    width: 0.05,
    color: '#22d3ee',
    coreColor: '#ecfeff',
    glow: 0.6,
    cadenceMs: 60,
    travelMs: 25,
    impactMs: 70,
    trail: 1,
    muzzle: 0.1,
    impact: 'SPARKS',
    wobble: 0,
    shake: 0,
  }),
  helio_plasma: P({
    id: 'helio_plasma',
    name: 'Torche Plasma Héliaque',
    kind: 'PLASMA',
    count: 2,
    spread: 0.25,
    width: 0.32,
    color: '#38bdf8',
    coreColor: '#e0f2fe',
    glow: 0.9,
    cadenceMs: 130,
    travelMs: 340,
    impactMs: 220,
    trail: 0.2,
    muzzle: 0.3,
    impact: 'SPLASH',
    wobble: 0.04,
    shake: 3,
  }),
  mag_rail: P({
    id: 'mag_rail',
    name: 'Fusil Magnétique « Aiguillon »',
    kind: 'RAIL',
    count: 1,
    spread: 0,
    width: 0.08,
    color: '#e0e7ff',
    coreColor: '#ffffff',
    glow: 0.6,
    cadenceMs: 0,
    travelMs: 20,
    impactMs: 360,
    trail: 1,
    muzzle: 0.35,
    impact: 'SHOCKWAVE',
    wobble: 0.12,
    shake: 4,
  }),
  cryo_flechette: P({
    id: 'cryo_flechette',
    name: 'Fusil à Fléchettes Cryo',
    kind: 'NEEDLE',
    count: 14,
    spread: 0.42,
    width: 0.03,
    color: '#67e8f9',
    coreColor: '#ecfeff',
    glow: 0.35,
    cadenceMs: 10,
    travelMs: 90,
    impactMs: 140,
    trail: 0.22,
    muzzle: 0.1,
    impact: 'SPARKS',
    wobble: 0,
    shake: 0,
  }),
  sonic_cannon: P({
    id: 'sonic_cannon',
    name: 'Canon Sonique « Glas »',
    kind: 'SONIC',
    count: 4,
    spread: 0,
    width: 0.06,
    color: '#fde68a',
    coreColor: '#fffbeb',
    glow: 0.4,
    cadenceMs: 70,
    travelMs: 260,
    impactMs: 180,
    trail: 0,
    muzzle: 0.2,
    impact: 'SHOCKWAVE',
    wobble: 0,
    shake: 3,
  }),
  gravity_lance: P({
    id: 'gravity_lance',
    name: 'Lance à Singularité',
    kind: 'GRAVITY',
    count: 1,
    spread: 0,
    width: 0.38,
    color: '#06b6d4',
    coreColor: '#020617',
    glow: 0.8,
    cadenceMs: 0,
    travelMs: 480,
    impactMs: 380,
    trail: 0.3,
    muzzle: 0.25,
    impact: 'IMPLOSION',
    wobble: 0,
    shake: 5,
  }),
  swarm_missiles: P({
    id: 'swarm_missiles',
    name: 'Nuée de Micro-Missiles « Frelon »',
    kind: 'MISSILE',
    count: 4,
    spread: 0.35,
    width: 0.1,
    color: '#fb923c',
    coreColor: '#fff7ed',
    glow: 0.5,
    cadenceMs: 70,
    travelMs: 380,
    impactMs: 260,
    trail: 0.55,
    muzzle: 0.18,
    impact: 'EXPLOSION',
    wobble: 0.6,
    shake: 4,
  }),
  thermal_lance: P({
    id: 'thermal_lance',
    name: 'Projecteur Thermique « Arc-Bleu »',
    kind: 'FLAME',
    count: 1,
    spread: 0,
    width: 0.45,
    color: '#3b82f6',
    coreColor: '#e0f2fe',
    glow: 0.7,
    cadenceMs: 0,
    travelMs: 260,
    impactMs: 220,
    trail: 1,
    muzzle: 0.3,
    impact: 'SCORCH',
    wobble: 0,
    shake: 0,
  }),
};

export function getShotFxProfile(id: string | null | undefined): ShotFxProfile | undefined {
  return id ? SHOT_FX_PROFILES[id] : undefined;
}

/** Identifiant de l'arme de tir portée en main droite pour un équipement d'équipe. */
function rightWeaponForLoadout(loadout: LoadoutId | undefined): string | null {
  if (!loadout) return null;
  const preset = UNIT_PRESETS[LOADOUT_TO_UNIT_ID[loadout]];
  return preset?.equipment.right ?? null;
}

/**
 * Profil de tir d'un Ferrailleur : surcharge explicite (`shotFx`), sinon l'arme de sa
 * dotation, sinon le profil par défaut de sa famille d'arme.
 */
export function resolveShotFx(
  salvager: Pick<Salvager, 'ranged' | 'isTorch' | 'loadout' | 'shotFx'>,
): ShotFxProfile {
  const weapon: RangedWeapon =
    salvager.ranged !== undefined ? salvager.ranged : salvager.isTorch ? 'TORCH_PURGER' : 'HEAVY_RIVETER';
  const def = RANGED_WEAPONS[weapon ?? 'HEAVY_RIVETER'] ?? RANGED_WEAPONS.HEAVY_RIVETER;
  const fallback = SHOT_FX_PROFILES[def.equipmentId] ?? SHOT_FX_PROFILES.heavy_riveter;
  const explicit = getShotFxProfile(salvager.shotFx);
  if (explicit) return explicit;
  // L'arme portée en main droite (ex. Carabine de Reconnaissance) précise le profil de sa famille,
  // tant qu'elle reste du même mode (une dotation sans tir garde le repli).
  const fromLoadout = getShotFxProfile(rightWeaponForLoadout(salvager.loadout));
  if (fromLoadout && (fromLoadout.kind === 'FLAME') === (def.mode === 'AREA')) return fromLoadout;
  return fallback;
}

/** Durée totale d'une salve (dernier départ + vol + impact). */
export function shotDurationMs(p: Pick<ShotFxProfile, 'count' | 'cadenceMs' | 'travelMs' | 'impactMs'>): number {
  return Math.max(1, (p.count - 1) * p.cadenceMs + p.travelMs + p.impactMs);
}

/** Paramètres de rendu embarqués dans l'effet visuel. */
export function toShotFxSpec(p: ShotFxProfile): ShotFxSpec {
  return {
    id: p.id,
    kind: p.kind,
    width: p.width,
    color: p.color,
    ...(p.coreColor ? { coreColor: p.coreColor } : {}),
    glow: p.glow,
    cadenceMs: p.cadenceMs,
    travelMs: p.travelMs,
    impactMs: p.impactMs,
    trail: p.trail,
    muzzle: p.muzzle,
    impact: p.impact,
    wobble: p.wobble,
  };
}
