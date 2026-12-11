import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { fireTorchAt, killSalvager } from '../combat';
import { applyGameAction, createInitialState, salvagerMove, salvagerMoveToTile, startMission } from '../engine';
import {
  LOOT_CATALOG,
  MAX_LOOT_CREDITS_PER_MISSION,
  MAX_LOOT_ITEMS_PER_MISSION,
  computeLootCredits,
  findHitActionableLoot,
  generateMissionLoot,
  getActionableLootForSalvager,
  getExtractedLoot,
  getLootPillPosition,
  sanitizeLootList,
} from '../loot';
import { getVisibleControlIds } from '../../utils/uxHelpers';
import { getProceduralMission } from '../missions';
import { appendLocalLedger, calculateMissionReward, createEmptyEconomy, creditCurrency, parseEconomy } from '../shop';
import { buildDuelMission } from '../sim/duel';
import { TUTORIAL_MISSIONS } from '../tutorial';
import { sanitizeLootOutcome } from '../../economy/rules';
import { createStore, storeReducer } from '../../hooks/gameStore';
import { parseSavedSession, serializeGame } from '../../utils/savegame';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';
import { evaluateEndConditions } from '../victory';

const MIGRATIONS = import.meta.glob('/server/pb_migrations/*.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const ECONOMY_HOOK = import.meta.glob('/server/pb_hooks/economy.pb.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const fixedRng = () => 0.5;

describe('Axe 5a — butin récupérable sur la carte', () => {
  it('place le butin de façon 100 % déterministe par carte et par graine, en quantité bornée', () => {
    const mission = getProceduralMission(3);
    const a1 = generateMissionLoot(mission, 101);
    const a2 = generateMissionLoot(mission, 101);
    const b = generateMissionLoot(mission, 202);

    expect(a1).toEqual(a2);
    expect(a1.length).toBeGreaterThanOrEqual(2);
    expect(a1.length).toBeLessThanOrEqual(MAX_LOOT_ITEMS_PER_MISSION);
    expect(computeLootCredits(a1.map((i) => i.kind))).toBeLessThanOrEqual(MAX_LOOT_CREDITS_PER_MISSION);
    expect(a1.map((i) => `${i.x},${i.y}:${i.kind}`)).not.toEqual(
      b.map((i) => `${i.x},${i.y}:${i.kind}`),
    );

    // Aucun butin sur les arènes de duel, tutoriels ou cartes marquées noLoot
    expect(generateMissionLoot(buildDuelMission({ distance: 4, attackerCount: 2, monstrosity: 'spored' }), 42)).toEqual([]);
    expect(generateMissionLoot(TUTORIAL_MISSIONS[0], 42)).toEqual([]);
    expect(generateMissionLoot({ ...mission, noLoot: true }, 42)).toEqual([]);
  });

  it('ne consomme pas le flux PRNG de combat (rngState identique avec ou sans butin)', () => {
    const mission = REFERENCE_MISSIONS[0];
    const withLoot = applyGameAction(createInitialState(0, mission), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: 777,
    });
    const withoutLootMission = { ...mission, noLoot: true };
    const withoutLoot = applyGameAction(createInitialState(0, withoutLootMission), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: withoutLootMission,
      timerEnabled: false,
      seed: 777,
    });

    expect(withLoot.state.loot!.length).toBeGreaterThan(0);
    expect(withoutLoot.state.loot).toEqual([]);
    expect(withLoot.state.rngState).toBe(withoutLoot.state.rngState);
    expect(withLoot.state.blips).toEqual(withoutLoot.state.blips);
  });

  it('exige une action explicite (1 PA) à portée pour ramasser le butin, recharge CAP et supporte UNDO', () => {
    const baseMission = {
      ...REFERENCE_MISSIONS[0],
      loot: [
        { id: 'loot-1', kind: 'RELIC' as const, x: 5, y: 8, value: LOOT_CATALOG.RELIC.value },
        { id: 'loot-2', kind: 'CAPACITOR' as const, x: 7, y: 8, value: LOOT_CATALOG.CAPACITOR.value },
      ],
    };
    const init = startMission(createInitialState(0, baseMission), 0, false, { rng: fixedRng }, baseMission).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const closedDoorState = {
      ...init,
      salvagers: init.salvagers.map((u, idx) =>
        idx === 0 && u.d100
          ? { ...u, d100: { ...u.d100, energy: 50, maxEnergy: 100 } }
          : u,
      ),
    };

    // 0. Sas fermé entre (4,8) et (5,8) : loot-1 n'est PAS à portée tant que le sas est fermé
    expect(getActionableLootForSalvager(closedDoorState, closedDoorState.salvagers[0])).toEqual([]);
    const blockedPickup = applyGameAction(closedDoorState, { type: 'PICKUP_LOOT', lootId: 'loot-1' });
    expect(blockedPickup.state.salvagers[0].carriedLoot).toEqual([]);
    expect(blockedPickup.toast).toContain('hors de portée');

    const opened = {
      ...closedDoorState,
      doors: { ...closedDoorState.doors, [d1]: { ...closedDoorState.doors[d1], open: true } },
    };

    // 1. Sas ouvert : loot-1 (adjacent en (5,8)) est maintenant à portée, pas loot-2 (trop loin en (7,8))
    const actionable = getActionableLootForSalvager(opened, opened.salvagers[0]);
    expect(actionable.map((i) => i.id)).toEqual(['loot-1']);
    expect(getVisibleControlIds(opened, false).has('pickup-loot')).toBe(true);
    const pillPos = getLootPillPosition(opened, actionable[0]);
    expect(findHitActionableLoot(pillPos.x, pillPos.y, opened, actionable)[0]?.id).toBe('loot-1');

    // 2. Déplacement sur (5,8) ne ramasse PLUS automatiquement le butin
    const moveRes = salvagerMove(opened, 'FWD', { rng: fixedRng });
    expect(moveRes.state.salvagers[0].x).toBe(5);
    expect(moveRes.state.salvagers[0].ap).toBe(3);
    expect(moveRes.state.salvagers[0].carriedLoot).toEqual([]);
    expect(moveRes.state.loot).toHaveLength(2);

    // 3. Action explicite PICKUP_LOOT (1 PA) ramasse loot-1 sur la case
    const pickup1 = applyGameAction(moveRes.state, { type: 'PICKUP_LOOT', lootId: 'loot-1' });
    expect(pickup1.state.salvagers[0].ap).toBe(2);
    expect(pickup1.state.salvagers[0].carriedLoot).toHaveLength(1);
    expect(pickup1.state.salvagers[0].carriedLoot?.[0].kind).toBe('RELIC');
    expect(pickup1.state.loot).toHaveLength(1);
    expect(pickup1.sounds).toContain('PING');
    expect(pickup1.toast).toContain('Relique technique');
    expect(pickup1.state.logs[0].msg).toContain('Relique technique');

    // 4. Déplacement multi-cases vers (6,8) (adjacent à loot-2 en (7,8)) puis PICKUP_LOOT recharge +15 ÉN
    const multiRes = salvagerMoveToTile(pickup1.state, 6, 8, { rng: fixedRng });
    expect(multiRes.state.salvagers[0].x).toBe(6);
    expect(multiRes.state.salvagers[0].ap).toBe(1);
    expect(multiRes.state.loot).toHaveLength(1);
    const pickup2 = applyGameAction(multiRes.state, { type: 'PICKUP_LOOT' });
    expect(pickup2.state.salvagers[0].ap).toBe(0);
    expect(pickup2.state.salvagers[0].carriedLoot).toHaveLength(2);
    expect(pickup2.state.salvagers[0].d100?.energy).toBe(65);
    expect(pickup2.state.loot).toEqual([]);

    // 5. UNDO via storeReducer restaure le butin au sol et les PA dépensés
    let store = createStore(opened);
    store = storeReducer(store, { kind: 'GAME', action: { type: 'PICKUP_LOOT', lootId: 'loot-1' }, now: 100 });
    expect(store.game.salvagers[0].carriedLoot).toHaveLength(1);
    expect(store.game.salvagers[0].ap).toBe(3);
    expect(store.game.loot).toHaveLength(1);
    store = storeReducer(store, { kind: 'UNDO' });
    expect(store.game.salvagers[0].carriedLoot).toEqual([]);
    expect(store.game.salvagers[0].ap).toBe(4);
    expect(store.game.loot).toHaveLength(2);
  });

  it('ne crédite que le butin rapporté par les survivants sur victoire et perd le reste', () => {
    const mission = {
      ...REFERENCE_MISSIONS[0],
      loot: [
        { id: 'l1', kind: 'RELIC' as const, x: 5, y: 8, value: 18 },
        { id: 'l2', kind: 'SAMPLE' as const, x: 6, y: 8, value: 10 },
        { id: 'l3', kind: 'CAPACITOR' as const, x: 7, y: 8, value: 8 },
      ],
    };
    const base = startMission(createInitialState(0, mission), 0, false, { rng: fixedRng }, mission).state;

    // Lask (m1) porte RELIC, Gordo (m3) porte SAMPLE, CAPACITOR reste au sol (non récupéré)
    const carriedState = {
      ...base,
      loot: [mission.loot[2]],
      salvagers: base.salvagers.map((u) => {
        if (u.id === 'm1') return { ...u, carriedLoot: [mission.loot[0]] };
        if (u.id === 'm3') return { ...u, carriedLoot: [mission.loot[1]] };
        return u;
      }),
    };

    // Gordo tombe au combat : son SAMPLE est perdu
    const afterGordoDeath = killSalvager(carriedState, 'm3', 'abattu au test').state;
    expect(afterGordoDeath.salvagers.find((u) => u.id === 'm3')?.carriedLoot).toEqual([]);

    // Victoire via Purge par Zora : seule la RELIC de Lask (survivant) est extraite ; SAMPLE (mort) et CAPACITOR (au sol) sont perdus
    const doorKey = getEdgeKey(15, 2, 15, 3);
    const readyToWin = {
      ...afterGordoDeath,
      doors: { ...afterGordoDeath.doors, [doorKey]: { ...afterGordoDeath.doors[doorKey], open: true } },
      salvagers: afterGordoDeath.salvagers.map((u) =>
        u.id === 'm2' ? { ...u, x: 15, y: 3, dir: 0 as const, ap: 4, ammo: 6 } : u,
      ),
    };
    const won = fireTorchAt(readyToWin, 'm2', 15, 2, { rng: fixedRng }).state;
    expect(won.phase).toBe('GAMEOVER');
    expect(won.gameOver?.victory).toBe(true);

    const extracted = getExtractedLoot(won);
    expect(extracted.kinds).toEqual(['RELIC']);
    expect(extracted.totalCredits).toBe(18);

    // En cas d'échec (repli sans objectif après perte du chalumeau ou abandon), même avec Lask vivant portant RELIC, 0 butin est crédité
    const afterZoraDeath = killSalvager(carriedState, 'm2', 'tombée au test').state;
    expect(afterZoraDeath.phase).toBe('SALVAGERS');
    expect(afterZoraDeath.objectiveImpossible).toBe(true);
    const lost = evaluateEndConditions(afterZoraDeath, { type: 'MOVE' });
    expect(lost.phase).toBe('GAMEOVER');
    expect(lost.gameOver?.victory).toBe(false);
    expect(lost.gameOver?.outcome).toBe('FAILED_EXTRACTED');
    expect(getExtractedLoot(lost)).toEqual({ items: [], kinds: [], totalCredits: 0 });
  });

  it('trace le butin dans le registre local et respecte les bornes/migrations serveur', () => {
    // 1. Registre local (EconomyData.ledger)
    const reward = calculateMissionReward({
      isProcedural: true,
      tier: 1,
      isFirstClear: true,
      kills: 2,
      salvagersAlive: 5,
      squadTotal: 5,
    });
    let econ = creditCurrency(createEmptyEconomy(), reward.total);
    econ = appendLocalLedger(econ, {
      reason: 'mission',
      delta: reward.total,
      refId: 'proc:1',
    });
    const lootItems = sanitizeLootList(['RELIC', 'SAMPLE', 'INVALID', 'CAPACITOR', 'RELIC', 'SAMPLE']);
    expect(lootItems).toHaveLength(MAX_LOOT_ITEMS_PER_MISSION);
    const lootCredits = computeLootCredits(lootItems);
    econ = creditCurrency(econ, lootCredits);
    econ = appendLocalLedger(econ, {
      reason: 'loot',
      delta: lootCredits,
      refId: 'proc:1',
      detail: 'Butin test',
    });

    const reparsed = parseEconomy(JSON.stringify(econ));
    expect(reparsed.balance).toBe(reward.total + lootCredits);
    expect(reparsed.ledger).toHaveLength(2);
    expect(reparsed.ledger?.[1]).toMatchObject({
      reason: 'loot',
      delta: lootCredits,
      refId: 'proc:1',
      balanceAfter: reward.total + lootCredits,
    });

    // 2. Garde-fous serveur
    expect(sanitizeLootOutcome({ loot: ['RELIC', 'SAMPLE'] }, { key: 'tuto:tuto1', kind: 'tutorial', tier: 1 }, 1)).toEqual([]);
    expect(sanitizeLootOutcome({ loot: ['RELIC', 'SAMPLE'] }, { key: 'proc:1', kind: 'procedural', tier: 1 }, 0)).toEqual([]);
    expect(sanitizeLootOutcome({ loot: ['RELIC', 'SAMPLE'] }, { key: 'proc:1', kind: 'procedural', tier: 1 }, 3)).toEqual(['RELIC', 'SAMPLE']);

    // 3. Vérifie que le hook PocketBase et sa migration tracent `reason: 'loot'`
    const hookSrc = Object.values(ECONOMY_HOOK)[0] ?? '';
    expect(hookSrc).toContain("reason: 'loot'");
    expect(hookSrc).toContain('sanitizeLootOutcome');
    const hasLootMigration = Object.entries(MIGRATIONS).some(
      ([file, src]) => file.includes('loot') && src.includes('ledger') && src.includes("'loot'"),
    );
    expect(hasLootMigration).toBe(true);
  });

  it('préserve la sauvegarde v4 et la non-régression d’un contrat sans butin', () => {
    const noLootMission = { ...REFERENCE_MISSIONS[2], noLoot: true };
    const base = startMission(createInitialState(2, noLootMission), 2, false, { rng: fixedRng }, noLootMission).state;
    expect(base.loot).toEqual([]);
    expect(base.blackBoxPos).toEqual(REFERENCE_MISSIONS[2].blackBoxPos);

    const raw = serializeGame(base, 1_700_000_000_000);
    const parsed = parseSavedSession(raw);
    expect(parsed?.game.loot).toEqual([]);
    expect(parsed?.game.blackBoxPos).toEqual(REFERENCE_MISSIONS[2].blackBoxPos);
  });
});
