/**
 * Module de domaine pur : constantes de routes et métadonnées de navigation.
 * Placé hors de `src/router/` pour éliminer tout cycle `hooks/pages/components <-> router`.
 */
export interface RouteBreadcrumbItem {
  label: string;
  to?: string;
}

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
  breadcrumbs: readonly RouteBreadcrumbItem[];
  modalMaxWidth?: string;
  modalBorderClass?: string;
}

export function normalizeRouterBasename(baseUrl?: string): string {
  const trimmed = (baseUrl ?? '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  return withoutTrailing.startsWith('/') ? withoutTrailing : `/${withoutTrailing}`;
}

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
    title: 'CHANTIER D’INSTRUCTION',
    eyebrow: 'Qualification Consortium',
    subtitle: 'Tutoriel progressif en 4 modules & déblocage des rôles spécialisés',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Chantier d’instruction' }],
  },
  {
    path: ROUTES.missions,
    pageId: 'MissionsPage',
    title: 'CONTRATS & ÉPAVES',
    eyebrow: 'Lidar Orbital',
    subtitle: 'Tutoriel progressif, Épaves procédurales & Contrats classiques',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Contrats' }],
  },
  {
    path: ROUTES.shop,
    pageId: 'ShopPage',
    title: 'COMPTOIR DU CONSORTIUM',
    eyebrow: 'Ravitaillement & Licences',
    subtitle: 'Crédits gagnés uniquement en contrat · Zéro bonus pay-to-win',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Boutique' }],
  },
  {
    path: ROUTES.squad,
    pageId: 'SquadPage',
    title: "ATELIER D'ÉQUIPAGE",
    eyebrow: 'Soudure & Livrées',
    subtitle: 'Équipez vos exosquelettes, outils à deux mains, noms et livrées de Consortium',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Équipage' }],
  },
  {
    path: ROUTES.codex,
    pageId: 'CodexPage',
    title: 'MANUEL — RÈGLES STRICTES',
    eyebrow: 'Archives Techniques',
    subtitle: 'Coûts en PA, probabilités de combat, châssis & raccourcis clavier',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Manuel' }],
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
    title: 'Opération en cours',
    layouts: ['GameLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Opération' }],
  },
  {
    path: ROUTES.gameCamp,
    pageId: 'CampPage (Modal)',
    title: "CHANTIER D'INSTRUCTION",
    subtitle: 'Tutoriel progressif en 4 modules & déblocage des rôles',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Instruction' }],
    modalMaxWidth: 'max-w-2xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameMissions,
    pageId: 'MissionsPage (Modal)',
    title: 'CONTRATS & ÉPAVES',
    subtitle: 'Tutoriel progressif, Épaves procédurales & Contrats classiques',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Contrats' }],
    modalMaxWidth: 'max-w-xl',
    modalBorderClass: 'border-[var(--rust-700)]',
  },
  {
    path: ROUTES.gameShop,
    pageId: 'ShopPage (Modal)',
    title: '🛒 COMPTOIR DU CONSORTIUM',
    subtitle: 'Crédits gagnés uniquement en contrat · Zéro bonus pay-to-win',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Boutique' }],
    modalMaxWidth: 'max-w-3xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameSquad,
    pageId: 'SquadPage (Modal)',
    title: "🔧 ATELIER D'ÉQUIPAGE",
    subtitle: 'Équipez les rôles débloqués, personnalisez les noms et la livrée',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Équipage' }],
    modalMaxWidth: 'max-w-3xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameCodex,
    pageId: 'CodexPage (Modal)',
    title: 'MANUEL — RÈGLES STRICTES',
    subtitle: 'Règles strictes, châssis et raccourcis clavier',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Manuel' }],
    modalMaxWidth: 'max-w-2xl',
    modalBorderClass: 'border-[var(--border-default)]',
  },
  {
    path: ROUTES.gameSettings,
    pageId: 'SettingsPage (Modal)',
    title: 'PARAMÈTRES',
    subtitle: 'Affichage du plateau, audio et PWA',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Paramètres' }],
    modalMaxWidth: 'max-w-lg',
    modalBorderClass: 'border-[var(--border-default)]',
  },
  {
    path: ROUTES.gameLog,
    pageId: 'LogPage (Modal)',
    title: 'JOURNAL LIDAR',
    subtitle: 'Journal complet des actions, tirs et lancers de dés',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Journal' }],
    modalMaxWidth: 'max-w-md',
    modalBorderClass: 'border-cyan-700/80',
  },
] as const;

const NOT_FOUND_META: RouteMeta = {
  path: '*',
  pageId: 'NotFoundPage',
  title: 'SECTEUR INTROUVABLE',
  eyebrow: 'Erreur Lidar 404',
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
