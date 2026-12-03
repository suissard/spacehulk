import {
  isLoadoutCompatibleWithArmor,
  resolveDefaultArmorForLoadout,
  type SquadArmorMap,
} from './armors';
import {
  DEFAULT_SQUAD_LOADOUT,
  LOADOUTS,
  SQUAD_SLOTS,
  buildSalvagerTemplate,
  getSquadTemplates,
} from './missions';
import { RULES } from './rules';
import {
  EXPERIMENTAL_WEAPON_IDS,
  RANGED_WEAPONS,
  describeWeaponRules,
  describeWeaponSummary,
} from './weapons';
import type { LoadoutId, MissionDef, SalvagerTemplate } from './types';

export const SQUAD_LOADOUT_STORAGE_KEY = 'terranullius_squad_loadout_v1';

export type SquadLoadoutMap = Partial<Record<string, LoadoutId>>;

export interface LoadoutMetadata {
  id: LoadoutId;
  roleLabel: string;
  weaponLabel: string;
  shortLabel: string;
  icon: string;
  accentClass: string;
  mechanicSummary: string;
  mechanics: readonly string[];
  advantages: readonly string[];
}

export const LOADOUT_ORDER: readonly LoadoutId[] = [
  'FOREMAN_CUTTER',
  'TORCH_PURGER',
  'ROTARY_AUTOCANNON',
  'HEAVY_RIVETER',
  'BREACH_SAW',
  'DUAL_SHEARS',
  'RAM_SHIELD',
  'CEM_OPERATOR',
  ...EXPERIMENTAL_WEAPON_IDS,
];

export const LOADOUT_CATALOG: Record<LoadoutId, LoadoutMetadata> = {
  FOREMAN_CUTTER: {
    id: 'FOREMAN_CUTTER',
    roleLabel: "Chef d'équipe",
    weaponLabel: LOADOUTS.FOREMAN_CUTTER.weapon,
    shortLabel: 'Chef',
    icon: '⚔️',
    accentClass: 'border-amber-400/70 text-amber-200',
    mechanicSummary: 'Coordination (relance des PC) · Rivetier Lourd · Parade (+1)',
    mechanics: [
      `Coordination : tant qu'un Chef d'équipe vit, permet de relancer le dé de Points de Commandement 1×/tour.`,
      `Tir : Rivetier Lourd (${RULES.dice.riveterDice}D6 sur ${RULES.dice.riveterHit}+, Tir Soutenu ${RULES.dice.sustainedHit}+, Alerte ${RULES.salvagerCosts.overwatch} PA).`,
      `Découpeur Plasma : +1 au score de mêlée de face et Parade (force l'adversaire à relancer son meilleur dé).`,
    ],
    advantages: [
      'Stabilise l’économie de Points de Commandement à chaque tour.',
      'Polyvalent en coursive et nettement plus sûr au contact que la Pince standard.',
    ],
  },
  TORCH_PURGER: {
    id: 'TORCH_PURGER',
    roleLabel: 'Opérateur Thermique',
    weaponLabel: LOADOUTS.TORCH_PURGER.weapon,
    shortLabel: 'Chalumeau',
    icon: '🔥',
    accentClass: 'border-orange-500/70 text-orange-200',
    mechanicSummary: `Purge de zone (${RULES.torchAmmo} charges, tue sur ${RULES.dice.torchKill}+) · Pas d'Alerte`,
    mechanics: [
      `Tir de zone (${RULES.salvagerCosts.torch} PA, portée ${RULES.torchRange}) : sature toute une baie ou un tronçon de coursive en ligne de vue.`,
      `Combustion : chaque Sporulé ou Écho dans la zone est incinéré sur ${RULES.dice.torchKill}+ ; ${RULES.torchAmmo} cartouches au total.`,
      `Limitation : ne peut pas se mettre en État d'Alerte ; Pince Hydraulique standard en mêlée (1D6).`,
    ],
    advantages: [
      'Obligatoire pour les contrats de Purge Thermique / Baie des Réacteurs.',
      'Nettoie instantanément plusieurs cibles groupées et bloque les Échos hors de vue.',
    ],
  },
  ROTARY_AUTOCANNON: {
    id: 'ROTARY_AUTOCANNON',
    roleLabel: 'Arme Lourde',
    weaponLabel: LOADOUTS.ROTARY_AUTOCANNON.weapon,
    shortLabel: 'Autocanon',
    icon: '💥',
    accentClass: 'border-sky-400/70 text-sky-200',
    mechanicSummary: `${RULES.dice.cannonDice}D6 sur ${RULES.dice.cannonHit}+ · Alerte fiable · ${RULES.cannonAmmo} tirs + 1 recharge`,
    mechanics: [
      `Rafale lourde : ${RULES.dice.cannonDice}D6 sur ${RULES.dice.cannonHit}+ (${RULES.dice.cannonSustainedHit}+ en Tir Soutenu) pour ${RULES.salvagerCosts.shoot} PA.`,
      `Alerte sûre : ne s'enraye jamais sur un double. Dotation : ${RULES.cannonAmmo} munitions + 1 rechargement de ${RULES.cannonReloadAmmo} tirs (${RULES.salvagerCosts.reload} PA).`,
      `Risque mécanique : après rechargement, un triple déclenche une surcharge sur la section (détruit sur ${RULES.dice.cannonExplosion}+).`,
    ],
    advantages: [
      'Meilleure puissance de feu directe pour percer des coursives saturées.',
      'Capable d’abattre un Mycète-Mère ou une Souche en une seule salve (2 touches requises).',
    ],
  },
  HEAVY_RIVETER: {
    id: 'HEAVY_RIVETER',
    roleLabel: 'Ferrailleur',
    weaponLabel: LOADOUTS.HEAVY_RIVETER.weapon,
    shortLabel: 'Rivetier',
    icon: '🎯',
    accentClass: 'border-stone-400/70 text-stone-200',
    mechanicSummary: `${RULES.dice.riveterDice}D6 sur ${RULES.dice.riveterHit}+ · Munitions continues · Pince 1D6`,
    mechanics: [
      `Tir standard (${RULES.salvagerCosts.shoot} PA) : ${RULES.dice.riveterDice}D6 sur ${RULES.dice.riveterHit}+ (${RULES.dice.sustainedHit}+ en Tir Soutenu sur la même cible).`,
      `Alerte (${RULES.salvagerCosts.overwatch} PA) : couvre les axes d'approche ; s'enraye sur un double (désenrayage ${RULES.salvagerCosts.unjam} PA).`,
      `Corps-à-corps : Pince Hydraulique standard (1D6, sans malus de munition).`,
    ],
    advantages: [
      'Aucune gestion de munitions ni risque de surchauffe.',
      'Fiable pour verrouiller les carrefours longs en État d’Alerte.',
    ],
  },
  BREACH_SAW: {
    id: 'BREACH_SAW',
    roleLabel: 'Brèche',
    weaponLabel: LOADOUTS.BREACH_SAW.weapon,
    shortLabel: 'Scie',
    icon: '⛓️',
    accentClass: 'border-cyan-400/70 text-cyan-200',
    mechanicSummary: 'Cisaillage auto des sas · Tir Rivetier · Alerte autorisée',
    mechanics: [
      `Découpe industrielle : détruit définitivement tout sas fermé devant lui en 1 attaque (${RULES.salvagerCosts.door} PA, réussite automatique au lieu de ${RULES.dice.doorAttack}+).`,
      `Armement de tir identique au Rivetier Lourd (${RULES.dice.riveterDice}D6 sur ${RULES.dice.riveterHit}+, État d'Alerte autorisé).`,
      `Corps-à-corps : frappe à 1D6 contre les Sporulés.`,
    ],
    advantages: [
      'Ouvre des raccourcis et des lignes de tir définitives sans aléa sur le dé.',
      'Conserve toute l’utilité défensive d’un Ferrailleur au Rivetier.',
    ],
  },
  DUAL_SHEARS: {
    id: 'DUAL_SHEARS',
    roleLabel: 'Découpeur',
    weaponLabel: LOADOUTS.DUAL_SHEARS.weapon,
    shortLabel: 'Cisailles',
    icon: '⚡',
    accentClass: 'border-teal-400/70 text-teal-200',
    mechanicSummary: 'Mêlée 2D6 (+1 de face) · Aucune arme de tir ni Alerte',
    mechanics: [
      `Spécialiste contact : lance 2D6 au corps-à-corps de face (meilleur dé retenu) avec un bonus de +1 au score.`,
      `Équipement dédié : ne possède aucune arme à distance et ne peut donc pas entrer en État d'Alerte.`,
      `Déplacement et position de Garde disponibles normalement.`,
    ],
    advantages: [
      'Taux d’abattage maximal au corps-à-corps et excellent contre le Mycète-Mère.',
      'Parfait pour mener l’avancée dans les soutes exiguës ou verrouiller un goulet.',
    ],
  },
  RAM_SHIELD: {
    id: 'RAM_SHIELD',
    roleLabel: 'Bouclier',
    weaponLabel: LOADOUTS.RAM_SHIELD.weapon,
    shortLabel: 'Bélier',
    icon: '🛡️',
    accentClass: 'border-amber-300/70 text-amber-200',
    mechanicSummary: '+1 mêlée de face · Bouclier (-1 dé ennemi en défense) · Sans tir',
    mechanics: [
      `Bélier Pneumatique : +1 au résultat de mêlée lorsqu'il combat de face.`,
      `Bouclier de Coque : en défense de face contre un assaut fongique, l’assaillant lance un dé de moins (un Sporulé : ${RULES.dice.sporedMeleeDice - 1}D6 au lieu de ${RULES.dice.sporedMeleeDice}D6).`,
      `Spécialisation pure : aucune arme de tir ni État d'Alerte.`,
    ],
    advantages: [
      'Tenue défensive exceptionnelle pour bloquer seul un point d’étranglement.',
      'Complète idéalement un tir d’Alerte en stoppant les percées ennemies.',
    ],
  },
  CEM_OPERATOR: {
    id: 'CEM_OPERATOR',
    roleLabel: 'Opérateur CEM',
    weaponLabel: LOADOUTS.CEM_OPERATOR.weapon,
    shortLabel: 'CEM',
    icon: '📡',
    accentClass: 'border-cyan-400/70 text-cyan-200',
    mechanicSummary: `${RULES.cemOpEnergy} Énergie (Analyse, Barrière, Décharge) · Pique CEM (+1)`,
    mechanics: [
      `Modules CEM (1/tour, 0 PA, ${RULES.cemOpEnergy} Énergie) : Analyse (${RULES.cem.analyze} : +1 PC), Barrière (${RULES.cem.barrier}, portée ${RULES.cem.barrierRange}), Décharge (${RULES.cem.surge}, portée ${RULES.cem.surgeRange} : 2+ cible / 4+ section).`,
      `Pique CEM : +1 de face et convertit automatiquement une défaite frontale en victoire en dépensant jusqu'à ${RULES.cemPikeAutoMax} Énergie.`,
      `Dispose également d'un Rivetier Lourd standard et de l'État d'Alerte.`,
    ],
    advantages: [
      'Contrôle tactique sans équivalent : électrocute derrière les cloisons/sas via Décharge et pose des barrières électromagnétiques.',
      'Sécurise ses duels au contact et génère des Points de Commandement.',
    ],
  },
  PULSE_CARBINE: {
    id: 'PULSE_CARBINE',
    roleLabel: 'Opérateur Lyre',
    weaponLabel: LOADOUTS.PULSE_CARBINE.weapon,
    shortLabel: 'Lyre',
    icon: '🎶',
    accentClass: 'border-cyan-300/70 text-cyan-200',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.PULSE_CARBINE),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.PULSE_CARBINE), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Amélioration directe du Rivetier : plus de dés et un enrayage bien plus rare en Alerte.',
      'Idéal pour tenir une longue coursive sans gestion de munitions.',
    ],
  },
  ARC_PROJECTOR: {
    id: 'ARC_PROJECTOR',
    roleLabel: 'Électro-Soudeur',
    weaponLabel: LOADOUTS.ARC_PROJECTOR.weapon,
    shortLabel: 'Arc',
    icon: '🌩️',
    accentClass: 'border-sky-300/70 text-sky-100',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.ARC_PROJECTOR),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.ARC_PROJECTOR), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Nettoie les grappes serrées : chaque abattage peut en déclencher un second.',
      'Alerte sans enrayage à courte portée.',
    ],
  },
  CRYO_FLECHETTE: {
    id: 'CRYO_FLECHETTE',
    roleLabel: 'Cryo-Tireur',
    weaponLabel: LOADOUTS.CRYO_FLECHETTE.weapon,
    shortLabel: 'Cryo',
    icon: '❄️',
    accentClass: 'border-cyan-300/70 text-cyan-100',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.CRYO_FLECHETTE),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.CRYO_FLECHETTE), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Quatre dés : la meilleure chance de toucher en Alerte à bout portant.',
      'Parfait pour garder un sas ou un angle mort.',
    ],
  },
  COHERENT_BEAM: {
    id: 'COHERENT_BEAM',
    roleLabel: 'Pointeur Laser',
    weaponLabel: LOADOUTS.COHERENT_BEAM.weapon,
    shortLabel: 'L-9',
    icon: '🔶',
    accentClass: 'border-orange-400/70 text-orange-200',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.COHERENT_BEAM),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.COHERENT_BEAM), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Le tir actif le plus précis de l’arsenal, à toute distance.',
      'Complète un Rivetier en Alerte en éliminant les Sporulés qui approchent.',
    ],
  },
  SONIC_CANNON: {
    id: 'SONIC_CANNON',
    roleLabel: 'Sonicien',
    weaponLabel: LOADOUTS.SONIC_CANNON.weapon,
    shortLabel: 'Glas',
    icon: '🔔',
    accentClass: 'border-amber-300/70 text-amber-100',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.SONIC_CANNON),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.SONIC_CANNON), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Repousse les hôtes qui survivent : gagne du temps devant un sas.',
      'Alerte fiable sans enrayage.',
    ],
  },
  HELIO_PLASMA: {
    id: 'HELIO_PLASMA',
    roleLabel: 'Plasmiste',
    weaponLabel: LOADOUTS.HELIO_PLASMA.weapon,
    shortLabel: 'Plasma',
    icon: '🌀',
    accentClass: 'border-sky-400/70 text-sky-200',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.HELIO_PLASMA),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.HELIO_PLASMA), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Forte chance de toucher (4+) et vraie menace contre le Mycète-Mère (2 dés).',
      'À gérer : 8 charges et une surchauffe sur tout double.',
    ],
  },
  THERMAL_LANCE: {
    id: 'THERMAL_LANCE',
    roleLabel: 'Thermiste Arc',
    weaponLabel: LOADOUTS.THERMAL_LANCE.weapon,
    shortLabel: 'Arc-Bleu',
    icon: '💠',
    accentClass: 'border-blue-400/70 text-blue-200',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.THERMAL_LANCE),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.THERMAL_LANCE), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Purge une section sans y laisser de flamme persistante : l’équipe peut s’y engouffrer.',
      'Plus court et moins de charges que le Chalumeau Purgeur.',
    ],
  },
  SWARM_MISSILES: {
    id: 'SWARM_MISSILES',
    roleLabel: 'Artilleur Frelon',
    weaponLabel: LOADOUTS.SWARM_MISSILES.weapon,
    shortLabel: 'Frelon',
    icon: '🚀',
    accentClass: 'border-orange-400/70 text-orange-200',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.SWARM_MISSILES),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.SWARM_MISSILES), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Détruit des grappes entières en une salve.',
      'Attention aux Ferrailleurs proches de la cible.',
    ],
  },
  MAG_RAIL: {
    id: 'MAG_RAIL',
    roleLabel: 'Tireur Magnétique',
    weaponLabel: LOADOUTS.MAG_RAIL.weapon,
    shortLabel: 'Rail',
    icon: '🧲',
    accentClass: 'border-indigo-300/70 text-indigo-100',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.MAG_RAIL),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.MAG_RAIL), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'Abat deux Sporulés alignés dans une coursive en un tir.',
      'Portée illimitée, 6 projectiles.',
    ],
  },
  GRAVITY_LANCE: {
    id: 'GRAVITY_LANCE',
    roleLabel: 'Gravitiste',
    weaponLabel: LOADOUTS.GRAVITY_LANCE.weapon,
    shortLabel: 'Singularité',
    icon: '🕳️',
    accentClass: 'border-cyan-300/70 text-cyan-100',
    mechanicSummary: describeWeaponSummary(RANGED_WEAPONS.GRAVITY_LANCE),
    mechanics: [...describeWeaponRules(RANGED_WEAPONS.GRAVITY_LANCE), 'Corps-à-corps : Pince Hydraulique standard (1D6).'],
    advantages: [
      'L’arme anti-Mycète-Mère par excellence : une seule touche le détruit (une Souche aussi).',
      'Seulement 3 charges : gardez-les pour les hôtes majeurs.',
    ],
  },
};

export interface SquadRequirement {
  loadoutId: LoadoutId;
  minCount: number;
  mandatory: boolean;
  reason: string;
}

export interface MissionSquadConstraints {
  requirements: SquadRequirement[];
  notes: string[];
}

export interface SquadValidationResult {
  valid: boolean;
  missingMandatory: SquadRequirement[];
  missingRecommended: SquadRequirement[];
  warnings: string[];
}

const UNIQUE_SPECIALIST_CAPS: Partial<Record<LoadoutId, number>> = {
  FOREMAN_CUTTER: 1,
  TORCH_PURGER: 1,
  ROTARY_AUTOCANNON: 1,
  CEM_OPERATOR: 1,
  THERMAL_LANCE: 1,
  SWARM_MISSILES: 1,
  MAG_RAIL: 1,
  GRAVITY_LANCE: 1,
};

export function isLoadoutId(value: unknown): value is LoadoutId {
  return typeof value === 'string' && value in LOADOUTS;
}

/** Retourne les rôles/équipements minimaux imposés ou recommandés par un contrat donné. */
export function getMissionSquadConstraints(
  mission: Pick<MissionDef, 'winType' | 'myceliumMother' | 'squad'>,
): MissionSquadConstraints {
  const requirements: SquadRequirement[] = [
    {
      loadoutId: 'FOREMAN_CUTTER',
      minCount: 1,
      mandatory: false,
      reason: 'Chef d’équipe (permet la relance du dé de Points de Commandement).',
    },
  ];
  const notes: string[] = [];

  if (mission.winType === 'PURGE_ROOM') {
    requirements.unshift({
      loadoutId: 'TORCH_PURGER',
      minCount: 1,
      mandatory: true,
      reason: 'Obligatoire : sans Chalumeau Purgeur, la Baie contaminée ne peut pas être incinérée.',
    });
    notes.push('Au moins 1 Chalumeau Purgeur est requis pour purger la Baie des Réacteurs.');
  }

  if (mission.myceliumMother) {
    notes.push(
      'Mycète-Mère détecté : privilégiez Autocanon Rotatif, Doubles Cisailles, Bélier Pneumatique ou Opérateur CEM.',
    );
  }

  return { requirements, notes };
}

function toUnlockedSet(
  unlockedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): ReadonlySet<LoadoutId> | null {
  if (!unlockedLoadouts) return null;
  return unlockedLoadouts instanceof Set ? unlockedLoadouts : new Set(unlockedLoadouts);
}

/** Calcule la dotation effective par code (`L, Z, G, D, N`) avant contrôle des contraintes. */
export function getEffectiveLoadoutMap(
  mission?: Pick<MissionDef, 'squad' | 'isTutorial'>,
  customLoadouts?: SquadLoadoutMap | null,
  unlockedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): Record<string, LoadoutId> {
  const unlocked = mission?.isTutorial ? null : toUnlockedSet(unlockedLoadouts);
  const effectiveCustom = mission?.isTutorial ? null : customLoadouts;
  const map: Record<string, LoadoutId> = {};
  for (const slot of SQUAD_SLOTS) {
    const custom = effectiveCustom?.[slot.code];
    const fromMission = mission?.squad?.[slot.code];
    const desired: LoadoutId = isLoadoutId(custom)
      ? custom
      : isLoadoutId(fromMission)
        ? fromMission
        : DEFAULT_SQUAD_LOADOUT[slot.code];
    map[slot.code] = unlocked && !unlocked.has(desired) ? 'HEAVY_RIVETER' : desired;
  }
  return map;
}

/** Vérifie qu'une composition d'équipe satisfait les exigences minimales et les rôles débloqués. */
export function validateSquadLoadout(
  loadoutByCode: Partial<Record<string, LoadoutId>>,
  mission: Pick<MissionDef, 'winType' | 'myceliumMother' | 'squad' | 'isTutorial'>,
  unlockedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): SquadValidationResult {
  const unlocked = mission.isTutorial ? null : toUnlockedSet(unlockedLoadouts);
  const rawMap = getEffectiveLoadoutMap(mission, loadoutByCode);
  const { requirements } = getMissionSquadConstraints(mission);
  const counts = new Map<LoadoutId, number>();
  for (const slot of SQUAD_SLOTS) {
    const id = rawMap[slot.code];
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const missingMandatory: SquadRequirement[] = [];
  const missingRecommended: SquadRequirement[] = [];
  const warnings: string[] = [];

  for (const req of requirements) {
    const count = counts.get(req.loadoutId) ?? 0;
    if (count < req.minCount) {
      if (req.mandatory) {
        missingMandatory.push(req);
        warnings.push(`${LOADOUT_CATALOG[req.loadoutId].weaponLabel} requis — ${req.reason}`);
      } else {
        missingRecommended.push(req);
      }
    }
  }

  if (unlocked) {
    const mandatoryMinByLoadout = new Map<LoadoutId, number>();
    for (const req of requirements) {
      if (req.mandatory) {
        mandatoryMinByLoadout.set(req.loadoutId, req.minCount);
      }
    }
    for (const [id, count] of counts.entries()) {
      if (!unlocked.has(id)) {
        const allowedLoan = mandatoryMinByLoadout.get(id) ?? 0;
        if (count > allowedLoan) {
          warnings.push(
            `${LOADOUT_CATALOG[id].roleLabel} (${LOADOUT_CATALOG[id].weaponLabel}) n'est pas encore certifié.`,
          );
        }
      }
    }
  }

  return {
    valid: missingMandatory.length === 0 && warnings.length === 0,
    missingMandatory,
    missingRecommended,
    warnings,
  };
}

/**
 * Garantit que les rôles/outils obligatoires d'un contrat (ex. Chalumeau Purgeur
 * sur `PURGE_ROOM`) sont présents au moment du déploiement (prêtés si non encore débloqués).
 */
export function enforceMissionSquadRequirements(
  loadoutByCode: SquadLoadoutMap | null | undefined,
  mission: Pick<MissionDef, 'winType' | 'myceliumMother' | 'squad' | 'isTutorial'>,
  unlockedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): Record<string, LoadoutId> {
  if (mission.isTutorial) {
    return getEffectiveLoadoutMap(mission, null);
  }
  const next = getEffectiveLoadoutMap(mission, loadoutByCode, unlockedLoadouts);
  const { requirements } = getMissionSquadConstraints(mission);
  const mandatory = requirements.filter((r) => r.mandatory);

  for (const req of mandatory) {
    let present = SQUAD_SLOTS.filter((s) => next[s.code] === req.loadoutId).length;
    if (present >= req.minCount) continue;

    // Préfère l'emplacement canonique de cet outil (Z pour Chalumeau Purgeur), sinon le premier créneau libre
    const preferredOrder = ['Z', 'N', 'D', 'G', 'L'].filter((code) =>
      SQUAD_SLOTS.some((s) => s.code === code),
    );
    const mandatoryIds = new Set(mandatory.map((m) => m.loadoutId));

    for (const code of preferredOrder) {
      if (present >= req.minCount) break;
      const cur = next[code];
      const curMandatoryCount = SQUAD_SLOTS.filter((s) => next[s.code] === cur).length;
      if (mandatoryIds.has(cur) && curMandatoryCount <= 1) continue;
      next[code] = req.loadoutId;
      present += 1;
    }
  }

  return next;
}

/**
 * Retourne les modèles de Ferrailleurs d'un contrat en appliquant d'éventuels choix
 * personnalisés, le filtre des rôles débloqués, et la taille d'équipe du contrat.
 */
export function resolveSquadTemplates(
  mission?: Pick<MissionDef, 'winType' | 'myceliumMother' | 'squad' | 'squadArmors' | 'isTutorial' | 'salvagers'>,
  customLoadouts?: SquadLoadoutMap | null,
  unlockedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
  customArmors?: SquadArmorMap | null,
): SalvagerTemplate[] {
  const slotLimit =
    mission?.salvagers && mission.salvagers.length > 0 && mission.salvagers.length < SQUAD_SLOTS.length
      ? mission.salvagers.length
      : SQUAD_SLOTS.length;
  const activeSlots = SQUAD_SLOTS.slice(0, slotLimit);

  const pickArmor = (code: string, loadoutId: LoadoutId) => {
    const chosen = customArmors?.[code] ?? mission?.squadArmors?.[code];
    if (chosen && isLoadoutCompatibleWithArmor(loadoutId, chosen)) {
      return chosen;
    }
    return resolveDefaultArmorForLoadout(loadoutId);
  };

  if (mission?.isTutorial) {
    const tutoMap = getEffectiveLoadoutMap(mission, null);
    return activeSlots.map((slot) =>
      buildSalvagerTemplate(slot, tutoMap[slot.code], pickArmor(slot.code, tutoMap[slot.code])),
    );
  }

  if (!customLoadouts && !unlockedLoadouts && !customArmors) {
    return getSquadTemplates(mission).slice(0, slotLimit);
  }
  const resolved = mission
    ? enforceMissionSquadRequirements(customLoadouts, mission, unlockedLoadouts)
    : getEffectiveLoadoutMap(mission, customLoadouts, unlockedLoadouts);
  return activeSlots.map((slot) =>
    buildSalvagerTemplate(slot, resolved[slot.code], pickArmor(slot.code, resolved[slot.code])),
  );
}

function pickRandomIndex(length: number, rng: () => number): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

/**
 * Génère une composition aléatoire pour les 5 Ferrailleurs en respectant les rôles débloqués
 * et les outils minimaux requis par le contrat (ex. Chalumeau Purgeur sur Purge).
 */
export function generateRandomSquadLoadout(
  mission: Pick<MissionDef, 'winType' | 'myceliumMother' | 'squad' | 'isTutorial'>,
  rng: () => number = Math.random,
  unlockedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): Record<string, LoadoutId> {
  const unlocked = toUnlockedSet(unlockedLoadouts);
  const codes = SQUAD_SLOTS.map((s) => s.code);
  // Mélange Fisher-Yates des emplacements disponibles
  for (let i = codes.length - 1; i > 0; i--) {
    const j = pickRandomIndex(i + 1, rng);
    [codes[i], codes[j]] = [codes[j], codes[i]];
  }

  const assigned: Record<string, LoadoutId> = {};
  const counts = new Map<LoadoutId, number>();

  const { requirements } = getMissionSquadConstraints(mission);
  const minimumQueue: LoadoutId[] = [];
  for (const req of requirements) {
    if (!req.mandatory && unlocked && !unlocked.has(req.loadoutId)) continue;
    for (let i = 0; i < req.minCount; i++) {
      minimumQueue.push(req.loadoutId);
    }
  }

  let cursor = 0;
  for (const reqId of minimumQueue) {
    if (cursor >= codes.length) break;
    const code = codes[cursor++];
    assigned[code] = reqId;
    counts.set(reqId, (counts.get(reqId) ?? 0) + 1);
  }

  const unlockedOrder = unlocked
    ? LOADOUT_ORDER.filter((id) => unlocked.has(id))
    : LOADOUT_ORDER;
  const pool = unlockedOrder.length > 0 ? unlockedOrder : (['HEAVY_RIVETER'] as const);

  while (cursor < codes.length) {
    const code = codes[cursor++];
    const candidates = pool.filter((id) => {
      const cap = UNIQUE_SPECIALIST_CAPS[id];
      return cap === undefined || (counts.get(id) ?? 0) < cap;
    });
    const safeCandidates = candidates.length > 0 ? candidates : (['HEAVY_RIVETER'] as const);
    const chosen = safeCandidates[pickRandomIndex(safeCandidates.length, rng)];
    assigned[code] = chosen;
    counts.set(chosen, (counts.get(chosen) ?? 0) + 1);
  }

  return enforceMissionSquadRequirements(assigned, mission, unlockedLoadouts);
}

/** Parse et nettoie une configuration de dotation stockée (retourne `null` si vide/invalide). */
export function parseSquadLoadoutConfig(raw: unknown): SquadLoadoutMap | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const cleaned: SquadLoadoutMap = {};
  let hasAny = false;
  for (const slot of SQUAD_SLOTS) {
    const val = src[slot.code];
    if (isLoadoutId(val)) {
      cleaned[slot.code] = val;
      hasAny = true;
    }
  }
  return hasAny ? cleaned : null;
}
