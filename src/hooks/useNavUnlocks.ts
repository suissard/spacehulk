import { useMemo } from 'react';
import { computeNavUnlocks, type NavUnlocks } from '../domain/navUnlocks';
import { countCompletedContracts } from '../domain/progression';
import { resolveDefaultArmorForLoadout } from '../game/armors';
import { DEFAULT_SLOT_CODES, generateInitialSquadIndividuals } from '../game/individuals';
import { totalsByRarity } from '../game/resources';
import { loadSquadPresets } from '../storage/squadPresetStorage';
import { useEconomy, usePlayerProfile, useUiPreferences } from './useGame';

/** Entrées de navigation et systèmes avancés dévoilés pour ce joueur (`domain/navUnlocks.ts`). */
export function useNavUnlocks(): NavUnlocks {
  const { progression, resourceState, squadArmors, squadLoadouts, individualsState } =
    usePlayerProfile();
  const { economy, shopProgression, armorStock, kitStock } = useEconomy();
  const { unlockAllUi } = useUiPreferences();

  const totalResources = useMemo(() => {
    const totals = totalsByRarity(resourceState);
    return totals.BASIC + totals.RARE + totals.EPIC + totals.LEGENDARY;
  }, [resourceState]);

  const { completedTutorials, completedContracts } = useMemo(() => {
    const keys = new Set<string>(Object.keys(progression.completed));
    for (const key of Object.keys(shopProgression.completed)) {
      keys.add(key);
    }
    const allKeys = Array.from(keys);
    return {
      completedContracts: countCompletedContracts(allKeys),
      completedTutorials: allKeys.filter((k) => k.startsWith('tuto:')).length,
    };
  }, [progression.completed, shopProgression.completed]);

  const hasExistingArmorsOrSupplies = useMemo(() => {
    if (Object.values(armorStock).some((n) => (n ?? 0) > 0)) return true;
    if (Object.values(kitStock).some((n) => (n ?? 0) > 0)) return true;
    if (squadArmors) {
      for (const [code, armorId] of Object.entries(squadArmors)) {
        if (!armorId || armorId === 'MEDIUM') continue;
        const loadoutId = squadLoadouts?.[code] ?? 'HEAVY_RIVETER';
        if (armorId !== resolveDefaultArmorForLoadout(loadoutId)) {
          return true;
        }
      }
    }
    return false;
  }, [armorStock, kitStock, squadArmors, squadLoadouts]);

  const hasIndividualsHistory = useMemo(() => {
    if (individualsState.rotationEpoch > 0) return true;
    const starters = generateInitialSquadIndividuals(individualsState.baseSeed);
    return DEFAULT_SLOT_CODES.some((code, idx) => {
      const assigned = individualsState.assignedByCode[code];
      const starter = starters[idx];
      return Boolean(assigned && starter && assigned.id !== starter.id);
    });
  }, [individualsState]);

  const hasSquadPresets = loadSquadPresets().length > 0;

  return useMemo(
    () =>
      computeNavUnlocks({
        completedTutorials,
        completedContracts,
        balance: economy.balance,
        purchasedCount: economy.purchasedIds.length,
        totalResources,
        hasExistingArmorsOrSupplies,
        hasIndividualsHistory,
        hasSquadPresets,
        unlockAllUi,
      }),
    [
      completedTutorials,
      completedContracts,
      economy.balance,
      economy.purchasedIds.length,
      totalResources,
      hasExistingArmorsOrSupplies,
      hasIndividualsHistory,
      hasSquadPresets,
      unlockAllUi,
    ],
  );
}
