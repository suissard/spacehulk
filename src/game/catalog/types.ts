import type { LoadoutId, MeleeWeapon, RangedWeapon, SalvagerRole } from '../types';

export type FactionId = 'salvage' | 'fungal';

export type EquipmentSlot = 'left' | 'right' | 'backpack' | 'overlay';

export type HandSlot = 'left' | 'right';

/**
 * Coordonnées normalisées [0..1] d'un point d'ancrage sur le sprite natif orienté Sud.
 * Permet de positionner les outils sur les deux mains sans déformer le châssis.
 */
export interface SpriteAnchor {
  /** Position horizontale normalisée dans [0..1] (0 = bord gauche, 1 = bord droit). */
  x: number;
  /** Position verticale normalisée dans [0..1] (0 = haut/dos, 1 = bas/avant). */
  y: number;
  /** Décalage angulaire optionnel en degrés. */
  rotationDeg?: number;
  /** Facteur d'échelle optionnel autour du point d'ancrage. */
  scale?: number;
}

export interface CatalogContentBounds {
  viewBoxSize: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Immunités d'un corps fongique (feu : cases en flammes et Chalumeau ; CEM : Décharge ; éclats : explosions adjacentes). */
export type EnemyImmunity = 'FIRE' | 'CEM' | 'BLAST';

/**
 * Décompte du score de mêlée d'une unité fongique :
 * `BEST` meilleur dé ; `BEST_PLUS_WORST_FRONT` meilleur + pire dé quand elle fait face.
 */
export type MeleeScoring = 'BEST' | 'BEST_PLUS_WORST_FRONT';

export interface BodyBaseStats {
  ap: number;
  armorSave?: number;
  meleeDice: number;
  meleeBonus: number;
  /** Corps fongique : touches simultanées nécessaires pour l'abattre d'un tir. */
  wounds: number;
  /** Corps fongique : coût en PA d'un pas en arrière (défaut `RULES.sporedCosts.back`). */
  backCost?: number;
  /** Corps fongique : immunités. */
  immunities?: readonly EnemyImmunity[];
  /** Corps fongique : peut briser un sas fermé ou soudé au prix de son tour. */
  canBreakDoors?: boolean;
}

/** Article défini / indéfini pour les journaux de combat (« le Sporulé », « un Sporulé »). */
export interface BodyLabels {
  definite: string;
  indefinite: string;
}

export interface BodyFallbackVisual {
  primaryColor: string;
  accentColor: string;
  shape: 'armored' | 'scout' | 'fungal' | 'mother';
}

export interface BodyDef {
  id: string;
  name: string;
  shortName: string;
  faction: FactionId;
  playable: boolean;
  /** Taille relative du châssis dans la case [0.5..1.2]. */
  scale: number;
  baseStats: BodyBaseStats;
  allowedSlots: readonly EquipmentSlot[];
  compatibilityTags: readonly string[];
  /** Deux points d'ancrage de mains obligatoires + emplacements dorsaux/rôles optionnels. */
  anchors: {
    left: SpriteAnchor;
    right: SpriteAnchor;
    backpack?: SpriteAnchor;
    overlay?: SpriteAnchor;
  };
  contentBounds: CatalogContentBounds;
  svgAsset?: string | null;
  fallbackVisual: BodyFallbackVisual;
  /** Libellés de journal (corps fongiques). */
  labels?: BodyLabels;
  /** Description courte des particularités (Codex, infobulles). */
  description?: string;
}

export interface EquipmentStats {
  rangedWeapon?: RangedWeapon;
  meleeWeapon?: MeleeWeapon;
  meleeBonus?: number;
  range?: number;
  dice?: number;
  hitOn?: number;
  ammo?: number;
  cemMax?: number;
  grantsOverwatch?: boolean;
  /** Arme fongique : façon de compter les dés de mêlée. */
  meleeScoring?: MeleeScoring;
  /** Arme fongique : saisie — un Ferrailleur au contact frontal ne peut plus reculer. */
  grapple?: boolean;
  /** Arme fongique : voile de spores — prise pour cible seulement à cette portée ou moins. */
  sporeVeilRange?: number;
}

export interface EquipmentPrerequisite {
  loadoutId?: LoadoutId;
  minLevels?: number;
}

export type EquipmentFallbackShape = 'gun' | 'blade' | 'fist' | 'hammer' | 'shield' | 'claws' | 'pack' | 'crest';

export interface EquipmentDef {
  id: string;
  name: string;
  shortName: string;
  faction: FactionId;
  compatibleSlots: readonly EquipmentSlot[];
  requiredBodyTags: readonly string[];
  prerequisite?: EquipmentPrerequisite;
  /** Point d'ancrage de compatibilité dans le référentiel normalisé [0..1] du sprite outil. */
  anchorPoint: { x: number; y: number };
  svgAsset?: string | null;
  fallbackShape: EquipmentFallbackShape;
  fallbackColor: string;
  stats: EquipmentStats;
  /** Description courte de l'effet (Codex, infobulles). */
  description?: string;
}

export interface UnitEquipmentSlots {
  right?: string | null;
  left?: string | null;
  backpack?: string | null;
  overlay?: string | null;
}

export interface UnitSpec {
  bodyId: string;
  equipment: UnitEquipmentSlots;
  roleId: string;
}

export interface UnitPresetDef extends UnitSpec {
  id: string;
  name: string;
  faction: FactionId;
  loadoutId?: LoadoutId;
  salvagerRole?: SalvagerRole;
  isMyceliumMother?: boolean;
  /** Description courte de la composition (Codex). */
  description?: string;
}

export interface EquipmentCompatibilityResult {
  compatible: boolean;
  reason?: string;
}

export type ResolvedUnitComposition =
  | {
      ok: true;
      body: BodyDef;
      equipment: {
        right: EquipmentDef | null;
        left: EquipmentDef | null;
        backpack: EquipmentDef | null;
        overlay: EquipmentDef | null;
      };
      roleId: string;
      stats: BodyBaseStats & EquipmentStats;
    }
  | {
      ok: false;
      errors: string[];
    };
