import { useMemo } from 'react';
import { computeNavUnlocks, type NavUnlocks } from '../domain/navUnlocks';
import { totalsByRarity } from '../game/resources';
import { getCompletedLevelsCount, getCompletedTutorialsCount } from '../utils/progression';
import { useEconomy, usePlayerProfile, useUiPreferences } from './useGame';

/** Entrées de navigation et systèmes avancés dévoilés pour ce joueur (`domain/navUnlocks.ts`). */
export function useNavUnlocks(): NavUnlocks {
  const { progression, resourceState } = usePlayerProfile();
  const { economy } = useEconomy();
  const { unlockAllUi } = useUiPreferences();
  const totalResources = useMemo(() => {
    const totals = totalsByRarity(resourceState);
    return totals.BASIC + totals.RARE + totals.EPIC + totals.LEGENDARY;
  }, [resourceState]);

  return useMemo(
    () =>
      computeNavUnlocks({
        completedTutorials: getCompletedTutorialsCount(progression),
        completedContracts: getCompletedLevelsCount(progression),
        balance: economy.balance,
        purchasedCount: economy.purchasedIds.length,
        totalResources,
        unlockAllUi,
      }),
    [progression, economy.balance, economy.purchasedIds.length, totalResources, unlockAllUi],
  );
}
