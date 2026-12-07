import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { applyGameAction, createInitialState } from '../../game/engine';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { shouldOpenSelectedUnitDetail } from '../../utils/uxHelpers';
import { UnitDetailSheet } from '../UnitDetailSheet';

describe('UnitDetailSheet — fiche de détail consultative au tap', () => {
  const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: false,
    seed: 19,
  }).state;

  it('ouvre la fiche uniquement sur l’unité sélectionnée et respecte les modes actifs', () => {
    const sel = base.salvagers[0];
    const other = base.salvagers[1];

    expect(shouldOpenSelectedUnitDetail(base, sel.x, sel.y)).toBe(true);
    expect(shouldOpenSelectedUnitDetail(base, other.x, other.y)).toBe(false);
    expect(shouldOpenSelectedUnitDetail(base, sel.x + 1, sel.y)).toBe(false);
    expect(shouldOpenSelectedUnitDetail({ ...base, targetMode: 'TORCH' }, sel.x, sel.y)).toBe(
      false,
    );
    expect(
      shouldOpenSelectedUnitDetail(
        {
          ...base,
          placement: {
            origin: { x: 6, y: 8 },
            remaining: 1,
            canAct: false,
            dir: 3,
            candidates: [{ x: 7, y: 8 }],
          },
        },
        sel.x,
        sel.y,
      ),
    ).toBe(false);
    expect(shouldOpenSelectedUnitDetail(base, sel.x, sel.y, { doorPickerOpen: true })).toBe(
      false,
    );
  });

  it('affiche PV, blindage, statuts actifs, armement et aperçu d100 en feuille mobile accessible', () => {
    const sel = base.salvagers[0];
    const visibleSpored = {
      id: 's_vis',
      x: sel.x + 2,
      y: sel.y,
      dir: 3 as const,
      ap: 6,
      actedThisTurn: false,
      alive: true,
      d100: { hp: 20, maxHp: 28, integrity: 10, maxIntegrity: 15, energy: 0, maxEnergy: 0 },
    };
    const injuredSalvager = {
      ...sel,
      d100: {
        hp: 16,
        maxHp: 26,
        integrity: 28,
        maxIntegrity: 40,
        energy: 18,
        maxEnergy: 24,
        statuses: [{ type: 'BLEED' as const, remainingTurns: 2, stacks: 1 }],
      },
    };
    const state = {
      ...base,
      doors: Object.fromEntries(
        Object.entries(base.doors).map(([k, d]) => [k, { ...d, open: true }]),
      ),
      salvagers: base.salvagers.map((m) => (m.id === sel.id ? injuredSalvager : m)),
      spored: [visibleSpored],
    };

    const html = renderToStaticMarkup(
      createElement(UnitDetailSheet, { state, salvager: injuredSalvager, onClose: () => {} }),
    );

    expect(html).toContain('data-presentation="sheet"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Fermer la fiche de l’unité"');
    expect(html).toContain('sh-btn--icon');
    expect(html).toContain('min-w-0');
    expect(html).toContain('16 / 26 PV');
    expect(html).toContain('28 / 40');
    // Batterie masquée tant que l'énergie est illimitée (réglage par défaut).
    expect(html).not.toContain('18 / 24 EN');
    expect(html).not.toContain('Batterie dorsale');
    expect(html).toContain('Saignement');
    expect(html).toContain('Rivetier Lourd');
    expect(html).toContain('data-d100-preview="true"');

    // Aucune altération de sélection ou des PA en cours
    expect(state.selectedSalvagerId).toBe(sel.id);
    expect(state.salvagers[0].ap).toBe(sel.ap);
  });

  it('gère les spécialistes sans arme à distance (ex. Nori / Bélier & Bouclier)', () => {
    const m2State = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[1]), {
      type: 'START_MISSION',
      missionIndex: 1,
      mission: REFERENCE_MISSIONS[1],
      timerEnabled: false,
      seed: 19,
    }).state;
    const meleeOnly = m2State.salvagers.find((m) => m.loadout === 'RAM_SHIELD')!;
    const html = renderToStaticMarkup(
      createElement(UnitDetailSheet, { state: m2State, salvager: meleeOnly, onClose: () => {} }),
    );
    expect(html).toContain(meleeOnly.name);
    expect(html).toContain('Aucune arme à distance (corps-à-corps)');
    expect(html).toContain('Bélier Pneumatique');
  });
});
