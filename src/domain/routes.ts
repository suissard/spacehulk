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
  workshop: '/atelier',
  squad: '/escouade',
  archives: '/archives',
  codex: '/codex',
  encyclopedia: '/encyclopedie',
  timeline: '/chronologie',
  settings: '/parametres',
  game: '/jeu',
  gameCamp: '/jeu/camp',
  gameMissions: '/jeu/missions',
  gameWorkshop: '/jeu/atelier',
  gameSquad: '/jeu/escouade',
  gameArchives: '/jeu/archives',
  gameCodex: '/jeu/codex',
  gameEncyclopedia: '/jeu/encyclopedie',
  gameTimeline: '/jeu/chronologie',
  gameSettings: '/jeu/parametres',
  gameLog: '/jeu/journal',
  /** Outils d'administration (rôle `admin` vérifié côté serveur). */
  adminSimulation: '/admin/simulation',
  adminEditor: '/admin/editeur',
  adminExperiments: '/admin/hypotheses',
  adminDuel: '/admin/duel',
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
  /** Largeur maximale du contenu en PageLayout (défaut `max-w-4xl`). */
  pageMaxWidth?: string;
  /** Page réservée aux administrateurs : invisible (404) pour tout autre visiteur. */
  adminOnly?: boolean;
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
    title: 'FORMATION',
    eyebrow: 'Chantier d’instruction du Consortium',
    subtitle: '4 modules pour apprendre les manœuvres & aperçu des équipements à débloquer',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Formation' }],
  },
  {
    path: ROUTES.missions,
    pageId: 'MissionsPage',
    title: 'CONTRATS & ÉPAVES',
    eyebrow: 'Lidar Orbital',
    subtitle: 'Épaves procédurales · rejouez un contrat pour battre votre record',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Contrats' }],
    pageMaxWidth: 'max-w-5xl',
  },
  {
    path: ROUTES.workshop,
    pageId: 'WorkshopPage',
    title: 'ATELIER DES LIVRÉES',
    eyebrow: 'Finitions & Consortiums',
    subtitle: 'Apparence uniquement · Crédits gagnés en contrat · Zéro bonus pay-to-win',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Atelier' }],
  },
  {
    path: ROUTES.squad,
    pageId: 'SquadPage',
    title: 'ESCOUADE',
    eyebrow: 'Recrues, Armement & Ravitaillement',
    subtitle: 'Composez l’escouade, équipez-la et achetez armures et dotations sur place',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Escouade' }],
    pageMaxWidth: 'max-w-5xl',
  },
  {
    path: ROUTES.archives,
    pageId: 'CareerPage',
    title: 'ARCHIVES — CARRIÈRE',
    eyebrow: 'Registre du Consortium',
    subtitle: 'Records, vétérans et ressources ; manuel, encyclopédie et chronologie en onglets',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Archives' }],
  },
  {
    path: ROUTES.codex,
    pageId: 'CodexPage',
    title: 'MANUEL — RÈGLES STRICTES',
    eyebrow: 'Archives Techniques',
    subtitle: 'Coûts en PA, probabilités de combat, châssis & raccourcis clavier',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [
      { label: 'Accueil', to: ROUTES.home },
      { label: 'Archives', to: ROUTES.archives },
      { label: 'Manuel' },
    ],
  },
  {
    path: ROUTES.encyclopedia,
    pageId: 'EncyclopediaPage',
    title: 'ENCYCLOPÉDIE DU SECTEUR',
    eyebrow: 'Base Technique & Bestiaire',
    subtitle: 'Détail complet des armes, armures et hôtes de la Verdure tels qu’en jeu',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [
      { label: 'Accueil', to: ROUTES.home },
      { label: 'Archives', to: ROUTES.archives },
      { label: 'Encyclopédie' },
    ],
    pageMaxWidth: 'max-w-5xl',
  },
  {
    path: ROUTES.timeline,
    pageId: 'TimelinePage',
    title: 'CHRONOLOGIE DE DÉBLOCAGE',
    eyebrow: 'Projection & Arsenal',
    subtitle: 'Frise complète des rôles, armes, armures, dotations et livrées au fil des contrats',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [
      { label: 'Accueil', to: ROUTES.home },
      { label: 'Archives', to: ROUTES.archives },
      { label: 'Chronologie' },
    ],
    pageMaxWidth: 'max-w-5xl',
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
    title: 'FORMATION',
    subtitle: '4 modules pour apprendre les manœuvres',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Formation' }],
    modalMaxWidth: 'max-w-2xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameMissions,
    pageId: 'MissionsPage (Modal)',
    title: 'CONTRATS & ÉPAVES',
    subtitle: 'Épaves procédurales · rejouez un contrat pour battre votre record',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Contrats' }],
    modalMaxWidth: 'max-w-4xl',
    modalBorderClass: 'border-[var(--rust-700)]',
  },
  {
    path: ROUTES.gameWorkshop,
    pageId: 'WorkshopPage (Modal)',
    title: '🎨 ATELIER DES LIVRÉES',
    subtitle: 'Finitions d’outils et livrées de consortium · apparence uniquement',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Atelier' }],
    modalMaxWidth: 'max-w-3xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameSquad,
    pageId: 'SquadPage (Modal)',
    title: '⚒️ ESCOUADE',
    subtitle: 'Recrues, armement, ravitaillement, noms et livrées',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Escouade' }],
    modalMaxWidth: 'max-w-4xl',
    modalBorderClass: 'border-[var(--amber-500)]',
  },
  {
    path: ROUTES.gameArchives,
    pageId: 'CareerPage (Modal)',
    title: 'ARCHIVES — CARRIÈRE',
    subtitle: 'Records, vétérans et ressources',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [{ label: 'Opération', to: ROUTES.game }, { label: 'Archives' }],
    modalMaxWidth: 'max-w-2xl',
    modalBorderClass: 'border-[var(--border-default)]',
  },
  {
    path: ROUTES.gameCodex,
    pageId: 'CodexPage (Modal)',
    title: 'MANUEL — RÈGLES STRICTES',
    subtitle: 'Règles strictes, châssis et raccourcis clavier',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [
      { label: 'Opération', to: ROUTES.game },
      { label: 'Archives', to: ROUTES.gameArchives },
      { label: 'Manuel' },
    ],
    modalMaxWidth: 'max-w-2xl',
    modalBorderClass: 'border-[var(--border-default)]',
  },
  {
    path: ROUTES.gameEncyclopedia,
    pageId: 'EncyclopediaPage (Modal)',
    title: 'ENCYCLOPÉDIE DU SECTEUR',
    subtitle: 'Armes, armures et hôtes de la Verdure',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [
      { label: 'Opération', to: ROUTES.game },
      { label: 'Archives', to: ROUTES.gameArchives },
      { label: 'Encyclopédie' },
    ],
    modalMaxWidth: 'max-w-4xl',
    modalBorderClass: 'border-[var(--border-default)]',
  },
  {
    path: ROUTES.gameTimeline,
    pageId: 'TimelinePage (Modal)',
    title: 'CHRONOLOGIE DE DÉBLOCAGE',
    subtitle: 'Prochains équipements au fil des contrats',
    layouts: ['GameLayout', 'ModalLayout'],
    breadcrumbs: [
      { label: 'Opération', to: ROUTES.game },
      { label: 'Archives', to: ROUTES.gameArchives },
      { label: 'Chronologie' },
    ],
    modalMaxWidth: 'max-w-4xl',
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
  {
    path: ROUTES.adminSimulation,
    pageId: 'SimulationPage',
    title: 'BANC DE SIMULATION',
    eyebrow: 'Outils admin · Équilibrage',
    subtitle: 'Parties IA contre IA en série, statistiques par contrat, carte et arme',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [
      { label: 'Accueil', to: ROUTES.home },
      { label: 'Admin' },
      { label: 'Simulation' },
    ],
    pageMaxWidth: 'max-w-6xl',
    adminOnly: true,
  },
  {
    path: ROUTES.adminExperiments,
    pageId: 'ExperimentPage',
    title: 'PLAN D’EXPÉRIENCE',
    eyebrow: 'Outils admin · Équilibrage',
    subtitle: 'Croiser plusieurs paramètres et mesurer leur impact sur le taux de victoire',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [
      { label: 'Accueil', to: ROUTES.home },
      { label: 'Admin' },
      { label: 'Hypothèses' },
    ],
    pageMaxWidth: 'max-w-6xl',
    adminOnly: true,
  },
  {
    path: ROUTES.adminEditor,
    pageId: 'MapEditorPage',
    title: 'ÉDITEUR D’ÉPAVES',
    eyebrow: 'Outils admin · Cartes',
    subtitle: 'Création de cartes et de tronçons, sas larges, validation en direct',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Admin' }, { label: 'Éditeur' }],
    pageMaxWidth: 'max-w-6xl',
    adminOnly: true,
  },
  {
    path: ROUTES.adminDuel,
    pageId: 'DuelPage',
    title: 'DUEL EN COULOIR',
    eyebrow: 'Outils admin · Équilibrage',
    subtitle: 'Rencontre frontale en couloir droit entre troupes et monstruosités',
    layouts: ['RootLayout', 'PageLayout'],
    breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: 'Admin' }, { label: 'Duel' }],
    pageMaxWidth: 'max-w-6xl',
    adminOnly: true,
  },
] as const;

/** Entrées de navigation des outils d'administration (affichées aux seuls admins). */
export const ADMIN_NAV_ITEMS: readonly { to: string; label: string; icon: string }[] = [
  { to: ROUTES.adminSimulation, label: 'Simulation', icon: '🧪' },
  { to: ROUTES.adminExperiments, label: 'Hypothèses', icon: '🔬' },
  { to: ROUTES.adminDuel, label: 'Duel', icon: '⚔️' },
  { to: ROUTES.adminEditor, label: 'Éditeur', icon: '🧱' },
];

/** Vrai si le chemin désigne une page réservée aux administrateurs. */
export function isAdminRoutePath(pathname: string): boolean {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return clean === '/admin' || clean.startsWith('/admin/');
}

/** Ajoute les entrées admin à une navigation, uniquement si l'accès est accordé. */
export function withAdminNavItems<T extends { to: string }>(
  items: readonly T[],
  isAdmin: boolean,
  toItem: (admin: (typeof ADMIN_NAV_ITEMS)[number]) => T,
): readonly T[] {
  return isAdmin ? [...items, ...ADMIN_NAV_ITEMS.map(toItem)] : items;
}

const NOT_FOUND_META: RouteMeta = {
  path: '*',
  pageId: 'NotFoundPage',
  title: 'SECTEUR INTROUVABLE',
  eyebrow: 'Erreur Lidar 404',
  subtitle: "Ces coordonnées ne correspondent à aucun module de l'application.",
  layouts: ['RootLayout', 'PageLayout'],
  breadcrumbs: [{ label: 'Accueil', to: ROUTES.home }, { label: '404' }],
};

/**
 * Métadonnées de la route. Une page `adminOnly` n'est révélée (titre, fil d'Ariane)
 * que si `options.isAdmin` est vrai : sinon elle se présente comme une 404.
 */
export function resolveRouteMeta(pathname: string, options: { isAdmin?: boolean } = {}): RouteMeta {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname || '/';
  const meta = PAGE_LAYOUT_MATRIX.find((r) => r.path === clean);
  if (!meta || (meta.adminOnly && !options.isAdmin)) return NOT_FOUND_META;
  return meta;
}

export function isGameRoutePath(pathname: string): boolean {
  return pathname === ROUTES.game || pathname.startsWith(`${ROUTES.game}/`);
}
