import {
  getActionCost,
  getFireMode,
  type MarineActionKind,
} from '../game/actions';
import { getActionableDoorsForMarine, getSelectedMarine } from '../game/board';
import {
  getMeleeWinChance,
  getOverwatchHitChance,
  getRangedHitChance,
  getRangedWeapon,
} from '../game/combat';
import { getVisibleStealersForMarine } from '../game/pathfinding';
import { RULES } from '../game/rules';
import { useGame } from '../hooks/useGame';
import { logToneClass } from '../utils/logTones';
import {
  getSquadRemainingAp,
  getVisibleControlIds,
} from '../utils/uxHelpers';

interface ActionBtnSpec {
  key: string;
  label: string;
  sublabel: string;
  tooltip: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
  cls: string;
  onClick: () => void;
}

export function MobileControls() {
  const {
    state,
    dispatch,
    canUndo,
    undo,
    aiSpeed,
    cycleAiSpeed,
    skippingAi,
    skipAiTurn,
    canReopenEndModal,
    reopenEndModal,
    openMissions,
    requestEndTurn,
    requestToggleDoor,
  } = useGame();

  const m = getSelectedMarine(state);
  const visible = getVisibleControlIds(state, canUndo);
  const inReaction = state.reaction?.stage === 'CP';
  const unit = inReaction ? 'PC' : 'PA';
  const pa = (kind: MarineActionKind) => `${getActionCost(kind)} ${unit}`;

  const actionableDoors = m ? getActionableDoorsForMarine(state, m) : [];
  const frontDoor = actionableDoors[0] ?? null;
  const visibleStealers = m ? getVisibleStealersForMarine(state, m) : [];
  const squadApLeft = getSquadRemainingAp(state);
  const readyToEndTurn = !inReaction && squadApLeft === 0 && state.cp === 0;
  const weapon = m ? getRangedWeapon(m) : null;

  const fireMode = m ? getFireMode(state, m) : 'SHOOT';
  const cancelFlamer = fireMode === 'FLAMER' && state.targetMode === 'FLAMER';
  const closest = visibleStealers[0] ?? null;
  const isSustained = Boolean(closest && m && m.sustainedTarget === closest.id);
  const shootTitle = isSustained
    ? '🔥 Soutenu'
    : weapon === 'ASSAULT_CANNON'
      ? '💥 Canon'
      : '🔥 Tirer';
  const shootCost = closest
    ? `${pa('SHOOT')} · ${getRangedHitChance(weapon, isSustained, closest.broodlord ? 2 : 1)}%`
    : pa('SHOOT');

  let fireWarn = false;
  let fireTitle = shootTitle;
  let fireCost = shootCost;
  if (fireMode === 'UNJAM') {
    fireWarn = true;
    fireTitle = '🔧 Désenrayer';
    fireCost = pa('UNJAM');
  } else if (fireMode === 'MELEE' && m) {
    fireTitle = '⚔ Assaut';
    fireCost = `${pa('MELEE')} · ${getMeleeWinChance(m)}%`;
  } else if (fireMode === 'FLAMER' && m) {
    fireTitle = cancelFlamer ? '✕ Annuler' : '🔥 Flamme';
    fireCost = `${pa('FLAMER')} · ${m.ammo}/${RULES.flamerAmmo}`;
  } else if (fireMode === 'ATTACK_DOOR') {
    fireTitle = '🪓 Enfoncer';
    fireCost = `${pa('ATTACK_DOOR')} · ${m?.melee === 'CHAINFIST' ? 'auto' : '6 requis'}`;
  }

  // Construction de la liste unique des actions tactiques RÉELLEMENT utilisables maintenant
  const contextualActions: ActionBtnSpec[] = [];

  if (visible.has('fire')) {
    contextualActions.push({
      key: 'fire',
      label: fireTitle,
      sublabel: fireCost,
      ariaLabel: `${fireTitle}, ${fireCost}, raccourci F`,
      ariaPressed: state.targetMode === 'FLAMER',
      cls: `tac-btn tac-btn-red ${fireWarn ? 'tac-btn-warn' : ''} ${
        state.targetMode === 'FLAMER' ? 'tac-btn-active' : ''
      }`,
      tooltip:
        fireMode === 'UNJAM'
          ? `Désenrayer le Fulgurant bloqué lors d'un tir d'Alerte (${pa('UNJAM')}) [F]`
          : fireMode === 'MELEE'
            ? `Engager le corps-à-corps contre le Genestealer devant vous (${pa('MELEE')}) [F]`
            : fireMode === 'FLAMER'
              ? cancelFlamer
                ? 'Annuler le ciblage du Lance-Flammes [Échap]'
                : `Embraser toute une section en ligne de vue, tue sur 2+ (${pa('FLAMER')}) [F]`
              : fireMode === 'ATTACK_DOOR'
                ? `Détruire la porte fermée devant vous au corps-à-corps (${pa('ATTACK_DOOR')}) [F]`
                : `Tirer sur le Genestealer visible le plus proche ; 2× de suite = Tir Soutenu (${pa('SHOOT')}) [F]`,
      onClick: () => dispatch({ type: 'FIRE_BUTTON' }),
    });
  }

  if (visible.has('shoot-melee') && m) {
    const flamerActive = weapon === 'HEAVY_FLAMER' && state.targetMode === 'FLAMER';
    contextualActions.push({
      key: 'shoot-melee',
      label:
        weapon === 'HEAVY_FLAMER'
          ? flamerActive
            ? '✕ Annuler'
            : '🔥 Flamme'
          : shootTitle,
      sublabel:
        weapon === 'HEAVY_FLAMER'
          ? `${pa('FLAMER')} · ${m.ammo}/${RULES.flamerAmmo}`
          : shootCost,
      ariaPressed: flamerActive,
      cls: `tac-btn tac-btn-cyan ${flamerActive ? 'tac-btn-active' : ''}`,
      tooltip:
        weapon === 'HEAVY_FLAMER'
          ? 'Embraser la section du Genestealer devant vous au Lance-Flammes (2 PA) [T]'
          : `Tirer à bout portant sur le Genestealer au contact sans engager la mêlée (${pa('SHOOT')}) [T]`,
      onClick: () => dispatch({ type: 'SHOOT_BUTTON' }),
    });
  }

  if (visible.has('melee-alt') && m) {
    contextualActions.push({
      key: 'melee-alt',
      label: '⚔ Assaut',
      sublabel: `${pa('MELEE')} · ${getMeleeWinChance(m)}%`,
      cls: 'tac-btn tac-btn-red',
      tooltip: `Engager un assaut au corps-à-corps contre le Genestealer devant vous même si le Fulgurant est enrayé (${pa('MELEE')})`,
      onClick: () => dispatch({ type: 'MELEE_BUTTON' }),
    });
  }

  if (visible.has('overwatch')) {
    const owChance =
      weapon === 'ASSAULT_CANNON'
        ? getRangedHitChance('ASSAULT_CANNON', false)
        : getOverwatchHitChance();
    contextualActions.push({
      key: 'overwatch',
      label: '👁 Alerte',
      sublabel: `${pa('OVERWATCH')} · ${owChance}%`,
      ariaLabel: `État d'Alerte, ${pa('OVERWATCH')}, raccourci O`,
      cls: 'tac-btn tac-btn-amber',
      tooltip: `Passer en État d'Alerte : tire automatiquement pendant le tour Xenos sur toute cible en vue (${pa('OVERWATCH')}) [O]`,
      onClick: () => dispatch({ type: 'OVERWATCH' }),
    });
  }

  if (visible.has('door')) {
    const doorLabel =
      actionableDoors.length > 1
        ? `🚪 Portes (${actionableDoors.length})`
        : frontDoor?.door.open
          ? '🚪 Fermer'
          : '🚪 Ouvrir';
    contextualActions.push({
      key: 'door',
      label: doorLabel,
      sublabel: pa('DOOR'),
      ariaLabel: `${doorLabel}, ${pa('DOOR')}, raccourci E`,
      cls: 'tac-btn tac-btn-cyan',
      tooltip:
        actionableDoors.length > 1
          ? `Choisir quelle porte blindée actionner (${actionableDoors.length} à portée, ${pa('DOOR')}) [E]`
          : `Ouvrir ou fermer la porte blindée devant le Terminator (${pa('DOOR')}) [E]`,
      onClick: requestToggleDoor,
    });
  }

  if (visible.has('attack-door') && m) {
    contextualActions.push({
      key: 'attack-door',
      label: '🪓 Enfoncer',
      sublabel: `${pa('ATTACK_DOOR')} · ${m.melee === 'CHAINFIST' ? 'auto' : '6 requis'}`,
      cls: 'tac-btn tac-btn-cyan',
      tooltip: `Détruire définitivement la porte fermée devant vous au corps-à-corps (${m.melee === 'CHAINFIST' ? 'réussite auto' : 'sur 6'}) (${pa('ATTACK_DOOR')})`,
      onClick: () => dispatch({ type: 'ATTACK_DOOR' }),
    });
  }

  if (visible.has('guard') && m) {
    contextualActions.push({
      key: 'guard',
      label: '🛡 Garde',
      sublabel: `${pa('GUARD')} · ${getMeleeWinChance(m, true)}%`,
      ariaLabel: `Position de Garde, ${pa('GUARD')}, raccourci G`,
      cls: 'tac-btn',
      tooltip: `Position de Garde : protège contre les attaques de flanc/dos et permet de lancer 2D6 au corps-à-corps (${pa('GUARD')}) [G]`,
      onClick: () => dispatch({ type: 'GUARD' }),
    });
  }

  if (visible.has('reroll-cp')) {
    contextualActions.push({
      key: 'reroll-cp',
      label: '🎲 Retirer PC',
      sublabel: `${state.cp} PC actuels`,
      cls: 'tac-btn tac-btn-amber',
      tooltip:
        'Pouvoir du Sergent : relancer les Points de Commandement du tour avant la 1re action (le 2e jet est conservé)',
      onClick: () => dispatch({ type: 'REROLL_CP' }),
    });
  }

  if (visible.has('reload')) {
    contextualActions.push({
      key: 'reload',
      label: '🔄 Recharger',
      sublabel: `${pa('RELOAD')} · +${RULES.cannonReloadAmmo} tirs`,
      cls: 'tac-btn tac-btn-cyan',
      tooltip: `Recharger le Canon d'Assaut (+${RULES.cannonReloadAmmo} tirs, 1× par partie ; un triple provoque une explosion) (${pa('RELOAD')})`,
      onClick: () => dispatch({ type: 'RELOAD' }),
    });
  }

  if (visible.has('give')) {
    contextualActions.push({
      key: 'give',
      label: '🤝 Donner C.A.T.',
      sublabel: pa('GIVE'),
      cls: 'tac-btn tac-btn-cyan',
      tooltip: `Transférer l'unité C.A.T. au Terminator allié placé juste devant vous (${pa('GIVE')})`,
      onClick: () => dispatch({ type: 'GIVE_ITEM' }),
    });
  }

  if (visible.has('psi-prescience')) {
    contextualActions.push({
      key: 'psi-prescience',
      label: '🔮 Prescience',
      sublabel: `${RULES.psi.prescience} Psi · +1 PC`,
      cls: 'tac-btn tac-btn-violet',
      tooltip: `Pouvoir psychique : récupérer 1 Point de Commandement déjà dépensé ce tour (${RULES.psi.prescience} Psi, 0 PA)`,
      onClick: () => dispatch({ type: 'PSI_PRESCIENCE' }),
    });
  }

  if (visible.has('psi-barrier')) {
    const active = state.targetMode === 'PSI_BARRIER';
    contextualActions.push({
      key: 'psi-barrier',
      label: active ? '✕ Annuler Psi' : '🛡 Barrière',
      sublabel: `${RULES.psi.barrier} Psi`,
      ariaPressed: active,
      cls: `tac-btn tac-btn-violet ${active ? 'tac-btn-active' : ''}`,
      tooltip: `Pouvoir psychique : dresser une barrière infranchissable sur une case vide jusqu'à la fin du tour (${RULES.psi.barrier} Psi, 0 PA)`,
      onClick: () => dispatch({ type: 'PSI_TARGET', mode: 'PSI_BARRIER' }),
    });
  }

  if (visible.has('psi-storm')) {
    const active = state.targetMode === 'PSI_STORM';
    contextualActions.push({
      key: 'psi-storm',
      label: active ? '✕ Annuler Psi' : '🌀 Tempête',
      sublabel: `${RULES.psi.storm} Psi · 2+`,
      ariaPressed: active,
      cls: `tac-btn tac-btn-violet ${active ? 'tac-btn-active' : ''}`,
      tooltip: `Pouvoir psychique : foudroyer un Genestealer ou Blip jusqu'à ${RULES.psi.stormRange} cases, détruit sur 2+ (${RULES.psi.storm} Psi, 0 PA)`,
      onClick: () => dispatch({ type: 'PSI_TARGET', mode: 'PSI_STORM' }),
    });
  }

  if (visible.has('psi-storm-section')) {
    const active = state.targetMode === 'PSI_STORM_SECTION';
    contextualActions.push({
      key: 'psi-storm-section',
      label: active ? '✕ Annuler Psi' : '🌀 Section',
      sublabel: `${RULES.psi.storm} Psi · 4+`,
      ariaPressed: active,
      cls: `tac-btn tac-btn-violet ${active ? 'tac-btn-active' : ''}`,
      tooltip: `Pouvoir psychique : frapper toute une section du vaisseau, chaque Xenos détruit sur 4+ (${RULES.psi.storm} Psi, 0 PA)`,
      onClick: () => dispatch({ type: 'PSI_TARGET', mode: 'PSI_STORM_SECTION' }),
    });
  }

  const showTurns = visible.has('turn-left') && visible.has('turn-right');
  const showLadder = visible.has('ladder');
  const showSpendCp = visible.has('spend-cp');
  const showUndo = visible.has('undo');
  const showEndTurn = visible.has('end-turn');
  const showReactionPass = visible.has('reaction-pass');

  return (
    <>
      <div className="p-2 flex flex-col gap-1.5">
        {/* Cas 1 : Phase Genestealer hors réaction -> uniquement les contrôles utiles du tour Xenos */}
        {visible.has('skip-ai') ? (
          <div className="p-2 rounded-lg bg-purple-950/50 border border-purple-500/50 flex items-center justify-between gap-2">
            <span className="font-orbitron text-xs font-bold text-purple-200 truncate">
              👾 Mouvement Xenos…
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={cycleAiSpeed}
                data-tooltip={`Changer la vitesse d'animation du tour Xenos (actuellement ×${aiSpeed})`}
                className="tac-btn px-2.5 min-h-[38px] font-orbitron text-xs"
              >
                ×{aiSpeed}
              </button>
              {!skippingAi && (
                <button
                  type="button"
                  onClick={skipAiTurn}
                  data-tooltip="Passer immédiatement la fin des déplacements Xenos"
                  className="tac-btn tac-btn-violet px-3 min-h-[38px] font-orbitron text-xs"
                >
                  ⏩ Accélérer
                </button>
              )}
            </div>
          </div>
        ) : state.phase === 'GAMEOVER' || !state.started ? (
          /* Cas 2 : Partie terminée ou non démarrée -> uniquement rouvrir le bilan ou choisir mission */
          <div className="grid grid-cols-2 gap-1.5">
            {canReopenEndModal && (
              <button
                type="button"
                onClick={reopenEndModal}
                className="tac-btn tac-btn-amber font-orbitron text-xs"
              >
                <span>🏆 Bilan</span>
                <span className="text-[11px] font-sans text-amber-100">Voir résultats</span>
              </button>
            )}
            <button
              type="button"
              onClick={openMissions}
              className={`tac-btn tac-btn-red font-orbitron text-xs ${
                canReopenEndModal ? '' : 'col-span-2'
              }`}
            >
              <span>🗺️ Missions</span>
              <span className="text-[11px] font-sans text-red-100">Déployer</span>
            </button>
          </div>
        ) : (
          /* Cas 3 : Tour Marine ou Réaction CP -> affichage strictement limité aux boutons utilisables */
          <>
            {(showTurns || showLadder) && (
              <div
                className={`grid gap-1.5 ${
                  showTurns && showLadder
                    ? 'grid-cols-3'
                    : showTurns
                      ? 'grid-cols-2'
                      : 'grid-cols-1'
                }`}
                role="group"
                aria-label="Orientation et échelle"
              >
                {showTurns && (
                  <button
                    type="button"
                    aria-label={`Pivoter à gauche de 90 degrés, ${pa('TURN')}, raccourci Q`}
                    onClick={() => dispatch({ type: 'TURN_MARINE', deltaDir: -1 })}
                    className="tac-btn"
                    data-tooltip={`Pivoter de 90° à gauche pour orienter le champ de vision (${pa('TURN')}) [Q / ←]`}
                  >
                    <span className="text-base leading-none" aria-hidden="true">
                      ↺
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      90° G ({pa('TURN')})
                    </span>
                  </button>
                )}

                {showLadder && (
                  <button
                    type="button"
                    aria-label={`Emprunter l'échelle, ${pa('LADDER')}`}
                    onClick={() => dispatch({ type: 'MOVE_MARINE', moveType: 'LADDER' })}
                    className="tac-btn tac-btn-cyan"
                    data-tooltip={`Changer de niveau via l'échelle située sous le Terminator (${pa('LADDER')})`}
                  >
                    <span className="text-base leading-none" aria-hidden="true">
                      ⇅
                    </span>
                    <span className="text-[11px] text-cyan-100">Échelle ({pa('LADDER')})</span>
                  </button>
                )}

                {showTurns && (
                  <button
                    type="button"
                    aria-label={`Pivoter à droite de 90 degrés, ${pa('TURN')}, raccourci D`}
                    onClick={() => dispatch({ type: 'TURN_MARINE', deltaDir: 1 })}
                    className="tac-btn"
                    data-tooltip={`Pivoter de 90° à droite pour orienter le champ de vision (${pa('TURN')}) [D / →]`}
                  >
                    <span className="text-base leading-none" aria-hidden="true">
                      ↻
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      90° D ({pa('TURN')})
                    </span>
                  </button>
                )}
              </div>
            )}

            {contextualActions.length > 0 ? (
              <div
                className={`grid gap-1.5 ${
                  contextualActions.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                }`}
                role="group"
                aria-label="Actions tactiques disponibles"
              >
                {contextualActions.map((act) => (
                  <button
                    key={act.key}
                    type="button"
                    aria-label={act.ariaLabel}
                    aria-pressed={act.ariaPressed}
                    data-tooltip={act.tooltip}
                    onClick={act.onClick}
                    className={act.cls}
                  >
                    <span className="text-xs font-bold leading-none">{act.label}</span>
                    <span className="text-[11px] opacity-90">{act.sublabel}</span>
                  </button>
                ))}
              </div>
            ) : (
              !showTurns &&
              !showLadder &&
              !state.placement && (
                <p className="px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] text-center leading-snug">
                  {showSpendCp
                    ? `${m?.name ?? 'Ce Terminator'} est à 0 PA — dépensez 1 PC (+1 PA) ou sélectionnez un autre Marine.`
                    : squadApLeft > 0
                      ? `${m?.name ?? 'Ce Terminator'} a terminé son activation — sélectionnez un autre frère.`
                      : "Plus d'action disponible ce tour — lancez Fin du tour."}
                </p>
              )
            )}

            {(showSpendCp || showUndo || showEndTurn || showReactionPass) && (
              <div
                className="flex items-stretch gap-1.5"
                role="group"
                aria-label="Commandement et fin de tour"
              >
                {showSpendCp && (
                  <button
                    type="button"
                    aria-label={`Dépenser 1 point de commandement pour ajouter ${RULES.apPerCommandPoint} PA (${state.cp} PC restants)`}
                    data-tooltip={`Convertir 1 Point de Commandement en +${RULES.apPerCommandPoint} PA pour le Terminator sélectionné [C]`}
                    onClick={() => dispatch({ type: 'SPEND_CP' })}
                    className="tac-btn tac-btn-amber font-orbitron text-xs flex-1"
                  >
                    <span>⚡ +{RULES.apPerCommandPoint} PA</span>
                    <span className="text-[11px] font-sans font-semibold text-amber-100">
                      {state.cp} PC dispo
                    </span>
                  </button>
                )}

                {showUndo && (
                  <button
                    type="button"
                    aria-label="Annuler la dernière action (U ou Ctrl+Z)"
                    data-tooltip="Annuler la dernière action sans lancer de dé (mouvement, pivot, porte) [U / Ctrl+Z]"
                    onClick={undo}
                    className="tac-btn font-orbitron text-xs px-3 shrink-0"
                  >
                    <span aria-hidden="true">↶</span>
                    <span className="text-[11px] font-sans font-semibold text-slate-100">
                      Annuler
                    </span>
                  </button>
                )}

                {showReactionPass && (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'REACTION_PASS' })}
                    data-tooltip="Ne pas dépenser de PC en réaction et reprendre le tour Genestealer [Espace]"
                    className="tac-btn tac-btn-red font-orbitron text-xs flex-1"
                  >
                    <span>PASSER ⏭</span>
                    <span className="text-[11px] font-sans font-semibold text-slate-100">
                      Fin réaction
                    </span>
                  </button>
                )}

                {showEndTurn && (
                  <button
                    type="button"
                    aria-label={`Terminer le tour des Marines (${squadApLeft} PA restants dans l'escouade)`}
                    data-tooltip="Clore le tour des Terminators et lancer l'activation des Genestealers [Espace]"
                    onClick={requestEndTurn}
                    className={`tac-btn font-orbitron text-xs flex-1 ${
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
                )}
              </div>
            )}
          </>
        )}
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
