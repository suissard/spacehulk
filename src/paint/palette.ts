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
    subtitle: '1re Compagnie',
    swatch: '#b91212',
    accent: '#eab308',
    palette: DEFAULT_BLOOD_ANGELS_PALETTE,
  },
  {
    id: 'deathwing',
    name: 'Dark Angels (Deathwing)',
    subtitle: 'Armure os 1re Cie',
    swatch: '#e5dcc5',
    accent: '#14532d',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#e5dcc5',
        casque: '#e5dcc5',
        epauliereDroite: '#e5dcc5',
        bordureEpauliereDroite: '#14532d',
        epauliereGauche: '#e5dcc5',
        bordureEpauliereGauche: '#ca8a04',
        brasDroit: '#e5dcc5',
        brasGauche: '#e5dcc5',
        jambeDroite: '#d6ccb0',
        jambeGauche: '#e5dcc5',
        armeDroite: '#991b1b',
        armeDroiteMetal: '#475569',
        armeGauche: '#e5dcc5',
        armeGaucheDoigts: '#d6ccb0',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#ef4444',
        yeuxReflet: '#fecaca',
        ornements: '#ca8a04',
        contours: '#2c2519',
      }),
    ),
  },
  {
    id: 'ultramarines',
    name: 'Ultramarines',
    subtitle: 'Vétérans 1re Cie',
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
    id: 'space-wolves',
    name: 'Space Wolves',
    subtitle: 'Garde Loup',
    swatch: '#64748b',
    accent: '#eab308',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#64748b',
        casque: '#64748b',
        epauliereDroite: '#eab308',
        bordureEpauliereDroite: '#1e293b',
        epauliereGauche: '#1e293b',
        bordureEpauliereGauche: '#d97706',
        brasDroit: '#64748b',
        brasGauche: '#64748b',
        jambeDroite: '#475569',
        jambeGauche: '#64748b',
        armeDroite: '#991b1b',
        armeDroiteMetal: '#334155',
        armeGauche: '#64748b',
        armeGaucheDoigts: '#94a3b8',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#f59e0b',
        yeuxReflet: '#fde68a',
        ornements: '#d97706',
        contours: '#0f172a',
      }),
    ),
  },
  {
    id: 'imperial-fists',
    name: 'Imperial Fists',
    subtitle: '1re Compagnie',
    swatch: '#eab308',
    accent: '#18181b',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#eab308',
        casque: '#f8fafc',
        epauliereDroite: '#eab308',
        bordureEpauliereDroite: '#18181b',
        epauliereGauche: '#eab308',
        bordureEpauliereGauche: '#f8fafc',
        brasDroit: '#eab308',
        brasGauche: '#eab308',
        jambeDroite: '#ca8a04',
        jambeGauche: '#eab308',
        armeDroite: '#b91212',
        armeDroiteMetal: '#334155',
        armeGauche: '#eab308',
        armeGaucheDoigts: '#facc15',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#06b6d4',
        yeuxReflet: '#a5f3fc',
        ornements: '#b91212',
        contours: '#271e05',
      }),
    ),
  },
  {
    id: 'black-templars',
    name: 'Black Templars',
    subtitle: "Frères d'Épée",
    swatch: '#18181b',
    accent: '#f1f5f9',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#18181b',
        casque: '#18181b',
        epauliereDroite: '#f1f5f9',
        bordureEpauliereDroite: '#991b1b',
        epauliereGauche: '#f1f5f9',
        bordureEpauliereGauche: '#991b1b',
        brasDroit: '#18181b',
        brasGauche: '#18181b',
        jambeDroite: '#09090b',
        jambeGauche: '#18181b',
        armeDroite: '#991b1b',
        armeDroiteMetal: '#475569',
        armeGauche: '#18181b',
        armeGaucheDoigts: '#3f3f46',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#ef4444',
        yeuxReflet: '#fecaca',
        ornements: '#e2e8f0',
        contours: '#020617',
      }),
    ),
  },
  {
    id: 'crimson-fists',
    name: 'Crimson Fists',
    subtitle: 'Poing Écarlate',
    swatch: '#1e3a8a',
    accent: '#dc2626',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#1e3a8a',
        casque: '#1e3a8a',
        epauliereDroite: '#1e3a8a',
        bordureEpauliereDroite: '#cbd5e1',
        epauliereGauche: '#1e3a8a',
        bordureEpauliereGauche: '#dc2626',
        brasDroit: '#1e3a8a',
        brasGauche: '#1e3a8a',
        jambeDroite: '#172554',
        jambeGauche: '#1e3a8a',
        armeDroite: '#334155',
        armeDroiteMetal: '#64748b',
        armeGauche: '#dc2626',
        armeGaucheDoigts: '#ef4444',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#ef4444',
        yeuxReflet: '#fca5a5',
        ornements: '#cbd5e1',
        contours: '#09112b',
      }),
    ),
  },
  {
    id: 'salamanders',
    name: 'Salamanders',
    subtitle: 'Garde Pyroclaste',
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
    subtitle: 'Clan Avernii',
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
  {
    id: 'grey-knights',
    name: 'Grey Knights',
    subtitle: 'Confrérie Terminator',
    swatch: '#94a3b8',
    accent: '#38bdf8',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#94a3b8',
        casque: '#cbd5e1',
        epauliereDroite: '#94a3b8',
        bordureEpauliereDroite: '#eab308',
        epauliereGauche: '#991b1b',
        bordureEpauliereGauche: '#eab308',
        brasDroit: '#94a3b8',
        brasGauche: '#94a3b8',
        jambeDroite: '#64748b',
        jambeGauche: '#94a3b8',
        armeDroite: '#991b1b',
        armeDroiteMetal: '#475569',
        armeGauche: '#94a3b8',
        armeGaucheDoigts: '#cbd5e1',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#38bdf8',
        yeuxReflet: '#e0f2fe',
        ornements: '#facc15',
        contours: '#1e293b',
      }),
    ),
  },
] as const;
