export { BODY_CATALOG, BODY_LIST, getBodyDef } from './bodies';
export {
  checkEquipmentCompatibility,
  composeUnitSpec,
  listCompatibleEquipmentForBody,
  resolveLoadoutToUnitSpec,
  resolveUnitPreset,
} from './compose';
export { EQUIPMENT_CATALOG, EQUIPMENT_LIST, getEquipmentDef } from './equipment';
export type {
  BodyBaseStats,
  BodyDef,
  BodyFallbackVisual,
  CatalogContentBounds,
  EquipmentCompatibilityResult,
  EquipmentDef,
  EquipmentFallbackShape,
  EquipmentPrerequisite,
  EquipmentSlot,
  EquipmentStats,
  FactionId,
  HandSlot,
  ResolvedUnitComposition,
  SpriteAnchor,
  UnitEquipmentSlots,
  UnitPresetDef,
  UnitSpec,
} from './types';
export {
  getUnitPreset,
  LOADOUT_TO_UNIT_ID,
  UNIT_PRESET_LIST,
  UNIT_PRESETS,
} from './units';
