import type { EndRule } from './types';

/** Défaite (tous contrats) : plus aucun Ferrailleur opérationnel. */
export const squadWiped: EndRule = {
  id: 'SQUAD_WIPED',
  on: ['SALVAGER_DEATH'],
  applies: () => true,
  evaluate: (state) =>
    state.salvagers.some((m) => m.alive)
      ? null
      : {
          victory: false,
          outcome: 'SQUAD_WIPED',
          message:
            "Toute l'équipe de salvage a été submergée par la Verdure dans les entrailles de l'épave.",
        },
};
