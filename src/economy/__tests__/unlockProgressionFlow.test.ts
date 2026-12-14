import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getFilteredMemberArmors,
  getFilteredMemberWeapons,
} from '../../components/ux/memberEquipmentFilter';
import { groupTimelineMilestones } from '../../components/unlockTimelineRailLayout';
import {
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  getClassicProgressKey,
  getCompletedLevelsCount,
  getProceduralProgressKey,
  recordMissionVictory,
  type ProgressionData,
} from '../../domain/progression';
import { ARMOR_CATALOG, ARMOR_ORDER, isLoadoutCompatibleWithArmor } from '../../game/armors';
import { getProceduralMission } from '../../game/missions';
import { ECONOMY_STORAGE_KEY, createEmptyEconomy } from '../../game/shop';
import { LOADOUT_ORDER, SQUAD_LOADOUT_STORAGE_KEY } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import { ROLE_UNLOCK_SCHEDULE } from '../../game/unlocks';
import * as serverEconomyModule from '../../hooks/useServerEconomy';
import { GameProvider, useEconomy } from '../../hooks/useGame';
import { HomePage } from '../../pages/HomePage';
import { MissionsPage } from '../../pages/MissionsPage';
import { SquadPage } from '../../pages/SquadPage';
import { TimelinePage } from '../../pages/TimelinePage';
import { PwaProvider } from '../../pwa/usePwa';
import { evaluateArmorPurchase, isConsumableArmor } from '../armors';
import { evaluateKitPurchase, isConsumableKit } from '../kits';
import { isRoleUnlockedForKits } from '../rules';
import { getEquipmentUnlockState, getUnlockedArmorList } from '../unlockState';
import { buildUnlockTimeline } from '../unlockTimeline';

function stubStorage(entries: Record<string, string>) {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => (key in entries ? entries[key] : null),
      setItem: (key: string, value: string) => {
        entries[key] = value;
      },
      removeItem: (key: string) => {
        delete entries[key];
      },
    },
  });
}

function buildProgressionForContracts(count: number): ProgressionData {
  let prog = createEmptyProgression();
  for (let i = 1; i <= count; i += 1) {
    prog = recordMissionVictory(prog, {
      missionKey: getProceduralProgressKey(i),
      missionNumber: i,
      turns: 6,
      kills: 5,
      salvagersAlive: 3,
      completedAt: `2026-12-1${Math.min(9, i)}T10:00:00Z`,
    });
  }
  return prog;
}

function renderWithApp(element: ReturnType<typeof createElement>, path = '/') {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(PwaProvider, null, createElement(GameProvider, null, element)),
    ),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Parcours de progression et cohérence chronologie ↔ magasin (armes et armures)', () => {
  it('parcours contrat 1 → 2 → 3 → 4 (+ départ 0 et contrat 6) : chronologie, achat et sélecteur correspondent exactement à chaque étape', () => {
    const richBalance = 1000;

    for (const contractsDone of [0, 1, 2, 3, 4, 6]) {
      const progression = buildProgressionForContracts(contractsDone);
      const keys = Object.keys(progression.completed);
      expect(getCompletedLevelsCount(progression)).toBe(contractsDone);

      const timeline = buildUnlockTimeline({ completedContracts: contractsDone });

      // 1. Armes / rôles : tout rôle marqué acquis dans la chronologie doit être débloqué et achetable
      const timelineAcquiredRoles = new Set<LoadoutId>(
        timeline
          .filter((item) => item.category === 'role' && item.status === 'acquired')
          .map((item) => item.loadoutId!),
      );

      for (const rule of ROLE_UNLOCK_SCHEDULE) {
        const expectedUnlocked = contractsDone >= rule.minLevelsCompleted;
        expect(
          timelineAcquiredRoles.has(rule.loadoutId),
          `chronologie rôle ${rule.loadoutId} au contrat ${contractsDone}`,
        ).toBe(expectedUnlocked);

        const kitState = getEquipmentUnlockState(
          { kind: 'kit', loadoutId: rule.loadoutId, quantity: 1 },
          { progression, balance: richBalance, kitStock: {}, canTransact: true },
        );
        expect(
          kitState.unlocked,
          `catalogue arme ${rule.loadoutId} au contrat ${contractsDone}`,
        ).toBe(expectedUnlocked);

        if (isConsumableKit(rule.loadoutId)) {
          const serverRoleOk = isRoleUnlockedForKits(rule.loadoutId, [], keys);
          expect(serverRoleOk).toBe(expectedUnlocked);
          const buyRes = evaluateKitPurchase(rule.loadoutId, 1, richBalance, {}, serverRoleOk);
          expect(buyRes.ok, `achat dotation ${rule.loadoutId} au contrat ${contractsDone}`).toBe(
            expectedUnlocked,
          );
        }
      }

      // 2. Armures : toute armure marquée acquise dans la chronologie doit être débloquée et achetable
      const timelineAcquiredArmors = new Set<ArmorId>(
        timeline
          .filter((item) => item.category === 'armor' && item.status === 'acquired')
          .map((item) => item.armorId!),
      );
      const unlockedArmors = new Set<ArmorId>(getUnlockedArmorList(progression));
      expect(unlockedArmors).toEqual(timelineAcquiredArmors);

      for (const armorId of ARMOR_ORDER) {
        const expectedUnlocked = contractsDone >= ARMOR_CATALOG[armorId].requiredLevels;
        expect(
          timelineAcquiredArmors.has(armorId),
          `chronologie armure ${armorId} au contrat ${contractsDone}`,
        ).toBe(expectedUnlocked);

        const armorState = getEquipmentUnlockState(
          { kind: 'armor', armorId, quantity: 1 },
          { progression, balance: richBalance, armorStock: {}, canTransact: true },
        );
        expect(
          armorState.unlocked,
          `catalogue armure ${armorId} au contrat ${contractsDone}`,
        ).toBe(expectedUnlocked);

        if (isConsumableArmor(armorId)) {
          const buyRes = evaluateArmorPurchase(armorId, 1, richBalance, {}, contractsDone);
          expect(buyRes.ok, `achat armure ${armorId} au contrat ${contractsDone}`).toBe(
            expectedUnlocked,
          );
        }
      }

      // 3. Sélecteur Escouade : les armes et armures disponibles correspondent exactement à la chronologie
      const pickerArmors = getFilteredMemberArmors({
        memberLoadoutId: 'HEAVY_RIVETER',
        currentArmorId: 'MEDIUM',
        completedLevels: contractsDone,
        armorStock: {},
        armorsEnforced: true,
        armorsSystemUnlocked: true,
        balance: richBalance,
        canTransact: true,
      });
      expect(new Set(pickerArmors.items.map((a) => a.armorId))).toEqual(timelineAcquiredArmors);

      // En armure SUPER_HEAVY (compatible avec toutes les armes), toutes les armes acquises apparaissent
      const pickerWeaponsAll = getFilteredMemberWeapons({
        memberArmorId: 'SUPER_HEAVY',
        currentLoadoutId: 'HEAVY_RIVETER',
        individual: null,
        progression,
        mandatoryIds: new Set(),
        kitStock: {},
        kitsEnforced: true,
        balance: richBalance,
        canTransact: true,
      });
      expect(new Set(pickerWeaponsAll.items.map((w) => w.loadoutId))).toEqual(
        timelineAcquiredRoles,
      );

      // 4. Vérification des écrans rendus (MissionsPage, TimelinePage, SquadPage) à chaque étape
      // On équipe HEAVY_RIVETER (compatible avec les 4 armures) pour vérifier l'exacte visibilité
      // de chaque armure débloquée par la chronologie dans le sélecteur Armure.
      stubStorage({
        [PROGRESSION_STORAGE_KEY]: JSON.stringify(progression),
        [ECONOMY_STORAGE_KEY]: JSON.stringify({ ...createEmptyEconomy(), balance: richBalance }),
        [SQUAD_LOADOUT_STORAGE_KEY]: JSON.stringify({
          L: 'HEAVY_RIVETER',
          Z: 'HEAVY_RIVETER',
          G: 'HEAVY_RIVETER',
        }),
      });

      const missionsHtml = renderWithApp(createElement(MissionsPage), '/missions');
      expect(missionsHtml).toContain(`data-rewards-armors="true"`);
      expect(missionsHtml).toContain(
        `${timelineAcquiredRoles.size}/${ROLE_UNLOCK_SCHEDULE.length} équipements`,
      );
      expect(missionsHtml).toContain(`${timelineAcquiredArmors.size}/${ARMOR_ORDER.length} armures`);
      expect(missionsHtml).toContain(
        `data-timeline-armor="SUPER_HEAVY" data-timeline-armor-status="${contractsDone >= 2 ? 'acquired' : contractsDone === 1 ? 'next' : 'locked'}"`,
      );

      const timelineHtml = renderWithApp(createElement(TimelinePage), '/chronologie');
      expect(timelineHtml).toContain('data-timeline-armors-summary="true"');
      for (const armorId of ARMOR_ORDER) {
        expect(timelineHtml).toContain(`data-timeline-armor="${armorId}"`);
      }

      const squadArmorHtml = renderWithApp(
        createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
        '/squad',
      );
      for (const armorId of ARMOR_ORDER) {
        if (timelineAcquiredArmors.has(armorId)) {
          expect(squadArmorHtml, `SquadPage armure ${armorId} au contrat ${contractsDone}`).toContain(
            `data-picker-armor="${armorId}"`,
          );
        } else {
          expect(
            squadArmorHtml,
            `SquadPage armure verrouillée ${armorId} au contrat ${contractsDone}`,
          ).not.toContain(`data-picker-armor="${armorId}"`);
        }
      }
    }
  });

  it('inclut explicitement les armures dans les paliers de la frise (groupTimelineMilestones + badge armure)', () => {
    const items = buildUnlockTimeline({ completedContracts: 1 });
    const milestones = groupTimelineMilestones(items);
    const m0 = milestones.find((m) => m.requiredContracts === 0)!;
    const m2 = milestones.find((m) => m.requiredContracts === 2)!;

    expect(m0.hasArmor).toBe(true);
    expect(m0.armorItems.map((a) => a.armorId).sort()).toEqual(['HEAVY', 'LIGHT', 'MEDIUM']);
    expect(m2.hasArmor).toBe(true);
    expect(m2.armorItems.map((a) => a.armorId)).toEqual(['SUPER_HEAVY']);

    stubStorage({
      [PROGRESSION_STORAGE_KEY]: JSON.stringify(buildProgressionForContracts(1)),
    });
    const timelineHtml = renderWithApp(createElement(TimelinePage), '/chronologie');
    expect(timelineHtml).toContain('data-milestone-armor-badge="0"');
    expect(timelineHtml).toContain('data-milestone-armor-badge="2"');
  });

  it('ne fige pas shopProgression à zéro en mode invité (PocketBase configuré sans compte connecté)', () => {
    // Reproduit le scénario exact du bug rapporté : mission 6 (5 contrats remplis), mode invité
    const prog5 = buildProgressionForContracts(5);
    stubStorage({
      [PROGRESSION_STORAGE_KEY]: JSON.stringify(prog5),
      [ECONOMY_STORAGE_KEY]: JSON.stringify({ ...createEmptyEconomy(), balance: 500 }),
    });

    vi.spyOn(serverEconomyModule, 'useServerEconomy').mockReturnValue({
      mode: 'guest',
      state: null,
      busy: false,
      buy: vi.fn(),
      buyKit: vi.fn(),
      buyArmor: vi.fn(),
      openBooster: vi.fn(),
      startMission: vi.fn(),
      completeMission: vi.fn(),
      failMission: vi.fn(),
      inspectResumedRun: vi.fn(() => ({ status: 'not-applicable' as const, note: null })),
      refresh: vi.fn(),
      resetDomains: vi.fn(),
    });

    let capturedContracts = -1;
    let capturedLoadouts: readonly LoadoutId[] = [];
    let capturedArmors: readonly ArmorId[] = [];

    function Probe() {
      const eco = useEconomy();
      capturedContracts = getCompletedLevelsCount(eco.shopProgression);
      capturedLoadouts = eco.unlockedLoadouts;
      capturedArmors = eco.unlockedArmors;
      return null;
    }

    renderWithApp(createElement(Probe));
    expect(capturedContracts).toBe(5);
    expect(capturedLoadouts).toContain('TORCH_PURGER');
    expect(capturedLoadouts).toContain('BREACH_SAW');
    expect(capturedLoadouts).toContain('PULSE_CARBINE');
    expect(capturedArmors).toEqual(['LIGHT', 'MEDIUM', 'HEAVY', 'SUPER_HEAVY']);

    // Cohérence visuelle immédiate entre HomePage, MissionsPage et SquadPage en mode invité
    const homeHtml = renderWithApp(createElement(HomePage), '/');
    expect(homeHtml).toContain(`${capturedLoadouts.length}/${ROLE_UNLOCK_SCHEDULE.length}`);
    const squadWeaponHtml = renderWithApp(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'weapon' } }),
      '/squad',
    );
    expect(squadWeaponHtml).toContain('data-picker-weapon="BREACH_SAW"');
    expect(squadWeaponHtml).toContain('data-picker-weapon="PULSE_CARBINE"');
  });

  it('rafraîchit immédiatement les armes compatibles dès qu’un Ferrailleur change d’armure', () => {
    // Au contrat 6 : TORCH_PURGER (contrat 1, HEAVY) et ROTARY_AUTOCANNON (contrat 6, HEAVY) sont débloquées
    const prog6 = buildProgressionForContracts(6);

    const onMedium = getFilteredMemberWeapons({
      memberArmorId: 'MEDIUM',
      currentLoadoutId: 'HEAVY_RIVETER',
      individual: null,
      progression: prog6,
      mandatoryIds: new Set(),
      kitStock: {},
      kitsEnforced: false,
      balance: 0,
      canTransact: true,
    });
    expect(onMedium.items.some((w) => w.loadoutId === 'TORCH_PURGER')).toBe(false);
    expect(onMedium.items.some((w) => w.loadoutId === 'ROTARY_AUTOCANNON')).toBe(false);
    expect(onMedium.hiddenIncompatibleCount).toBeGreaterThan(0);

    // Changement d'armure MEDIUM -> HEAVY : les armes lourdes débloquées apparaissent immédiatement
    const onHeavy = getFilteredMemberWeapons({
      memberArmorId: 'HEAVY',
      currentLoadoutId: 'HEAVY_RIVETER',
      individual: null,
      progression: prog6,
      mandatoryIds: new Set(),
      kitStock: {},
      kitsEnforced: false,
      balance: 0,
      canTransact: true,
    });
    expect(onHeavy.items.some((w) => w.loadoutId === 'TORCH_PURGER')).toBe(true);
    expect(onHeavy.items.some((w) => w.loadoutId === 'ROTARY_AUTOCANNON')).toBe(true);
    expect(onHeavy.items.some((w) => w.loadoutId === 'BREACH_SAW')).toBe(true);
    expect(onHeavy.items.some((w) => w.loadoutId === 'PULSE_CARBINE')).toBe(true);

    // Vérifie que toutes les armes débloquées compatibles avec l'armure sont présentes sans oubli
    for (const id of LOADOUT_ORDER) {
      const rule = ROLE_UNLOCK_SCHEDULE.find((r) => r.loadoutId === id)!;
      const shouldShow =
        rule.minLevelsCompleted <= 6 && isLoadoutCompatibleWithArmor(id, 'HEAVY');
      expect(onHeavy.items.some((w) => w.loadoutId === id)).toBe(shouldShow);
    }

    // Changement d'armure HEAVY -> LIGHT : seules les armes légères restent affichées
    const onLight = getFilteredMemberWeapons({
      memberArmorId: 'LIGHT',
      currentLoadoutId: 'HEAVY_RIVETER',
      individual: null,
      progression: prog6,
      mandatoryIds: new Set(),
      kitStock: {},
      kitsEnforced: false,
      balance: 0,
      canTransact: true,
    });
    expect(onLight.items.some((w) => w.loadoutId === 'ROTARY_AUTOCANNON')).toBe(false);
    expect(onLight.items.some((w) => w.loadoutId === 'PULSE_CARBINE')).toBe(true);
    expect(onLight.items.some((w) => w.loadoutId === 'BREACH_SAW')).toBe(true);
  });

  it('préserve la progression des joueurs existants (clés classic:* + proc:*) et avance sur victoire de mission', () => {
    let legacyProg = createEmptyProgression();
    legacyProg = recordMissionVictory(legacyProg, {
      missionKey: getClassicProgressKey('mission1'),
      turns: 7,
      kills: 6,
      salvagersAlive: 3,
      completedAt: '2026-10-01T10:00:00Z',
    });
    const mission2 = getProceduralMission(2);
    const afterVictory = recordMissionVictory(legacyProg, {
      missionKey: getProceduralProgressKey(mission2.missionNumber!),
      missionNumber: mission2.missionNumber,
      turns: 8,
      kills: 7,
      salvagersAlive: 3,
      completedAt: '2026-12-15T10:00:00Z',
    });

    expect(getCompletedLevelsCount(afterVictory)).toBe(2);
    expect(getUnlockedArmorList(afterVictory)).toContain('SUPER_HEAVY');

    stubStorage({
      [PROGRESSION_STORAGE_KEY]: JSON.stringify(afterVictory),
      [ECONOMY_STORAGE_KEY]: JSON.stringify({ ...createEmptyEconomy(), balance: 200 }),
    });

    const timelineHtml = renderWithApp(createElement(TimelinePage), '/chronologie');
    expect(timelineHtml).toContain('2 contrats');
    expect(timelineHtml).toContain('data-timeline-armor="SUPER_HEAVY" data-timeline-armor-status="acquired"');

    const squadHtml = renderWithApp(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
      '/squad',
    );
    expect(squadHtml).toContain('data-picker-armor="SUPER_HEAVY"');
  });
});
