import type { EndRule } from './types';

/** Défaite (toutes missions) : plus aucun Terminator vivant. */
export const squadWiped: EndRule = {
  id: 'SQUAD_WIPED',
  on: ['MARINE_DEATH'],
  applies: () => true,
  evaluate: (state) =>
    state.marines.some((m) => m.alive)
      ? null
      : {
          victory: false,
          message:
            "Toute l'escouade Blood Angels a été anéantie dans les entrailles du Space Hulk.",
        },
};
