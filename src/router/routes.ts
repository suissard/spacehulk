import type { BreadcrumbItem } from '../layouts';

export const ROUTES = {
  home: '/',
  camp: '/camp',
  missions: '/missions',
  shop: '/boutique',
  squad: '/escouade',
  codex: '/codex',
  settings: '/parametres',
  game: '/jeu',
  gameCamp: '/jeu/camp',
  gameMissions: '/jeu/missions',
  gameShop: '/jeu/boutique',
  gameSquad: '/jeu/escouade',
  gameCodex: '/jeu/codex',
  gameSettings: '/jeu/parametres',
  gameLog: '/jeu/journal',
} as const;

export type LayoutName = 'RootLayout' | 'PageLayout' | 'GameLayout' | 'ModalLayout';

export interface RouteMeta {
  path: string;
  pageId: string;
  title: string;
  eyebrow?: string;
  subtitle?: string;
  layouts: readonly LayoutName[];
  breadcrumbs: readonly BreadcrumbItem[];
  modalMaxWidth?: string;
  modalBorderClass?: string;
}

/**
 * Normalise `import.meta.env.BASE_URL` pour `BrowserRouter` (`basename`).
 * Ex. `'/spacehulk/'` -> `'/spacehulk'`, `'/'` -> `'/'`, `''` -> `'/'`.
 */
export function normalizeRouterBasename(baseUrl?: string): string {
  const trimmed = (baseUrl ?? '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  return withoutTrailing.startsWith('/') ? withoutTrailing : `/${withoutTrailing}`;
}

/**
 * Matrice déclarative `page -> layouts` utilisée pour l'architecture et les tests.
 * Tranche clairement :
 * - Hors partie : pages dédiées composées via `RootLayout` + `PageLayout` (et `RootLayout` seul pour l'accueil).
 * - En partie (`/jeu`) : `GameLayout` + routes modales `/jeu/*` via `ModalLayout` pour préserver le plateau et la boucle rAF sans démontage.
 */
export const PAGE_LAYOUT_MATRIX: readonly RouteMeta[] = [
  {
    path: ROUTES.home,
    pageId: 'HomePage',
    title: 'Accueil tactique',
    layouts: ['RootLayout'],
    breadcrumbs: [{ label: 'Accueil' }],
  },
  {
    path: ROUTES.camp,
    pageId: 'CampPage',
    title: "CAMP D'ENTRAÎNEMENT",
    eyebrow: 'Instruction Blood Angels',
    subtitle: 'Tutoriel progressif en 4 chapitres & déblocage des rôles spécialisés',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: "Camp d'entraînement" }],
  },
  {
    path: ROUTES.missions,
    pageId: 'MissionsPage',
    title: 'MISSIONS & SECTEURS',
    eyebrow: 'Auspex de Campagne',
    subtitle: 'Tutoriel progressif, Secteurs procéduraux & Campagne Blood Angels',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Missions' }],
  },
  {
    path: ROUTES.shop,
    pageId: 'ShopPage',
    title: 'BOUTIQUE DU CHAPITRE',
    eyebrow: 'Armurerie Impériale',
    subtitle: 'Monnaie gagnée uniquement en mission · Zéro bonus pay-to-win',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Boutique' }],
  },
  {
    path: ROUTES.squad,
    pageId: 'SquadPage',
    title: "ÉDITEUR D'ESCOUADE",
    eyebrow: 'Forge & Héraldique',
    subtitle: 'Équipez vos châssis, armes à deux mains, noms et couleurs de Chapitre',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Escouade' }],
  },
  {
    path: ROUTES.codex,
    pageId: 'CodexPage',
    title: 'CODEX — RÈGLES STRICTES',
    eyebrow: 'Archives Tactiques',
    subtitle: 'Coûts en PA, probabilités de combat, châssis & raccourcis clavier',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Codex' }],
  },
  {
    path: ROUTES.settings,
    pageId: 'SettingsPage',
    title: 'PARAMÈTRES',
    eyebrow: 'Console & Hors-ligne',
    subtitle: 'Mode épuré du plateau, audio synthétique et gestion PWA',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Paramètres' }],
  },
  {
    path: ROUTES.game,
    pageId: 'GamePage',
    title: 'Partie en cours',
    layouts: ['GameLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Partie' }],
  },
  {
    path: ROUTES.gameCamp,
    pageId: 'CampPage (Modal)',
    title: "CAMP D'ENTRAÎNEMENT",
    subtitle: 'Tutoriel progressif en 4 chapitres & déblocage des rôles',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Partie', to: ROUTES.game }, { label: 'Camp' }],
    modalMaxWidth: 'max-w-2xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameMissions,
    pageId: 'MissionsPage (Modal)',
    title: 'MISSIONS',
    subtitle: 'Tutoriel progressif, Secteurs procéduraux & Campagne Blood Angels',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Partie', to: ROUTES.game }, { label: 'Missions' }],
    modalMaxWidth: 'max-w-xl',
    modalBorderClass: 'border-[var(--blood-700)]',
  },
  {
    path: ROUTES.gameShop,
    pageId: 'ShopPage (Modal)',
    title: '🛒 BOUTIQUE DU CHAPITRE',
    subtitle: 'Monnaie gagnée uniquement en mission · Zéro bonus pay-to-win',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Partie', to: ROUTES.game }, { label: 'Boutique' }],
    modalMaxWidth: 'max-w-3xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameSquad,
    pageId: 'SquadPage (Modal)',
    title: "⚔️ ÉDITEUR D'ESCOUADE",
    subtitle: 'Équipez les rôles débloqués, personnalisez les noms et le Chapitre',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Partie', to: ROUTES.game }, { label: 'Escouade' }],
    modalMaxWidth: 'max-w-3xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameCodex,
    pageId: 'CodexPage (Modal)',
    title: 'CODEX — RÈGLES STRICTES',
    subtitle: 'Règles strictes, châssis et raccourcis clavier',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Partie', to: ROUTES.game }, { label: 'Codex' }],
    modalMaxWidth: 'max-w-2xl',
    modalBorderClass: 'border-[var(--border-default)]',
  },
  {
    path: ROUTES.gameSettings,
    pageId: 'SettingsPage (Modal)',
    title: 'PARAMÈTRES',
    subtitle: 'Affichage du plateau, audio et PWA',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Partie', to: ROUTES.game }, { label: 'Paramètres' }],
    modalMaxWidth: 'max-w-lg',
    modalBorderClass: 'border-[var(--border-default)]',
  },
  {
    path: ROUTES.gameLog,
    pageId: 'LogPage (Modal)',
    title: 'HISTORIQUE AUSPEX',
    subtitle: 'Journal complet des actions, tirs et lancers de dés',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Partie', to: ROUTES.game }, { label: 'Journal' }],
    modalMaxWidth: 'max-w-md',
    modalBorderClass: 'border-emerald-700/80',
  },
] as const;

const NOT_FOUND_META: RouteMeta = {
  path: '*',
  pageId: 'NotFoundPage',
  title: 'SECTEUR INTROUVABLE',
  eyebrow: 'Erreur Auspex 404',
  subtitle: "Ces coordonnées ne correspondent à aucun module de l'application.",
  layouts: ['RootLayout', 'PageLayout'],
  breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: '404' }],
};

export function resolveRouteMeta(pathname: string): RouteMeta {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname || '/';
  return PAGE_LAYOUT_MATRIX.find((r) => r.path === clean) ?? NOT_FOUND_META;
}

export function isGameRoutePath(pathname: string): boolean {
  return pathname === ROUTES.game || pathname.startsWith(`${ROUTES.game}/`);
}
