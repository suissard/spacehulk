import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { settleKits } from '../../economy/kits';
import { survivingKitsOf } from '../../economy/deployment';
import { createDefaultIndividualsState } from '../../game/individuals';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { createEmptyEconomy } from '../../game/shop';
import type { ArmorId, LoadoutId, MissionDef } from '../../game/types';
import { createDefaultSquadPaintConfig } from '../../paint/storage';
import { createEmptyProgression } from '../../utils/progression';

const STANDARD_MISSION = REFERENCE_MISSIONS.find(
  (m) => !m.isTutorial && m.winType !== 'PURGE_ROOM',
) as MissionDef;

const PURGE_MISSION = REFERENCE_MISSIONS.find((m) => m.winType === 'PURGE_ROOM') as MissionDef;

async function runStartMissionScenario(params: {
  mission: MissionDef;
  squadLoadouts: Record<string, LoadoutId>;
  squadArmors: Partial<Record<string, ArmorId>> | null;
  kitStock: Partial<Record<LoadoutId, number>>;
  armorStock: Partial<Record<ArmorId, number>>;
}) {
  const startMissionServerMock = vi.fn();
  const reserveLocalArmorsMock = vi.fn();
  const notifyMock = vi.fn();
  const unlockedProgression = {
    version: 1 as const,
    completed: Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `proc:${i + 1}`,
        {
          missionKey: `proc:${i + 1}`,
          bestTurns: 5,
          bestKills: 5,
          bestSalvagersAlive: 5,
          completions: 1,
          lastCompletedAt: '2026-12-05T10:00:00Z',
        },
      ]),
    ),
  };
  const economy = {
    ...createEmptyEconomy(),
    purchasedIds: [
      'role:ROTARY_AUTOCANNON',
      'role:TORCH_PURGER',
      'role:BREACH_SAW',
      'role:CEM_OPERATOR',
      'role:SWARM_MISSILES',
    ],
  };

  vi.doMock('../useUiOverlayContext', () => ({
    writeOnboardingSeen: vi.fn(),
    useUiOverlay: () => ({
      cleanPathname: '/missions',
      inGameRoute: false,
      paused: false,
      pausedRef: { current: false },
      setPaused: vi.fn(),
      endDismissed: false,
      setEndDismissed: vi.fn(),
      paintTargetMission: null,
      setPaintTargetMission: vi.fn(),
      paintReturnToRef: { current: null },
      notify: notifyMock,
      flashBanner: vi.fn(),
      pingSalvagerLocator: vi.fn(),
    }),
  }));

  vi.doMock('../useUiPreferencesContext', () => ({
    useUiPreferences: () => ({
      initAudio: vi.fn(),
      playSounds: vi.fn(),
      updateAmbientTension: vi.fn(),
      reducedMotion: true,
      docVisible: true,
      aiSpeed: 1,
      timerEnabled: false,
      timerSeconds: 180,
    }),
  }));

  vi.doMock('../usePlayerProfileContext', () => ({
    usePlayerProfile: () => ({
      paintConfig: createDefaultSquadPaintConfig(),
      squadLoadouts: params.squadLoadouts,
      squadArmors: params.squadArmors,
      individualsState: createDefaultIndividualsState(42),
      progressionRef: { current: unlockedProgression },
      registerSessionBridge: vi.fn(),
      recordLocalVictory: vi.fn(),
    }),
  }));

  vi.doMock('../useEconomyContext', () => ({
    useEconomy: () => ({
      economyRef: { current: economy },
      kitStockRef: { current: params.kitStock },
      armorStockRef: { current: params.armorStock },
      roleProgressionRef: { current: unlockedProgression },
      serverEconomyRef: { current: { startMission: startMissionServerMock } },
      resetVictoryState: vi.fn(),
      recordMissionVictoryEconomy: vi.fn(),
      recordMissionDefeatEconomy: vi.fn(),
      reserveLocalArmors: reserveLocalArmorsMock,
    }),
  }));

  const { GameSessionProvider, useGameDispatch } = await import('../useGameSession');

  let dispatchApi: ReturnType<typeof useGameDispatch> | null = null;
  function Probe() {
    dispatchApi = useGameDispatch();
    return null;
  }

  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/missions'] },
      createElement(GameSessionProvider, {
        initialSave: null,
        children: createElement(Probe),
      }),
    ),
  );

  expect(dispatchApi).not.toBeNull();
  dispatchApi!.startSelectedMission(0, false, params.mission);

  return {
    startMissionServerMock,
    reserveLocalArmorsMock,
    notifyMock,
    emptyProg: createEmptyProgression(),
  };
}

describe('useGameSession — déploiement dotations après rétrogradation d’armure (A6)', () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('ne débite pas une dotation lourde rétrogradée en Riveteuse faute d’armure lourde (survivant sans perte)', async () => {
    const { startMissionServerMock } = await runStartMissionScenario({
      mission: STANDARD_MISSION,
      squadLoadouts: {
        L: 'FOREMAN_CUTTER',
        Z: 'HEAVY_RIVETER',
        G: 'ROTARY_AUTOCANNON',
        D: 'HEAVY_RIVETER',
        N: 'HEAVY_RIVETER',
      },
      squadArmors: { G: 'HEAVY' },
      kitStock: { ROTARY_AUTOCANNON: 1 },
      armorStock: {}, // Aucune armure lourde disponible → G rétrogradé en MEDIUM + HEAVY_RIVETER
    });

    expect(startMissionServerMock).toHaveBeenCalledTimes(1);
    const [, deployedKits, deployedArmors] = startMissionServerMock.mock.calls[0] as [
      string,
      LoadoutId[],
      ArmorId[],
    ];

    expect(deployedArmors).toEqual([]);
    expect(deployedKits).toEqual([]);

    // En fin de mission, G survit avec la Riveteuse standard : aucune dotation ne doit être perdue.
    const survivingKits = survivingKitsOf([
      { code: 'L', alive: true, loadout: 'FOREMAN_CUTTER' },
      { code: 'Z', alive: true, loadout: 'HEAVY_RIVETER' },
      { code: 'G', alive: true, loadout: 'HEAVY_RIVETER' },
      { code: 'D', alive: true, loadout: 'HEAVY_RIVETER' },
      { code: 'N', alive: true, loadout: 'HEAVY_RIVETER' },
    ]);
    expect(settleKits(deployedKits, survivingKits, 5)).toEqual({ returned: [], lost: [] });
  });

  it('préserve les prêts de contrat (Purge) tout en excluant les dotations lourdes rétrogradées faute d’armure', async () => {
    const { startMissionServerMock } = await runStartMissionScenario({
      mission: PURGE_MISSION,
      squadLoadouts: {
        L: 'FOREMAN_CUTTER',
        Z: 'HEAVY_RIVETER',
        G: 'TORCH_PURGER', // Prêt gratuit du contrat Purge (arme + armure lourde prêtées)
        D: 'ROTARY_AUTOCANNON', // Arme lourde du stock, mais 0 armure lourde perso → rétrogradée
        N: 'BREACH_SAW', // Arme légère du stock → compatible MEDIUM → conservée et débitée
      },
      squadArmors: { G: 'HEAVY', D: 'HEAVY' },
      kitStock: { ROTARY_AUTOCANNON: 1, BREACH_SAW: 1 },
      armorStock: {},
    });

    expect(startMissionServerMock).toHaveBeenCalledTimes(1);
    const [, deployedKits, deployedArmors] = startMissionServerMock.mock.calls[0] as [
      string,
      LoadoutId[],
      ArmorId[],
    ];

    // Seule la Scie de Brèche (compatible armure Standard) est engagée ; ni le prêt ni l'Autocanon rétrogradé.
    expect(deployedArmors).toEqual([]);
    expect(deployedKits).toEqual(['BREACH_SAW']);
  });

  it('ne débite que la dotation lourde effectivement couverte par une armure en stock partiel', async () => {
    const { startMissionServerMock } = await runStartMissionScenario({
      mission: STANDARD_MISSION,
      squadLoadouts: {
        L: 'FOREMAN_CUTTER',
        Z: 'HEAVY_RIVETER',
        G: 'ROTARY_AUTOCANNON',
        D: 'ROTARY_AUTOCANNON',
        N: 'HEAVY_RIVETER',
      },
      squadArmors: { G: 'HEAVY', D: 'HEAVY' },
      kitStock: { ROTARY_AUTOCANNON: 2 },
      armorStock: { HEAVY: 1 },
    });

    const [, deployedKits, deployedArmors] = startMissionServerMock.mock.calls[0] as [
      string,
      LoadoutId[],
      ArmorId[],
    ];

    expect(deployedArmors).toEqual(['HEAVY']);
    expect(deployedKits).toEqual(['ROTARY_AUTOCANNON']);
    expect(settleKits(deployedKits, ['ROTARY_AUTOCANNON'], 5)).toEqual({
      returned: ['ROTARY_AUTOCANNON'],
      lost: [],
    });
  });
});
