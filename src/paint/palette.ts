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

/**
 * Définition complète des 19 emplacements de peinture du sprite `terminator.svg`.
 * Les valeurs par défaut correspondent exactement au schéma Blood Angels d'origine.
 */
export const PAINT_SLOTS: readonly PaintSlotDef[] = [
  // Armure principale
  {
    slot: 'tronc',
    cssVar: '--couleur-tronc',
    label: 'Tronc & carapace',
    group: 'armure',
    defaultColor: '#b91212',
  },
  {
    slot: 'casque',
    cssVar: '--couleur-casque',
    label: 'Casque',
    group: 'armure',
    defaultColor: '#b91212',
  },

  // Épaulières
  {
    slot: 'epauliereDroite',
    cssVar: '--couleur-epauliere-droite',
    label: 'Épaulière droite',
    group: 'epaulieres',
    defaultColor: '#b91212',
  },
  {
    slot: 'bordureEpauliereDroite',
    cssVar: '--couleur-bordure-epauliere-droite',
    label: 'Bordure ép. droite',
    group: 'epaulieres',
    defaultColor: '#590505',
  },
  {
    slot: 'epauliereGauche',
    cssVar: '--couleur-epauliere-gauche',
    label: 'Épaulière gauche',
    group: 'epaulieres',
    defaultColor: '#b91212',
  },
  {
    slot: 'bordureEpauliereGauche',
    cssVar: '--couleur-bordure-epauliere-gauche',
    label: 'Bordure ép. gauche',
    group: 'epaulieres',
    defaultColor: '#eab308',
  },

  // Membres (bras & jambes)
  {
    slot: 'brasDroit',
    cssVar: '--couleur-bras-droit',
    label: 'Bras droit',
    group: 'membres',
    defaultColor: '#b91212',
  },
  {
    slot: 'brasGauche',
    cssVar: '--couleur-bras-gauche',
    label: 'Bras gauche',
    group: 'membres',
    defaultColor: '#b91212',
  },
  {
    slot: 'jambeDroite',
    cssVar: '--couleur-jambe-droite',
    label: 'Jambe droite',
    group: 'membres',
    defaultColor: '#9e0d0d',
  },
  {
    slot: 'jambeGauche',
    cssVar: '--couleur-jambe-gauche',
    label: 'Jambe gauche',
    group: 'membres',
    defaultColor: '#b91212',
  },

  // Armes
  {
    slot: 'armeDroite',
    cssVar: '--couleur-arme-droite',
    label: 'Capot du Bolter',
    group: 'armes',
    defaultColor: '#b91212',
  },
  {
    slot: 'armeDroiteMetal',
    cssVar: '--couleur-arme-droite-metal',
    label: 'Métal du Bolter',
    group: 'armes',
    defaultColor: '#475569',
  },
  {
    slot: 'armeGauche',
    cssVar: '--couleur-arme-gauche',
    label: 'Coque du Gantelet',
    group: 'armes',
    defaultColor: '#b91212',
  },
  {
    slot: 'armeGaucheDoigts',
    cssVar: '--couleur-arme-gauche-doigts',
    label: 'Doigts du Gantelet',
    group: 'armes',
    defaultColor: '#dc2626',
  },
  {
    slot: 'armeGaucheEnergie',
    cssVar: '--couleur-arme-gauche-energie',
    label: 'Champ énergétique',
    group: 'armes',
    defaultColor: '#38bdf8',
  },

  // Optiques & finitions
  {
    slot: 'yeux',
    cssVar: '--couleur-yeux',
    label: 'Optiques (yeux)',
    group: 'finitions',
    defaultColor: '#10b981',
  },
  {
    slot: 'yeuxReflet',
    cssVar: '--couleur-yeux-reflet',
    label: 'Reflet optiques',
    group: 'finitions',
    defaultColor: '#a7f3d0',
  },
  {
    slot: 'ornements',
    cssVar: '--couleur-ornements',
    label: 'Ornements',
    group: 'finitions',
    defaultColor: '#eab308',
  },
  {
    slot: 'contours',
    cssVar: '--couleur-contours',
    label: 'Contours',
    group: 'finitions',
    defaultColor: '#240202',
  },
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

/**
 * Produit une clé canonique déterministe et sans collision pour une palette.
 * L'ordre des propriétés d'entrée et la casse hexadécimale n'affectent pas la clé.
 */
export function hashPalette(palette: PaintPalette): string {
  let out = '';
  for (const def of PAINT_SLOTS) {
    const hex = normalizeHexColor(palette[def.slot], def.defaultColor);
    out += hex.slice(1);
  }
  return out;
}

export const DEFAULT_PALETTE_HASH = hashPalette(DEFAULT_BLOOD_ANGELS_PALETTE);

export const CHAPTER_PRESETS: readonly ChapterPreset[] = [
  {
    id: 'blood-angels',
    name: 'Blood Angels',
    swatch: '#b91212',
    accent: '#eab308',
    palette: DEFAULT_BLOOD_ANGELS_PALETTE,
  },
  {
    id: 'ultramarines',
    name: 'Ultramarines',
    swatch: '#1d4ed8',
    accent: '#eab308',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#1d4ed8',
        casque: '#e2e8f0',
        epauliereDroite: '#1d4ed8',
        bordureEpauliereDroite: '#1e3a8a',
        epauliereGauche: '#1d4ed8',
        bordureEpauliereGauche: '#eab308',
        brasDroit: '#1d4ed8',
        brasGauche: '#1d4ed8',
        jambeDroite: '#1e40af',
        jambeGauche: '#1d4ed8',
        armeDroite: '#b91212',
        armeDroiteMetal: '#475569',
        armeGauche: '#1d4ed8',
        armeGaucheDoigts: '#2563eb',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#ef4444',
        yeuxReflet: '#fca5a5',
        ornements: '#eab308',
        contours: '#0a1026',
      }),
    ),
  },
  {
    id: 'dark-angels',
    name: 'Dark Angels',
    swatch: '#166534',
    accent: '#e7e5c8',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#166534',
        casque: '#166534',
        epauliereDroite: '#166534',
        bordureEpauliereDroite: '#0b3b1e',
        epauliereGauche: '#166534',
        bordureEpauliereGauche: '#e7e5c8',
        brasDroit: '#166534',
        brasGauche: '#166534',
        jambeDroite: '#14532d',
        jambeGauche: '#166534',
        armeDroite: '#991b1b',
        armeDroiteMetal: '#475569',
        armeGauche: '#166534',
        armeGaucheDoigts: '#15803d',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#ef4444',
        yeuxReflet: '#fecaca',
        ornements: '#d4af37',
        contours: '#052010',
      }),
    ),
  },
  {
    id: 'salamanders',
    name: 'Salamanders',
    swatch: '#16a34a',
    accent: '#f97316',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#16a34a',
        casque: '#16a34a',
        epauliereDroite: '#18181b',
        bordureEpauliereDroite: '#eab308',
        epauliereGauche: '#18181b',
        bordureEpauliereGauche: '#eab308',
        brasDroit: '#16a34a',
        brasGauche: '#16a34a',
        jambeDroite: '#15803d',
        jambeGauche: '#16a34a',
        armeDroite: '#27272a',
        armeDroiteMetal: '#52525b',
        armeGauche: '#16a34a',
        armeGaucheDoigts: '#22c55e',
        armeGaucheEnergie: '#f97316',
        yeux: '#facc15',
        yeuxReflet: '#fef08a',
        ornements: '#eab308',
        contours: '#052e16',
      }),
    ),
  },
  {
    id: 'iron-hands',
    name: 'Iron Hands',
    swatch: '#1f2937',
    accent: '#94a3b8',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#1f2937',
        casque: '#1f2937',
        epauliereDroite: '#1f2937',
        bordureEpauliereDroite: '#94a3b8',
        epauliereGauche: '#1f2937',
        bordureEpauliereGauche: '#cbd5e1',
        brasDroit: '#1f2937',
        brasGauche: '#64748b',
        jambeDroite: '#111827',
        jambeGauche: '#1f2937',
        armeDroite: '#e2e8f0',
        armeDroiteMetal: '#475569',
        armeGauche: '#64748b',
        armeGaucheDoigts: '#94a3b8',
        armeGaucheEnergie: '#22d3ee',
        yeux: '#38bdf8',
        yeuxReflet: '#bae6fd',
        ornements: '#cbd5e1',
        contours: '#030712',
      }),
    ),
  },
] as const;
