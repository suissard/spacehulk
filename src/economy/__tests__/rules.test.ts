import { describe, expect, it } from 'vitest';
import { buildSync } from 'esbuild';
import committedBundle from '../../../server/pb_hooks/lib/economy.cjs?raw';
import { MISSIONS } from '../../game/missions';
import { SHOP_CATALOG } from '../../game/shop';
import { TUTORIAL_MISSIONS } from '../../game/tutorial';
import { SHOP_CATALOG_META } from '../catalogMeta';
import { CLASSIC_MISSION_META, TUTORIAL_MISSION_META } from '../missionMeta';
import {
  BOOSTERS,
  ECONOMY_LIMITS,
  boosterWeights,
  checkMissionEligibility,
  computeLegacyImport,
  computeServerReward,
  evaluateLegacyImportAvailability,
  evaluatePurchase,
  minRunDurationMs,
  missionOutcomeBounds,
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

describe('minRunDurationMs & missionOutcomeBounds', () => {
  it('adapte minRunMs par type de mission (tuto court, tuto combat, classique, procédural)', () => {
    const tutoShort = minRunDurationMs(parseMissionKey('tuto:tuto1')!);
    const tutoCombat = minRunDurationMs(parseMissionKey('tuto:tuto2')!);
    const classic = minRunDurationMs(parseMissionKey('classic:mission1')!);
    const procT1 = minRunDurationMs(parseMissionKey('proc:1')!);
    const procT5 = minRunDurationMs(parseMissionKey('proc:50')!);

    expect(tutoShort).toBe(10_000);
    expect(tutoCombat).toBe(20_000);
    expect(classic).toBe(45_000);
    expect(procT1).toBe(35_000);
    expect(procT5).toBe(75_000);
    expect(tutoShort).toBeLessThan(tutoCombat);
    expect(tutoCombat).toBeLessThan(procT1);
    expect(procT1).toBeLessThan(procT5);
  });

  it('écrête les valeurs absurdes sans rejeter selon les bornes de chaque contrat', () => {
    // Contrat très court sans ennemi (Tuto I : 0 ennemi, 1 Ferrailleur)
    const tuto1 = parseMissionKey('tuto:tuto1')!;
    expect(missionOutcomeBounds(tuto1)).toEqual({ maxKills: 0, maxSquad: 1, maxTurns: 60 });
    expect(
      sanitizeOutcome({ kills: 9999, salvagersAlive: 5, squadTotal: 5, turns: 9999 }, tuto1),
    ).toEqual({
      kills: 0,
      salvagersAlive: 1,
      squadTotal: 1,
      turns: 60,
    });

    // Tutoriel combat (Tuto II : objectif 2 kills + marge 3 = 5, équipe 2)
    const tuto2 = parseMissionKey('tuto:tuto2')!;
    expect(
      sanitizeOutcome({ kills: 500, salvagersAlive: 5, squadTotal: 5, turns: -4 }, tuto2),
    ).toEqual({
      kills: 5,
      salvagersAlive: 2,
      squadTotal: 2,
      turns: 1,
    });

    // Contrat classique II (Extermination : objectif 10 kills + marge 5 = 15, équipe 5)
    const mission2 = parseMissionKey('classic:mission2')!;
    expect(
      sanitizeOutcome({ kills: 1e6, salvagersAlive: 99, squadTotal: 99, turns: 999 }, mission2),
    ).toEqual({
      kills: 15,
      salvagersAlive: 5,
      squadTotal: 5,
      turns: 120,
    });

    // Contrat classique IV (Survie 6 tours : tours bornés à 10)
    const mission4 = parseMissionKey('classic:mission4')!;
    expect(sanitizeOutcome({ kills: 999, salvagersAlive: 4, squadTotal: 5, turns: 99 }, mission4)).toEqual({
      kills: missionOutcomeBounds(mission4).maxKills,
      salvagersAlive: 4,
      squadTotal: 5,
      turns: 10,
    });

    // Valeurs négatives / non numériques : ramenées aux minimums sans exception
    expect(
      sanitizeOutcome(
        { kills: -10, salvagersAlive: -2, squadTotal: Number.NaN, turns: 'oops' },
        mission2,
      ),
    ).toEqual({
      kills: 0,
      salvagersAlive: 0,
      squadTotal: 1,
      turns: 1,
    });
  });

  it('préserve intactes les valeurs normales dans les bornes', () => {
    const proc1 = parseMissionKey('proc:1')!;
    const normal = { kills: 7, salvagersAlive: 4, squadTotal: 5, turns: 9 };
    expect(sanitizeOutcome(normal, proc1)).toEqual(normal);

    const tuto4 = parseMissionKey('tuto:tuto4')!;
    const normalTuto = { kills: 2, salvagersAlive: 3, squadTotal: 3, turns: 6 };
    expect(sanitizeOutcome(normalTuto, tuto4)).toEqual(normalTuto);
  });
});

describe('computeServerReward', () => {
  it('borne les valeurs envoyées par le client', () => {
    const outcome = sanitizeOutcome({ kills: 1e9, salvagersAlive: 99, squadTotal: -3, turns: 'x' });
    expect(outcome).toEqual({
      kills: ECONOMY_LIMITS.maxKills,
      salvagersAlive: 1,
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
    expect(evaluatePurchase('skin:laiton-lourd', 10, [], []).errorCode).toBe(
      'INSUFFICIENT_FUNDS',
    );
    expect(
      evaluatePurchase('skin:laiton-lourd', 500, ['skin:laiton-lourd'], []).errorCode,
    ).toBe('ALREADY_OWNED');
    expect(evaluatePurchase('skin:chrome-directoire', 500, [], []).errorCode).toBe(
      'PREREQUISITE_MISSING',
    );
    const keys = ['proc:1', 'proc:2', 'proc:3', 'proc:4', 'proc:5'];
    expect(evaluatePurchase('skin:chrome-directoire', 500, [], keys)).toMatchObject({
      ok: true,
      price: 220,
    });
    expect(evaluatePurchase('nope', 500, [], []).errorCode).toBe('UNKNOWN_ITEM');
  });
});

describe('conteneurs scellés', () => {
  const booster = BOOSTERS[0];

  it('ne contient que des cosmétiques, les plus chers étant les plus rares', () => {
    const weights = boosterWeights(booster);
    expect(weights.every((w) => !w.itemId.startsWith('role:'))).toBe(true);
    const cheap = weights.find((w) => w.itemId === 'weapon:cuivre-usine')!;
    const rare = weights.find((w) => w.itemId === 'skin:chrome-directoire')!;
    expect(cheap.weight).toBeGreaterThan(rare.weight);
  });

  it('couvre tout le pool aux bornes du générateur', () => {
    expect(rollBooster(booster, [], () => 0).itemId).toBe(boosterWeights(booster)[0].itemId);
    const last = boosterWeights(booster).at(-1)!.itemId;
    expect(rollBooster(booster, [], () => 0.999999999).itemId).toBe(last);
  });

  it('rembourse la moitié du prix d’un doublon', () => {
    const roll = rollBooster(booster, ['weapon:cuivre-usine'], () => 0);
    expect(roll).toEqual({ itemId: 'weapon:cuivre-usine', duplicate: true, refund: 30 });
  });

  it('filtre le pool selon les prérequis quand validatedKeys est fourni (M3)', () => {
    const lvl0Weights = boosterWeights(booster, [], []);
    const lvl0Ids = lvl0Weights.map((w) => w.itemId);
    expect(lvl0Ids).not.toContain('skin:chrome-directoire');
    expect(lvl0Ids).not.toContain('weapon:bobine-cem');
    expect(lvl0Ids.length).toBeGreaterThan(0);

    // Même aux extrémités du RNG, impossible de tirer un article verrouillé au niveau 0
    for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) {
      const rolled = rollBooster(booster, [], () => r, []);
      expect(lvl0Ids).toContain(rolled.itemId);
    }

    // Une fois 5 contrats validés + Opérateur CEM débloqué, ils réapparaissent dans le pool
    const veteranKeys = ['proc:1', 'proc:2', 'proc:3', 'proc:4', 'proc:5', 'proc:6'];
    const veteranIds = boosterWeights(booster, veteranKeys, ['role:CEM_OPERATOR']).map((w) => w.itemId);
    expect(veteranIds).toContain('skin:chrome-directoire');
    expect(veteranIds).toContain('weapon:bobine-cem');
  });
});

describe('evaluateLegacyImportAvailability', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');

  it('est désactivé par défaut sans LEGACY_IMPORT_ENABLED=1', () => {
    expect(evaluateLegacyImportAvailability({}, now)).toMatchObject({
      ok: false,
      status: 403,
      code: 'LEGACY_IMPORT_DISABLED',
    });
    expect(
      evaluateLegacyImportAvailability({ enabled: '0', until: '2027-01-01' }, now),
    ).toMatchObject({
      ok: false,
      status: 403,
      code: 'LEGACY_IMPORT_DISABLED',
    });
  });

  it('refuse si LEGACY_IMPORT_UNTIL est absente, invalide ou dépassée', () => {
    expect(evaluateLegacyImportAvailability({ enabled: '1' }, now)).toMatchObject({
      ok: false,
      status: 403,
      code: 'LEGACY_IMPORT_UNTIL_INVALID',
    });
    expect(
      evaluateLegacyImportAvailability({ enabled: '1', until: 'not-a-date' }, now),
    ).toMatchObject({
      ok: false,
      status: 403,
      code: 'LEGACY_IMPORT_UNTIL_INVALID',
    });
    expect(
      evaluateLegacyImportAvailability({ enabled: '1', until: '2026-11-30' }, now),
    ).toMatchObject({
      ok: false,
      status: 410,
      code: 'LEGACY_IMPORT_EXPIRED',
    });
  });

  it('autorise uniquement si activé et avant la date limite', () => {
    expect(evaluateLegacyImportAvailability({ enabled: '1', until: '2026-12-01' }, now)).toEqual({
      ok: true,
    });
    expect(
      evaluateLegacyImportAvailability({ enabled: 'true', until: '2026-12-31T23:59:59Z' }, now),
    ).toEqual({ ok: true });
  });
});

describe('computeLegacyImport', () => {
  it('exclut les rôles, applique les prérequis de contrat et plafonne sous 500 Cr', () => {
    expect(ECONOMY_LIMITS.legacyImportCap).toBeLessThanOrEqual(500);
    // Sans contrat validé : role:CEM_OPERATOR exclu, skin:chrome-directoire verrouillé (5 contrats)
    const noMissions = computeLegacyImport(
      {
        balance: 99999,
        purchasedIds: [
          'role:CEM_OPERATOR',
          'role:TORCH_PURGER',
          'skin:chrome-directoire',
          'skin:laiton-lourd',
          'weapon:cuivre-usine',
          'fake',
          'weapon:cuivre-usine',
        ],
      },
      [],
      [],
      500,
    );
    expect(noMissions.itemIds).toEqual(['weapon:cuivre-usine', 'skin:laiton-lourd']);
    expect(noMissions.balance).toBe(500 - 60 - 80);

    // Avec 5 contrats validés : les cosmétiques débloqués deviennent éligibles, jamais les rôles
    const withMissions = computeLegacyImport(
      {
        balance: 99999,
        purchasedIds: ['role:CEM_OPERATOR', 'skin:chrome-directoire', 'weapon:cuivre-usine'],
      },
      ['proc:1', 'proc:2', 'proc:3', 'proc:4', 'proc:5'],
      [],
      500,
    );
    expect(withMissions.itemIds).toEqual(['weapon:cuivre-usine', 'skin:chrome-directoire']);
    expect(withMissions.balance).toBe(500 - 60 - 220);

    // Déjà possédé : ignoré
    const alreadyOwned = computeLegacyImport(
      { balance: 100, purchasedIds: ['weapon:cuivre-usine'] },
      [],
      ['weapon:cuivre-usine'],
      500,
    );
    expect(alreadyOwned).toEqual({ itemIds: [], balance: 100 });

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
    // Garde-fou M10 : empêcher la ré-inclusion accidentelle des cartes ASCII / palettes RGB
    // (≈ 47 Ko avec les dotations d'armes et d'armures ; cartes / palettes ajouteraient bien davantage)
    expect(committedBundle.length).toBeLessThan(55_000);
  });

  it('les métadonnées légères (missionMeta, catalogMeta) sont alignées sur MISSIONS, TUTORIAL_MISSIONS et SHOP_CATALOG (M10)', () => {
    expect(TUTORIAL_MISSION_META).toEqual(
      TUTORIAL_MISSIONS.map((m) => ({
        id: m.id,
        winType: m.winType,
        winTarget: m.winTarget,
        salvagerCount: m.salvagers.length,
        initialBlipCount: m.initialBlips.length,
        reinforcePerTurn: m.balance?.reinforcePerTurn ?? 0,
        maxActiveSpored: m.balance?.maxActiveSpored ?? 0,
        maxBlipSize: m.balance?.maxBlipSize ?? 3,
      })),
    );
    expect(CLASSIC_MISSION_META).toEqual(
      MISSIONS.map((m) => ({
        id: m.id,
        winType: m.winType,
        winTarget: m.winTarget,
        salvagerCount: m.salvagers.length,
        initialBlipCount: m.initialBlips.length,
        myceliumMother: Boolean(m.myceliumMother),
      })),
    );
    expect(SHOP_CATALOG_META).toEqual(
      SHOP_CATALOG.map((item) => ({
        id: item.id,
        category: item.category,
        name: item.name,
        price: item.price,
        ...(item.requiredLevels !== undefined ? { requiredLevels: item.requiredLevels } : {}),
        ...(item.requiredLoadout !== undefined ? { requiredLoadout: item.requiredLoadout } : {}),
        ...(item.loadoutId !== undefined ? { loadoutId: item.loadoutId } : {}),
      })),
    );
  });
});
