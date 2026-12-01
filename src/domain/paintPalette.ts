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

export interface ChapterPreset {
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
  { slot: 'tronc', cssVar: '--couleur-tronc', label: 'Tronc & carapace', group: 'armure', defaultColor: '#b91212' },
  { slot: 'casque', cssVar: '--couleur-casque', label: 'Casque', group: 'armure', defaultColor: '#b91212' },
  { slot: 'epauliereDroite', cssVar: '--couleur-epauliere-droite', label: 'Épaulière droite', group: 'epaulieres', defaultColor: '#b91212' },
  { slot: 'bordureEpauliereDroite', cssVar: '--couleur-bordure-epauliere-droite', label: 'Bordure ép. droite', group: 'epaulieres', defaultColor: '#590505' },
  { slot: 'epauliereGauche', cssVar: '--couleur-epauliere-gauche', label: 'Épaulière gauche', group: 'epaulieres', defaultColor: '#b91212' },
  { slot: 'bordureEpauliereGauche', cssVar: '--couleur-bordure-epauliere-gauche', label: 'Bordure ép. gauche', group: 'epaulieres', defaultColor: '#eab308' },
  { slot: 'brasDroit', cssVar: '--couleur-bras-droit', label: 'Bras droit', group: 'membres', defaultColor: '#b91212' },
  { slot: 'brasGauche', cssVar: '--couleur-bras-gauche', label: 'Bras gauche', group: 'membres', defaultColor: '#b91212' },
  { slot: 'jambeDroite', cssVar: '--couleur-jambe-droite', label: 'Jambe droite', group: 'membres', defaultColor: '#9e0d0d' },
  { slot: 'jambeGauche', cssVar: '--couleur-jambe-gauche', label: 'Jambe gauche', group: 'membres', defaultColor: '#b91212' },
  { slot: 'armeDroite', cssVar: '--couleur-arme-droite', label: 'Capot du Bolter', group: 'armes', defaultColor: '#b91212' },
  { slot: 'armeDroiteMetal', cssVar: '--couleur-arme-droite-metal', label: 'Métal du Bolter', group: 'armes', defaultColor: '#475569' },
  { slot: 'armeGauche', cssVar: '--couleur-arme-gauche', label: 'Coque du Gantelet', group: 'armes', defaultColor: '#b91212' },
  { slot: 'armeGaucheDoigts', cssVar: '--couleur-arme-gauche-doigts', label: 'Doigts du Gantelet', group: 'armes', defaultColor: '#dc2626' },
  { slot: 'armeGaucheEnergie', cssVar: '--couleur-arme-gauche-energie', label: 'Champ énergétique', group: 'armes', defaultColor: '#38bdf8' },
  { slot: 'yeux', cssVar: '--couleur-yeux', label: 'Optiques (yeux)', group: 'finitions', defaultColor: '#10b981' },
  { slot: 'yeuxReflet', cssVar: '--couleur-yeux-reflet', label: 'Reflet optiques', group: 'finitions', defaultColor: '#a7f3d0' },
  { slot: 'ornements', cssVar: '--couleur-ornements', label: 'Ornements', group: 'finitions', defaultColor: '#eab308' },
  { slot: 'contours', cssVar: '--couleur-contours', label: 'Contours', group: 'finitions', defaultColor: '#240202' },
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

export const DEFAULT_BLOOD_ANGELS_PALETTE: Readonly<PaintPalette> = Object.freeze(
  PAINT_SLOTS.reduce((acc, def) => {
    acc[def.slot] = def.defaultColor;
    return acc;
  }, {} as PaintPalette),
);

export function createDefaultPalette(): PaintPalette {
  return { ...DEFAULT_BLOOD_ANGELS_PALETTE };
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

export const DEFAULT_PALETTE_HASH = hashPalette(DEFAULT_BLOOD_ANGELS_PALETTE);
