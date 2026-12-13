import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PROGRESSION_STORAGE_KEY,
  clearProgressionStats,
  createEmptyProgression,
  getCompletedLevelsCount,
  recordMissionVictory,
  type ProgressionData,
} from '../../domain/progression';
import { SQUAD_ARMOR_STORAGE_KEY } from '../../game/armors';
import {
  INDIVIDUAL_ROSTER_STORAGE_KEY,
  assignPoolIndividualToSlot,
  createDefaultIndividualsState,
  rotateIndividualPool,
} from '../../game/individuals';
import { PLAYED_CATALOG_SEEDS_KEY } from '../../game/missionSelector';
import { RESOURCE_STORAGE_KEY, addExtractedResources, createEmptyResourceState } from '../../game/resources';
import { ECONOMY_STORAGE_KEY, createEmptyEconomy } from '../../game/shop';
import { SQUAD_LOADOUT_STORAGE_KEY } from '../../game/squad';
import { SQUAD_PRESETS_STORAGE_KEY, upsertSquadPreset } from '../../game/squadPresets';
import { VETERAN_STORAGE_KEY, createEmptyVeteranState, recordCombatData } from '../../game/veterans';
import { GameProvider } from '../../hooks/useGame';
import { PAINT_STORAGE_KEY, createDefaultSquadPaintConfig } from '../../paint/storage';
import { PwaProvider } from '../../pwa/usePwa';
import { AUDIO_ENABLED_STORAGE_KEY, ONBOARDING_STORAGE_KEY } from '../../storage/uiStorage';
import {
  CAMPAIGN_CURVE_CONFIG_KEY,
  CAMPAIGN_INDEX_KEY,
  DIFFICULTY_LADDER_KEY,
  UNLOCK_ALL_UI_KEY,
  USE_SEED_CATALOG_KEY,
} from '../../utils/preferences';
import { SAVE_KEY } from '../../utils/savegame';
import { SettingsPage } from '../../pages/SettingsPage';
import {
  ALL_RESET_DOMAINS,
  PRESERVED_PREFERENCE_KEYS,
  RESET_CONFIRMATION_WORD,
  buildPlayerBackupSnapshot,
  executeGranularReset,
  isResetConfirmationValid,
  serializePlayerBackup,
  type GranularResetStorageLike,
  type ResetDomain,
} from '../granularReset';
import {
  LOCAL_ARMOR_STOCK_KEY,
  MISSION_RUN_STORAGE_KEY,
  PENDING_COMPLETIONS_STORAGE_KEY,
  resolveDoc,
  type LocalDocMeta,
  type SyncEnvelope,
  type SyncKind,
  type SyncPayloads,
} from '../syncMerge';

interface FakeBackendState {
  reachable: boolean;
  walletBalance: number;
  walletTotalEarned: number;
  inventory: string[];
  kits: Record<string, number>;
  armors: Record<string, number>;
  validatedMissions: string[];
  docs: Partial<Record<SyncKind, SyncEnvelope<SyncPayloads[SyncKind]>>>;
}

function createMemoryStorage(initial: Record<string, string>): {
  map: Map<string, string>;
  storage: GranularResetStorageLike;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    storage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    },
  };
}

function makeRichFixtures() {
  let prog = createEmptyProgression();
  prog = recordMissionVictory(prog, {
    missionKey: 'proc:1',
    missionNumber: 1,
    turns: 6,
    kills: 8,
    salvagersAlive: 5,
    completedAt: '2026-12-10T10:00:00Z',
  });
  prog = recordMissionVictory(prog, {
    missionKey: 'proc:2',
    missionNumber: 2,
    turns: 7,
    kills: 10,
    salvagersAlive: 4,
    completedAt: '2026-12-11T10:00:00Z',
  });

  const vet = recordCombatData(createEmptyVeteranState(), 85, true).next;
  const baseInd = rotateIndividualPool(createDefaultIndividualsState(42), 6, 1);
  const individuals = assignPoolIndividualToSlot(baseInd, 'L', baseInd.pool[0].id);
  const paint = createDefaultSquadPaintConfig();
  paint.salvagers.L = { ...paint.salvagers.L, name: 'Capitaine Korr' };

  const presetRes = upsertSquadPreset([], {
    name: 'Escouade Purge',
    loadouts: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
    armors: { L: 'MEDIUM', Z: 'HEAVY' },
  });
  const presets = 'error' in presetRes ? [] : presetRes.presets;

  const resources = addExtractedResources(createEmptyResourceState(), [
    { kind: 'RELIC', rarity: 'RARE' },
  ]).next;

  const economy = {
    ...createEmptyEconomy(),
    balance: 250,
    totalEarned: 600,
    purchasedIds: ['skin:laiton-lourd'],
  };

  const initialStorage: Record<string, string> = {
    // Données de jeu (réinitialisables par domaine)
    [PROGRESSION_STORAGE_KEY]: JSON.stringify(prog),
    [PLAYED_CATALOG_SEEDS_KEY]: JSON.stringify([1, 2, 11]),
    [CAMPAIGN_INDEX_KEY]: '14',
    [SAVE_KEY]: JSON.stringify({ version: 2, active: true }),
    [MISSION_RUN_STORAGE_KEY]: JSON.stringify({ token: 'tok-abc', missionKey: 'proc:2' }),
    [PENDING_COMPLETIONS_STORAGE_KEY]: JSON.stringify([{ token: 'tok-p' }]),
    [ECONOMY_STORAGE_KEY]: JSON.stringify(economy),
    [LOCAL_ARMOR_STOCK_KEY]: JSON.stringify({ HEAVY: 2 }),
    [RESOURCE_STORAGE_KEY]: JSON.stringify(resources),
    [SQUAD_LOADOUT_STORAGE_KEY]: JSON.stringify({ L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' }),
    [SQUAD_ARMOR_STORAGE_KEY]: JSON.stringify({ L: 'HEAVY', Z: 'HEAVY' }),
    [PAINT_STORAGE_KEY]: JSON.stringify(paint),
    [INDIVIDUAL_ROSTER_STORAGE_KEY]: JSON.stringify(individuals),
    [VETERAN_STORAGE_KEY]: JSON.stringify(vet),
    [SQUAD_PRESETS_STORAGE_KEY]: JSON.stringify(presets),
    // Préférences & réglages (JAMAIS touchés)
    terranullius_ai_speed_v1: '4',
    terranullius_timer_seconds_v1: '300',
    terranullius_timer_enabled_v1: '1',
    terranullius_clean_mode_v1: 'on',
    [AUDIO_ENABLED_STORAGE_KEY]: 'false',
    [UNLOCK_ALL_UI_KEY]: '1',
    [USE_SEED_CATALOG_KEY]: '1',
    [CAMPAIGN_CURVE_CONFIG_KEY]: JSON.stringify({ tierStepMaps: 25 }),
    [DIFFICULTY_LADDER_KEY]: JSON.stringify([
      { key: 'a', label: 'A', minDanger: 10 },
      { key: 'b', label: 'B', minDanger: 40 },
      { key: 'c', label: 'C', minDanger: 70 },
    ]),
    [ONBOARDING_STORAGE_KEY]: '1',
  };

  return { prog, vet, individuals, paint, presets, resources, economy, initialStorage };
}

function createFakeHarness(options: { isConnected: boolean; reachable?: boolean }) {
  const fx = makeRichFixtures();
  const { map, storage } = createMemoryStorage(fx.initialStorage);

  const localDocs: SyncPayloads = {
    progression: fx.prog,
    squad_loadout: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
    paint: fx.paint,
    individuals: fx.individuals,
    veterans: fx.vet,
  };
  const localMeta: Record<SyncKind, LocalDocMeta> = {
    progression: { updatedAt: 1000, dirty: false },
    squad_loadout: { updatedAt: 1000, dirty: false },
    paint: { updatedAt: 1000, dirty: false },
    individuals: { updatedAt: 1000, dirty: false },
    veterans: { updatedAt: 1000, dirty: false },
  };

  const backend: FakeBackendState = {
    reachable: options.reachable ?? true,
    walletBalance: 250,
    walletTotalEarned: 600,
    inventory: ['skin:laiton-lourd'],
    kits: { TORCH_PURGER: 3 },
    armors: { HEAVY: 2 },
    validatedMissions: ['proc:1', 'proc:2'],
    docs: {
      progression: { v: 1, updatedAt: 1000, payload: fx.prog },
      squad_loadout: { v: 1, updatedAt: 1000, payload: localDocs.squad_loadout },
      paint: { v: 1, updatedAt: 1000, payload: fx.paint },
      individuals: { v: 1, updatedAt: 1000, payload: fx.individuals },
      veterans: { v: 1, updatedAt: 1000, payload: fx.vet },
    },
  };

  const localSideEffects = {
    campaignIndexCleared: false,
    squadArmorsCleared: false,
    resourcesReset: false,
    combatReportReset: false,
    localEconomyResetDomains: [] as ResetDomain[],
  };

  const resetServerEconomy = async (domains: readonly ResetDomain[]) => {
    if (!backend.reachable) {
      return { ok: false, message: 'Serveur injoignable : échec réseau simulé.' };
    }
    if (domains.includes('economy')) {
      backend.walletBalance = 0;
      backend.walletTotalEarned = 0;
      backend.inventory = [];
      backend.kits = {};
      backend.armors = {};
    } else if (domains.includes('stats')) {
      backend.walletTotalEarned = 0;
    }
    if (domains.includes('progression')) {
      backend.validatedMissions = [];
    }
    return { ok: true };
  };

  const commitResetDocs = async (patches: Partial<SyncPayloads>, resetAt: number) => {
    if (options.isConnected && !backend.reachable) {
      return {
        ok: false as const,
        message: 'Serveur injoignable : synchronisation impossible.',
      };
    }
    for (const kind of Object.keys(patches) as SyncKind[]) {
      const payload = patches[kind] as SyncPayloads[typeof kind];
      if (options.isConnected) {
        backend.docs[kind] = { v: 1, updatedAt: resetAt, resetAt, payload };
      }
      (localDocs as Record<SyncKind, unknown>)[kind] = payload;
      localMeta[kind] = { updatedAt: resetAt, dirty: false, resetAt };
      if (kind === 'progression') map.set(PROGRESSION_STORAGE_KEY, JSON.stringify(payload));
      if (kind === 'squad_loadout') {
        if (payload === null) map.delete(SQUAD_LOADOUT_STORAGE_KEY);
        else map.set(SQUAD_LOADOUT_STORAGE_KEY, JSON.stringify(payload));
      }
      if (kind === 'paint') map.set(PAINT_STORAGE_KEY, JSON.stringify(payload));
      if (kind === 'individuals') map.set(INDIVIDUAL_ROSTER_STORAGE_KEY, JSON.stringify(payload));
      if (kind === 'veterans') map.set(VETERAN_STORAGE_KEY, JSON.stringify(payload));
    }
    return { ok: true as const };
  };

  const run = (domains: readonly ResetDomain[], confirmation: string, nowTs = 5000) =>
    executeGranularReset({
      domains,
      confirmation,
      isConnected: options.isConnected,
      isServerReachable: backend.reachable,
      current: { progression: localDocs.progression, veterans: localDocs.veterans },
      now: () => nowTs,
      storage,
      resetServerEconomy,
      commitResetDocs,
      applyLocalEffects: {
        clearCampaignIndex: () => {
          localSideEffects.campaignIndexCleared = true;
        },
        clearSquadArmors: () => {
          localSideEffects.squadArmorsCleared = true;
        },
        resetResourceState: () => {
          localSideEffects.resourcesReset = true;
        },
        resetCombatDataReport: () => {
          localSideEffects.combatReportReset = true;
        },
        resetLocalEconomyDomains: (ds) => {
          localSideEffects.localEconomyResetDomains.push(...ds);
        },
      },
    });

  return { fx, map, localDocs, localMeta, backend, localSideEffects, run };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Remise à zéro granulaire — isolation par domaine, confirmation et préférences', () => {
  it('exige exactement la saisie du mot EFFACER et au moins un domaine coché', async () => {
    expect(isResetConfirmationValid('')).toBe(false);
    expect(isResetConfirmationValid('effacer')).toBe(false);
    expect(isResetConfirmationValid('EFFACE')).toBe(false);
    expect(isResetConfirmationValid('OUI')).toBe(false);
    expect(isResetConfirmationValid(RESET_CONFIRMATION_WORD)).toBe(true);
    expect(isResetConfirmationValid(' EFFACER ')).toBe(true);

    const h = createFakeHarness({ isConnected: true });
    const badWord = await h.run(['progression'], 'effacer');
    expect(badWord.ok).toBe(false);
    expect(Object.keys(h.localDocs.progression.completed)).toHaveLength(2);
    expect(h.backend.validatedMissions).toHaveLength(2);

    const emptyDomains = await h.run([], 'EFFACER');
    expect(emptyDomains.ok).toBe(false);
  });

  it('efface UNIQUEMENT la Progression sans toucher à l’Économie, l’Escouade ni aux préférences', async () => {
    const h = createFakeHarness({ isConnected: true });
    const res = await h.run(['progression'], 'EFFACER');
    expect(res.ok).toBe(true);

    // Progression effacée (local + serveur)
    expect(h.localDocs.progression.completed).toEqual({});
    expect(h.backend.validatedMissions).toEqual([]);
    expect(h.map.has(PLAYED_CATALOG_SEEDS_KEY)).toBe(false);
    expect(h.map.has(CAMPAIGN_INDEX_KEY)).toBe(false);
    expect(h.map.has(SAVE_KEY)).toBe(false);
    expect(h.localSideEffects.campaignIndexCleared).toBe(true);

    // Économie intacte
    expect(h.backend.walletBalance).toBe(250);
    expect(h.backend.inventory).toEqual(['skin:laiton-lourd']);
    expect(h.map.has(ECONOMY_STORAGE_KEY)).toBe(true);
    expect(h.map.has(RESOURCE_STORAGE_KEY)).toBe(true);

    // Escouade intacte
    expect(h.localDocs.squad_loadout).toEqual({ L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' });
    expect(h.localDocs.veterans.totalData).toBe(85);
    expect(h.map.has(SQUAD_PRESETS_STORAGE_KEY)).toBe(true);
    expect(h.map.has(SQUAD_ARMOR_STORAGE_KEY)).toBe(true);

    // Préférences intactes
    for (const key of PRESERVED_PREFERENCE_KEYS) {
      expect(h.map.get(key)).toBe(h.fx.initialStorage[key]);
    }
  });

  it('efface UNIQUEMENT l’Économie sans toucher à la Progression, l’Escouade ni aux préférences', async () => {
    const h = createFakeHarness({ isConnected: true });
    const res = await h.run(['economy'], 'EFFACER');
    expect(res.ok).toBe(true);

    // Économie effacée (local + serveur)
    expect(h.backend.walletBalance).toBe(0);
    expect(h.backend.walletTotalEarned).toBe(0);
    expect(h.backend.inventory).toEqual([]);
    expect(h.backend.kits).toEqual({});
    expect(h.backend.armors).toEqual({});
    expect(h.map.has(ECONOMY_STORAGE_KEY)).toBe(false);
    expect(h.map.has(LOCAL_ARMOR_STOCK_KEY)).toBe(false);
    expect(h.map.has(RESOURCE_STORAGE_KEY)).toBe(false);
    expect(h.localSideEffects.resourcesReset).toBe(true);

    // Progression & Escouade intactes
    expect(getCompletedLevelsCount(h.localDocs.progression)).toBe(2);
    expect(h.backend.validatedMissions).toEqual(['proc:1', 'proc:2']);
    expect(h.map.get(CAMPAIGN_INDEX_KEY)).toBe('14');
    expect(h.localDocs.squad_loadout).toEqual({ L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' });
    expect(h.localDocs.veterans.totalData).toBe(85);
    expect(h.map.has(SQUAD_PRESETS_STORAGE_KEY)).toBe(true);
  });

  it('efface UNIQUEMENT l’Escouade sans toucher à la Progression ni à l’Économie', async () => {
    const h = createFakeHarness({ isConnected: true });
    const res = await h.run(['squad'], 'EFFACER');
    expect(res.ok).toBe(true);

    // Escouade effacée
    expect(h.localDocs.squad_loadout).toBeNull();
    expect(h.localDocs.veterans.totalData).toBe(0);
    expect(h.localDocs.veterans.baseLevel).toBe(0);
    expect(h.localDocs.paint.salvagers.L.name).not.toBe('Capitaine Korr');
    expect(h.map.has(SQUAD_PRESETS_STORAGE_KEY)).toBe(false);
    expect(h.map.has(SQUAD_ARMOR_STORAGE_KEY)).toBe(false);
    expect(h.localSideEffects.squadArmorsCleared).toBe(true);

    // Progression & Économie intactes
    expect(getCompletedLevelsCount(h.localDocs.progression)).toBe(2);
    expect(h.backend.validatedMissions).toEqual(['proc:1', 'proc:2']);
    expect(h.backend.walletBalance).toBe(250);
    expect(h.backend.inventory).toEqual(['skin:laiton-lourd']);
  });

  it('efface UNIQUEMENT les Statistiques (records, compteurs, totalEarned) tout en conservant les déblocages et le solde', async () => {
    const h = createFakeHarness({ isConnected: true });
    const res = await h.run(['stats'], 'EFFACER');
    expect(res.ok).toBe(true);

    // Records & compteurs remis à zéro
    expect(h.localDocs.progression.completed['proc:1'].completions).toBe(0);
    expect(h.localDocs.progression.completed['proc:1'].bestTurns).toBe(0);
    expect(h.localDocs.progression.completed['proc:1'].bestKills).toBe(0);
    expect(h.localDocs.veterans.missionsRecorded).toBe(0);
    expect(h.backend.walletTotalEarned).toBe(0);

    // Déblocages, progression, solde, inventaire et niveau vétéran conservés !
    expect(getCompletedLevelsCount(h.localDocs.progression)).toBe(2);
    expect(h.backend.validatedMissions).toEqual(['proc:1', 'proc:2']);
    expect(h.backend.walletBalance).toBe(250);
    expect(h.backend.inventory).toEqual(['skin:laiton-lourd']);
    expect(h.localDocs.veterans.totalData).toBe(85);
    expect(h.map.get(CAMPAIGN_INDEX_KEY)).toBe('14');

    // Une nouvelle victoire après effacement des stats repart proprement (bestTurns = 4, pas 0)
    const afterWin = recordMissionVictory(h.localDocs.progression, {
      missionKey: 'proc:1',
      missionNumber: 1,
      turns: 4,
      kills: 6,
      salvagersAlive: 5,
    });
    expect(afterWin.completed['proc:1'].bestTurns).toBe(4);
    expect(afterWin.completed['proc:1'].completions).toBe(1);
    expect(clearProgressionStats(afterWin).completed['proc:1'].bestTurns).toBe(0);
  });

  it('efface TOUT en cumul tout en préservant les préférences UI et le catalogue de seeds', async () => {
    const h = createFakeHarness({ isConnected: true });
    const res = await h.run(ALL_RESET_DOMAINS, 'EFFACER');
    expect(res.ok).toBe(true);

    expect(h.localDocs.progression.completed).toEqual({});
    expect(h.localDocs.squad_loadout).toBeNull();
    expect(h.localDocs.veterans.totalData).toBe(0);
    expect(h.backend.walletBalance).toBe(0);
    expect(h.backend.inventory).toEqual([]);
    expect(h.backend.validatedMissions).toEqual([]);
    expect(h.map.has(PLAYED_CATALOG_SEEDS_KEY)).toBe(false);
    expect(h.map.has(CAMPAIGN_INDEX_KEY)).toBe(false);
    expect(h.map.has(SQUAD_PRESETS_STORAGE_KEY)).toBe(false);

    // Toutes les préférences UI et la courbe/échelle sont intactes
    for (const key of PRESERVED_PREFERENCE_KEYS) {
      expect(h.map.get(key)).toBe(h.fx.initialStorage[key]);
    }
  });
});

describe('Cohérence PocketBase — anti-résurrection au pull et échec propre hors ligne', () => {
  it('garantit qu’aucune donnée effacée ne ressuscite lors d’un pull (même appareil ou appareil en retard)', async () => {
    const h = createFakeHarness({ isConnected: true });
    const preResetProgression: ProgressionData = h.fx.prog;
    const preResetVeterans = h.fx.vet;

    // 1. Remise à zéro complète à t = 5000
    const res = await h.run(ALL_RESET_DOMAINS, 'EFFACER', 5000);
    expect(res.ok).toBe(true);

    // 2. Pull ultérieur sur le MÊME appareil : rien ne ressuscite
    const sameDeviceProg = resolveDoc(
      'progression',
      h.localDocs.progression,
      h.localMeta.progression,
      h.backend.docs.progression as SyncEnvelope<ProgressionData>,
      true,
    );
    expect(sameDeviceProg.value.completed).toEqual({});
    expect(sameDeviceProg.push).toBe(false);

    // 3. Pull depuis un SECOND appareil en retard (possédant encore l'ancienne progression à t = 1000)
    const staleDeviceProg = resolveDoc(
      'progression',
      preResetProgression,
      { updatedAt: 1000, dirty: true },
      h.backend.docs.progression as SyncEnvelope<ProgressionData>,
      true,
    );
    expect(staleDeviceProg.value.completed).toEqual({});
    expect(staleDeviceProg.changedLocally).toBe(true);
    expect(staleDeviceProg.push).toBe(false);
    expect(staleDeviceProg.resetAt).toBe(5000);

    // Idem pour les vétérans (auparavant fusionnés par max sans perte)
    const staleDeviceVet = resolveDoc(
      'veterans',
      preResetVeterans,
      { updatedAt: 1000, dirty: true },
      h.backend.docs.veterans as SyncEnvelope<SyncPayloads['veterans']>,
      true,
    );
    expect(staleDeviceVet.value.totalData).toBe(0);
    expect(staleDeviceVet.value.baseLevel).toBe(0);
    expect(staleDeviceVet.changedLocally).toBe(true);
    expect(staleDeviceVet.push).toBe(false);

    // 4. Une nouvelle victoire jouée APRÈS la remise à zéro (t = 6000) est bien synchronisée normalement
    const postResetWin = recordMissionVictory(createEmptyProgression(), {
      missionKey: 'proc:9',
      missionNumber: 9,
      turns: 5,
      kills: 4,
      salvagersAlive: 5,
    });
    const afterNewWin = resolveDoc(
      'progression',
      postResetWin,
      { updatedAt: 6000, dirty: true, resetAt: 5000 },
      h.backend.docs.progression as SyncEnvelope<ProgressionData>,
      true,
    );
    expect(Object.keys(afterNewWin.value.completed)).toEqual(['proc:9']);
    expect(afterNewWin.push).toBe(true);
  });

  it('échoue proprement si le backend PocketBase est injoignable sans rien effacer en local', async () => {
    const h = createFakeHarness({ isConnected: true, reachable: false });
    const snapshotBefore = new Map(h.map);

    const res = await h.run(ALL_RESET_DOMAINS, 'EFFACER');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain('injoignable');
    }

    // Zéro divergence : aucune clé locale ni aucun état mémoire n'a été effacé
    expect(Object.keys(h.localDocs.progression.completed)).toHaveLength(2);
    expect(h.localDocs.veterans.totalData).toBe(85);
    expect(h.localSideEffects.campaignIndexCleared).toBe(false);
    expect(h.localSideEffects.resourcesReset).toBe(false);
    expect(h.localSideEffects.squadArmorsCleared).toBe(false);
    for (const [k, v] of snapshotBefore.entries()) {
      expect(h.map.get(k)).toBe(v);
    }
  });

  it('génère un export JSON de sauvegarde complet et sans jeton sensible', () => {
    const fx = makeRichFixtures();
    const { storage } = createMemoryStorage(fx.initialStorage);
    const snap = buildPlayerBackupSnapshot({
      progression: fx.prog,
      campaignIndex: 14,
      economy: fx.economy,
      resources: fx.resources,
      squadLoadouts: { L: 'FOREMAN_CUTTER' },
      squadArmors: { L: 'HEAVY' },
      paintConfig: fx.paint,
      individualsState: fx.individuals,
      veteranState: fx.vet,
      presets: fx.presets,
      storage,
      nowIso: '2026-12-12T12:00:00.000Z',
    });
    const json = serializePlayerBackup(snap);
    const parsed = JSON.parse(json) as typeof snap;
    expect(parsed.schema).toBe('terra-nullius-backup');
    expect(parsed.campaignIndex).toBe(14);
    expect(parsed.playedCatalogSeeds).toEqual([1, 2, 11]);
    expect(parsed.economy.balance).toBe(250);
    expect(parsed.squad.presets).toHaveLength(1);
    expect(json).not.toContain('tok-abc');
  });

  it('SettingsPage rend la Zone de danger avec les 5 cases, l’export JSON, la saisie EFFACER et des labels accessibles', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/parametres'] },
        createElement(PwaProvider, null, createElement(GameProvider, null, createElement(SettingsPage))),
      ),
    );

    expect(html).toContain('data-danger-zone="true"');
    expect(html).toContain('Zone de danger');
    expect(html).toContain('Opération irréversible');
    expect(html).toContain('data-backup-export="true"');
    expect(html).toContain('EFFACER');
    expect(html).toContain('seed_catalog.json');

    for (const id of [
      'reset-domain-progression',
      'reset-domain-economy',
      'reset-domain-squad',
      'reset-domain-stats',
      'reset-domain-all',
      'danger-reset-confirm',
    ]) {
      expect(html).toContain(`for="${id}"`);
      expect(html).toContain(`id="${id}"`);
    }
    // Bouton désactivé tant que rien n'est coché et que EFFACER n'est pas saisi
    expect(html).toMatch(/data-reset-submit="true"[^>]*disabled=""|disabled=""[^>]*data-reset-submit="true"/);
  });
});
