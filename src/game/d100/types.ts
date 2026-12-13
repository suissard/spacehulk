/** Types de dégâts du système tactique d100. */
export const DAMAGE_TYPES = [
  'KINETIC',
  'FIRE',
  'ELECTRIC',
  'PLASMA',
  'ANTIMATTER',
] as const;

export type DamageType = (typeof DAMAGE_TYPES)[number];

/** Effets de statut déclenchables par les munitions ou armes de mêlée. */
export const STATUS_EFFECT_TYPES = [
  'BLEED',
  'BURN',
  'SEVERE_BURN',
  'STUN',
  'SERVO_LOCK',
  'KNOCKBACK',
  'ANNIHILATION',
] as const;

export type StatusEffectType = (typeof STATUS_EFFECT_TYPES)[number];

export interface StatusEffectSpec {
  readonly type: StatusEffectType;
  /** Probabilité de base d'application (% dans [0, 100]). */
  readonly applyChance: number;
}

/** Mode de cumul d'un statut lors d'une ré-application. */
export type StatusStackingMode = 'STACK' | 'REFRESH' | 'INSTANT';

/** Instance active d'un effet de statut sur une unité d100. */
export interface ActiveStatusEffect {
  readonly type: StatusEffectType;
  readonly remainingTurns: number;
  readonly stacks: number;
}

/** Définition mécanique et visuelle d'un type de statut d100. */
export interface StatusDefinition {
  readonly type: StatusEffectType;
  readonly label: string;
  readonly shortSymbol: string;
  readonly color: string;
  readonly stacking: StatusStackingMode;
  readonly maxStacks: number;
  readonly defaultDuration: number;
  readonly damagePerTurn: number;
  readonly integrityWearPerTurn: number;
  readonly apPenalty: number;
  readonly damageResistanceType: DamageType | null;
  readonly blocksServo: boolean;
  readonly blocksHealing: boolean;
}

/** Détail d'un statut ayant produit un effet lors d'un tick. */
export interface StatusTickDetail {
  readonly type: StatusEffectType;
  readonly label: string;
  readonly hpDamage: number;
  readonly integrityWear: number;
  readonly apPenalty: number;
  readonly expired: boolean;
}

/** Résultat pur et déterministe d'un tick de début de tour sur les statuts d'une unité. */
export interface StatusTickOutcome {
  readonly nextStatuses: readonly ActiveStatusEffect[];
  readonly hpDamage: number;
  readonly integrityWear: number;
  readonly apPenalty: number;
  readonly servoLocked: boolean;
  readonly expired: readonly StatusEffectType[];
  readonly details: readonly StatusTickDetail[];
}

/** Badge compact prêt pour l'affichage HUD / Canvas (sans allocation superflue). */
export interface StatusBadgeInfo {
  readonly key: string;
  readonly label: string;
  readonly shortSymbol: string;
  readonly color: string;
  readonly remainingTurns: number | null;
  readonly stacks: number;
}

/** Catégories de munitions compatibles avec les lanceurs d100. */
export const AMMO_CATEGORIES = [
  'BALLISTIC_RIFLE',
  'ENERGY_CELL',
  'HEAVY_CANNON',
  'THERMAL_FUEL',
] as const;

export type AmmoCategory = (typeof AMMO_CATEGORIES)[number];

/** Résistances par type de dégât (en %, positif = résistance, négatif = vulnérabilité). */
export type DamageResistanceMap = Readonly<Partial<Record<DamageType, number>>>;

/** Résistances aux effets de statut (en %, positif = résistance). */
export type StatusResistanceMap = Readonly<Partial<Record<StatusEffectType, number>>>;

/** Nature physique d'une impulsion de projection. */
export type KnockbackKind = 'kinetic' | 'sonic';

/** Spécification explicite de projection portée par une arme ou munition. */
export interface KnockbackSpec {
  readonly force: number;
  readonly kind: KnockbackKind;
}

/** Attributs biologiques et compétences intrinsèques d'un combattant (§3.1). */
export interface CharacterBody {
  readonly id: string;
  readonly name: string;
  /** Camp du profil corporel (utilisé par le résolveur pour les bonus de doctrine). */
  readonly faction?: 'SALVAGER' | 'SPORED';
  readonly maxHP: number;
  readonly currentHP: number;
  readonly rangedSkill: number;
  readonly meleeSkill: number;
  readonly baseDodge: number;
  readonly baseStrength: number;
  readonly baseAP: number;
  readonly initiative: number;
  readonly statusResistances: StatusResistanceMap;
  /** Masse corporelle relative (1.0 = hôte standard ; module la projection et l'impact). */
  readonly mass?: number;
}

/** Armure assistée / carapace : blindage, batterie et servomoteurs (§3.2). */
export interface PoweredArmor {
  readonly id: string;
  readonly name: string;
  readonly maxIntegrity: number;
  readonly currentIntegrity: number;
  readonly fixedReduction: number;
  readonly absorptionPercent: number;
  readonly typeResistances: DamageResistanceMap;
  readonly maxEnergy: number;
  readonly currentEnergy: number;
  readonly energyDrainPerTurn: number;
  readonly servoStrengthBonus: number;
  readonly servoDodgeBonus: number;
  readonly unpoweredPenalty: number;
  /** Bonus de précision à distance par stabilisation du recul (points %). */
  readonly stabilizerAccuracyBonus?: number;
  /** Servomoteurs coupés par une attaque Électrique/IEM. */
  readonly empDisabled?: boolean;
}

/** Châssis d'arme à distance (§3.3). */
export interface RangedLauncher {
  readonly id: string;
  readonly name: string;
  readonly compatibleAmmoCategory: AmmoCategory;
  readonly accuracyMod: number;
  readonly optimalRange: number;
  readonly maxRange: number;
  readonly rangeFalloffPerTile: number;
  readonly burstCount: number;
  readonly apCost: number;
  readonly magazineSize: number;
  readonly currentAmmoCount: number;
  readonly reloadApCost: number;
  readonly damageMultiplier: number;
  readonly critBonus: number;
  /** Force de projection explicite propre au châssis (optionnelle). */
  readonly knockback?: KnockbackSpec;
}

/** Munition / projectile chargeable dans un lanceur compatible (§3.4). */
export interface Ammunition {
  readonly id: string;
  readonly name: string;
  readonly ammoCategory: AmmoCategory;
  readonly damageType: DamageType;
  readonly minDamage: number;
  readonly maxDamage: number;
  readonly armorPenetration: number;
  readonly armorWearMultiplier: number;
  readonly energyDrainMultiplier: number;
  readonly accuracyMod: number;
  readonly rangeMod: number;
  readonly critChance: number;
  readonly statusEffect: StatusEffectSpec | null;
  /** Force de projection explicite propre au projectile (optionnelle). */
  readonly knockback?: KnockbackSpec;
}

/** Arme de corps à corps exploitant la synergie Corps + Servomoteurs (§3.5). */
export interface MeleeWeapon {
  readonly id: string;
  readonly name: string;
  readonly handlingMod: number;
  readonly damageType: DamageType;
  readonly minDamage: number;
  readonly maxDamage: number;
  readonly strengthScaling: number;
  readonly armorPenetration: number;
  readonly armorWearMultiplier: number;
  readonly energyDrainMultiplier?: number;
  readonly parryBonus: number;
  readonly apCost: number;
  readonly energyCostPerSwing?: number;
  /** Seuil de critique de base (%, défaut 5 %). */
  readonly critChance?: number;
  readonly statusEffect?: StatusEffectSpec | null;
  /** Force de projection explicite en mêlée (optionnelle). */
  readonly knockback?: KnockbackSpec;
}

/** État instancié d'un combattant passé en entrée du résolveur. */
export interface CombatantSnapshot {
  readonly body: CharacterBody;
  readonly armor: PoweredArmor;
}

/** Options de règles explicites pour le résolveur d100. */
export interface CombatRuleOptions {
  /**
   * Garantit au moins 1 dégât PV si le coup touche et D_brut > 0
   * (hors immunité totale R_type >= 100). Désactivé par défaut.
   */
  readonly minResidualDamage?: boolean;
}

export interface RangedAttackInput {
  readonly kind: 'RANGED';
  readonly attacker: CombatantSnapshot;
  readonly defender: CombatantSnapshot;
  readonly launcher: RangedLauncher;
  readonly ammo: Ammunition;
  readonly distance: number;
  readonly coverPenalty?: number;
  /** Multiplicateur du seuil de touche (ex. 0.5 pour un tir en mouvement). Défaut : 1. */
  readonly accuracyMultiplier?: number;
  readonly rules?: CombatRuleOptions;
}

export interface MeleeAttackInput {
  readonly kind: 'MELEE';
  readonly attacker: CombatantSnapshot;
  readonly defender: CombatantSnapshot;
  readonly weapon: MeleeWeapon;
  /** Arme de mêlée tenue par la cible (fournit `parryBonus`, sinon 0). */
  readonly defenderWeapon?: MeleeWeapon | null;
  readonly rules?: CombatRuleOptions;
}

export type AttackInput = RangedAttackInput | MeleeAttackInput;

/** Statistiques effectives calculées à l'Étape 1 (servomoteurs). */
export interface EffectiveCombatantStats {
  readonly isPowered: boolean;
  readonly effectiveStrength: number;
  readonly effectiveDodge: number;
  readonly effectiveInitiative: number;
}

/** Résultat du jet d'application d'un effet de statut à l'Étape 5. */
export interface StatusAttemptResult {
  readonly type: StatusEffectType;
  readonly applyChance: number;
  readonly targetResistance: number;
  readonly effectiveThreshold: number;
  readonly roll: number | null;
  readonly applied: boolean;
}

/** Résultat détaillé d'un projectile ou coup individuel (Étapes 2 à 5). */
export interface ProjectileResult {
  readonly index: number;
  readonly roll: number;
  readonly hitThreshold: number;
  readonly critThreshold: number;
  readonly hit: boolean;
  readonly isCriticalHit: boolean;
  readonly isCriticalFailure: boolean;
  readonly damageType: DamageType;
  readonly integrityFactor: number;
  readonly effectivePenetration: number;
  readonly effectiveFixedReduction: number;
  readonly effectiveAbsorptionPercent: number;
  readonly typeResistancePercent: number;
  readonly rawDamage: number;
  readonly damageAfterFixedReduction: number;
  readonly hpDamage: number;
  readonly armorWear: number;
  readonly energyDrain: number;
  readonly statusAttempt: StatusAttemptResult | null;
  readonly defenderHPAfter: number;
  readonly defenderIntegrityAfter: number;
  readonly defenderEnergyAfter: number;
}

/** Prévisualisation pure issue des Étapes 1 et 2 (sans consommation de hasard). */
export interface HitPreview {
  readonly kind: AttackInput['kind'];
  readonly attackerStats: EffectiveCombatantStats;
  readonly defenderStats: EffectiveCombatantStats;
  readonly rawHitThreshold: number;
  readonly hitThreshold: number;
  readonly critThreshold: number;
  readonly burstCount: number;
  readonly rangePenalty: number;
  readonly coverPenalty: number;
  readonly parryBonus: number;
  readonly outOfRange: boolean;
  readonly minRawDamage: number;
  readonly maxRawDamage: number;
  readonly minHpDamage: number;
  readonly maxHpDamage: number;
  readonly damageType: DamageType;
}

/** Résultat complet et traçable d'une attaque résolue par `resolveAttack`. */
export interface CombatResult {
  readonly preview: HitPreview;
  readonly projectiles: readonly ProjectileResult[];
  readonly hits: number;
  readonly criticalHits: number;
  readonly criticalFailures: number;
  readonly totalRawDamage: number;
  readonly totalHpDamage: number;
  readonly totalArmorWear: number;
  readonly totalEnergyDrain: number;
  readonly appliedStatuses: readonly StatusEffectType[];
  readonly attackerEnergySpent: number;
  readonly finalAttackerEnergy: number;
  readonly finalDefenderHP: number;
  readonly finalDefenderIntegrity: number;
  readonly finalDefenderEnergy: number;
}
