import { useMemo } from 'react';
import { computeNavUnlocks, type NavUnlocks } from '../domain/navUnlocks';
import { getCompletedLevelsCount, getCompletedTutorialsCount } from '../utils/progression';
import { useEconomy, usePlayerProfile } from './useGame';

/** Entrées de navigation dévoilées pour ce joueur (voir `domain/navUnlocks.ts`). */
export function useNavUnlocks(): NavUnlocks {
  const { progression } = usePlayerProfile();
  const { economy } = useEconomy();
  return useMemo(
    () =>
      computeNavUnlocks({
        completedTutorials: getCompletedTutorialsCount(progression),
        completedContracts: getCompletedLevelsCount(progression),
        balance: economy.balance,
        purchasedCount: economy.purchasedIds.length,
      }),
    [progression, economy.balance, economy.purchasedIds.length],
  );
}
