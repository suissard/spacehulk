import { useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ActionButton } from '../components/ActionButton';
import { Board } from '../components/Board';
import { EndDialog } from '../components/EndDialog';
import { Hud } from '../components/Hud';
import { MobileControls } from '../components/MobileControls';
import { ServerStatusBadge } from '../components/ServerStatusBadge';
import { SquadBar } from '../components/SquadBar';
import { TerminatorLocatorOverlay } from '../components/TerminatorLocatorOverlay';
import { CURRENCY_NAME, selectBuyableCount } from '../game/shop';
import {
  useEconomy,
  useGameDispatch,
  useGameState,
  useUiOverlay,
} from '../hooks/useGame';
import { useKeyboard } from '../hooks/useKeyboard';
import { GameLayout, ModalLayout, PageLayout, RootLayout, type RootNavItem } from '../layouts';
import { usePwa } from '../pwa/usePwa';
import { formatCurrencyAmount } from '../utils/layoutStability';
import { ROUTES, resolveRouteMeta } from './routes';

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

  const navItems: readonly RootNavItem[] = useMemo(
    () => [
      { to: ROUTES.home, label: 'Accueil', icon: '🏠', end: true },
      { to: ROUTES.camp, label: 'Camp', icon: '🎓' },
      { to: ROUTES.missions, label: 'Missions', icon: '🗺️' },
      { to: ROUTES.shop, label: 'Boutique', icon: '🛒', badgeCount: buyableCount },
      { to: ROUTES.squad, label: 'Escouade', icon: '⚔️' },
      { to: ROUTES.codex, label: 'Codex', icon: '📖', mobileNav: false },
    ],
    [buyableCount],
  );

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      notify('📲 Application installée — prête à jouer hors ligne.', 'success');
    }
  };

  const currencySlot = (
    <div
      title={`${CURRENCY_NAME} : ${economy.balance}`}
      aria-label={`${economy.balance} ${CURRENCY_NAME}`}
      className="min-h-[44px] min-w-[80px] px-2.5 rounded-lg bg-slate-900/90 border border-amber-500/65 flex items-center justify-center gap-1 font-orbitron text-xs sm:text-sm font-bold text-[var(--amber-300)] sh-tabular"
    >
      <span>{formatCurrencyAmount(economy.balance)}</span>
    </div>
  );

  const quickActions = (
    <>
      <ServerStatusBadge />
      <Link
        to={ROUTES.codex}
        aria-label="Ouvrir le Codex des règles"
        data-tooltip="Consulter le Codex des règles et raccourcis"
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
          ? 'Mise à jour disponible pour Space Hulk.'
          : installAvailability === 'prompt-ready'
            ? 'Installer Space Hulk pour jouer en plein écran hors ligne.'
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
      brandCode="SH"
      brandTitle="SPACE HULK"
      brandSubtitle="Édition Tactique Stricte"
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
  const meta = resolveRouteMeta(location.pathname);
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
    />
  );
}

export function AppGameLayout() {
  const location = useLocation();
  const { state, showEndModal, doorPickerChoices } = useGameState();
  const {
    dispatch,
    undo,
    requestEndTurn,
    requestToggleDoor,
    selectDoorFromPicker,
    closeDoorPicker,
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
          : 'REACTION_OVERWATCH'
        : null,
    disabled: cleanPath !== ROUTES.game || showEndModal,
    targetMode: state.targetMode,
    marines: state.marines,
    selectedMarineId: state.selectedMarineId,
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
          <TerminatorLocatorOverlay />
          <EndDialog />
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
