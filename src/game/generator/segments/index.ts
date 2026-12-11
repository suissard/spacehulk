/**
 * Cartes par tronçons : bibliothèque, creusement et assemblage procédural par graine.
 * Voir `assemble.ts` pour l'algorithme et `docs/outils-admin.md` pour le format ASCII.
 */
export * from './types';
export {
  ORIENTATIONS,
  classifyJunction,
  deriveSockets,
  fitSegmentDef,
  orientSegment,
  parseSegmentRows,
  tilesToRows,
  validateSegmentDef,
} from './carve';
export {
  BLACK_BOX_ROOM_TEMPLATES,
  BOSS_ROOM_TEMPLATES,
  HOLD_ZONE_TEMPLATES,
  PURGE_ROOM_TEMPLATES,
  ROOM_TEMPLATES,
  SEGMENT_LIBRARY,
} from './library';
export {
  SEGMENT_GRID_BOUNDS,
  SEGMENT_MAP_BOUNDS,
  defaultSegmentGrid,
  generateSegmentMap,
  generateSegmentMission,
  type SegmentLayoutCell,
  type SegmentMapOptions,
  type SegmentMapResult,
} from './assemble';
