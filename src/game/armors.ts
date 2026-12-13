import { RULES } from './rules';
import { applyDuelModifier } from './sim/duelModifiers';
import type { ArmorId, LoadoutId, Salvager, SoundId } from './types';

/**
 * Catégories d'armures des Ferrailleurs (source unique des règles de châssis
 * et de compatibilité servomoteurs ↔ armement).
 *
 * Les armes les plus lourdes exigent des châssis équipés de servomoteurs
 * hydrauliques pour supporter leur masse, le recul et l'alimentation.
 */

export type ServoTier = 0 | 1 | 2 | 3;

export interface ArmorDef {
  id: ArmorId;
  /** Identifiant du corps dans `BODY_CATALOG`. */
  bodyId: 'armor_light' | 'armor_medium' | 'armor_heavy' | 'armor_super_heavy';
  name: string;
  shortName: string;
  categoryLabel: string;
  servoLabel: string;
  icon: string;
  accentClass: string;
  /** Niveau de servomoteurs (0 = aucun, 1 = léger, 2 = lourd, 3 = industriel super-lourd). */
  servoTier: ServoTier;
  /** Points d'Action par tour. */
  ap: number;
  /** Bonus de mêlée de face octroyé par les vérins hydrauliques. */
  meleeBonus: number;
  /** Modificateur sur les dés d'attaque ennemis en défense de face (négatif = protection). */
  defenseDiceMod: number;
  /** Bonus de précision à distance apporté par les stabilisateurs de recul (% points). */
  stabilizerBonus: number;
  /** Raison concise (1 ligne) affichée sur la fiche d'armure. */
  stabilizerReason: string;
  /** True si le premier quart de tour de chaque activation est gratuit en PA. */
  freeFirstTurn: boolean;
  /** Prix unitaire consommable (0 = dotation standard illimitée). */
  price: number;
  /** Nombre minimal de contrats remplis pour acheter ce châssis en boutique. */
  requiredLevels: number;
  description: string;
  mechanics: readonly string[];
}

export const ARMOR_ORDER: readonly ArmorId[] = ['LIGHT', 'MEDIUM', 'HEAVY', 'SUPER_HEAVY'];

export const STANDARD_ISSUE_ARMOR: ArmorId = 'MEDIUM';

export const ARMOR_CATALOG: Readonly<Record<ArmorId, ArmorDef>> = {
  LIGHT: {
    id: 'LIGHT',
    bodyId: 'armor_light',
    name: 'Combinaison de Coque « Pétrel »',
    shortName: 'Pétrel',
    categoryLabel: 'Armure Légère',
    servoLabel: 'Sans servomoteurs',
    icon: '🪶',
    accentClass: 'border-emerald-400/70 text-emerald-200',
    servoTier: 0,
    ap: 5,
    meleeBonus: 0,
    defenseDiceMod: 0,
    price: 15,
    requiredLevels: 0,
    stabilizerBonus: 10,
    stabilizerReason: 'Stabilisation du recul (châssis léger)',
    freeFirstTurn: true,
    description:
      'Harnais pressurisé ultra-léger pour reconnaissance et flanquement rapide. Aucun servomoteur : limité aux armes légères et maniables.',
    mechanics: [
      'Mobilité accrue : 5 PA par tour (+1 PA par rapport au scaphandre standard).',
      'Stabilisation du recul : +10 % précision — harnais léger équilibré.',
      'Sans servomoteurs : compatible uniquement avec les armes légères (Rivetier, Scie, Lyre, Cryo).',
      'Blindage minimal : aucun bonus au corps-à-corps.',
    ],
  },
  MEDIUM: {
    id: 'MEDIUM',
    bodyId: 'armor_medium',
    name: 'Scaphandre de Chantier « Bastion »',
    shortName: 'Bastion',
    categoryLabel: 'Armure Standard',
    servoLabel: 'Assistance légère (Niv. 1)',
    icon: '🦺',
    accentClass: 'border-stone-400/70 text-stone-200',
    servoTier: 1,
    ap: RULES.salvagerAp,
    meleeBonus: 0,
    defenseDiceMod: 0,
    price: 0,
    requiredLevels: 0,
    stabilizerBonus: 10,
    stabilizerReason: 'Stabilisation du recul (châssis standard)',
    freeFirstTurn: true,
    description:
      'Scaphandre pressurisé réglementaire du consortium, fourni gratuitement et en quantité illimitée. Assistance mécanique de base pour l’arsenal tactique.',
    mechanics: [
      'Dotation standard gratuite et illimitée (4 PA par tour).',
      'Stabilisation du recul : +10 % précision — vérins de compensation standard.',
      'Assistance légère : porte les armes légères et tactiques (Chef, Arc, Laser L-9, Doubles Cisailles).',
      'Ne peut pas supporter les armes lourdes thermiques ou à forte cadence.',
    ],
  },
  HEAVY: {
    id: 'HEAVY',
    bodyId: 'armor_heavy',
    name: 'Exosquelette Servo « Cargo MK-IV »',
    shortName: 'Cargo MK-IV',
    categoryLabel: 'Armure Lourde',
    servoLabel: 'Servomoteurs lourds (Niv. 2)',
    icon: '🦾',
    accentClass: 'border-amber-400/70 text-amber-200',
    servoTier: 2,
    ap: RULES.salvagerAp,
    meleeBonus: 1,
    defenseDiceMod: 0,
    price: 25,
    requiredLevels: 0,
    stabilizerBonus: 20,
    stabilizerReason: 'Stabilisation du recul renforcée (armure massive)',
    freeFirstTurn: true,
    description:
      'Harnais renforcé à vérins hydrauliques dorsaux et brachiaux. Conçu pour stabiliser le recul des armes lourdes et thermiques.',
    mechanics: [
      'Stabilisation du recul renforcée : +20 % précision — vérins lourds du palier massif.',
      'Servomoteurs lourds : débloque Chalumeau, Autocanon, Canon Sonique, Plasma, Thermique, Bélier & CEM.',
      'Vérins de combat : +1 au score de corps-à-corps de face.',
      '4 PA par tour — consommable (perdu si le Ferrailleur tombe en mission).',
    ],
  },
  SUPER_HEAVY: {
    id: 'SUPER_HEAVY',
    bodyId: 'armor_super_heavy',
    name: 'Châssis de Démantèlement « Colosse »',
    shortName: 'Colosse',
    categoryLabel: 'Armure Super-Lourde',
    servoLabel: 'Servos industriels (Niv. 3)',
    icon: '🛡️',
    accentClass: 'border-cyan-400/70 text-cyan-200',
    servoTier: 3,
    ap: 4,
    meleeBonus: 1,
    defenseDiceMod: -1,
    price: 40,
    requiredLevels: 2,
    stabilizerBonus: 20,
    stabilizerReason: 'Stabilisation du recul renforcée (armure super-massive)',
    freeFirstTurn: false,
    description:
      'Marcheur de démantèlement surblindé à double générateur dorsal. Seul châssis capable de manipuler l’arsenal expérimental super-lourd.',
    mechanics: [
      'Stabilisation du recul renforcée : +20 % précision — ancrage hydraulique super-massif.',
      'Servos haute puissance : seul châssis compatible avec Frelon, Aiguillon Magnétique et Lance à Singularité.',
      'Blindage massif : bonus de mêlée de face et réduction renforcée des chocs frontaux.',
      'Masse importante : 4 PA par tour, premier quart de tour payant (1 PA) — consommable.',
    ],
  },
};

/**
 * Niveau d'armure minimal requis par chaque dotation/arme (contraintes de masse,
 * recul et servomoteurs).
 */
export const LOADOUT_REQUIRED_ARMOR: Readonly<Record<LoadoutId, ArmorId>> = {
  // Palier 0 — Légère (sans servomoteurs)
  HEAVY_RIVETER: 'LIGHT',
  BREACH_SAW: 'LIGHT',
  PULSE_CARBINE: 'LIGHT',
  CRYO_FLECHETTE: 'LIGHT',

  // Palier 1 — Standard (assistance légère)
  FOREMAN_CUTTER: 'MEDIUM',
  DUAL_SHEARS: 'MEDIUM',
  ARC_PROJECTOR: 'MEDIUM',
  COHERENT_BEAM: 'MEDIUM',

  // Palier 2 — Lourde (servomoteurs lourds)
  TORCH_PURGER: 'HEAVY',
  ROTARY_AUTOCANNON: 'HEAVY',
  RAM_SHIELD: 'HEAVY',
  CEM_OPERATOR: 'HEAVY',
  SONIC_CANNON: 'HEAVY',
  HELIO_PLASMA: 'HEAVY',
  THERMAL_LANCE: 'HEAVY',

  // Palier 3 — Super-Lourde (servos industriels haute puissance)
  SWARM_MISSILES: 'SUPER_HEAVY',
  MAG_RAIL: 'SUPER_HEAVY',
  GRAVITY_LANCE: 'SUPER_HEAVY',
};

export function isValidArmorId(value: unknown): value is ArmorId {
  return value === 'LIGHT' || value === 'MEDIUM' || value === 'HEAVY' || value === 'SUPER_HEAVY';
}

export function getArmorDef(armorId?: ArmorId | null): ArmorDef {
  if (armorId && armorId in ARMOR_CATALOG) {
    return ARMOR_CATALOG[armorId];
  }
  return ARMOR_CATALOG[STANDARD_ISSUE_ARMOR];
}

/** True si ce châssis bénéficie du premier quart de tour gratuit à chaque activation. */
export function hasFreeFirstQuarterTurn(armorId?: ArmorId | null): boolean {
  return getArmorDef(armorId).freeFirstTurn;
}

export function getMinArmorForLoadout(loadoutId: LoadoutId): ArmorId {
  return LOADOUT_REQUIRED_ARMOR[loadoutId] ?? STANDARD_ISSUE_ARMOR;
}

export function isLoadoutCompatibleWithArmor(loadoutId: LoadoutId, armorId: ArmorId): boolean {
  const required = getMinArmorForLoadout(loadoutId);
  return ARMOR_CATALOG[armorId].servoTier >= ARMOR_CATALOG[required].servoTier;
}

export function getCompatibleLoadoutsForArmor(
  armorId: ArmorId,
  loadouts: readonly LoadoutId[],
): LoadoutId[] {
  return loadouts.filter((id) => isLoadoutCompatibleWithArmor(id, armorId));
}

export function getArmorIncompatibilityReason(loadoutId: LoadoutId, armorId: ArmorId): string | null {
  if (isLoadoutCompatibleWithArmor(loadoutId, armorId)) return null;
  const req = ARMOR_CATALOG[getMinArmorForLoadout(loadoutId)];
  return `Requiert ${req.categoryLabel} (${req.shortName} — ${req.servoLabel}) pour manipuler cette arme.`;
}

/**
 * Résout l'armure effective d'un Ferrailleur : si aucune armure explicite n'est fournie
 * (ancienne sauvegarde, mission scénarisée), sélectionne la plus légère entre Standard
 * et le minimum requis par son arme.
 */
export function resolveDefaultArmorForLoadout(loadoutId: LoadoutId): ArmorId {
  const minId = getMinArmorForLoadout(loadoutId);
  return ARMOR_CATALOG[minId].servoTier > ARMOR_CATALOG[STANDARD_ISSUE_ARMOR].servoTier
    ? minId
    : STANDARD_ISSUE_ARMOR;
}

/** PA max d'un Ferrailleur en fonction de son armure (et des modificateurs de duel éventuels). */
export function getSalvagerMaxAp(
  salvager?: Pick<Salvager, 'armor' | 'duelModifiers'> | null,
): number {
  const base = !salvager?.armor ? RULES.salvagerAp : getArmorDef(salvager.armor).ap;
  return salvager?.duelModifiers?.length
    ? applyDuelModifier(base, 'baseAP', salvager.duelModifiers, 'SALVAGER')
    : base;
}

/** Armure effective (explicite, sinon déduite de la dotation, sinon standard). */
export function resolveSalvagerArmor(
  salvager: Pick<Salvager, 'armor' | 'loadout'>,
): ArmorId {
  if (salvager.armor && isValidArmorId(salvager.armor)) return salvager.armor;
  if (salvager.loadout) return resolveDefaultArmorForLoadout(salvager.loadout);
  return STANDARD_ISSUE_ARMOR;
}

const STEP_SOUND_BY_ARMOR: Readonly<Record<ArmorId, SoundId>> = {
  LIGHT: 'STEP_LIGHT',
  MEDIUM: 'STEP',
  HEAVY: 'STEP_HEAVY',
  SUPER_HEAVY: 'STEP_SUPER_HEAVY',
};

/** Bruit de pas d'un Ferrailleur : d'autant plus grave que son armure est lourde. */
export function getStepSound(salvager: Pick<Salvager, 'armor' | 'loadout'>): SoundId {
  return STEP_SOUND_BY_ARMOR[resolveSalvagerArmor(salvager)];
}

/** Bonus de mêlée de face octroyé par l'armure (vérins hydrauliques). */
export function getArmorMeleeBonus(armorId?: ArmorId | null): number {
  if (!armorId) return 0;
  return getArmorDef(armorId).meleeBonus;
}

/** Modificateur de dés d'attaque ennemi en défense frontale (négatif = réduction). */
export function getArmorDefenseDiceMod(armorId?: ArmorId | null): number {
  if (!armorId) return 0;
  return getArmorDef(armorId).defenseDiceMod;
}

export const SQUAD_ARMOR_STORAGE_KEY = 'terranullius_squad_armor_v1';
export type SquadArmorMap = Partial<Record<string, ArmorId>>;

export function parseSquadArmorMap(raw: unknown): SquadArmorMap | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean: SquadArmorMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isValidArmorId(v)) clean[k] = v;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}
