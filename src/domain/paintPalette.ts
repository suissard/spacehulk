/**
 * Module de domaine pur : types, emplacements et utilitaires de palettes de peinture.
 * Partagé entre `src/game/`, `src/paint/` et `src/render/` sans cycle inter-modules.
 */
export type PaintSlot =
  | 'tronc'
  | 'casque'
  | 'epauliereDroite'
  | 'bordureEpauliereDroite'
  | 'epauliereGauche'
  | 'bordureEpauliereGauche'
  | 'brasDroit'
  | 'brasGauche'
  | 'jambeDroite'
  | 'jambeGauche'
  | 'armeDroite'
  | 'armeDroiteMetal'
  | 'armeGauche'
  | 'armeGaucheDoigts'
  | 'armeGaucheEnergie'
  | 'yeux'
  | 'yeuxReflet'
  | 'ornements'
  | 'contours';

export type PaintSlotGroup = 'armure' | 'epaulieres' | 'membres' | 'armes' | 'finitions';

export interface PaintSlotGroupDef {
  id: PaintSlotGroup;
  label: string;
}

export interface PaintSlotDef {
  slot: PaintSlot;
  cssVar: `--couleur-${string}`;
  label: string;
  group: PaintSlotGroup;
  defaultColor: string;
}

export type PaintPalette = Record<PaintSlot, string>;

export interface ConsortiumPreset {
  id: string;
  name: string;
  subtitle: string;
  swatch: string;
  accent: string;
  palette: Readonly<PaintPalette>;
}

export const PAINT_SLOT_GROUPS: readonly PaintSlotGroupDef[] = [
  { id: 'armure', label: 'Armure' },
  { id: 'epaulieres', label: 'Épaulières' },
  { id: 'membres', label: 'Membres' },
  { id: 'armes', label: 'Armes' },
  { id: 'finitions', label: 'Finitions' },
] as const;

export const PAINT_SLOTS: readonly PaintSlotDef[] = [
  { slot: 'tronc', cssVar: '--couleur-tronc', label: 'Tronc & blindage', group: 'armure', defaultColor: '#9a4219' },
  { slot: 'casque', cssVar: '--couleur-casque', label: 'Casque', group: 'armure', defaultColor: '#475569' },
  { slot: 'epauliereDroite', cssVar: '--couleur-epauliere-droite', label: 'Épaulière droite', group: 'epaulieres', defaultColor: '#9a4219' },
  { slot: 'bordureEpauliereDroite', cssVar: '--couleur-bordure-epauliere-droite', label: 'Bordure ép. droite', group: 'epaulieres', defaultColor: '#334155' },
  { slot: 'epauliereGauche', cssVar: '--couleur-epauliere-gauche', label: 'Épaulière gauche', group: 'epaulieres', defaultColor: '#7c3415' },
  { slot: 'bordureEpauliereGauche', cssVar: '--couleur-bordure-epauliere-gauche', label: 'Bordure ép. gauche', group: 'epaulieres', defaultColor: '#f59e0b' },
  { slot: 'brasDroit', cssVar: '--couleur-bras-droit', label: 'Bras droit', group: 'membres', defaultColor: '#9a4219' },
  { slot: 'brasGauche', cssVar: '--couleur-bras-gauche', label: 'Bras gauche', group: 'membres', defaultColor: '#9a4219' },
  { slot: 'jambeDroite', cssVar: '--couleur-jambe-droite', label: 'Jambe droite', group: 'membres', defaultColor: '#7c3415' },
  { slot: 'jambeGauche', cssVar: '--couleur-jambe-gauche', label: 'Jambe gauche', group: 'membres', defaultColor: '#9a4219' },
  { slot: 'armeDroite', cssVar: '--couleur-arme-droite', label: 'Capot du Rivetier', group: 'armes', defaultColor: '#52525b' },
  { slot: 'armeDroiteMetal', cssVar: '--couleur-arme-droite-metal', label: 'Métal du Rivetier', group: 'armes', defaultColor: '#475569' },
  { slot: 'armeGauche', cssVar: '--couleur-arme-gauche', label: 'Coque de la Pince', group: 'armes', defaultColor: '#7c3415' },
  { slot: 'armeGaucheDoigts', cssVar: '--couleur-arme-gauche-doigts', label: 'Mâchoires de la Pince', group: 'armes', defaultColor: '#d97706' },
  { slot: 'armeGaucheEnergie', cssVar: '--couleur-arme-gauche-energie', label: 'Arc industriel', group: 'armes', defaultColor: '#22d3ee' },
  { slot: 'yeux', cssVar: '--couleur-yeux', label: 'Optiques (visière)', group: 'finitions', defaultColor: '#22d3ee' },
  { slot: 'yeuxReflet', cssVar: '--couleur-yeux-reflet', label: 'Reflet optiques', group: 'finitions', defaultColor: '#a5f3fc' },
  { slot: 'ornements', cssVar: '--couleur-ornements', label: 'Marquages & balises', group: 'finitions', defaultColor: '#f59e0b' },
  { slot: 'contours', cssVar: '--couleur-contours', label: 'Contours', group: 'finitions', defaultColor: '#1c1410' },
] as const;

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (isValidHexColor(value)) {
    return value.toLowerCase();
  }
  return fallback.toLowerCase();
}

export const DEFAULT_SALVAGE_PALETTE: Readonly<PaintPalette> = Object.freeze(
  PAINT_SLOTS.reduce((acc, def) => {
    acc[def.slot] = def.defaultColor;
    return acc;
  }, {} as PaintPalette),
);

export function createDefaultPalette(): PaintPalette {
  return { ...DEFAULT_SALVAGE_PALETTE };
}

export function mergePaletteWithDefaults(
  partial?: Partial<Record<string, unknown>> | null,
): PaintPalette {
  const result = createDefaultPalette();
  if (!partial || typeof partial !== 'object') {
    return result;
  }
  for (const def of PAINT_SLOTS) {
    const candidate = partial[def.slot];
    if (isValidHexColor(candidate)) {
      result[def.slot] = candidate.toLowerCase();
    }
  }
  return result;
}

export function isDefaultPalette(palette: PaintPalette): boolean {
  for (const def of PAINT_SLOTS) {
    if (normalizeHexColor(palette[def.slot], def.defaultColor) !== def.defaultColor) {
      return false;
    }
  }
  return true;
}

export function hashPalette(palette: PaintPalette): string {
  let out = '';
  for (const def of PAINT_SLOTS) {
    const hex = normalizeHexColor(palette[def.slot], def.defaultColor);
    out += hex.slice(1);
  }
  return out;
}

export const DEFAULT_PALETTE_HASH = hashPalette(DEFAULT_SALVAGE_PALETTE);
