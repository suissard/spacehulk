import { useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ActionButton } from '../components/ActionButton';
import { Board } from '../components/Board';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EndDialog } from '../components/EndDialog';
import { Hud } from '../components/Hud';
import { MobileControls } from '../components/MobileControls';
import { ServerStatusBadge } from '../components/ServerStatusBadge';
import { SquadBar } from '../components/SquadBar';
import { SalvagerLocatorOverlay } from '../components/SalvagerLocatorOverlay';
import { selectBuyableCount } from '../game/shop';
import { CurrencyCounter } from '../components/CurrencyCounter';
import {
  useEconomy,
  useGameDispatch,
  useGameState,
  useUiOverlay,
} from '../hooks/useGame';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useKeyboard } from '../hooks/useKeyboard';
import { GameLayout, ModalLayout, PageLayout, RootLayout, type RootNavItem } from '../layouts';
import { usePwa } from '../pwa/usePwa';
import { ROUTES, resolveRouteMeta, withAdminNavItems } from './routes';

export function AppRootLayout() {
  const { economy, economyMode, shopProgression } = useEconomy();
  const { notify } = useUiOverlay();
  const {
    isStandalone,
    isOnline,
    needRefresh,
    isUpdating,
    installAvailability,
    applyUpdate,
    promptInstall,
  } = usePwa();

  const buyableCount = useMemo(
    () => selectBuyableCount(economy, shopProgression, economyMode),
    [economy, shopProgression, economyMode],
  );

  const isAdmin = useAdminAccess() === 'granted';
  const navItems: readonly RootNavItem[] = useMemo(
    () =>
      withAdminNavItems<RootNavItem>(
        [
          { to: ROUTES.home, label: 'Accueil', icon: '🏠', end: true },
          { to: ROUTES.camp, label: 'Briefing', icon: '🎓' },
          { to: ROUTES.missions, label: 'Contrats', icon: '🗺️' },
          { to: ROUTES.shop, label: 'Comptoir', icon: '🛒', badgeCount: buyableCount },
          { to: ROUTES.squad, label: 'Équipe', icon: '⚒️' },
          { to: ROUTES.encyclopedia, label: 'Encyclopédie', icon: '📚', mobileNav: false },
          { to: ROUTES.timeline, label: 'Chronologie', icon: '📅', mobileNav: false },
          { to: ROUTES.codex, label: 'Manuel', icon: '📖', mobileNav: false },
        ],
        isAdmin,
        (item) => ({ ...item, mobileNav: false, iconOnly: true }),
      ),
    [buyableCount, isAdmin],
  );

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      notify('📲 Application installée — prête à jouer hors ligne.', 'success');
    }
  };

  const currencySlot = <CurrencyCounter balance={economy.balance} />;

  const quickActions = (
    <>
      <ServerStatusBadge />
      <Link
        to={ROUTES.encyclopedia}
        aria-label="Ouvrir l’encyclopédie"
        data-tooltip="Consulter l’encyclopédie des armes, armures et monstres"
        className="sh-btn sh-btn--neutre sh-btn--icon md:hidden"
      >
        <span aria-hidden="true">📚</span>
      </Link>
      <Link
        to={ROUTES.timeline}
        aria-label="Ouvrir la chronologie de déblocage"
        data-tooltip="Voir la chronologie complète des déblocages"
        className="sh-btn sh-btn--neutre sh-btn--icon md:hidden"
      >
        <span aria-hidden="true">📅</span>
      </Link>
      <Link
        to={ROUTES.codex}
        aria-label="Ouvrir le manuel tactique"
        data-tooltip="Consulter le manuel des règles et raccourcis"
        className="sh-btn sh-btn--neutre sh-btn--icon md:hidden"
      >
        <span aria-hidden="true">📖</span>
      </Link>
      <Link
        to={ROUTES.settings}
        aria-label="Ouvrir les paramètres"
        data-tooltip="Paramètres d'affichage, audio et PWA"
        className="sh-btn sh-btn--neutre sh-btn--icon relative"
      >
        <span aria-hidden="true">⚙️</span>
        {needRefresh && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--amber-400)] ring-2 ring-[var(--surface-elevated)]"
          />
        )}
      </Link>
    </>
  );

  const footerSlot = !isStandalone ? (
    <footer
      aria-label="Statut d'installation de l'application"
      className="mx-auto max-w-3xl min-h-[48px] px-3 py-2 rounded-xl bg-slate-900/75 border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]"
    >
      <span className="leading-snug break-words">
        {needRefresh
          ? 'Mise à jour disponible pour Terra Nullius.'
          : installAvailability === 'prompt-ready'
            ? 'Installer Terra Nullius pour jouer en plein écran hors ligne.'
            : installAvailability === 'ios-manual'
              ? 'iOS : Partager → « Sur l’écran d’accueil » pour installer.'
              : `Mode navigateur · ${isOnline ? 'En ligne' : 'Hors ligne prêt'}`}
      </span>

      {needRefresh ? (
        <ActionButton
          variant="defense"
          size="sm"
          onClick={() => void applyUpdate()}
          disabled={isUpdating}
          className="shrink-0"
        >
          {isUpdating ? 'MAJ…' : 'Mettre à jour'}
        </ActionButton>
      ) : installAvailability === 'prompt-ready' ? (
        <ActionButton
          variant="valider"
          size="sm"
          onClick={() => void handleInstall()}
          className="shrink-0"
        >
          Installer
        </ActionButton>
      ) : null}
    </footer>
  ) : undefined;

  return (
    <RootLayout
      brandTo={ROUTES.home}
      brandCode="TN"
      brandTitle="TERRA NULLIUS"
      brandSubtitle="Salvage Tactique · 2300"
      currencySlot={currencySlot}
      navItems={navItems}
      quickActions={quickActions}
      footerSlot={footerSlot}
    />
  );
}

export function AppPageLayout() {
  const location = useLocation();
  const { state } = useGameState();
  const { resumeGame } = useUiOverlay();
  const isAdmin = useAdminAccess() === 'granted';
  const meta = resolveRouteMeta(location.pathname, { isAdmin });
  const hasActiveGame = state.started && state.phase !== 'GAMEOVER';

  const actions = (
    <>
      {hasActiveGame && (
        <ActionButton
          variant="valider"
          size="sm"
          onClick={resumeGame}
          className="font-orbitron"
        >
          ▶ Reprendre ({state.mission.code})
        </ActionButton>
      )}
      <Link to={ROUTES.home} className="sh-btn sh-btn--neutre sh-btn--sm font-orbitron">
        ← Accueil
      </Link>
    </>
  );

  return (
    <PageLayout
      title={meta.title}
      eyebrow={meta.eyebrow}
      subtitle={meta.subtitle}
      breadcrumbs={meta.breadcrumbs}
      actions={actions}
      maxWidthClass={meta.pageMaxWidth}
    />
  );
}

export function AppGameLayout() {
  const location = useLocation();
  const { state, showEndModal, abandonConfirmOpen, doorPickerChoices } = useGameState();
  const {
    dispatch,
    undo,
    requestEndTurn,
    requestToggleDoor,
    selectDoorFromPicker,
    closeDoorPicker,
    confirmAbandonMission,
    cancelAbandonMission,
  } = useGameDispatch();
  const { togglePause } = useUiOverlay();

  const cleanPath =
    location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname || '/';

  useKeyboard({
    phase: state.phase,
    isAnimating: state.isAnimating,
    prompt: state.placement
      ? 'PLACEMENT'
      : state.reaction
        ? state.reaction.stage === 'CP'
          ? 'REACTION_CP'
          : state.reaction.stage === 'UNJAM'
            ? 'REACTION_UNJAM'
            : 'REACTION_OVERWATCH'
        : null,
    disabled: cleanPath !== ROUTES.game || showEndModal || abandonConfirmOpen,
    targetMode: state.targetMode,
    salvagers: state.salvagers,
    selectedSalvagerId: state.selectedSalvagerId,
    doorPickerChoices,
    dispatch,
    onUndo: undo,
    onTogglePause: togglePause,
    onEndTurn: requestEndTurn,
    onRequestToggleDoor: requestToggleDoor,
    onSelectDoorFromPicker: selectDoorFromPicker,
    onCloseDoorPicker: closeDoorPicker,
  });

  return (
    <GameLayout
      hud={<Hud />}
      board={<Board />}
      sidebar={
        <>
          <SquadBar />
          <MobileControls />
        </>
      }
      overlays={
        <>
          <SalvagerLocatorOverlay />
          <EndDialog />
          <ConfirmDialog
            open={abandonConfirmOpen}
            titleId="abandon-mission-confirm-title"
            title="Abandonner le contrat ?"
            message="Abandonner la mission en cours ? Elle sera comptée comme une défaite."
            confirmLabel="Abandonner"
            cancelLabel="Continuer la mission"
            confirmVariant="combat"
            onConfirm={confirmAbandonMission}
            onCancel={cancelAbandonMission}
          />
        </>
      }
    />
  );
}

export function AppModalLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isReloadingFromServer } = usePwa();
  const meta = resolveRouteMeta(location.pathname);

  const cleanPath =
    location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname || '/';
  const disableClose = cleanPath === ROUTES.gameSettings && isReloadingFromServer;

  return (
    <ModalLayout
      title={meta.title}
      subtitle={meta.subtitle}
      titleId={`modal-title-${meta.pageId}`}
      descriptionId={meta.subtitle ? `modal-desc-${meta.pageId}` : undefined}
      maxWidthClass={meta.modalMaxWidth}
      borderClass={meta.modalBorderClass}
      disableClose={disableClose}
      onClose={() => navigate(ROUTES.game)}
    />
  );
}
