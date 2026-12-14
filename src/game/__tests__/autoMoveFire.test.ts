import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { buildD100TargetPreview, createInitialSporedD100State } from '../d100';
import { createInitialState, dispatchGameAction, startMission } from '../engine';
import { enemyCompositionOf } from '../enemyProfile';
import { buildSalvagerTemplate } from '../missions';
import { RULES } from '../rules';
import { playSalvagerTurn } from '../salvagerAi';
import type { GameState, LoadoutId, Spored } from '../types';
import { weaponStartingAmmo } from '../weapons';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

const fixedRng = () => 0.01;

function makeSpored(id: string, x: number, y: number, hp?: number): Spored {
  const base: Spored = {
    id,
    x,
    y,
    dir: 3,
    ap: 6,
    actedThisTurn: false,
    alive: true,
  };
  const d100 = createInitialSporedD100State(base);
  return {
    ...base,
    d100: hp !== undefined ? { ...d100, hp } : d100,
  };
}

function makeArmedCorridorState(
  loadoutId: LoadoutId,
  options: {
    x?: number;
    y?: number;
    dir?: 0 | 1 | 2 | 3;
    ap?: number;
    ammo?: number;
    jammed?: boolean;
    spored?: Spored[];
  } = {},
): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
    rng: () => 0.5,
  }).state;
  const tpl = buildSalvagerTemplate({ id: 'm1', code: 'G', name: 'Gordo' }, loadoutId);
  const d1 = getEdgeKey(4, 8, 5, 8);
  const d2 = getEdgeKey(7, 8, 8, 8);
  return {
    ...base,
    doors: {
      ...base.doors,
      [d1]: { ...base.doors[d1], open: true },
      [d2]: { ...base.doors[d2], open: true },
    },
    blips: [],
    salvagers: base.salvagers.map((u) =>
      u.id === 'm1'
        ? {
            ...u,
            ...tpl,
            x: options.x ?? 4,
            y: options.y ?? 8,
            dir: options.dir ?? 1,
            ap: options.ap ?? 4,
            ammo: options.ammo ?? weaponStartingAmmo(tpl.ranged),
            jammed: options.jammed ?? false,
            alive: true,
          }
        : { ...u, alive: false },
    ),
    spored: options.spored ?? [],
    selectedSalvagerId: 'm1',
  };
}

describe('Tir automatique en avançant (armes lourdes à munitions)', () => {
  it('1. arme à munitions + ennemi en vue + déplacement avant → 1 tir, -1 munition, 0 PA supplémentaires, précision ×0,5', () => {
    const state = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      ap: 4,
      spored: [makeSpored('s1', 7, 8)],
    });
    const ammoBefore = state.salvagers[0].ammo;

    const res = dispatchGameAction(state, { type: 'MOVE_SALVAGER', moveType: 'FWD' }, { rng: fixedRng });
    const after = res.state.salvagers.find((u) => u.id === 'm1')!;

    expect([after.x, after.y]).toEqual([5, 8]);
    expect(after.ap).toBe(4 - RULES.salvagerCosts.forward); // 0 PA supplémentaires
    expect(after.ammo).toBe(ammoBefore - 1); // -1 munition
    const shotEvents = (res.state.events ?? []).filter((e) => e.kind === 'SHOT');
    expect(shotEvents).toHaveLength(1);
    expect(res.state.spored.find((s) => s.id === 's1')!.alive).toBe(false);
    expect(res.state.logs.some((l) => l.msg.includes('Tir auto — Autocanon'))).toBe(true);

    // Vérifie que la précision conserve bien accuracyMultiplier = 0.5
    const movedProbe = { ...state.salvagers[0], x: 5, y: 8 };
    const full = buildD100TargetPreview(movedProbe, state.spored[0], 'RANGED', { board: state });
    const moving = buildD100TargetPreview(movedProbe, state.spored[0], 'RANGED', {
      board: state,
      accuracyMultiplier: RULES.moveAndShoot.accuracyMultiplier,
    });
    expect(moving.preview.rawHitThreshold).toBeCloseTo(full.preview.rawHitThreshold * 0.5);
  });

  it('2. déplacement diagonal (DIAG_L / DIAG_R) → même déclenchement automatique', () => {
    const diagLState = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 5,
      y: 8,
      dir: 1,
      ap: 4,
      spored: [makeSpored('s1', 7, 7)],
    });
    const resL = dispatchGameAction(
      diagLState,
      { type: 'MOVE_SALVAGER', moveType: 'DIAG_L' },
      { rng: fixedRng },
    );
    const afterL = resL.state.salvagers.find((u) => u.id === 'm1')!;
    expect([afterL.x, afterL.y]).toEqual([6, 7]);
    expect(afterL.ap).toBe(4 - RULES.salvagerCosts.diagonal);
    expect(afterL.ammo).toBe(diagLState.salvagers[0].ammo - 1);
    expect((resL.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(1);

    const diagRState = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 5,
      y: 8,
      dir: 1,
      ap: 4,
      spored: [makeSpored('s1', 7, 9)],
    });
    const resR = dispatchGameAction(
      diagRState,
      { type: 'MOVE_SALVAGER', moveType: 'DIAG_R' },
      { rng: fixedRng },
    );
    const afterR = resR.state.salvagers.find((u) => u.id === 'm1')!;
    expect([afterR.x, afterR.y]).toEqual([6, 9]);
    expect(afterR.ap).toBe(4 - RULES.salvagerCosts.diagonal);
    expect(afterR.ammo).toBe(diagRState.salvagers[0].ammo - 1);
    expect((resR.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(1);
  });

  it('3. recul (BACK, BACK_L, BACK_R) ou rotation sur place (TURN_SALVAGER) → aucun tir', () => {
    const base = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 6,
      y: 8,
      dir: 1,
      ap: 4,
      spored: [makeSpored('s1', 7, 8)],
    });

    for (const moveType of ['BACK', 'BACK_L', 'BACK_R'] as const) {
      const res = dispatchGameAction(base, { type: 'MOVE_SALVAGER', moveType }, { rng: fixedRng });
      expect((res.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(0);
      expect(res.state.salvagers[0].ammo).toBe(base.salvagers[0].ammo);
    }

    const turnRes = dispatchGameAction(base, { type: 'TURN_SALVAGER', deltaDir: 1 }, { rng: fixedRng });
    expect((turnRes.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(0);
    expect(turnRes.state.salvagers[0].ammo).toBe(base.salvagers[0].ammo);
  });

  it('4. aucun ennemi en vue (couloir vide ou ennemi hors arc/cloison) → aucun tir', () => {
    const emptyState = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      spored: [],
    });
    const emptyRes = dispatchGameAction(emptyState, { type: 'MOVE_SALVAGER', moveType: 'FWD' }, { rng: fixedRng });
    expect((emptyRes.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(0);
    expect(emptyRes.state.salvagers[0].ammo).toBe(emptyState.salvagers[0].ammo);

    // Ennemi derrière le tireur (hors arc frontal)
    const behindState = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      spored: [makeSpored('s_behind', 2, 8)],
    });
    const behindRes = dispatchGameAction(behindState, { type: 'MOVE_SALVAGER', moveType: 'FWD' }, { rng: fixedRng });
    expect((behindRes.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(0);
    expect(behindRes.state.salvagers[0].ammo).toBe(behindState.salvagers[0].ammo);
  });

  it('5. arme sans limite de munitions (ammo === null) et arme de zone (Chalumeau) → aucun tir automatique', () => {
    for (const loadout of ['HEAVY_RIVETER', 'PULSE_CARBINE', 'TORCH_PURGER'] as const) {
      const state = makeArmedCorridorState(loadout, {
        x: 4,
        y: 8,
        dir: 1,
        spored: [makeSpored('s1', 7, 8)],
      });
      const res = dispatchGameAction(state, { type: 'MOVE_SALVAGER', moveType: 'FWD' }, { rng: fixedRng });
      expect((res.state.events ?? []).filter((e) => e.kind === 'SHOT' || e.kind === 'AREA_SHOT')).toHaveLength(0);
      expect(res.state.salvagers[0].ammo).toBe(state.salvagers[0].ammo);
      expect(res.state.spored[0].alive).toBe(true);
    }
  });

  it('6. arme vide (ammo = 0) ou enrayée → aucun tir, mais déplacement exécuté normalement sans blocage', () => {
    const emptyAmmo = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      ap: 4,
      ammo: 0,
      spored: [makeSpored('s1', 7, 8)],
    });
    const resEmpty = dispatchGameAction(emptyAmmo, { type: 'MOVE_SALVAGER', moveType: 'FWD' }, { rng: fixedRng });
    const afterEmpty = resEmpty.state.salvagers[0];
    expect([afterEmpty.x, afterEmpty.y]).toEqual([5, 8]);
    expect(afterEmpty.ap).toBe(3);
    expect(afterEmpty.ammo).toBe(0);
    expect((resEmpty.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(0);

    const jammedState = makeArmedCorridorState('HELIO_PLASMA', {
      x: 4,
      y: 8,
      dir: 1,
      ap: 4,
      jammed: true,
      spored: [makeSpored('s1', 7, 8)],
    });
    const resJammed = dispatchGameAction(jammedState, { type: 'MOVE_SALVAGER', moveType: 'FWD' }, { rng: fixedRng });
    const afterJammed = resJammed.state.salvagers[0];
    expect([afterJammed.x, afterJammed.y]).toEqual([5, 8]);
    expect((resJammed.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(0);
  });

  it('7. déplacement de 3 cases avec ennemis visibles → UN SEUL tir au total (au 1er pas visible)', () => {
    // s_survive en (9,8) survit au 1er tir (jet 0.99 = échec) ; s2 en (9,7) est aussi visible tout le trajet.
    const state = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      ap: 4,
      spored: [makeSpored('s1', 9, 8), makeSpored('s2', 9, 7)],
    });
    const ammoBefore = state.salvagers[0].ammo;

    const res = dispatchGameAction(state, { type: 'MOVE_TO_TILE', x: 7, y: 8 }, { rng: () => 0.99 });
    const after = res.state.salvagers[0];

    expect([after.x, after.y]).toEqual([7, 8]);
    expect(after.ap).toBe(4 - 3); // 3 PA pour les 3 pas, 0 PA pour le tir
    expect(after.ammo).toBe(ammoBefore - 1); // 1 seule munition consommée
    expect((res.state.events ?? []).filter((e) => e.kind === 'SHOT')).toHaveLength(1);
    // Vérifie que le tir s'est bien déclenché au 1er pas (5,8) et non à l'arrivée (7,8)
    const laserFx = res.state.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'LASER');
    expect(laserFx).toBeDefined();
    if (laserFx && laserFx.kind === 'EFFECT' && laserFx.effect.type === 'LASER') {
      expect(laserFx.effect.x1).toBe(5);
      expect(laserFx.effect.y1).toBe(8);
    }
  });

  it('8. choix de cible déterministe : plus proche → meilleure chance de toucher → plus blessé (sans aléatoire)', () => {
    // 8a. Plus proche gagne (distance 2 vs distance 4), même si la cible éloignée est plus blessée
    const sNearest = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      spored: [
        makeSpored('far_wounded', 9, 8, 2),
        makeSpored('near_full', 7, 8, 28),
      ],
    });
    const resNearest = dispatchGameAction(
      sNearest,
      { type: 'MOVE_SALVAGER', moveType: 'FWD' },
      { rng: fixedRng },
    );
    expect(resNearest.state.spored.find((s) => s.id === 'near_full')!.alive).toBe(false);
    expect(resNearest.state.spored.find((s) => s.id === 'far_wounded')!.alive).toBe(true);

    // 8b. À distance égale (Chebyshev 2 depuis (5,8)), meilleure chance de toucher gagne :
    // 'creeper_dodge' a une esquive élevée (baseDodge 24 %) vs 'host_easy' (baseDodge 12 %).
    const host = makeSpored('host_easy', 7, 9);
    const creeperBase: Spored = {
      id: 'creeper_dodge',
      x: 7,
      y: 7,
      dir: 3,
      ap: 8,
      actedThisTurn: false,
      alive: true,
      composition: enemyCompositionOf('spored_creeper'),
    };
    const creeper = { ...creeperBase, d100: createInitialSporedD100State(creeperBase) };
    const sAccuracy = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      spored: [creeper, host],
    });
    const resAcc = dispatchGameAction(
      sAccuracy,
      { type: 'MOVE_SALVAGER', moveType: 'FWD' },
      { rng: fixedRng },
    );
    expect(resAcc.state.spored.find((s) => s.id === 'host_easy')!.alive).toBe(false);
    expect(resAcc.state.spored.find((s) => s.id === 'creeper_dodge')!.alive).toBe(true);

    // 8c. À distance et chance de toucher égales (deux Sporulés identiques à distance 2 depuis (5,8)),
    // le plus blessé est choisi.
    const sWounded = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      spored: [
        makeSpored('healthy', 7, 9, 28),
        makeSpored('wounded', 7, 7, 10),
      ],
    });
    const resWounded = dispatchGameAction(
      sWounded,
      { type: 'MOVE_SALVAGER', moveType: 'FWD' },
      { rng: fixedRng },
    );
    expect(resWounded.state.spored.find((s) => s.id === 'wounded')!.alive).toBe(false);
    expect(resWounded.state.spored.find((s) => s.id === 'healthy')!.alive).toBe(true);
  });

  it('IA escouade : termine proprement son tour avec Autocanon sans boucler', () => {
    const state = makeArmedCorridorState('ROTARY_AUTOCANNON', {
      x: 4,
      y: 8,
      dir: 1,
      ap: 4,
      spored: [makeSpored('s1', 8, 8)],
    });
    const turn = playSalvagerTurn(state);
    expect(turn.forcedEnd).toBe(false);
    expect(turn.refusals).toEqual([]);
    expect(turn.state.phase).not.toBe('SALVAGERS');
  });
});
