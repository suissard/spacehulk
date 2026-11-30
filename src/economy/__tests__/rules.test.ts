import { describe, expect, it } from 'vitest';
import { buildSync } from 'esbuild';
import committedBundle from '../../../server/pb_hooks/lib/economy.cjs?raw';
import {
  BOOSTERS,
  ECONOMY_LIMITS,
  boosterWeights,
  checkMissionEligibility,
  computeLegacyImport,
  computeServerReward,
  evaluatePurchase,
  parseMissionKey,
  rollBooster,
  sanitizeOutcome,
} from '../rules';

describe('parseMissionKey', () => {
  it('accepte uniquement des missions existantes', () => {
    expect(parseMissionKey('tuto:tuto1')?.kind).toBe('tutorial');
    expect(parseMissionKey('classic:mission1')?.kind).toBe('classic');
    expect(parseMissionKey('proc:12')).toMatchObject({ kind: 'procedural', missionNumber: 12 });
    for (const bad of [
      'tuto:nope',
      'classic:x',
      'proc:0',
      'proc:-1',
      'proc:1.5',
      'proc:01',
      'x',
      42,
      null,
    ]) {
      expect(parseMissionKey(bad)).toBeNull();
    }
    expect(parseMissionKey(`proc:${ECONOMY_LIMITS.procMaxNumber + 1}`)).toBeNull();
  });
});

describe('checkMissionEligibility', () => {
  it('borne les secteurs procéduraux à la progression validée', () => {
    const far = parseMissionKey('proc:30')!;
    expect(checkMissionEligibility(far, []).ok).toBe(false);
    expect(checkMissionEligibility(far, ['proc:25']).ok).toBe(true);
    expect(checkMissionEligibility(parseMissionKey('proc:10')!, []).ok).toBe(true);
  });
});

describe('computeServerReward', () => {
  it('borne les valeurs envoyées par le client', () => {
    const outcome = sanitizeOutcome({ kills: 1e9, marinesAlive: 99, squadTotal: -3, turns: 'x' });
    expect(outcome).toEqual({
      kills: ECONOMY_LIMITS.maxKills,
      marinesAlive: 1,
      squadTotal: 1,
      turns: 1,
    });
    const reward = computeServerReward(parseMissionKey('proc:1')!, true, { kills: 999 });
    expect(reward.killsBonus).toBe(30);
    expect(computeServerReward(parseMissionKey('tuto:tuto1')!, false, {}).total).toBe(5);
  });
});

describe('evaluatePurchase', () => {
  it('applique solde, possession et prérequis validés serveur', () => {
    expect(evaluatePurchase('skin:sanguinary-gold', 10, [], []).errorCode).toBe(
      'INSUFFICIENT_FUNDS',
    );
    expect(
      evaluatePurchase('skin:sanguinary-gold', 500, ['skin:sanguinary-gold'], []).errorCode,
    ).toBe('ALREADY_OWNED');
    expect(evaluatePurchase('skin:custodes-auramite', 500, [], []).errorCode).toBe(
      'PREREQUISITE_MISSING',
    );
    const keys = ['proc:1', 'proc:2', 'proc:3', 'proc:4', 'proc:5'];
    expect(evaluatePurchase('skin:custodes-auramite', 500, [], keys)).toMatchObject({
      ok: true,
      price: 220,
    });
    expect(evaluatePurchase('nope', 500, [], []).errorCode).toBe('UNKNOWN_ITEM');
  });
});

describe('reliquaires', () => {
  const booster = BOOSTERS[0];

  it('ne contient que des cosmétiques, les plus chers étant les plus rares', () => {
    const weights = boosterWeights(booster);
    expect(weights.every((w) => !w.itemId.startsWith('role:'))).toBe(true);
    const cheap = weights.find((w) => w.itemId === 'weapon:bolter-or')!;
    const rare = weights.find((w) => w.itemId === 'skin:custodes-auramite')!;
    expect(cheap.weight).toBeGreaterThan(rare.weight);
  });

  it('couvre tout le pool aux bornes du générateur', () => {
    expect(rollBooster(booster, [], () => 0).itemId).toBe(boosterWeights(booster)[0].itemId);
    const last = boosterWeights(booster).at(-1)!.itemId;
    expect(rollBooster(booster, [], () => 0.999999999).itemId).toBe(last);
  });

  it('rembourse la moitié du prix d’un doublon', () => {
    const roll = rollBooster(booster, ['weapon:bolter-or'], () => 0);
    expect(roll).toEqual({ itemId: 'weapon:bolter-or', duplicate: true, refund: 30 });
  });
});

describe('computeLegacyImport', () => {
  it('plafonne objets puis solde', () => {
    const res = computeLegacyImport(
      {
        balance: 99999,
        purchasedIds: ['role:LIBRARIAN', 'weapon:bolter-or', 'fake', 'weapon:bolter-or'],
      },
      500,
    );
    expect(res.itemIds).toEqual(['weapon:bolter-or', 'role:LIBRARIAN']);
    expect(res.balance).toBe(500 - 60 - 340);
    expect(computeLegacyImport('garbage')).toEqual({ itemIds: [], balance: 0 });
  });
});

describe('bundle serveur', () => {
  it('server/pb_hooks/lib/economy.cjs est à jour (npm run build:hooks)', () => {
    const fresh = buildSync({
      entryPoints: ['src/economy/rules.ts'],
      bundle: true,
      format: 'cjs',
      platform: 'neutral',
      target: 'es2017',
      legalComments: 'none',
      write: false,
      logLevel: 'silent',
    }).outputFiles[0].text;
    expect(committedBundle).toBe(fresh);
  });
});
