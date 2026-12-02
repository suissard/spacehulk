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

export interface BodyBaseStats {
  ap: number;
  armorSave?: number;
  meleeDice: number;
  meleeBonus: number;
  wounds: number;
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
