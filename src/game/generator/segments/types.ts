import type { Direction, TileType } from '../../types';

/**
 * Tronçons de carte : blocs carrés de `SEGMENT_SIZE` × `SEGMENT_SIZE` cases assemblés sur une
 * grille de macro-cellules. Deux tronçons voisins se raccordent par une **prise** : la même
 * rangée (ou colonne) de cases praticables de part et d'autre de leur frontière commune.
 *
 * Largeurs de prise : 1 case (offset 3, au centre) ou 2 cases (offsets 2-3 ou 3-4). Les
 * raccords entre tronçons deviennent des sas (simples ou de 2 cases).
 */
export const SEGMENT_SIZE = 7;

/** Offset de la prise étroite (centre du bloc, invariant par rotation et miroir). */
export const NARROW_LANE = 3;

/** Côtés d'un tronçon, dans l'ordre des directions du moteur (0 = Nord … 3 = Ouest). */
export type Side = Direction;

/** Prise d'un côté : offsets des cases ouvertes le long du bord (1 ou 2 cases contiguës). */
export type SocketLanes = readonly number[];

/** Prises d'un tronçon par côté (absent = côté fermé). */
export type SegmentSockets = Partial<Record<Side, SocketLanes>>;

/** Familles de tronçons (vocabulaire de l'éditeur et des statistiques). */
export type SegmentKind =
  | 'baie'
  | 'couloir'
  | 'coude'
  | 'te'
  | 'carrefour'
  | 'impasse'
  | 'breche'
  | 'deploiement'
  | 'objectif';

export const SEGMENT_KIND_LABELS: Readonly<Record<SegmentKind, string>> = {
  baie: 'Baie / salle',
  couloir: 'Couloir droit',
  coude: 'Coude',
  te: 'Embranchement en T',
  carrefour: 'Carrefour',
  impasse: 'Impasse (réserve)',
  breche: 'Alcôve de brèche',
  deploiement: 'Baie de déploiement',
  objectif: 'Salle d’objectif',
};

/**
 * Tronçon décrit en ASCII (bibliothèque intégrée ou éditeur). `SEGMENT_SIZE` lignes de
 * `SEGMENT_SIZE` caractères :
 * - `#` cloison, `.` coursive, `R` Baie des Réacteurs (salle à purger), `B` brèche Sporulée,
 *   `D` déploiement, `X` coursive portant la Boîte Noire.
 * Les prises sont déduites des cases praticables sur les bords.
 */
export interface SegmentDef {
  id: string;
  name: string;
  kind: SegmentKind;
  rows: readonly string[];
}

/**
 * Gabarit de salle : motif intérieur (au plus 5 × 5, centré dans le bloc). Les accès vers
 * les prises demandées sont creusés automatiquement depuis le bord jusqu'à la salle.
 */
export interface RoomTemplate {
  id: string;
  name: string;
  /** Motif ASCII (`.` coursive, `#` pilier/cloison, `R` réacteur). */
  pattern: readonly string[];
  /** Utilisable comme impasse (salle au bout d'un seul accès). */
  deadEnd?: boolean;
}

/** Tronçon instancié : grille de tuiles et métadonnées, en coordonnées locales. */
export interface PlacedSegment {
  kind: SegmentKind;
  /** Identifiant du gabarit ou du tronçon d'origine (statistiques, éditeur). */
  sourceId: string;
  tiles: TileType[][];
  sockets: SegmentSockets;
  /** Position de la Boîte Noire (salle d'objectif), en coordonnées locales. */
  blackBox?: { x: number; y: number };
  /** Centre de la Baie des Réacteurs (salle d'objectif à purger). */
  purgeCenter?: { x: number; y: number };
  /** Positions et orientations de déploiement (tronçon de déploiement). */
  spawns?: { x: number; y: number; dir: Direction }[];
  /** Arêtes de sas internes au tronçon (sortie du déploiement), coordonnées locales. */
  doors?: [number, number, number, number][];
  wideDoors?: [number, number, number, number][];
}
