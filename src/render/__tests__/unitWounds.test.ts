import { describe, expect, it } from 'vitest';
import { applyGameAction, createInitialState } from '../../game/engine';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { createVisualTimeline } from '../effects';
import { renderGameCanvas } from '../drawUnits';
import {
  clearWoundCache,
  computeWoundTier,
  drawUnitWounds,
  getCachedWoundMarks,
  getWoundCacheSize,
  hashUnitWoundSeed,
} from '../unitWounds';

interface RecordedOp {
  readonly op: 'moveTo' | 'lineTo' | 'arc';
  readonly x: number;
  readonly y: number;
  readonly strokeStyle: string;
  readonly fillStyle: string;
}

function createTraceContext() {
  const ops: RecordedOp[] = [];
  const state = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  };
  const noop = () => {};
  const ctx = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = v;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string) {
      state.strokeStyle = v;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(v: number) {
      state.lineWidth = v;
    },
    get lineCap() {
      return state.lineCap;
    },
    set lineCap(v: string) {
      state.lineCap = v;
    },
    get lineJoin() {
      return state.lineJoin;
    },
    set lineJoin(v: string) {
      state.lineJoin = v;
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: string) {
      state.textAlign = v;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(v: string) {
      state.textBaseline = v;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(v: number) {
      state.globalAlpha = v;
    },
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    ellipse: noop,
    roundRect: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    setTransform: noop,
    setLineDash: noop,
    drawImage: noop,
    fillText: noop,
    measureText: (t: string) => ({ width: t.length * 6 }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    moveTo: (x: number, y: number) => {
      ops.push({ op: 'moveTo', x, y, strokeStyle: state.strokeStyle, fillStyle: state.fillStyle });
    },
    lineTo: (x: number, y: number) => {
      ops.push({ op: 'lineTo', x, y, strokeStyle: state.strokeStyle, fillStyle: state.fillStyle });
    },
    arc: (x: number, y: number) => {
      ops.push({ op: 'arc', x, y, strokeStyle: state.strokeStyle, fillStyle: state.fillStyle });
    },
  } as unknown as CanvasRenderingContext2D;

  return { ctx, ops };
}

describe('unitWounds — marques de blessure génériques et déterministes', () => {
  it('calcule les paliers attendus selon les PV et l’intégrité d’armure', () => {
    expect(computeWoundTier(undefined)).toBe(0);
    expect(
      computeWoundTier({
        hp: 26,
        maxHp: 26,
        integrity: 40,
        maxIntegrity: 40,
        energy: 0,
        maxEnergy: 0,
      }),
    ).toBe(0);

    // Éraflure légère (palier 1)
    expect(
      computeWoundTier({
        hp: 22,
        maxHp: 26,
        integrity: 36,
        maxIntegrity: 40,
        energy: 0,
        maxEnergy: 0,
      }),
    ).toBe(1);

    // Dégâts intermédiaires (palier 2)
    expect(
      computeWoundTier({
        hp: 13,
        maxHp: 26,
        integrity: 20,
        maxIntegrity: 40,
        energy: 0,
        maxEnergy: 0,
      }),
    ).toBe(2);

    // Unité mourante / critique (palier 3)
    expect(
      computeWoundTier({
        hp: 5,
        maxHp: 26,
        integrity: 10,
        maxIntegrity: 40,
        energy: 0,
        maxEnergy: 0,
      }),
    ).toBe(3);
  });

  it('produit une disposition déterministe par identifiant, mise en cache et stable entre frames', () => {
    clearWoundCache();
    expect(hashUnitWoundSeed('m1', 'salvager')).toBe(hashUnitWoundSeed('m1', 'salvager'));
    expect(hashUnitWoundSeed('m1', 'salvager')).not.toBe(hashUnitWoundSeed('m2', 'salvager'));

    const m1Tier1 = getCachedWoundMarks('m1', 'salvager', 1);
    const m1Tier2 = getCachedWoundMarks('m1', 'salvager', 2);
    const m1Tier3 = getCachedWoundMarks('m1', 'salvager', 3);

    expect(m1Tier1).toHaveLength(2);
    expect(m1Tier2).toHaveLength(4);
    expect(m1Tier3).toHaveLength(6);
    // Les marques du palier 1 sont exactement préservées dans les paliers 2 et 3
    expect(m1Tier2.slice(0, 2)).toEqual(m1Tier1);
    expect(m1Tier3.slice(0, 4)).toEqual(m1Tier2);

    // Deux appels consécutifs retournent la même référence (zéro allocation)
    const sizeBefore = getWoundCacheSize();
    expect(getCachedWoundMarks('m1', 'salvager', 2)).toBe(m1Tier2);
    expect(getWoundCacheSize()).toBe(sizeBefore);

    // Aucune trace pour 0 dégât, et tracé strictement identique entre deux frames
    const frameA = createTraceContext();
    const frameB = createTraceContext();
    const healthy = { hp: 28, maxHp: 28, integrity: 15, maxIntegrity: 15, energy: 0, maxEnergy: 0 };
    expect(
      drawUnitWounds(frameA.ctx, { unitId: 's1', faction: 'spored', rx: 4, ry: 5, tileSize: 36, d100: healthy }),
    ).toBe(0);
    expect(frameA.ops).toHaveLength(0);

    const critical = { hp: 4, maxHp: 28, integrity: 2, maxIntegrity: 15, energy: 0, maxEnergy: 0 };
    expect(
      drawUnitWounds(frameA.ctx, { unitId: 's1', faction: 'spored', rx: 4, ry: 5, tileSize: 36, d100: critical }),
    ).toBe(3);
    expect(
      drawUnitWounds(frameB.ctx, { unitId: 's1', faction: 'spored', rx: 4, ry: 5, tileSize: 36, d100: critical }),
    ).toBe(3);
    expect(frameA.ops.length).toBeGreaterThan(10);
    expect(frameA.ops).toEqual(frameB.ops);
  });

  it('dessine les marques sur Ferrailleurs et Sporulés abîmés lors de renderGameCanvas sans régression ni clignotement', () => {
    const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 12,
    }).state;

    const anim = { positions: {}, angles: {}, doorProgress: {}, missionKey: 'test' };
    const overlay = {
      hoverTile: null,
      clickFeedback: null,
      visuals: createVisualTimeline(),
      reducedMotion: true,
      cleanMode: false,
    };

    const undamaged = {
      ...base,
      spored: [
        {
          id: 's_wounded',
          x: 6,
          y: 8,
          dir: 3 as const,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          d100: { hp: 28, maxHp: 28, integrity: 10, maxIntegrity: 10, energy: 0, maxEnergy: 0 },
        },
      ],
    };

    const damaged = {
      ...undamaged,
      salvagers: undamaged.salvagers.map((m, idx) =>
        idx === 0 && m.d100 ? { ...m, d100: { ...m.d100, hp: 5, integrity: 8 } } : m,
      ),
      spored: undamaged.spored.map((s) =>
        s.d100 ? { ...s, d100: { ...s.d100, hp: 5, integrity: 2 } } : s,
      ),
    };

    const tileSize = 36;
    const cw = base.cols * tileSize;
    const ch = base.rows * tileSize;

    const traceHealthy = createTraceContext();
    renderGameCanvas(traceHealthy.ctx, cw, ch, undamaged, anim, tileSize, 100, overlay);

    const traceDamaged1 = createTraceContext();
    renderGameCanvas(traceDamaged1.ctx, cw, ch, damaged, anim, tileSize, 100, overlay);

    const traceDamaged2 = createTraceContext();
    renderGameCanvas(traceDamaged2.ctx, cw, ch, damaged, anim, tileSize, 450, overlay);

    // Des marques supplémentaires apparaissent quand Ferrailleur + Sporulé sont abîmés
    expect(traceDamaged1.ops.length).toBeGreaterThan(traceHealthy.ops.length);
    // Identique d'une frame à l'autre (reducedMotion=true -> zéro clignotement)
    expect(traceDamaged1.ops).toEqual(traceDamaged2.ops);
    // Présence des brûlures et sang/ichor contrastés
    expect(traceDamaged1.ops.some((o) => o.fillStyle === '#7f1d1d')).toBe(true);
    expect(traceDamaged1.ops.some((o) => o.fillStyle === '#1a2e05')).toBe(true);
  });
});
