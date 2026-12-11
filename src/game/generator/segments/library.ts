/**
 * Bibliothèque intégrée de tronçons types.
 *
 * - Couloirs (droit, coude, T, carrefour, en 1 ou 2 cases de large) : creusés à la volée par
 *   `buildCorridor` selon les prises demandées.
 * - Salles / baies et salles d'objectif : motifs ASCII ci-dessous, accès creusés vers les prises.
 * - Alcôves de brèche (droite ou coudée) et baie de déploiement : `buildBreach` / `buildDeploy`.
 * - Tronçons ASCII fixes (`SEGMENT_LIBRARY`) : variantes dessinées à la main, orientées
 *   automatiquement (8 orientations) quand leurs prises correspondent à la cellule.
 *
 * Les tronçons créés dans l'éditeur ont le même format que `SEGMENT_LIBRARY`.
 */
import type { RoomTemplate, SegmentDef } from './types';

/** Salles traversantes (motif centré, au plus 5 × 5, bords ouverts aux offsets 2-4). */
export const ROOM_TEMPLATES: readonly RoomTemplate[] = [
  {
    id: 'baie-carree',
    name: 'Baie carrée',
    pattern: ['.....', '.....', '.....', '.....', '.....'],
  },
  {
    id: 'baie-piliers',
    name: 'Baie à piliers',
    pattern: ['.....', '.#.#.', '.....', '.#.#.', '.....'],
  },
  {
    id: 'soute-croix',
    name: 'Soute en croix',
    pattern: ['#...#', '.....', '.....', '.....', '#...#'],
  },
  {
    id: 'coursive-annulaire',
    name: 'Coursive annulaire',
    pattern: ['.....', '.....', '..#..', '.....', '.....'],
  },
  { id: 'cale', name: 'Petite cale', pattern: ['...', '...', '...'], deadEnd: true },
  { id: 'reserve', name: 'Réserve en long', pattern: ['.....', '.....', '.....'], deadEnd: true },
  {
    id: 'atelier',
    name: 'Atelier en L',
    pattern: ['.....', '.....', '..#..', '..#..', '.....'],
    deadEnd: true,
  },
];

/** Salle d'objectif à purger (Baie des Réacteurs). */
export const PURGE_ROOM_TEMPLATES: readonly RoomTemplate[] = [
  { id: 'reacteurs', name: 'Baie des Réacteurs', pattern: ['RRR', 'RRR', 'RRR'] },
  {
    id: 'reacteurs-galerie',
    name: 'Réacteurs à galerie',
    pattern: ['.....', '.RRR.', '.RRR.', '.RRR.', '.....'],
  },
];

/** Salle d'objectif portant la Boîte Noire (`X`). */
export const BLACK_BOX_ROOM_TEMPLATES: readonly RoomTemplate[] = [
  { id: 'chambre-forte', name: 'Chambre forte', pattern: ['...', '.X.', '...'] },
  {
    id: 'salle-des-archives',
    name: 'Salle des archives',
    pattern: ['.....', '.#.#.', '..X..', '.#.#.', '.....'],
  },
];

/** Salle dédiée du Boss (`BOSS_ROOM`, au moins 4×4) pour les contrats `ASSASSINATION`. */
export const BOSS_ROOM_TEMPLATES: readonly RoomTemplate[] = [
  {
    id: 'nid-alpha',
    name: 'Nid de la Souche Alpha',
    pattern: ['.....', '.....', '.....', '.....', '.....'],
  },
  {
    id: 'chambre-gestation',
    name: 'Chambre de gestation',
    pattern: ['....', '....', '....', '....'],
  },
  {
    id: 'sanctuaire-fongique',
    name: 'Sanctuaire ossifié',
    pattern: ['#....', '.....', '.....', '.....', '.....'],
  },
];

/** Salle centrale à tenir (`HOLD_ZONE`, 3×3 à 4×4 cases praticables) pour les contrats `DEFEND`. */
export const HOLD_ZONE_TEMPLATES: readonly RoomTemplate[] = [
  {
    id: 'carrefour-defensif',
    name: 'Carrefour défensif',
    pattern: ['...', '...', '...'],
  },
  {
    id: 'bastion-central',
    name: 'Bastion central',
    pattern: ['....', '....', '....', '....'],
  },
];

/**
 * Tronçons dessinés à la main (prises déduites des bords, orientés automatiquement).
 * Toutes les prises sont centrées : 1 case à l'offset 3, ou 2 cases aux offsets 2-3 / 3-4.
 */
export const SEGMENT_LIBRARY: readonly SegmentDef[] = [
  {
    id: 'sas-de-decompression',
    name: 'Sas de décompression',
    kind: 'couloir',
    rows: ['#######', '#######', '##...##', '.......', '##...##', '#######', '#######'],
  },
  {
    id: 'chicane',
    name: 'Chicane',
    kind: 'couloir',
    rows: ['#######', '#######', '#...###', '..#....', '#######', '#######', '#######'],
  },
  {
    id: 'galerie-large',
    name: 'Galerie large à colonnes',
    kind: 'couloir',
    rows: ['#######', '#######', '.......', '..#.#..', '#######', '#######', '#######'],
  },
  {
    id: 'coude-large',
    name: 'Coude large',
    kind: 'coude',
    rows: ['#######', '#######', '#####..', '####...', '###..##', '###..##', '###..##'],
  },
  {
    id: 'carrefour-pilier',
    name: 'Carrefour à pilier',
    kind: 'carrefour',
    rows: ['###.###', '###.###', '##...##', '...#...', '##...##', '###.###', '###.###'],
  },
  {
    id: 'te-elargi',
    name: 'Embranchement élargi',
    kind: 'te',
    rows: ['#######', '#######', '#.....#', '.......', '#.....#', '###.###', '###.###'],
  },
  {
    id: 'puits-de-breche',
    name: 'Puits de brèche',
    kind: 'breche',
    rows: ['#######', '#######', '###B###', '....###', '#######', '#######', '#######'],
  },
];
