/** Libellé d'une salve : éliminations simultanées (une action) ou série du tour. */
export function streakLabel(inOneAction: number, inTurn: number): string | null {
  if (inOneAction >= 4) return 'CARNAGE !';
  if (inOneAction === 3) return 'TRIPLE ÉLIMINATION !';
  if (inOneAction === 2) return 'DOUBLE ÉLIMINATION !';
  if (inTurn >= 3 && inOneAction >= 1) return `SÉRIE ×${inTurn} !`;
  return null;
}
