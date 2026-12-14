import { RULES } from './rules';
import type { LoadoutId, MeleeWeapon, RangedWeapon, RangedWeaponId, Salvager, SoundId } from './types';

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
 * - `CHAIN` : si la cible meurt, l'arc saute sur un Sporulé adjacent (`specialHit`) ;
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

export const RANGED_WEAPONS: Readonly<Record<RangedWeaponId, RangedWeaponDef>> = {
  HEAVY_RIVETER: {
    id: 'HEAVY_RIVETER',
    name: 'Rivetier Lourd',
    shortName: 'Rivetier',
    equipmentId: 'heavy_riveter',
    mode: 'DIRECT',
    dice: 2,
    hit: 6,
    sustainedHit: 5,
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
    dice: 3,
    hit: 5,
    sustainedHit: 4,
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
    areaKill: 2,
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

/**
 * Arme éligible au tir automatique lors d'un déplacement vers l'avant ou en diagonale :
 * arme à tir direct dotée de munitions limitées (`ammo !== null`).
 * Les armes de zone (Chalumeau, Arc-Bleu) et les armes à munitions illimitées en sont exclues.
 */
export function isAutoMoveFireWeapon(weapon: RangedWeapon | undefined): boolean {
  const def = getWeaponDef(weapon);
  return Boolean(def && def.mode === 'DIRECT' && def.ammo !== null);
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
  CHAIN: () =>
    "Arc en chaîne : si la cible meurt, l'arc électrique saute sur un Sporulé adjacent.",
  PIERCE: () =>
    'Perforant : le projectile traverse et frappe le premier Sporulé aligné derrière la cible.',
  REPEL: () => "Onde de choc : une cible qui survit est repoussée d'une case (si la case est libre).",
  BLAST: () =>
    'Explosion : frappe les unités sur les 8 cases autour de la cible — Ferrailleurs compris (le Mycète-Mère, insensible aux éclats, résiste).',
  ANTI_ALPHA: () => 'Singularité : perforation massive efficace contre les hôtes coriaces (Mycète-Mère, Souche).',
};

const JAM_TEXT: Record<JamRule, string> = {
  OVERWATCH_DOUBLE: "s'enraye sur un échec critique en Alerte",
  OVERWATCH_TRIPLE: "ne s'enraye que sur une double défaillance critique en Alerte",
  ANY_DOUBLE: 'surchauffe sur tout échec critique (Alerte ou non)',
};

/** Résumé court des règles (une ligne) pour l'éditeur d'équipe et le comptoir. */
export function describeWeaponSummary(def: RangedWeaponDef): string {
  const ammo = def.ammo === null ? 'munitions illimitées' : `${def.ammo} charges`;
  if (def.mode === 'AREA') {
    return `Gabarit de section · ${weaponRangeLabel(def.id)} · ${ammo}`;
  }
  const overwatch = def.overwatch ? 'Alerte' : "pas d'Alerte";
  return `Tir direct · ${weaponRangeLabel(def.id)} · ${ammo} · ${overwatch}`;
}

/** Règles détaillées, une phrase par point. */
export function describeWeaponRules(def: RangedWeaponDef): string[] {
  const lines: string[] = [];
  if (def.mode === 'AREA') {
    lines.push(
      `Tir de zone (${RULES.salvagerCosts.torch} PA, ${weaponRangeLabel(def.id)}) : toute la section visée est saturée (alliés compris, le Mycète-Mère résiste).`,
    );
    lines.push(
      def.persistentFire === false
        ? 'Arc froid : la section ne reste pas en feu, l’équipe peut avancer aussitôt.'
        : 'La section reste en feu jusqu’à la fin du tour.',
    );
  } else {
    lines.push(
      `Tir (${RULES.salvagerCosts.shoot} PA, ${weaponRangeLabel(def.id)}) : résolution d100 (+10 % de précision en Tir Soutenu sur la même cible).`,
    );
  }
  lines.push(
    def.ammo === null
      ? 'Munitions illimitées.'
      : `${def.ammo} charges${def.reloadAmmo !== null ? ` + 1 rechargement de ${def.reloadAmmo}` : ', non rechargeable'}.`,
  );
  if (isAutoMoveFireWeapon(def.id)) {
    lines.push(
      `Arme lourde à munitions : tir automatique en avançant vers l’avant ou en diagonale (1 tir/case, 0 PA, -1 munition/tir, précision ×${RULES.moveAndShoot.accuracyMultiplier}) si un ennemi est en vue.`,
    );
  }
  lines.push(
    def.overwatch
      ? `État d'Alerte autorisé${def.jam ? ` ; ${JAM_TEXT[def.jam]}` : ", sans risque d'enrayage"}.`
      : `Pas d'État d'Alerte${def.jam ? ` ; ${JAM_TEXT[def.jam]}` : ''}.`,
  );
  if (def.special) lines.push(SPECIAL_TEXT[def.special](def));
  return lines;
}

export const RANGED_TO_LOADOUT: Readonly<Record<RangedWeaponId, LoadoutId>> = {
  HEAVY_RIVETER: 'HEAVY_RIVETER',
  ROTARY_AUTOCANNON: 'ROTARY_AUTOCANNON',
  TORCH_PURGER: 'TORCH_PURGER',
  PULSE_CARBINE: 'PULSE_CARBINE',
  ARC_PROJECTOR: 'ARC_PROJECTOR',
  CRYO_FLECHETTE: 'CRYO_FLECHETTE',
  COHERENT_BEAM: 'COHERENT_BEAM',
  SONIC_CANNON: 'SONIC_CANNON',
  HELIO_PLASMA: 'HELIO_PLASMA',
  THERMAL_LANCE: 'THERMAL_LANCE',
  SWARM_MISSILES: 'SWARM_MISSILES',
  MAG_RAIL: 'MAG_RAIL',
  GRAVITY_LANCE: 'GRAVITY_LANCE',
};

export interface MeleeWeaponMeta {
  id: MeleeWeapon;
  equipmentId: string;
  loadoutId: LoadoutId;
  name: string;
  shortName: string;
  dice: number;
  frontBonus: number;
  parry: boolean;
  doorBonus: boolean;
  shieldFrontDefense: boolean;
  cemMax?: number;
}

export const MELEE_WEAPONS_CATALOG: readonly MeleeWeaponMeta[] = [
  {
    id: 'HYDRAULIC_CLAW',
    equipmentId: 'hydraulic_claw',
    loadoutId: 'HEAVY_RIVETER',
    name: 'Pince Hydraulique',
    shortName: 'Pince',
    dice: 1,
    frontBonus: 0,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: false,
  },
  {
    id: 'PLASMA_CUTTER',
    equipmentId: 'plasma_cutter',
    loadoutId: 'FOREMAN_CUTTER',
    name: 'Découpeur Plasma',
    shortName: 'Découpeur',
    dice: 1,
    frontBonus: 1,
    parry: true,
    doorBonus: false,
    shieldFrontDefense: false,
  },
  {
    id: 'BREACH_SAW',
    equipmentId: 'breach_saw',
    loadoutId: 'BREACH_SAW',
    name: 'Scie de Brèche',
    shortName: 'Scie',
    dice: 1,
    frontBonus: 0,
    parry: false,
    doorBonus: true,
    shieldFrontDefense: false,
  },
  {
    id: 'DUAL_SHEARS',
    equipmentId: 'dual_shear_right',
    loadoutId: 'DUAL_SHEARS',
    name: 'Doubles Cisailles',
    shortName: 'Cisailles',
    dice: 2,
    frontBonus: 1,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: false,
  },
  {
    id: 'PNEUMATIC_RAM',
    equipmentId: 'pneumatic_ram',
    loadoutId: 'RAM_SHIELD',
    name: 'Bélier Pneumatique & Bouclier',
    shortName: 'Bélier',
    dice: 1,
    frontBonus: 1,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: true,
  },
  {
    id: 'CEM_PIKE',
    equipmentId: 'cem_pike',
    loadoutId: 'CEM_OPERATOR',
    name: 'Pique CEM',
    shortName: 'Pique CEM',
    dice: 1,
    frontBonus: 1,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: false,
    cemMax: RULES.cemOpEnergy,
  },
];
