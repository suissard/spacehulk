import {
  DEFAULT_SQUAD_LOADOUT,
  LOADOUTS,
  SQUAD_SLOTS,
  buildMarineTemplate,
  getSquadTemplates,
} from './missions';
import { RULES } from './rules';
import type { LoadoutId, MarineTemplate, MissionDef } from './types';

export const SQUAD_LOADOUT_STORAGE_KEY = 'spacehulk_squad_loadout_v1';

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
  'SERGEANT_SWORD',
  'HEAVY_FLAMER',
  'ASSAULT_CANNON',
  'STORM_BOLTER',
  'CHAINFIST',
  'LIGHTNING_CLAWS',
  'THUNDER_HAMMER',
  'LIBRARIAN',
];

export const LOADOUT_CATALOG: Record<LoadoutId, LoadoutMetadata> = {
  SERGEANT_SWORD: {
    id: 'SERGEANT_SWORD',
    roleLabel: 'Sergent',
    weaponLabel: LOADOUTS.SERGEANT_SWORD.weapon,
    shortLabel: 'Sergent',
    icon: '⚔️',
    accentClass: 'border-amber-400/70 text-amber-200',
    mechanicSummary: 'Commandement (relance des PC) · Tir Fulgurant · Parade en mêlée (+1)',
    mechanics: [
      `Commandement : tant qu'un Sergent vit, permet de retirer le dé de Points de Commandement 1×/tour.`,
      `Tir : Fulgurant (${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+, Tir Soutenu ${RULES.dice.sustainedHit}+, Alerte ${RULES.marineCosts.overwatch} PA).`,
      `Épée Énergétique : +1 au score de mêlée de face et Parade (force l'adversaire à relancer son meilleur dé).`,
    ],
    advantages: [
      'Stabilise l’économie de Points de Commandement à chaque tour.',
      'Polyvalent en couloir et nettement plus sûr au contact que le Gantelet standard.',
    ],
  },
  HEAVY_FLAMER: {
    id: 'HEAVY_FLAMER',
    roleLabel: 'Spécialiste Flamme',
    weaponLabel: LOADOUTS.HEAVY_FLAMER.weapon,
    shortLabel: 'Flamme',
    icon: '🔥',
    accentClass: 'border-orange-500/70 text-orange-200',
    mechanicSummary: `Purge de zone (${RULES.flamerAmmo} charges, tue sur ${RULES.dice.flamerKill}+) · Pas d'Alerte`,
    mechanics: [
      `Tir de zone (${RULES.marineCosts.flamer} PA, portée ${RULES.flamerRange}) : embrase toute une salle ou un tronçon de couloir en ligne de vue.`,
      `Combustion : chaque Genestealer ou Blip dans la zone est détruit sur ${RULES.dice.flamerKill}+ ; ${RULES.flamerAmmo} munitions au total.`,
      `Limitation : ne peut pas se mettre en État d'Alerte ; Gantelet standard en mêlée (1D6).`,
    ],
    advantages: [
      'Obligatoire pour les missions d’Incendie / Purge de Salle de Contrôle.',
      'Nettoie instantanément plusieurs cibles groupées et bloque les Blips hors de vue.',
    ],
  },
  ASSAULT_CANNON: {
    id: 'ASSAULT_CANNON',
    roleLabel: 'Arme Lourde',
    weaponLabel: LOADOUTS.ASSAULT_CANNON.weapon,
    shortLabel: 'Canon',
    icon: '💥',
    accentClass: 'border-sky-400/70 text-sky-200',
    mechanicSummary: `${RULES.dice.cannonDice}D6 sur ${RULES.dice.cannonHit}+ · Alerte fiable · ${RULES.cannonAmmo} tirs + 1 recharge`,
    mechanics: [
      `Rafale lourde : ${RULES.dice.cannonDice}D6 sur ${RULES.dice.cannonHit}+ (${RULES.dice.cannonSustainedHit}+ en Tir Soutenu) pour ${RULES.marineCosts.shoot} PA.`,
      `Alerte sûre : ne s'enraye jamais sur un double. Dotation : ${RULES.cannonAmmo} munitions + 1 rechargement de ${RULES.cannonReloadAmmo} tirs (${RULES.marineCosts.reload} PA).`,
      `Risque mécanique : après rechargement, un triple déclenche une explosion sur la section (tue/détruit sur ${RULES.dice.cannonExplosion}+).`,
    ],
    advantages: [
      'Meilleure puissance de feu directe pour percer des couloirs saturés.',
      'Capable d’abattre un Genestealer Alpha en une seule salve (2 touches requises).',
    ],
  },
  STORM_BOLTER: {
    id: 'STORM_BOLTER',
    roleLabel: 'Tactique',
    weaponLabel: LOADOUTS.STORM_BOLTER.weapon,
    shortLabel: 'Fulgurant',
    icon: '🎯',
    accentClass: 'border-slate-400/70 text-slate-200',
    mechanicSummary: `${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+ · Munitions continues · Gantelet 1D6`,
    mechanics: [
      `Tir standard (${RULES.marineCosts.shoot} PA) : ${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+ (${RULES.dice.sustainedHit}+ en Tir Soutenu sur la même cible).`,
      `Alerte (${RULES.marineCosts.overwatch} PA) : couvre les axes d'approche ; s'enraye sur un double (désenrayage ${RULES.marineCosts.unjam} PA).`,
      `Corps-à-corps : Gantelet Énergétique standard (1D6, sans malus de munition).`,
    ],
    advantages: [
      'Aucune gestion de munitions ni risque d’explosion.',
      'Fiable pour verrouiller les intersections longues en État d’Alerte.',
    ],
  },
  CHAINFIST: {
    id: 'CHAINFIST',
    roleLabel: 'Brèche',
    weaponLabel: LOADOUTS.CHAINFIST.weapon,
    shortLabel: 'Tronçonneur',
    icon: '⛓️',
    accentClass: 'border-cyan-400/70 text-cyan-200',
    mechanicSummary: 'Destruction auto des portes · Tir Fulgurant · Alerte autorisée',
    mechanics: [
      `Brèche mécanique : détruit définitivement toute porte fermée devant lui en 1 attaque (${RULES.marineCosts.door} PA, réussite automatique au lieu de ${RULES.dice.doorAttack}+).`,
      `Armement de tir identique au Fulgurant (${RULES.dice.bolterDice}D6 sur ${RULES.dice.bolterHit}+, État d'Alerte autorisé).`,
      `Corps-à-corps : frappe à 1D6 contre les Genestealers.`,
    ],
    advantages: [
      'Ouvre des raccourcis et des lignes de tir définitives sans aléa sur le dé.',
      'Conserve toute l’utilité défensive d’un Terminator Fulgurant.',
    ],
  },
  LIGHTNING_CLAWS: {
    id: 'LIGHTNING_CLAWS',
    roleLabel: 'Assaut',
    weaponLabel: LOADOUTS.LIGHTNING_CLAWS.weapon,
    shortLabel: 'Griffes',
    icon: '⚡',
    accentClass: 'border-emerald-400/70 text-emerald-200',
    mechanicSummary: 'Mêlée 2D6 (+1 de face) · Aucune arme de tir ni Alerte',
    mechanics: [
      `Duelliste frontal : lance 2D6 au corps-à-corps de face (meilleur dé retenu) avec un bonus de +1 au score.`,
      `Spécialisation pure : ne possède aucune arme à distance et ne peut donc pas entrer en État d'Alerte.`,
      `Déplacement et position de Garde disponibles normalement.`,
    ],
    advantages: [
      'Taux d’élimination maximal en combat rapproché et excellent contre l’Alpha.',
      'Parfait pour mener l’assaut dans les salles exiguës ou verrouiller un goulet.',
    ],
  },
  THUNDER_HAMMER: {
    id: 'THUNDER_HAMMER',
    roleLabel: 'Bouclier',
    weaponLabel: LOADOUTS.THUNDER_HAMMER.weapon,
    shortLabel: 'Marteau',
    icon: '🛡️',
    accentClass: 'border-indigo-400/70 text-indigo-200',
    mechanicSummary: '+1 mêlée de face · Bouclier (-1 dé ennemi en défense) · Sans tir',
    mechanics: [
      `Marteau Tonnerre : +1 au résultat de mêlée lorsqu'il combat de face.`,
      `Bouclier Tempête : en défense de face contre un assaut Xenos, le Genestealer lance ${RULES.dice.stealerMeleeDice - 1}D6 au lieu de ${RULES.dice.stealerMeleeDice}D6.`,
      `Spécialisation pure : aucune arme de tir ni État d'Alerte.`,
    ],
    advantages: [
      'Résistance défensive exceptionnelle pour tenir seul un point d’étranglement.',
      'Complète idéalement un tir d’Alerte en bloquant les percées ennemies.',
    ],
  },
  LIBRARIAN: {
    id: 'LIBRARIAN',
    roleLabel: 'Archiviste',
    weaponLabel: LOADOUTS.LIBRARIAN.weapon,
    shortLabel: 'Archiviste',
    icon: '🔮',
    accentClass: 'border-purple-400/70 text-purple-200',
    mechanicSummary: `${RULES.librarianPsi} Psi (Prescience, Barrière, Tempête) · Hache de Force (+1)`,
    mechanics: [
      `Pouvoirs Psi (1/tour, 0 PA, ${RULES.librarianPsi} Psi) : Prescience (${RULES.psi.prescience} Psi : +1 PC), Barrière (${RULES.psi.barrier} Psi, portée ${RULES.psi.barrierRange}), Tempête (${RULES.psi.storm} Psi, portée ${RULES.psi.stormRange} : 2+ cible / 4+ section).`,
      `Hache de Force : +1 de face et convertit automatiquement une défaite frontale en victoire en dépensant jusqu'à ${RULES.forceAxeAutoMax} Psi.`,
      `Dispose également d'un Fulgurant standard et de l'État d'Alerte.`,
    ],
    advantages: [
      'Contrôle tactique sans équivalent : frappe derrière les portes/murs via Tempête et crée des barrières infranchissables.',
      'Sécurise ses duels au contact et régénère des Points de Commandement.',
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
  SERGEANT_SWORD: 1,
  HEAVY_FLAMER: 1,
  ASSAULT_CANNON: 1,
  LIBRARIAN: 1,
};

export function isLoadoutId(value: unknown): value is LoadoutId {
  return typeof value === 'string' && value in LOADOUTS;
}

/** Retourne les rôles/armes minimaux imposés ou recommandés par une mission donnée. */
export function getMissionSquadConstraints(
  mission: Pick<MissionDef, 'winType' | 'broodlord' | 'squad'>,
): MissionSquadConstraints {
  const requirements: SquadRequirement[] = [
    {
      loadoutId: 'SERGEANT_SWORD',
      minCount: 1,
      mandatory: false,
      reason: 'Chef d’escouade (permet le retirage du dé de Points de Commandement).',
    },
  ];
  const notes: string[] = [];

  if (mission.winType === 'PURGE_ROOM') {
    requirements.unshift({
      loadoutId: 'HEAVY_FLAMER',
      minCount: 1,
      mandatory: true,
      reason: 'Obligatoire : sans Lance-Flammes Lourd, la Salle de Contrôle ne peut pas être purgée.',
    });
    notes.push('Au moins 1 Lance-Flammes Lourd est requis pour purifier la Salle de Contrôle.');
  }

  if (mission.broodlord) {
    notes.push(
      'Genestealer Alpha détecté : privilégiez Canon d’Assaut, Griffes Éclair, Marteau Tonnerre ou Archiviste.',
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
    map[slot.code] = unlocked && !unlocked.has(desired) ? 'STORM_BOLTER' : desired;
  }
  return map;
}

/** Vérifie qu'une composition d'escouade satisfait les exigences minimales et les rôles débloqués. */
export function validateSquadLoadout(
  loadoutByCode: Partial<Record<string, LoadoutId>>,
  mission: Pick<MissionDef, 'winType' | 'broodlord' | 'squad' | 'isTutorial'>,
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
            `${LOADOUT_CATALOG[id].roleLabel} (${LOADOUT_CATALOG[id].weaponLabel}) n'est pas encore débloqué.`,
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
 * Garantit que les rôles/armes obligatoires d'une mission (ex. Lance-Flammes Lourd
 * sur `PURGE_ROOM`) sont présents au moment du déploiement (prêtés si non encore débloqués).
 */
export function enforceMissionSquadRequirements(
  loadoutByCode: SquadLoadoutMap | null | undefined,
  mission: Pick<MissionDef, 'winType' | 'broodlord' | 'squad' | 'isTutorial'>,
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

    // Préfère l'emplacement canonique de cette arme (Z pour Lance-Flammes), sinon le premier créneau disponible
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
 * Retourne les modèles de Terminators d'une mission en appliquant d'éventuels choix
 * personnalisés, le filtre des rôles débloqués, et la taille d'escouade de la mission.
 */
export function resolveSquadTemplates(
  mission?: Pick<MissionDef, 'winType' | 'broodlord' | 'squad' | 'isTutorial' | 'marines'>,
  customLoadouts?: SquadLoadoutMap | null,
  unlockedLoadouts?: ReadonlySet<LoadoutId> | readonly LoadoutId[],
): MarineTemplate[] {
  const slotLimit =
    mission?.marines && mission.marines.length > 0 && mission.marines.length < SQUAD_SLOTS.length
      ? mission.marines.length
      : SQUAD_SLOTS.length;
  const activeSlots = SQUAD_SLOTS.slice(0, slotLimit);

  if (mission?.isTutorial) {
    const tutoMap = getEffectiveLoadoutMap(mission, null);
    return activeSlots.map((slot) => buildMarineTemplate(slot, tutoMap[slot.code]));
  }

  if (!customLoadouts && !unlockedLoadouts) {
    return getSquadTemplates(mission).slice(0, slotLimit);
  }
  const resolved = mission
    ? enforceMissionSquadRequirements(customLoadouts, mission, unlockedLoadouts)
    : getEffectiveLoadoutMap(mission, customLoadouts, unlockedLoadouts);
  return activeSlots.map((slot) => buildMarineTemplate(slot, resolved[slot.code]));
}

function pickRandomIndex(length: number, rng: () => number): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

/**
 * Génère une composition aléatoire pour les 5 Terminators en respectant les rôles débloqués
 * et les armes minimales requises par la mission (ex. Lance-Flammes Lourd sur Purge).
 */
export function generateRandomSquadLoadout(
  mission: Pick<MissionDef, 'winType' | 'broodlord' | 'squad' | 'isTutorial'>,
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
  const pool = unlockedOrder.length > 0 ? unlockedOrder : (['STORM_BOLTER'] as const);

  while (cursor < codes.length) {
    const code = codes[cursor++];
    const candidates = pool.filter((id) => {
      const cap = UNIQUE_SPECIALIST_CAPS[id];
      return cap === undefined || (counts.get(id) ?? 0) < cap;
    });
    const safeCandidates = candidates.length > 0 ? candidates : (['STORM_BOLTER'] as const);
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

export function loadSquadLoadoutConfig(): SquadLoadoutMap | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SQUAD_LOADOUT_STORAGE_KEY);
    if (!raw) return null;
    return parseSquadLoadoutConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveSquadLoadoutConfig(config: SquadLoadoutMap | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!config) {
      window.localStorage.removeItem(SQUAD_LOADOUT_STORAGE_KEY);
      return;
    }
    const parsed = parseSquadLoadoutConfig(config);
    if (!parsed) {
      window.localStorage.removeItem(SQUAD_LOADOUT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(SQUAD_LOADOUT_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota or private mode failures
  }
}
