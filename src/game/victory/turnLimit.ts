import type { EndRule } from './types';

/** Défaite (contrats à durée limitée, hors survie) : délai de tours dépassé. */
export const turnLimit: EndRule = {
  id: 'TURN_LIMIT',
  on: ['TURN_END'],
  applies: (mission) => mission.winType !== 'SURVIVE_TURNS' && typeof mission.maxTurns === 'number',
  evaluate: (state) => {
    const maxTurns = state.mission.maxTurns;
    return typeof maxTurns === 'number' && state.turn > maxTurns
      ? {
          victory: false,
          outcome: 'TURN_LIMIT',
          message: `Délai du contrat dépassé (${maxTurns} tours) : l'épave dérive hors fenêtre d'extraction.`,
        }
      : null;
  },
};
