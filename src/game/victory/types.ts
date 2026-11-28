import type { GameOverInfo, GameState, Marine, MissionDef, Point } from '../types';

/**
 * Moment où les conditions de fin de partie sont évaluées. Chaque règle déclare
 * les événements qui l'intéressent (`EndRule.on`).
 */
export type EndEvent =
  /** Un ou plusieurs Xenos viennent d'être éliminés (tir, corps-à-corps). */
  | { type: 'KILL' }
  /** Un Terminator vient de se déplacer. */
  | { type: 'MOVE' }
  /** Un tir de Lance-Flammes vient d'embraser `tiles`. */
  | { type: 'FLAME'; marine: Marine; tiles: readonly Point[] }
  /** Un Terminator vient de mourir (`state` le marque déjà mort). */
  | { type: 'MARINE_DEATH'; marine: Marine }
  /** Fin du tour Genestealer, compteur de tours déjà incrémenté. */
  | { type: 'TURN_END' };

export type EndEventType = EndEvent['type'];

/**
 * Une condition de victoire ou de défaite.
 *
 * Pour ajouter un objectif de mission : créer un fichier dans ce dossier qui exporte
 * une `EndRule`, puis l'ajouter à `END_RULES` dans `index.ts` (et au type `WinType`
 * si c'est un nouvel objectif).
 */
export interface EndRule {
  /** Identifiant stable, utile aux tests et au débogage. */
  id: string;
  /** Événements qui déclenchent l'évaluation. */
  on: readonly EndEventType[];
  /** La règle concerne-t-elle cette mission ? (ex. objectif `winType`) */
  applies: (mission: MissionDef) => boolean;
  /** Fin de partie atteinte, ou `null` pour continuer. */
  evaluate: (state: GameState, event: EndEvent) => GameOverInfo | null;
}
