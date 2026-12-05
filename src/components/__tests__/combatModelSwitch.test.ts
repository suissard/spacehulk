import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEdgeKey } from '../../game/board';
import {
  buildD100TargetPreview,
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
  formatD100DamageRange,
  getHitPreview,
} from '../../game/d100';
import { applyGameAction, createInitialState, startMission } from '../../game/engine';
import type { GameState } from '../../game/types';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { GameProvider } from '../../hooks/useGame';
import { SettingsPage } from '../../pages/SettingsPage';
import { PwaProvider } from '../../pwa/usePwa';
import { serializeGame } from '../../utils/savegame';
import { D100TargetPreview } from '../D100TargetPreview';
import { Hud } from '../Hud';
import { MobileControls } from '../MobileControls';
import { SquadBar } from '../SquadBar';

function buildCombatState(mode: 'RANGED' | 'MELEE'): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
    rng: () => 0.5,
  }).state;
  const doorKey = getEdgeKey(4, 8, 5, 8);
  const withDoor: GameState = {
    ...base,
    doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
    spored: [
      mode === 'MELEE'
        ? { id: 's1', x: 5, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }
        : { id: 's1', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
    ],
  };
  return applyGameAction(withDoor, { type: 'SELECT_SALVAGER', salvagerId: 'm1' }).state;
}

function renderWithGameState(
  state: GameState,
  combatModel: 'd6' | 'd100' | null,
  node: React.ReactElement,
): string {
  const store = new Map<string, string>();
  store.set('terranullius_save_v2', serializeGame(state, 1000));
  if (combatModel !== null) {
    store.set('terranullius_combat_model_v1', combatModel);
  }
  vi.stubGlobal('window', {
    innerWidth: 390,
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  });

  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/game'] },
      createElement(
        PwaProvider,
        null,
        createElement(GameProvider, null, node),
      ),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('commutateur combatModel et prévisualisation d100', () => {
  it('sélectionne d100 par défaut dans SettingsPage tout en conservant D6 standard sélectionnable', () => {
    const state = buildCombatState('RANGED');
    const html = renderWithGameState(state, null, createElement(SettingsPage));
    expect(html).toContain('Modèle de combat');
    expect(html).toContain('d100 tactique (défaut)');
    expect(html).toContain('D6 standard');
    expect(html).toContain('Périmètre d100');
    expect(html).toContain('statuts multi-tours, couvert automatique et recharge de batterie');
    // Le radio d100 est coché par défaut, D6 reste sélectionnable
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>d100 tactique/);
    expect(html).toMatch(/role="radio" aria-checked="false"[^>]*>D6 standard/);
  });

  it('ne modifie ni le HUD ni MobileControls quand combatModel vaut d6 (aucun aperçu d100)', () => {
    const state = buildCombatState('RANGED');
    const hudHtml = renderWithGameState(state, 'd6', createElement(Hud));
    const controlsHtml = renderWithGameState(state, 'd6', createElement(MobileControls));

    expect(hudHtml).not.toContain('data-d100-preview');
    expect(hudHtml).not.toContain('Touche ');
    // Comportement D6 historique du Rivetier Lourd : 31%
    expect(controlsHtml).toContain('31%');
    expect(controlsHtml).not.toContain('PV)');
  });

  it('affiche dans le HUD et MobileControls un seuil d100 et une plage de dégâts cohérents avec getHitPreview (tir)', () => {
    const state = buildCombatState('RANGED');
    const salvager = state.salvagers.find((s) => s.id === state.selectedSalvagerId)!;
    const target = state.spored[0];

    // Valeur directe calculée par le résolveur d100
    const expectedPreview = getHitPreview({
      kind: 'RANGED',
      attacker: { body: D100_BODIES.salvager_foreman, armor: D100_ARMORS.MEDIUM },
      defender: { body: D100_BODIES.spored_host, armor: D100_ENEMY_ARMORS.spored_host },
      launcher: D100_LAUNCHERS.heavy_riveter,
      ammo: D100_AMMUNITIONS.ammo_rivet_tungsten_ap,
      distance: 3,
      coverPenalty: 0,
    });
    const adapterInfo = buildD100TargetPreview(salvager, target, 'RANGED');
    expect(adapterInfo.preview).toEqual(expectedPreview);

    const expectedHit = `${Math.round(expectedPreview.hitThreshold)}%`;
    const expectedDmg = formatD100DamageRange(expectedPreview);

    const hudHtml = renderWithGameState(state, 'd100', createElement(Hud));
    expect(hudHtml).toContain('data-d100-preview="true"');
    expect(hudHtml).toContain(`Touche ${expectedHit}`);
    expect(hudHtml).toContain(`Dégâts ${expectedDmg}`);

    const controlsHtml = renderWithGameState(state, 'd100', createElement(MobileControls));
    expect(controlsHtml).toContain(expectedHit);
    expect(controlsHtml).toContain(expectedDmg);
  });

  it('affiche dans le HUD un aperçu d100 cohérent avec getHitPreview en mêlée', () => {
    const state = buildCombatState('MELEE');
    const expectedPreview = getHitPreview({
      kind: 'MELEE',
      attacker: { body: D100_BODIES.salvager_foreman, armor: D100_ARMORS.MEDIUM },
      defender: { body: D100_BODIES.spored_host, armor: D100_ENEMY_ARMORS.spored_host },
      weapon: D100_MELEE_WEAPONS.plasma_cutter,
      defenderWeapon: null,
    });

    const hudHtml = renderWithGameState(state, 'd100', createElement(Hud));
    expect(hudHtml).toContain('Mêlée');
    expect(hudHtml).toContain(`Touche ${Math.round(expectedPreview.hitThreshold)}%`);
    expect(hudHtml).toContain(`Dégâts ${formatD100DamageRange(expectedPreview)}`);
  });

  it('assure la lisibilité mobile 390 px et le respect de prefers-reduced-motion sur D100TargetPreview', () => {
    const state = buildCombatState('RANGED');
    const salvager = state.salvagers[0];
    const target = state.spored[0];
    const info = buildD100TargetPreview(salvager, target, 'RANGED');
    const html = renderToStaticMarkup(createElement(D100TargetPreview, { info }));

    expect(html).toContain('flex-wrap');
    expect(html).not.toMatch(/text-\[(?:[0-9]|10)px\]/);
    expect(html).not.toContain('truncate');
    expect(html).not.toContain('animate-');
  });

  it('affiche les statuts d100 dans SquadBar en mode d100 (lisible 390 px) et les masque en mode D6', () => {
    const base = buildCombatState('RANGED');
    const withBleed: GameState = {
      ...base,
      combatModel: 'd100',
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0
          ? {
              ...u,
              d100: {
                hp: 20,
                maxHp: 32,
                integrity: 50,
                maxIntegrity: 60,
                energy: 90,
                maxEnergy: 100,
                statuses: [{ type: 'BLEED', remainingTurns: 2, stacks: 2 }],
              },
            }
          : u,
      ),
    };
    const d100Html = renderWithGameState(withBleed, 'd100', createElement(SquadBar));
    expect(d100Html).toContain('data-d100-statuses="true"');
    expect(d100Html).toContain('Saignement ×2 (2t)');

    const d6Html = renderWithGameState({ ...withBleed, combatModel: 'd6' }, 'd6', createElement(SquadBar));
    expect(d6Html).not.toContain('data-d100-statuses');
  });

  it('affiche le couvert de la cible dans le HUD en d100 et le masque à découvert ou en D6', () => {
    const base = buildCombatState('RANGED');
    // À découvert sur (7, 8) → pas de badge couvert
    const openHud = renderWithGameState(base, 'd100', createElement(Hud));
    expect(openHud).not.toContain('data-d100-cover');

    // Ajout d'une porte fermée latérale au nord de la cible (7,8)|(7,7) → couvert partiel -10%
    const sideDoorKey = getEdgeKey(7, 8, 7, 7);
    const covered: GameState = {
      ...base,
      doors: {
        ...base.doors,
        [sideDoorKey]: { x1: 7, y1: 8, x2: 7, y2: 7, open: false },
      },
    };
    const coveredHud = renderWithGameState(covered, 'd100', createElement(Hud));
    expect(coveredHud).toContain('data-d100-cover="PARTIAL"');
    expect(coveredHud).toContain('Couvert -10%');

    const d6CoveredHud = renderWithGameState(covered, 'd6', createElement(Hud));
    expect(d6CoveredHud).not.toContain('data-d100-cover');
  });

  it('affiche le bouton Batterie dans MobileControls uniquement en d100 quand la batterie est entamée', () => {
    const base = buildCombatState('RANGED');
    const drained: GameState = {
      ...base,
      combatModel: 'd100',
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0
          ? {
              ...u,
              d100: {
                hp: 32,
                maxHp: 32,
                integrity: 60,
                maxIntegrity: 60,
                energy: 40,
                maxEnergy: 100,
              },
            }
          : u,
      ),
    };
    const d100Controls = renderWithGameState(drained, 'd100', createElement(MobileControls));
    expect(d100Controls).toContain('Batterie');
    expect(d100Controls).toContain('+40 ÉN');

    const d6Controls = renderWithGameState({ ...drained, combatModel: 'd6' }, 'd6', createElement(MobileControls));
    expect(d6Controls).not.toContain('Batterie');
  });
});
