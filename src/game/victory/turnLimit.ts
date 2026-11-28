import type { EndRule } from './types';

/** Défaite (missions à durée limitée, hors survie) : délai de tours dépassé. */
export const turnLimit: EndRule = {
  id: 'TURN_LIMIT',
  on: ['TURN_END'],
  applies: (mission) => mission.winType !== 'SURVIVE_TURNS' && typeof mission.maxTurns === 'number',
  evaluate: (state) => {
    const maxTurns = state.mission.maxTurns;
    return typeof maxTurns === 'number' && state.turn > maxTurns
      ? {
          victory: false,
          message: `Délai tactique dépassé (${maxTurns} tours) : le secteur s'effondre avant l'accomplissement de la mission.`,
        }
      : null;
  },
};
