import { RULES } from './rules';
import type { RangedWeapon, RangedWeaponId, Salvager, SoundId } from './types';

/**
 * Règles des armes de tir, pilotées par les données.
 *
 * Le moteur, l'IA et l'UI interrogent cette table au lieu de tester l'identifiant de l'arme.
 * L'apparence des tirs (type de projectile, couleur, dispersion…) vit à part dans `shotFx.ts`
 * et n'a aucun effet sur la résolution.
 */

/** Tir direct sur un Sporulé, ou gabarit de zone visant une section (Chalumeau Purgeur). */
export type WeaponMode = 'DIRECT' | 'AREA';

/**
 * Enrayage / surchauffe :
 * - `OVERWATCH_DOUBLE` : un double en Alerte enraye (Rivetier Lourd) ;
 * - `OVERWATCH_TRIPLE` : seul un triple en Alerte enraye ;
 * - `ANY_DOUBLE` : un double, en Alerte ou non, fait surchauffer l'arme (même effet).
 */
export type JamRule = 'OVERWATCH_DOUBLE' | 'OVERWATCH_TRIPLE' | 'ANY_DOUBLE';

/**
 * Capacité spéciale d'un tir direct, résolue après la cible principale :
 * - `CHAIN` : si la cible meurt, l'arc saute sur un Sporulé adjacent (1D6, `specialHit`+) ;
 * - `PIERCE` : le projectile traverse et frappe le premier Sporulé derrière la cible ;
 * - `REPEL` : une cible qui survit est repoussée d'une case ;
 * - `BLAST` : explosion sur les 8 cases autour de la cible, alliés compris (`specialHit`+) ;
 * - `ANTI_ALPHA` : une seule touche suffit contre les hôtes coriaces (Mycète-Mère, Souche).
 */
export type WeaponSpecial = 'CHAIN' | 'PIERCE' | 'REPEL' | 'BLAST' | 'ANTI_ALPHA';

export interface RangedWeaponDef {
  id: RangedWeaponId;
  name: string;
  shortName: string;
  /** Identifiant de l'arme dans `EQUIPMENT_CATALOG` (et de son profil visuel `SHOT_FX_PROFILES`). */
  equipmentId: string;
  mode: WeaponMode;
  /** Tir direct : dés lancés et seuil de touche (une touche par dé). */
  dice: number;
  hit: number;
  /** Seuil en Tir Soutenu (même cible que le tir précédent). */
  sustainedHit: number;
  /** Portée maximale en cases (null : ligne de vue illimitée). */
  range: number | null;
  /** Munitions de départ (null : illimitées). */
  ammo: number | null;
  /** Munitions ajoutées par l'unique rechargement (null : pas de rechargement). */
  reloadAmmo: number | null;
  /** Peut tirer en État d'Alerte. */
  overwatch: boolean;
  jam: JamRule | null;
  /** Un triple après rechargement fait exploser l'arme (Autocanon Rotatif). */
  explodesOnReloadedTriple: boolean;
  special: WeaponSpecial | null;
  /** Seuil de la capacité spéciale (`CHAIN`, `BLAST`). */
  specialHit?: number;
  /** Gabarit de zone : seuil pour calciner chaque unité de la section. */
  areaKill?: number;
  /** Gabarit de zone : la section reste en feu jusqu'à la fin du tour. */
  persistentFire?: boolean;
  /** Son joué au tir. */
  sound: SoundId;
}

const D = RULES.dice;

export const RANGED_WEAPONS: Readonly<Record<RangedWeaponId, RangedWeaponDef>> = {
  HEAVY_RIVETER: {
    id: 'HEAVY_RIVETER',
    name: 'Rivetier Lourd',
    shortName: 'Rivetier',
    equipmentId: 'heavy_riveter',
    mode: 'DIRECT',
    dice: D.riveterDice,
    hit: D.riveterHit,
    sustainedHit: D.sustainedHit,
    range: null,
    ammo: null,
    reloadAmmo: null,
    overwatch: true,
    jam: 'OVERWATCH_DOUBLE',
    explodesOnReloadedTriple: false,
    special: null,
    sound: 'RIVETER',
  },
  ROTARY_AUTOCANNON: {
    id: 'ROTARY_AUTOCANNON',
    name: 'Autocanon Rotatif',
    shortName: 'Autocanon',
    equipmentId: 'rotary_autocannon',
    mode: 'DIRECT',
    dice: D.cannonDice,
    hit: D.cannonHit,
    sustainedHit: D.cannonSustainedHit,
    range: null,
    ammo: RULES.cannonAmmo,
    reloadAmmo: RULES.cannonReloadAmmo,
    overwatch: true,
    jam: null,
    explodesOnReloadedTriple: true,
    special: null,
    sound: 'CANNON',
  },
  TORCH_PURGER: {
    id: 'TORCH_PURGER',
    name: 'Chalumeau Purgeur',
    shortName: 'Chalumeau',
    equipmentId: 'torch_purger',
    mode: 'AREA',
    dice: 0,
    hit: 7,
    sustainedHit: 7,
    range: RULES.torchRange,
    ammo: RULES.torchAmmo,
    reloadAmmo: null,
    overwatch: false,
    jam: null,
    explodesOnReloadedTriple: false,
    special: null,
    areaKill: D.torchKill,
    persistentFire: true,
    sound: 'TORCH',
  },

  // --- Arsenal expérimental ---------------------------------------------------
  PULSE_CARBINE: {
    id: 'PULSE_CARBINE',
    name: 'Carabine à Impulsions « Lyre »',
    shortName: 'Lyre',
    equipmentId: 'pulse_carbine',
    mode: 'DIRECT',
    dice: 3,
    hit: 6,
    sustainedHit: 5,
    range: 12,
    ammo: null,
    reloadAmmo: null,
    overwatch: true,
    jam: 'OVERWATCH_TRIPLE',
    explodesOnReloadedTriple: false,
    special: null,
    sound: 'RIVETER',
  },
  ARC_PROJECTOR: {
    id: 'ARC_PROJECTOR',
    name: 'Projecteur à Arc « Voltigeur »',
    shortName: 'Voltigeur',
    equipmentId: 'arc_projector',
    mode: 'DIRECT',
    dice: 2,
    hit: 5,
    sustainedHit: 4,
    range: 8,
    ammo: null,
    reloadAmmo: null,
    overwatch: true,
    jam: null,
    explodesOnReloadedTriple: false,
    special: 'CHAIN',
    specialHit: 4,
    sound: 'CEM',
  },
  CRYO_FLECHETTE: {
    id: 'CRYO_FLECHETTE',
    name: 'Fusil à Fléchettes Cryo',
    shortName: 'Cryo',
    equipmentId: 'cryo_flechette',
    mode: 'DIRECT',
    dice: 4,
    hit: 6,
    sustainedHit: 5,
    range: 6,
    ammo: null,
    reloadAmmo: null,
    overwatch: true,
    jam: null,
    explodesOnReloadedTriple: false,
    special: null,
    sound: 'RIVETER',
  },
  COHERENT_BEAM: {
    id: 'COHERENT_BEAM',
    name: 'Faisceau Cohérent L-9',
    shortName: 'L-9',
    equipmentId: 'coherent_beam',
    mode: 'DIRECT',
    dice: 1,
    hit: 3,
    sustainedHit: 2,
    range: null,
    ammo: null,
    reloadAmmo: null,
    overwatch: false,
    jam: null,
    explodesOnReloadedTriple: false,
    special: null,
    sound: 'CEM',
  },
  SONIC_CANNON: {
    id: 'SONIC_CANNON',
    name: 'Canon Sonique « Glas »',
    shortName: 'Glas',
    equipmentId: 'sonic_cannon',
    mode: 'DIRECT',
    dice: 2,
    hit: 5,
    sustainedHit: 4,
    range: 8,
    ammo: null,
    reloadAmmo: null,
    overwatch: true,
    jam: null,
    explodesOnReloadedTriple: false,
    special: 'REPEL',
    sound: 'CANNON',
  },
  HELIO_PLASMA: {
    id: 'HELIO_PLASMA',
    name: 'Torche Plasma Héliaque',
    shortName: 'Plasma',
    equipmentId: 'helio_plasma',
    mode: 'DIRECT',
    dice: 2,
    hit: 4,
    sustainedHit: 3,
    range: 12,
    ammo: 8,
    reloadAmmo: null,
    overwatch: true,
    jam: 'ANY_DOUBLE',
    explodesOnReloadedTriple: false,
    special: null,
    sound: 'CEM',
  },
  THERMAL_LANCE: {
    id: 'THERMAL_LANCE',
    name: 'Projecteur Thermique « Arc-Bleu »',
    shortName: 'Arc-Bleu',
    equipmentId: 'thermal_lance',
    mode: 'AREA',
    dice: 0,
    hit: 7,
    sustainedHit: 7,
    range: 8,
    ammo: 4,
    reloadAmmo: null,
    overwatch: false,
    jam: null,
    explodesOnReloadedTriple: false,
    special: null,
    areaKill: 2,
    persistentFire: false,
    sound: 'TORCH',
  },
  SWARM_MISSILES: {
    id: 'SWARM_MISSILES',
    name: 'Nuée de Micro-Missiles « Frelon »',
    shortName: 'Frelon',
    equipmentId: 'swarm_missiles',
    mode: 'DIRECT',
    dice: 1,
    hit: 3,
    sustainedHit: 2,
    range: 12,
    ammo: 4,
    reloadAmmo: null,
    overwatch: false,
    jam: null,
    explodesOnReloadedTriple: false,
    special: 'BLAST',
    specialHit: 4,
    sound: 'CANNON',
  },
  MAG_RAIL: {
    id: 'MAG_RAIL',
    name: 'Fusil Magnétique « Aiguillon »',
    shortName: 'Aiguillon',
    equipmentId: 'mag_rail',
    mode: 'DIRECT',
    dice: 1,
    hit: 3,
    sustainedHit: 2,
    range: null,
    ammo: 6,
    reloadAmmo: null,
    overwatch: false,
    jam: null,
    explodesOnReloadedTriple: false,
    special: 'PIERCE',
    sound: 'CANNON',
  },
  GRAVITY_LANCE: {
    id: 'GRAVITY_LANCE',
    name: 'Lance à Singularité',
    shortName: 'Singularité',
    equipmentId: 'gravity_lance',
    mode: 'DIRECT',
    dice: 1,
    hit: 3,
    sustainedHit: 2,
    range: 10,
    ammo: 3,
    reloadAmmo: null,
    overwatch: false,
    jam: null,
    explodesOnReloadedTriple: false,
    special: 'ANTI_ALPHA',
    sound: 'CEM',
  },
};

/** Arme de tir effective d'un Ferrailleur (compatibilité : `isTorch` sans `ranged`). */
export function getRangedWeapon(salvager: Pick<Salvager, 'ranged' | 'isTorch'>): RangedWeapon {
  if (salvager.ranged !== undefined) return salvager.ranged;
  return salvager.isTorch ? 'TORCH_PURGER' : 'HEAVY_RIVETER';
}

export function getWeaponDef(weapon: RangedWeapon | undefined): RangedWeaponDef | null {
  return weapon ? (RANGED_WEAPONS[weapon] ?? null) : null;
}

/** Arme à tir direct sur un Sporulé (Rivetier Lourd, Autocanon, Plasma…). */
export function isDirectWeapon(weapon: RangedWeapon | undefined): boolean {
  return getWeaponDef(weapon)?.mode === 'DIRECT';
}

/** Arme à gabarit de section (Chalumeau Purgeur, Arc-Bleu). */
export function isAreaWeapon(weapon: RangedWeapon | undefined): boolean {
  return getWeaponDef(weapon)?.mode === 'AREA';
}

/** Portée de tir en cases (ligne de vue illimitée bornée par `RULES.riveterRange`). */
export function weaponRange(weapon: RangedWeapon | undefined): number {
  return getWeaponDef(weapon)?.range ?? RULES.riveterRange;
}

/** Portée en État d'Alerte : la plus courte entre l'arme et la règle d'Alerte. */
export function weaponOverwatchRange(weapon: RangedWeapon | undefined): number {
  return Math.min(weaponRange(weapon), RULES.overwatchRange);
}

/** Munitions de départ (valeur finie et sérialisable pour les armes illimitées). */
export function weaponStartingAmmo(weapon: RangedWeapon | undefined): number {
  return getWeaponDef(weapon)?.ammo ?? RULES.riveterAmmo;
}

/** L'arme compte ses munitions (elle peut se retrouver à sec). */
export function weaponHasLimitedAmmo(weapon: RangedWeapon | undefined): boolean {
  return getWeaponDef(weapon)?.ammo != null;
}

/** Nombre de touches simultanées nécessaires pour abattre la cible (`hitsToKill` du profil ennemi). */
export function hitsNeeded(weapon: RangedWeapon | undefined, hitsToKill: number): number {
  if (hitsToKill <= 1) return 1;
  return getWeaponDef(weapon)?.special === 'ANTI_ALPHA' ? 1 : hitsToKill;
}

/** Vrai si ce jet enraye (ou fait surchauffer) l'arme. */
export function isWeaponJamRoll(
  weapon: RangedWeapon | undefined,
  rolls: readonly number[],
  isOverwatch: boolean,
): boolean {
  const rule = getWeaponDef(weapon)?.jam;
  if (!rule || rolls.length < 2) return false;
  const counts = new Map<number, number>();
  for (const r of rolls) counts.set(r, (counts.get(r) ?? 0) + 1);
  const maxSame = Math.max(...counts.values());
  if (rule === 'ANY_DOUBLE') return maxSame >= 2;
  if (!isOverwatch) return false;
  return rule === 'OVERWATCH_TRIPLE' ? maxSame >= 3 : maxSame >= 2;
}

/** Libellé court de la portée (« portée illimitée » ou « portée 8 »). */
export function weaponRangeLabel(weapon: RangedWeapon | undefined): string {
  const r = getWeaponDef(weapon)?.range;
  return r == null ? 'portée illimitée' : `portée ${r}`;
}

/** Armes expérimentales : chacune est aussi une dotation de spécialiste (`LoadoutId`). */
export const EXPERIMENTAL_WEAPON_IDS = [
  'PULSE_CARBINE',
  'ARC_PROJECTOR',
  'CRYO_FLECHETTE',
  'COHERENT_BEAM',
  'SONIC_CANNON',
  'HELIO_PLASMA',
  'THERMAL_LANCE',
  'SWARM_MISSILES',
  'MAG_RAIL',
  'GRAVITY_LANCE',
] as const satisfies readonly RangedWeaponId[];

export type ExperimentalWeaponId = (typeof EXPERIMENTAL_WEAPON_IDS)[number];

/** Construit un enregistrement pour chaque arme expérimentale. */
export function mapExperimental<T>(fn: (id: ExperimentalWeaponId, def: RangedWeaponDef) => T): Record<ExperimentalWeaponId, T> {
  return Object.fromEntries(EXPERIMENTAL_WEAPON_IDS.map((id) => [id, fn(id, RANGED_WEAPONS[id])])) as Record<
    ExperimentalWeaponId,
    T
  >;
}

const SPECIAL_TEXT: Record<WeaponSpecial, (def: RangedWeaponDef) => string> = {
  CHAIN: (d) =>
    `Arc en chaîne : si la cible meurt, l'arc saute sur un Sporulé adjacent (1D6, ${d.specialHit}+, sans effet sur les hôtes à plusieurs touches).`,
  PIERCE: (d) =>
    `Perforant : le projectile traverse et frappe le premier Sporulé derrière la cible (1D6, ${d.hit}+).`,
  REPEL: () => `Onde de choc : une cible qui survit est repoussée d'une case (si la case est libre).`,
  BLAST: (d) =>
    `Explosion : chaque unité sur les 8 cases autour de la cible est détruite sur ${d.specialHit}+ — Ferrailleurs compris (le Mycète-Mère, insensible aux éclats, résiste).`,
  ANTI_ALPHA: () => `Singularité : une seule touche suffit à abattre un hôte coriace (Mycète-Mère, Souche).`,
};

const JAM_TEXT: Record<JamRule, string> = {
  OVERWATCH_DOUBLE: "s'enraye sur un double en Alerte",
  OVERWATCH_TRIPLE: "ne s'enraye que sur un triple en Alerte",
  ANY_DOUBLE: 'surchauffe sur tout double (Alerte ou non)',
};

/** Résumé court des règles (une ligne) pour l'éditeur d'équipe et le comptoir. */
export function describeWeaponSummary(def: RangedWeaponDef): string {
  const ammo = def.ammo === null ? 'munitions illimitées' : `${def.ammo} charges`;
  if (def.mode === 'AREA') {
    return `Gabarit de section (calcine sur ${def.areaKill}+) · ${weaponRangeLabel(def.id)} · ${ammo}`;
  }
  const overwatch = def.overwatch ? 'Alerte' : "pas d'Alerte";
  return `${def.dice}D6 sur ${def.hit}+ · ${weaponRangeLabel(def.id)} · ${ammo} · ${overwatch}`;
}

/** Règles détaillées, une phrase par point. */
export function describeWeaponRules(def: RangedWeaponDef): string[] {
  const lines: string[] = [];
  if (def.mode === 'AREA') {
    lines.push(
      `Tir de zone (${RULES.salvagerCosts.torch} PA, ${weaponRangeLabel(def.id)}) : toute la section visée est saturée, chaque unité détruite sur ${def.areaKill}+ (alliés compris, le Mycète-Mère résiste).`,
    );
    lines.push(
      def.persistentFire === false
        ? 'Arc froid : la section ne reste pas en feu, l’équipe peut avancer aussitôt.'
        : 'La section reste en feu jusqu’à la fin du tour.',
    );
  } else {
    lines.push(
      `Tir (${RULES.salvagerCosts.shoot} PA, ${weaponRangeLabel(def.id)}) : ${def.dice}D6 sur ${def.hit}+ (${def.sustainedHit}+ en Tir Soutenu).`,
    );
  }
  lines.push(
    def.ammo === null
      ? 'Munitions illimitées.'
      : `${def.ammo} charges${def.reloadAmmo !== null ? ` + 1 rechargement de ${def.reloadAmmo}` : ', non rechargeable'}.`,
  );
  lines.push(
    def.overwatch
      ? `État d'Alerte autorisé${def.jam ? ` ; ${JAM_TEXT[def.jam]}` : ", sans risque d'enrayage"}.`
      : `Pas d'État d'Alerte${def.jam ? ` ; ${JAM_TEXT[def.jam]}` : ''}.`,
  );
  if (def.special) lines.push(SPECIAL_TEXT[def.special](def));
  return lines;
}
