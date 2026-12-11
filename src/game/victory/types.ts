import type { GameOverInfo, GameState, MissionDef, Point, Salvager } from '../types';

/**
 * Moment où les conditions de fin de partie sont évaluées. Chaque règle déclare
 * les événements qui l'intéressent (`EndRule.on`).
 */
export type EndEvent =
  /** Un ou plusieurs Sporulés viennent d'être abattus (tir, corps-à-corps). */
  | { type: 'KILL' }
  /** Un Ferrailleur vient de se déplacer. */
  | { type: 'MOVE' }
  /** Un tir de Chalumeau Purgeur vient d'embraser `tiles`. */
  | { type: 'TORCH'; salvager: Salvager; tiles: readonly Point[] }
  /** Un Ferrailleur vient de tomber (`state` le marque déjà hors combat). */
  | { type: 'SALVAGER_DEATH'; salvager: Salvager }
  /** Un Ferrailleur vient de sceller une brèche fongique (`SEAL_SPAWN`). */
  | { type: 'SEAL_SPAWN' }
  /** Fin de la phase Sporulée, compteur de tours déjà incrémenté. */
  | { type: 'TURN_END' };

export type EndEventType = EndEvent['type'];

/**
 * Une condition de victoire ou de défaite.
 *
 * Pour ajouter un objectif de contrat : créer un fichier dans ce dossier qui exporte
 * une `EndRule`, puis l'ajouter à `END_RULES` dans `index.ts` (et au type `WinType`
 * si c'est un nouvel objectif).
 */
export interface EndRule {
  /** Identifiant stable, utile aux tests et au débogage. */
  id: string;
  /** Événements qui déclenchent l'évaluation. */
  on: readonly EndEventType[];
  /** La règle concerne-t-elle ce contrat ? (ex. objectif `winType`) */
  applies: (mission: MissionDef) => boolean;
  /** Fin de partie atteinte, ou `null` pour continuer. */
  evaluate: (state: GameState, event: EndEvent) => GameOverInfo | null;
}
