import type { FireMode } from '../game/actions';

export type ActionVariant =
  | 'combat'
  | 'deplacement'
  | 'defense'
  | 'special'
  | 'valider'
  | 'neutre';

export type GameSemanticAction =
  // Combat (rouge)
  | 'fire-shoot'
  | 'fire-melee'
  | 'fire-attack-door'
  | 'shoot-melee'
  | 'shoot-and-move'
  | 'melee-alt'
  | 'attack-door'
  | 'shoot-door'
  | 'reaction-fire'
  | 'abandon-mission'
  | 'force-reload'
  | 'reset-all'
  | 'replay-mission'
  // Déplacement & orientation (bleu)
  | 'turn-left'
  | 'turn-right'
  | 'ladder'
  | 'door'
  | 'weld-door'
  | 'give'
  | 'pickup-loot'
  | 'seal-spawn'
  | 'equip-cosmetic'
  // Actions défensives & commandement (ambre)
  | 'fire-unjam'
  | 'overwatch'
  | 'guard'
  | 'reload'
  | 'recharge-energy'
  | 'reroll-cp'
  | 'spend-cp'
  | 'end-turn'
  | 'reaction-toggle'
  | 'pwa-update'
  // Capacités spéciales / CEM / chalumeau purgeur (cyan/ambre)
  | 'fire-torch'
  | 'shoot-torch'
  | 'cem-analyze'
  | 'cem-barrier'
  | 'cem-surge'
  | 'cem-surge-section'
  | 'skip-ai'
  | 'random-squad'
  // Validation / lancement / achat (vert)
  | 'play-primary'
  | 'resume-game'
  | 'deploy-mission'
  | 'shop-buy'
  | 'apply-squad'
  | 'next-mission'
  | 'pwa-install'
  // Neutre / navigation / annulation (gris)
  | 'undo'
  | 'cancel'
  | 'reaction-pass'
  | 'nav-home'
  | 'nav-missions'
  | 'nav-training'
  | 'nav-shop'
  | 'nav-squad'
  | 'nav-settings'
  | 'nav-rules'
  | 'nav-log'
  | 'ai-speed'
  | 'pause'
  | 'zoom'
  | 'auto-place'
  | 'inspect-board'
  | 'view-summary';

export const ACTION_VARIANT_MAP: Readonly<Record<GameSemanticAction, ActionVariant>> = {
  // Combat (rouge)
  'fire-shoot': 'combat',
  'fire-melee': 'combat',
  'fire-attack-door': 'combat',
  'shoot-melee': 'combat',
  'shoot-and-move': 'combat',
  'melee-alt': 'combat',
  'attack-door': 'combat',
  'shoot-door': 'combat',
  'reaction-fire': 'combat',
  'abandon-mission': 'combat',
  'force-reload': 'combat',
  'reset-all': 'combat',
  'replay-mission': 'combat',

  // Déplacement / orientation (bleu)
  'turn-left': 'deplacement',
  'turn-right': 'deplacement',
  ladder: 'deplacement',
  door: 'deplacement',
  'weld-door': 'deplacement',
  give: 'deplacement',
  'pickup-loot': 'deplacement',
  'seal-spawn': 'deplacement',
  'equip-cosmetic': 'deplacement',

  // Actions défensives (ambre)
  'fire-unjam': 'defense',
  overwatch: 'defense',
  guard: 'defense',
  reload: 'defense',
  'recharge-energy': 'defense',
  'reroll-cp': 'defense',
  'spend-cp': 'defense',
  'end-turn': 'defense',
  'reaction-toggle': 'defense',
  'pwa-update': 'defense',

  // Capacités spéciales / CEM / chalumeau purgeur (cyan/ambre)
  'fire-torch': 'special',
  'shoot-torch': 'special',
  'cem-analyze': 'special',
  'cem-barrier': 'special',
  'cem-surge': 'special',
  'cem-surge-section': 'special',
  'skip-ai': 'special',
  'random-squad': 'special',

  // Validation / achat / lancement (vert)
  'play-primary': 'valider',
  'resume-game': 'valider',
  'deploy-mission': 'valider',
  'shop-buy': 'valider',
  'apply-squad': 'valider',
  'next-mission': 'valider',
  'pwa-install': 'valider',

  // Neutre / navigation / annulation (gris)
  undo: 'neutre',
  cancel: 'neutre',
  'reaction-pass': 'neutre',
  'nav-home': 'neutre',
  'nav-missions': 'neutre',
  'nav-training': 'neutre',
  'nav-shop': 'neutre',
  'nav-squad': 'neutre',
  'nav-settings': 'neutre',
  'nav-rules': 'neutre',
  'nav-log': 'neutre',
  'ai-speed': 'neutre',
  pause: 'neutre',
  zoom: 'neutre',
  'auto-place': 'neutre',
  'inspect-board': 'neutre',
  'view-summary': 'neutre',
};

export function getActionVariant(action: GameSemanticAction): ActionVariant {
  return ACTION_VARIANT_MAP[action];
}

export function getFireActionKey(fireMode: FireMode, cancelTorch = false): GameSemanticAction {
  if (cancelTorch) return 'cancel';
  switch (fireMode) {
    case 'UNJAM':
      return 'fire-unjam';
    case 'MELEE':
      return 'fire-melee';
    case 'TORCH':
      return 'fire-torch';
    case 'ATTACK_DOOR':
      return 'fire-attack-door';
    case 'SHOOT':
    default:
      return 'fire-shoot';
  }
}

export interface SemanticColorSpec {
  variant: ActionVariant;
  label: string;
  usage: string;
  borderHex: string;
  rest: { bg: string; text: string };
  hover: { bg: string; text: string };
  disabled: { bg: string; text: string };
}

export const SEMANTIC_COLOR_TOKENS: readonly SemanticColorSpec[] = [
  {
    variant: 'combat',
    label: 'Rouge — Combat',
    usage: 'Tirer, assaut CàC, enfoncer une porte, feu d’alerte, actions destructives',
    borderHex: '#ef4444',
    rest: { bg: '#991b1b', text: '#ffffff' },
    hover: { bg: '#b91c1c', text: '#ffffff' },
    disabled: { bg: '#2e1215', text: '#e5a3a8' },
  },
  {
    variant: 'deplacement',
    label: 'Bleu — Déplacement',
    usage: 'Pivots 90°, échelle, ouvrir/fermer porte, transférer Boîte Noire, équiper cosmétique',
    borderHex: '#60a5fa',
    rest: { bg: '#1e40af', text: '#ffffff' },
    hover: { bg: '#1d4ed8', text: '#ffffff' },
    disabled: { bg: '#13203b', text: '#a9c5f5' },
  },
  {
    variant: 'defense',
    label: 'Ambre — Défense',
    usage: 'Alerte, Garde, Désenrayer, Recharger, Retirer PC, +1 PA, Fin de tour',
    borderHex: '#f59e0b',
    rest: { bg: '#92400e', text: '#ffffff' },
    hover: { bg: '#b45309', text: '#ffffff' },
    disabled: { bg: '#33200e', text: '#ecc794' },
  },
  {
    variant: 'special',
    label: 'Violet — Spécial',
    usage: 'Chalumeau Purgeur, modules CEM, accélérer phase Sporulée, équipe aléatoire',
    borderHex: '#a78bfa',
    rest: { bg: '#6d28d9', text: '#ffffff' },
    hover: { bg: '#7c3aed', text: '#ffffff' },
    disabled: { bg: '#24163d', text: '#cbb5f7' },
  },
  {
    variant: 'valider',
    label: 'Vert — Valider',
    usage: 'Jouer, Déployer, Acheter, Appliquer escouade, Mission suivante, Installer PWA',
    borderHex: '#4ade80',
    rest: { bg: '#166534', text: '#ffffff' },
    hover: { bg: '#15803d', text: '#ffffff' },
    disabled: { bg: '#102b1c', text: '#9ad6b0' },
  },
  {
    variant: 'neutre',
    label: 'Gris — Neutre',
    usage: 'Navigation, Annuler, Fermer, Passer réaction, Pause, Vitesse, Zoom',
    borderHex: '#64748b',
    rest: { bg: '#334155', text: '#f8fafc' },
    hover: { bg: '#475569', text: '#f8fafc' },
    disabled: { bg: '#1a2332', text: '#9fb0c5' },
  },
] as const;

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Ratio de contraste WCAG 2.1 entre deux couleurs #rrggbb. */
export function computeContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}
