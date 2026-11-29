import { useState, type ReactNode } from 'react';
import {
  canMarineAct,
  checkFireButton,
  checkMarineAction,
  getActionCost,
  getFireMode,
  getFrontClosedDoor,
  type MarineActionKind,
} from '../game/actions';
import { getActionableDoorsForMarine, getSelectedMarine } from '../game/board';
import {
  getMeleeWinChance,
  getOverwatchHitChance,
  getRangedHitChance,
  getRangedWeapon,
} from '../game/combat';
import { checkPsychicPower } from '../game/engine';
import { getMeleeTargetForMarine, getVisibleStealersForMarine } from '../game/pathfinding';
import { RULES } from '../game/rules';
import { useGame } from '../hooks/useGame';
import { logToneClass } from '../utils/logTones';
import {
  explainActionUnavailable,
  getSquadRemainingAp,
  toggleControlAccordion,
  type ControlAccordionId,
  type TacticalActionKind,
} from '../utils/uxHelpers';

interface ControlAccordionSectionProps {
  id: ControlAccordionId;
  icon: string;
  title: string;
  summary: string;
  tooltip: string;
  openGroup: ControlAccordionId | null;
  onToggle: (id: ControlAccordionId) => void;
  children: ReactNode;
}

function ControlAccordionSection({
  id,
  icon,
  title,
  summary,
  tooltip,
  openGroup,
  onToggle,
  children,
}: ControlAccordionSectionProps) {
  const isOpen = openGroup === id;
  const panelId = `tactical-group-${id}`;

  return (
    <div className="rounded-lg border border-[var(--border-default)] bg-slate-950/75 overflow-hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        data-tooltip={tooltip}
        onClick={() => onToggle(id)}
        className={`w-full min-h-[38px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition ${
          isOpen
            ? 'bg-slate-800/95 text-[var(--text-primary)] border-b border-[var(--border-subtle)]'
            : 'bg-slate-900/90 text-[var(--text-secondary)] hover:bg-slate-800/80'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0 font-orbitron text-[11px] font-bold tracking-wide truncate">
          <span aria-hidden="true">{icon}</span>
          <span className="truncate">{title}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-950/85 border border-[var(--border-subtle)] font-semibold text-[var(--amber-300)]">
            {summary}
          </span>
          <span aria-hidden="true" className="text-xs text-[var(--text-muted)]">
            {isOpen ? '▾' : '▸'}
          </span>
        </span>
      </button>
      {isOpen && (
        <div id={panelId} className="p-1.5">
          {children}
        </div>
      )}
    </div>
  );
}

export function MobileControls() {
  const { state, dispatch, notify, canUndo, undo, requestEndTurn, requestToggleDoor } = useGame();
  const [openGroup, setOpenGroup] = useState<ControlAccordionId | null>('combat');
  const m = getSelectedMarine(state);

  const handleToggleGroup = (target: ControlAccordionId) => {
    setOpenGroup((prev) => toggleControlAccordion(prev, target));
  };

  const canAct = canMarineAct(state) && m !== null;
  const inReaction = state.reaction?.stage === 'CP';
  // Toutes les conditions viennent de game/actions : boutons et moteur ne peuvent pas diverger.
  const available = (kind: MarineActionKind): boolean =>
    canAct && m !== null && checkMarineAction(state, m, kind).ok;
  const unit = inReaction ? 'PC' : 'PA';
  const pa = (kind: MarineActionKind) => `${getActionCost(kind)} ${unit}`;

  const actionableDoors = canAct ? getActionableDoorsForMarine(state, m) : [];
  const frontDoor = actionableDoors[0] ?? null;
  const meleeTarget = canAct ? getMeleeTargetForMarine(state, m) : null;
  const visibleStealers = canAct ? getVisibleStealersForMarine(state, m) : [];
  const squadApLeft = getSquadRemainingAp(state);
  const readyToEndTurn = canAct && !inReaction && squadApLeft === 0 && state.cp === 0;
  const weapon = m ? getRangedWeapon(m) : null;

  const fireMode = m ? getFireMode(state, m) : 'SHOOT';
  const cancelFlamer = fireMode === 'FLAMER' && state.targetMode === 'FLAMER';
  const fireUnavailable = !(canAct && m !== null && (cancelFlamer || checkFireButton(state, m).ok));
  let fireWarn = false;
  let fireTitle: string;
  let fireCost: string;

  const closest = visibleStealers[0] ?? null;
  const isSustained = Boolean(closest && m && m.sustainedTarget === closest.id);
  const shootTitle = isSustained
    ? '🔥 Soutenu'
    : weapon === 'ASSAULT_CANNON'
      ? '💥 Canon'
      : '🔥 Tirer';
  const shootCost = closest
    ? `${pa('SHOOT')} · ${getRangedHitChance(weapon, isSustained, closest.broodlord ? 2 : 1)}%`
    : 'Aucune cible';

  if (fireMode === 'UNJAM') {
    fireWarn = !fireUnavailable;
    fireTitle = '🔧 Désenrayer';
    fireCost = pa('UNJAM');
  } else if (fireMode === 'MELEE' && m) {
    fireTitle = '⚔ Assaut';
    fireCost = `${pa('MELEE')} · ${getMeleeWinChance(m)}%`;
  } else if (fireMode === 'FLAMER' && m) {
    fireTitle = cancelFlamer ? '✕ Annuler' : '🔥 Flamme';
    fireCost =
      m.ammo > 0 ? `${pa('FLAMER')} · ${m.ammo}/${RULES.flamerAmmo}` : `Vide (0/${RULES.flamerAmmo})`;
  } else if (fireMode === 'ATTACK_DOOR') {
    fireTitle = '🪓 Enfoncer';
    fireCost = `${pa('ATTACK_DOOR')} · ${m?.melee === 'CHAINFIST' ? 'auto' : '6 requis'}`;
  } else if (fireMode === 'NONE') {
    fireTitle = '⚔ Mêlée seule';
    fireCost = 'Aucune arme de tir';
  } else {
    fireTitle = shootTitle;
    fireCost = shootCost;
  }

  const turnUnavailable = !available('TURN');
  const overwatchUnavailable = !available('OVERWATCH');
  const doorUnavailable = !available('DOOR');
  const guardUnavailable = !available('GUARD');
  const cpUnavailable = !available('SPEND_CP');
  const endTurnUnavailable = !(state.phase === 'MARINES' && !state.isAnimating && !state.placement);

  const runOrExplain = (kind: TacticalActionKind, unavailable: boolean, run: () => void) => {
    if (unavailable) {
      notify(explainActionUnavailable(kind, state, m), 'warning');
      return;
    }
    run();
  };

  const ladderAvailable = available('LADDER');

  const isLibrarian = m?.role === 'LIBRARIAN' && state.phase === 'MARINES';
  const psiReason = (cost: number) => checkPsychicPower(state, cost);
  const equipment: {
    key: string;
    label: string;
    cost: string;
    tooltip: string;
    unavailable: string | null;
    run: () => void;
    active?: boolean;
  }[] = [];
  if (m && state.phase === 'MARINES' && state.cpRerollAvailable && state.marines.some((u) => u.alive && u.role === 'SERGEANT')) {
    equipment.push({
      key: 'reroll-cp',
      label: '🎲 Retirer PC',
      cost: `${state.cp} PC`,
      tooltip: 'Pouvoir du Sergent : relancer les Points de Commandement du tour avant la 1re action (le 2e jet est conservé)',
      unavailable: null,
      run: () => dispatch({ type: 'REROLL_CP' }),
    });
  }
  if (m && meleeTarget && weapon !== null) {
    if (fireMode === 'MELEE') {
      if (weapon === 'HEAVY_FLAMER') {
        const flamerActive = state.targetMode === 'FLAMER';
        const flamerOk = flamerActive || available('FLAMER');
        equipment.push({
          key: 'shoot-melee',
          label: flamerActive ? '✕ Annuler' : '🔥 Flamme',
          cost:
            m.ammo > 0
              ? `${pa('FLAMER')} · ${m.ammo}/${RULES.flamerAmmo}`
              : `Vide (0/${RULES.flamerAmmo})`,
          tooltip: flamerActive
            ? 'Annuler le ciblage du Lance-Flammes [Échap]'
            : 'Embraser la section du Genestealer devant vous au Lance-Flammes, même au corps-à-corps (2 PA) [T]',
          unavailable: flamerOk ? null : explainActionUnavailable('FLAMER' as TacticalActionKind, state, m),
          run: () => dispatch({ type: 'SHOOT_BUTTON' }),
          active: flamerActive,
        });
      } else {
        equipment.push({
          key: 'shoot-melee',
          label: shootTitle,
          cost: shootCost,
          tooltip: `Tirer à bout portant sur le Genestealer au corps-à-corps sans engager la mêlée (${pa('SHOOT')}) [T]`,
          unavailable: available('SHOOT') ? null : explainActionUnavailable('SHOOT', state, m),
          run: () => dispatch({ type: 'SHOOT_BUTTON' }),
        });
      }
    } else if (fireMode === 'UNJAM') {
      equipment.push({
        key: 'melee-alt',
        label: '⚔ Assaut',
        cost: `${pa('MELEE')} · ${getMeleeWinChance(m)}%`,
        tooltip: `Engager un assaut au corps-à-corps contre le Genestealer devant vous même si le Fulgurant est enrayé (${pa('MELEE')})`,
        unavailable: available('MELEE') ? null : explainActionUnavailable('MELEE', state, m),
        run: () => dispatch({ type: 'MELEE_BUTTON' }),
      });
    }
  }
  if (m && weapon === 'ASSAULT_CANNON') {
    equipment.push({
      key: 'reload',
      label: '🔄 Recharger',
      cost: m.reloaded ? 'Déjà fait' : pa('RELOAD'),
      tooltip: `Recharger le Canon d'Assaut (+${RULES.cannonReloadAmmo} tirs, 1× par partie ; un triple provoque une explosion) (${pa('RELOAD')})`,
      unavailable: available('RELOAD') ? null : explainActionUnavailable('RELOAD', state, m),
      run: () => dispatch({ type: 'RELOAD' }),
    });
  }
  if (m && getFrontClosedDoor(state, m) && fireMode !== 'ATTACK_DOOR') {
    equipment.push({
      key: 'door',
      label: '🪓 Enfoncer',
      cost: `${pa('ATTACK_DOOR')} · ${m.melee === 'CHAINFIST' ? 'auto' : '6'}`,
      tooltip: `Détruire définitivement la porte fermée devant vous au corps-à-corps (${m.melee === 'CHAINFIST' ? 'réussite auto' : 'sur 6'}) (${pa('ATTACK_DOOR')})`,
      unavailable: available('ATTACK_DOOR') ? null : explainActionUnavailable('ATTACK_DOOR', state, m),
      run: () => dispatch({ type: 'ATTACK_DOOR' }),
    });
  }
  if (m?.hasCat) {
    equipment.push({
      key: 'give',
      label: '🤝 Donner',
      cost: pa('GIVE'),
      tooltip: `Transférer l'unité C.A.T. au Terminator allié placé juste devant vous (${pa('GIVE')})`,
      unavailable: available('GIVE') ? null : explainActionUnavailable('GIVE', state, m),
      run: () => dispatch({ type: 'GIVE_ITEM' }),
    });
  }
  if (isLibrarian) {
    equipment.push(
      {
        key: 'presc',
        label: '🔮 Prescience',
        cost: `${RULES.psi.prescience} Psi`,
        tooltip: `Pouvoir psychique : récupérer 1 Point de Commandement déjà dépensé ce tour (${RULES.psi.prescience} Psi, 0 PA)`,
        unavailable:
          psiReason(RULES.psi.prescience) ??
          (state.cpSpent > 0 ? null : 'Aucun PC dépensé à récupérer.'),
        run: () => dispatch({ type: 'PSI_PRESCIENCE' }),
      },
      {
        key: 'barrier',
        label: '🛡 Barrière',
        cost: `${RULES.psi.barrier} Psi`,
        tooltip: `Pouvoir psychique : dresser une barrière infranchissable sur une case vide jusqu'à la fin du tour (${RULES.psi.barrier} Psi, 0 PA)`,
        unavailable: psiReason(RULES.psi.barrier),
        run: () => dispatch({ type: 'PSI_TARGET', mode: 'PSI_BARRIER' }),
        active: state.targetMode === 'PSI_BARRIER',
      },
      {
        key: 'storm',
        label: '🌀 Tempête',
        cost: `${RULES.psi.storm} Psi · 2+`,
        tooltip: `Pouvoir psychique : foudroyer un Genestealer ou Blip jusqu'à ${RULES.psi.stormRange} cases, détruit sur 2+ (${RULES.psi.storm} Psi, 0 PA)`,
        unavailable: psiReason(RULES.psi.storm),
        run: () => dispatch({ type: 'PSI_TARGET', mode: 'PSI_STORM' }),
        active: state.targetMode === 'PSI_STORM',
      },
      {
        key: 'stormSection',
        label: '🌀 Section',
        cost: `${RULES.psi.storm} Psi · 4+`,
        tooltip: `Pouvoir psychique : frapper toute une section du vaisseau, chaque Xenos détruit sur 4+ (${RULES.psi.storm} Psi, 0 PA)`,
        unavailable: psiReason(RULES.psi.storm),
        run: () => dispatch({ type: 'PSI_TARGET', mode: 'PSI_STORM_SECTION' }),
        active: state.targetMode === 'PSI_STORM_SECTION',
      },
    );
  }

  const combatSummary = m?.overwatch
    ? 'Alerte active'
    : m?.guard
      ? 'Garde active'
      : fireTitle.replace(/^[^\wÀ-ÿ]+/, '');
  const equipmentSummary = equipment.length > 0 ? `${equipment.length} dispo` : 'Aucun';

  return (
    <>
      <div className="p-2 flex flex-col gap-1.5">
        {/* Toujours visible : Rotations (les déplacements se font par clic direct sur le plateau) */}
        <div
          className={`grid gap-1.5 ${m && state.ladders.length > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}
          role="group"
          aria-label="Rotations du Terminator"
        >
          <button
            type="button"
            aria-disabled={turnUnavailable}
            aria-label={`Pivoter à gauche de 90 degrés, ${pa('TURN')}, raccourci Q`}
            onClick={() =>
              runOrExplain('TURN_L', turnUnavailable, () =>
                dispatch({ type: 'TURN_MARINE', deltaDir: -1 }),
              )
            }
            className="tac-btn"
            data-tooltip={`Pivoter de 90° à gauche pour orienter le champ de vision (${pa('TURN')}) [Q / ←]`}
          >
            <span className="text-base leading-none" aria-hidden="true">
              ↺
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">90° G ({pa('TURN')})</span>
          </button>

          {m && state.ladders.length > 0 && (
            <button
              type="button"
              aria-disabled={!ladderAvailable}
              aria-label={`Emprunter l'échelle, ${pa('LADDER')}`}
              onClick={() =>
                runOrExplain('LADDER', !ladderAvailable, () =>
                  dispatch({ type: 'MOVE_MARINE', moveType: 'LADDER' }),
                )
              }
              className="tac-btn"
              data-tooltip={`Changer de niveau via l'échelle située sous le Terminator (${pa('LADDER')})`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                ⇅
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">{pa('LADDER')}</span>
            </button>
          )}

          <button
            type="button"
            aria-disabled={turnUnavailable}
            aria-label={`Pivoter à droite de 90 degrés, ${pa('TURN')}, raccourci D`}
            onClick={() =>
              runOrExplain('TURN_R', turnUnavailable, () =>
                dispatch({ type: 'TURN_MARINE', deltaDir: 1 }),
              )
            }
            className="tac-btn"
            data-tooltip={`Pivoter de 90° à droite pour orienter le champ de vision (${pa('TURN')}) [D / →]`}
          >
            <span className="text-base leading-none" aria-hidden="true">
              ↻
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">90° D ({pa('TURN')})</span>
          </button>
        </div>

        {/* Accordéon 1 : Combat & Postures */}
        <ControlAccordionSection
          id="combat"
          icon="⚔"
          title="Combat & Postures"
          summary={combatSummary}
          tooltip="Déplier ou replier les actions de tir, corps-à-corps, Alerte, porte et Garde (ferme l'autre groupe ouvert)"
          openGroup={openGroup}
          onToggle={handleToggleGroup}
        >
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Actions de combat">
            <button
              type="button"
              aria-disabled={fireUnavailable}
              aria-pressed={state.targetMode === 'FLAMER'}
              aria-label={`${fireTitle}, ${fireCost}, raccourci F`}
              onClick={() =>
                runOrExplain('FIRE', fireUnavailable, () => dispatch({ type: 'FIRE_BUTTON' }))
              }
              className={`tac-btn tac-btn-red ${fireWarn ? 'tac-btn-warn' : ''} ${
                state.targetMode === 'FLAMER' ? 'tac-btn-active' : ''
              }`}
              data-tooltip={
                fireMode === 'UNJAM'
                  ? `Désenrayer le Fulgurant bloqué lors d'un tir d'Alerte (${pa('UNJAM')}) [F]`
                  : fireMode === 'MELEE'
                    ? `Engager le corps-à-corps contre le Genestealer devant vous (${pa('MELEE')}) [F]`
                    : fireMode === 'FLAMER'
                      ? cancelFlamer
                        ? 'Annuler le ciblage du Lance-Flammes [Échap]'
                        : `Embraser toute une section en ligne de vue, tue sur 2+ (${pa('FLAMER')}) [F]`
                      : fireMode === 'ATTACK_DOOR'
                        ? `Tenter de détruire la porte fermée devant vous au corps-à-corps (${pa('ATTACK_DOOR')}) [F]`
                        : fireMode === 'NONE'
                          ? 'Aucune arme de tir : attaquez au corps-à-corps [F]'
                          : `Tirer sur le Genestealer visible le plus proche ; 2× de suite = Tir Soutenu (${pa('SHOOT')}) [F]`
              }
            >
              <span className="text-xs font-bold leading-none">{fireTitle}</span>
              <span className="text-[11px] text-red-100">{fireCost}</span>
            </button>

            <button
              type="button"
              aria-disabled={overwatchUnavailable}
              aria-pressed={Boolean(m?.overwatch)}
              aria-label={`État d'Alerte, ${pa('OVERWATCH')}, raccourci O`}
              onClick={() =>
                runOrExplain('OVERWATCH', overwatchUnavailable, () =>
                  dispatch({ type: 'OVERWATCH' }),
                )
              }
              className={`tac-btn tac-btn-amber ${m?.overwatch ? 'tac-btn-active' : ''}`}
              data-tooltip={`Passer en État d'Alerte : tire automatiquement pendant le tour Xenos sur toute cible en vue, mais s'enraye sur un double (${pa('OVERWATCH')}) [O]`}
            >
              <span className="text-xs font-bold leading-none">👁 Alerte</span>
              <span className="text-[11px] text-amber-100">
                {weapon === 'HEAVY_FLAMER' || weapon === null
                  ? 'Interdit'
                  : m?.overwatch
                    ? m.jammed
                      ? 'Enrayé'
                      : 'Actif'
                    : `${pa('OVERWATCH')} · ${
                        weapon === 'ASSAULT_CANNON'
                          ? getRangedHitChance('ASSAULT_CANNON', false)
                          : getOverwatchHitChance()
                      }%`}
              </span>
            </button>

            <button
              type="button"
              aria-disabled={doorUnavailable}
              aria-label={`${
                actionableDoors.length > 1
                  ? `Choisir parmi ${actionableDoors.length} portes`
                  : frontDoor
                    ? frontDoor.door.open
                      ? 'Fermer la porte'
                      : 'Ouvrir la porte'
                    : 'Porte'
              }, ${pa('DOOR')}, raccourci E`}
              onClick={() => runOrExplain('DOOR', doorUnavailable, requestToggleDoor)}
              className="tac-btn tac-btn-cyan"
              data-tooltip={
                actionableDoors.length > 1
                  ? `Choisir quelle porte blindée actionner (${actionableDoors.length} à portée, ${pa('DOOR')}) [E]`
                  : `Ouvrir ou fermer la porte blindée devant le Terminator (${pa('DOOR')}) [E]`
              }
            >
              <span className="text-xs font-bold leading-none">
                {actionableDoors.length > 1
                  ? `🚪 Portes (${actionableDoors.length})`
                  : frontDoor
                    ? frontDoor.door.open
                      ? '🚪 Fermer'
                      : '🚪 Ouvrir'
                    : '🚪 Porte'}
              </span>
              <span className="text-[11px] text-cyan-100">{pa('DOOR')}</span>
            </button>

            <button
              type="button"
              aria-disabled={guardUnavailable}
              aria-pressed={Boolean(m?.guard)}
              aria-label={`Position de Garde, ${pa('GUARD')}, raccourci G`}
              onClick={() =>
                runOrExplain('GUARD', guardUnavailable, () => dispatch({ type: 'GUARD' }))
              }
              className={`tac-btn ${m?.guard ? 'tac-btn-active' : ''}`}
              data-tooltip={`Position de Garde : protège contre les attaques de flanc/dos et permet de lancer 2D6 au corps-à-corps (${pa('GUARD')}) [G]`}
            >
              <span className="text-xs font-bold leading-none">🛡 Garde</span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                {m?.guard ? 'Actif' : m ? `${pa('GUARD')} · ${getMeleeWinChance(m, true)}%` : pa('GUARD')}
              </span>
            </button>
          </div>
        </ControlAccordionSection>

        {/* Accordéon 2 : Équipement & Pouvoirs */}
        <ControlAccordionSection
          id="equipment"
          icon="🎒"
          title="Équipement & Pouvoirs"
          summary={equipmentSummary}
          tooltip="Déplier ou replier les actions spéciales (rechargement, brèche de porte, C.A.T., pouvoirs Psi) (ferme l'autre groupe ouvert)"
          openGroup={openGroup}
          onToggle={handleToggleGroup}
        >
          {equipment.length > 0 ? (
            <div
              className={`grid gap-1.5 ${equipment.length >= 4 ? 'grid-cols-2' : equipment.length === 3 ? 'grid-cols-3' : equipment.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}
              role="group"
              aria-label="Équipement et pouvoirs"
            >
              {equipment.map((e) => (
                <button
                  key={e.key}
                  type="button"
                  aria-disabled={e.unavailable !== null}
                  aria-pressed={e.active}
                  data-tooltip={e.tooltip}
                  onClick={() => (e.unavailable ? notify(e.unavailable, 'warning') : e.run())}
                  className={`tac-btn ${e.key.startsWith('s') || e.key === 'barrier' || e.key === 'presc' ? 'tac-btn-violet' : 'tac-btn-cyan'} ${e.active ? 'tac-btn-active' : ''}`}
                >
                  <span className="text-[11px] font-bold leading-none">{e.label}</span>
                  <span className="text-[10px] text-[var(--text-secondary)]">{e.cost}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-2 px-1 text-center text-xs text-[var(--text-muted)]">
              Aucune action d&apos;équipement ou pouvoir psychique disponible sur cette position.
            </p>
          )}
        </ControlAccordionSection>

        {/* Toujours visible : +1 PA, Annuler, Fin du tour */}
        <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5" role="group" aria-label="Commandement et fin de tour">
          <button
            type="button"
            aria-disabled={cpUnavailable}
            aria-label={`Dépenser 1 point de commandement pour ajouter ${RULES.apPerCommandPoint} PA (${state.cp} PC restants)`}
            data-tooltip={`Convertir 1 Point de Commandement en +${RULES.apPerCommandPoint} PA pour le Terminator sélectionné [C]`}
            onClick={() =>
              runOrExplain('SPEND_CP', cpUnavailable, () => dispatch({ type: 'SPEND_CP' }))
            }
            className="tac-btn tac-btn-amber font-orbitron text-xs"
          >
            <span>{inReaction ? '⚡ Réaction' : `⚡ +${RULES.apPerCommandPoint} PA`}</span>
            <span className="text-[11px] font-sans font-semibold text-amber-100">
              {state.cp} PC dispo
            </span>
          </button>

          <button
            type="button"
            aria-disabled={!canUndo}
            aria-label="Annuler la dernière action (U ou Ctrl+Z)"
            data-tooltip="Annuler la dernière action sans lancer de dé (mouvement, pivot, porte) [U / Ctrl+Z]"
            onClick={undo}
            className={`tac-btn font-orbitron text-xs px-3 ${canUndo ? '' : 'opacity-50'}`}
          >
            <span aria-hidden="true">↶</span>
            <span className="text-[11px] font-sans font-semibold text-slate-100">Annuler</span>
          </button>

          <button
            type="button"
            aria-disabled={endTurnUnavailable}
            aria-label={`Terminer le tour des Marines (${squadApLeft} PA restants dans l'escouade)`}
            data-tooltip="Clore le tour des Terminators et lancer l'activation des Genestealers [Espace]"
            onClick={() => runOrExplain('END_TURN', endTurnUnavailable, requestEndTurn)}
            className={`tac-btn font-orbitron text-xs ${
              readyToEndTurn ? 'tac-btn-green tac-btn-active' : 'tac-btn-red'
            }`}
          >
            <span>FIN DU TOUR ⏭</span>
            <span className="text-[11px] font-sans font-semibold text-slate-100">
              {readyToEndTurn
                ? 'Escouade prête'
                : `${squadApLeft} PA restant${squadApLeft > 1 ? 's' : ''}`}
            </span>
          </button>
        </div>
      </div>

      {/* Journal Auspex complet visible sur grand écran */}
      <section
        aria-label="Journal Auspex"
        className="hidden lg:flex flex-col flex-1 min-h-0 border-t border-[var(--border-subtle)] bg-slate-950/80 p-2.5"
      >
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-orbitron text-xs font-bold text-[var(--auspex-400)] tracking-wider">
            JOURNAL AUSPEX
          </span>
          <span className="text-xs text-[var(--xenos-300)] font-semibold">
            Xenos : {state.kills}
          </span>
        </div>
        <div className="flex-1 overflow-y-auto space-y-1.5 text-xs pr-1">
          {state.logs.map((l) => (
            <div key={l.id} className={`${logToneClass(l.tone)} leading-snug`}>
              {l.msg}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
