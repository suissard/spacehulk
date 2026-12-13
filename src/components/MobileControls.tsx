import {
  getActionCost,
  getActionCostForSalvager,
  getFireMode,
  type SalvagerActionKind,
} from '../game/actions';
import {
  getActionableDoorsForSalvager,
  getSealableEntriesForSalvager,
  getSelectedSalvager,
} from '../game/board';
import { getRangedWeapon } from '../game/combat';
import { getActionableLootForSalvager } from '../game/loot';
import { LOOT_CATALOG } from '../game/lootCatalog';
import {
  buildD100TargetPreview,
  computeRechargeGain,
  formatD100DamageRange,
  getD100MeleeDefenseChance,
  getD100OverwatchHitChance,
  getD100TorchHitChance,
} from '../game/d100';
import {
  getMeleeTargetForSalvager,
  getShootableDoorsForSalvager,
  getVisibleSporedForSalvager,
} from '../game/pathfinding';
import {
  getWeaponDef,
  isAreaWeapon,
  weaponRangeLabel,
  weaponStartingAmmo,
} from '../game/weapons';
import { RULES } from '../game/rules';
import { useGameDispatch, useGameState, useUiOverlay, useUiPreferences } from '../hooks/useGame';
import {
  getActionVariant,
  getFireActionKey,
  type ActionVariant,
} from '../utils/actionVariants';
import { logToneClass } from '../utils/logTones';
import {
  getSquadRemainingAp,
  getVisibleControlIds,
} from '../utils/uxHelpers';
import { ActionButton } from './ActionButton';

interface ActionBtnSpec {
  key: string;
  label: string;
  sublabel: string;
  tooltip: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
  variant: ActionVariant;
  active?: boolean;
  warn?: boolean;
  onClick: () => void;
}

export function MobileControls() {
  const { state, canUndo, skippingAi, canReopenEndModal } = useGameState();
  const { dispatch, undo, skipAiTurn, requestEndTurn, requestToggleDoor } = useGameDispatch();
  const { aiSpeed, cycleAiSpeed } = useUiPreferences();
  const { reopenEndModal, openMissions } = useUiOverlay();

  const m = getSelectedSalvager(state);
  const visible = getVisibleControlIds(state, canUndo);
  const inReaction = state.reaction?.stage === 'CP';
  const unit = inReaction ? 'PC' : 'PA';
  const pa = (kind: SalvagerActionKind) =>
    `${m ? getActionCostForSalvager(state, m, kind) : getActionCost(kind)} ${unit}`;

  const actionableDoors = m ? getActionableDoorsForSalvager(state, m) : [];
  const frontDoor = actionableDoors[0] ?? null;
  const visibleSpored = m ? getVisibleSporedForSalvager(state, m) : [];
  const squadApLeft = getSquadRemainingAp(state);
  const readyToEndTurn = !inReaction && squadApLeft === 0 && state.cp === 0;
  const weapon = m ? getRangedWeapon(m) : null;

  const fireMode = m ? getFireMode(state, m) : 'SHOOT';
  const cancelTorch = fireMode === 'TORCH' && state.targetMode === 'TORCH';
  const closest = visibleSpored[0] ?? null;
  const isSustained = Boolean(closest && m && m.sustainedTarget === closest.id);
  const weaponDef = getWeaponDef(weapon);
  const ammoLabel = weaponDef && weaponDef.ammo !== null && m ? ` · ${m.ammo}/${weaponStartingAmmo(weapon)}` : '';
  const shootTitle = isSustained
    ? '🔥 Soutenu'
    : weapon === 'HEAVY_RIVETER' || !weaponDef
      ? '🔥 Tirer'
      : `🔥 ${weaponDef.shortName}`;

  const d100RangedPreview =
    m && closest && weaponDef?.mode === 'DIRECT'
      ? buildD100TargetPreview(m, closest, 'RANGED', { board: state })
      : null;
  const d100MeleeTarget =
    m && (fireMode === 'MELEE' || visible.has('melee-alt'))
      ? getMeleeTargetForSalvager(state, m)
      : null;
  const d100MeleePreview =
    m && d100MeleeTarget
      ? buildD100TargetPreview(m, d100MeleeTarget, 'MELEE')
      : null;

  const shootCost = d100RangedPreview
    ? `${pa('SHOOT')} · ${Math.round(d100RangedPreview.preview.hitThreshold)}% (${formatD100DamageRange(d100RangedPreview.preview)})${ammoLabel}`
    : `${pa('SHOOT')}${ammoLabel}`;

  let fireWarn = false;
  let fireTitle = shootTitle;
  let fireCost = shootCost;
  if (fireMode === 'UNJAM') {
    fireWarn = true;
    fireTitle = '🔧 Désenrayer';
    fireCost = pa('UNJAM');
  } else if (fireMode === 'MELEE' && m) {
    fireTitle = '⚔ Assaut';
    fireCost = d100MeleePreview
      ? `${pa('MELEE')} · ${Math.round(d100MeleePreview.preview.hitThreshold)}% (${formatD100DamageRange(d100MeleePreview.preview)})`
      : pa('MELEE');
  } else if (fireMode === 'TORCH' && m) {
    fireTitle = cancelTorch ? '✕ Annuler' : '🔥 Chalumeau';
    fireCost = `${pa('TORCH')}${ammoLabel}`;
  } else if (fireMode === 'ATTACK_DOOR') {
    fireTitle = '🪓 Enfoncer';
    fireCost = `${pa('ATTACK_DOOR')} · ${m?.melee === 'BREACH_SAW' ? 'auto' : '17 %'}`;
  }

  // Construction de la liste unique des actions tactiques RÉELLEMENT utilisables maintenant
  const contextualActions: ActionBtnSpec[] = [];

  if (visible.has('fire')) {
    contextualActions.push({
      key: 'fire',
      label: fireTitle,
      sublabel: fireCost,
      ariaLabel: `${fireTitle}, ${fireCost}, raccourci F`,
      ariaPressed: state.targetMode === 'TORCH',
      variant: getActionVariant(getFireActionKey(fireMode, cancelTorch)),
      warn: fireWarn,
      active: state.targetMode === 'TORCH',
      tooltip:
        fireMode === 'UNJAM'
          ? `Désenrayer ${weaponDef?.name ?? 'la Riveteuse'} (${pa('UNJAM')}) [F]`
          : fireMode === 'MELEE'
            ? `Engager le corps-à-corps contre le Sporulé devant vous (${pa('MELEE')}) [F]`
            : fireMode === 'TORCH'
              ? cancelTorch
                ? `Annuler le ciblage du ${weaponDef?.name ?? 'Chalumeau Purgeur'} [Échap]`
                : `Embraser toute une section en ligne de vue (${weaponDef ? weaponRangeLabel(weapon) : ''})${m ? `, touche ${getD100TorchHitChance(m)} %` : ''} (${pa('TORCH')}) [F]`
              : fireMode === 'ATTACK_DOOR'
                ? `Cisailler le sas fermé devant vous au corps-à-corps (${pa('ATTACK_DOOR')}) [F]`
                : `Tirer sur le Sporulé visible le plus proche ; 2× de suite = Tir Soutenu (${pa('SHOOT')}) [F]`,
      onClick: () => dispatch({ type: 'FIRE_BUTTON' }),
    });
  }

  if (visible.has('shoot-and-move') && m) {
    const comboChance = d100RangedPreview
      ? ` · ~${Math.max(5, Math.round(d100RangedPreview.preview.hitThreshold * RULES.moveAndShoot.accuracyMultiplier))}%`
      : '';
    contextualActions.push({
      key: 'shoot-and-move',
      label: '→🔥 Avance & Tir',
      sublabel: `${pa('SHOOT_AND_MOVE')}${comboChance}${ammoLabel}`,
      variant: getActionVariant('shoot-and-move'),
      tooltip: `Avancer d'une case tout droit puis tirer sur le Sporulé visible le plus proche, précision divisée par deux (${pa('SHOOT_AND_MOVE')})`,
      onClick: () => dispatch({ type: 'SHOOT_AND_MOVE' }),
    });
  }

  if (visible.has('shoot-melee') && m) {
    const area = isAreaWeapon(weapon);
    const torchActive = area && state.targetMode === 'TORCH';
    const semantic = area ? (torchActive ? 'cancel' : 'shoot-torch') : 'shoot-melee';
    contextualActions.push({
      key: 'shoot-melee',
      label:
        area
          ? torchActive
            ? '✕ Annuler'
            : '🔥 Purgeur'
          : shootTitle,
      sublabel: area ? `${pa('TORCH')}${ammoLabel}` : shootCost,
      ariaPressed: torchActive,
      variant: getActionVariant(semantic),
      active: torchActive,
      tooltip:
        area
          ? `Embraser la section du Sporulé devant vous (${pa('TORCH')}) [T]`
          : `Tirer à bout portant sur le Sporulé au contact sans engager la mêlée (${pa('SHOOT')}) [T]`,
      onClick: () => dispatch({ type: 'SHOOT_BUTTON' }),
    });
  }

  if (visible.has('melee-alt') && m) {
    contextualActions.push({
      key: 'melee-alt',
      label: '⚔ Assaut',
      sublabel: d100MeleePreview
        ? `${pa('MELEE')} · ${Math.round(d100MeleePreview.preview.hitThreshold)}%`
        : pa('MELEE'),
      variant: getActionVariant('melee-alt'),
      tooltip: `Engager un assaut au corps-à-corps contre le Sporulé devant vous même si l'arme est enrayée (${pa('MELEE')})`,
      onClick: () => dispatch({ type: 'MELEE_BUTTON' }),
    });
  }

  if (visible.has('overwatch')) {
    const owChance = m ? getD100OverwatchHitChance(m) : 50;
    contextualActions.push({
      key: 'overwatch',
      label: '👁 Alerte',
      sublabel: `${pa('OVERWATCH')} · ${owChance}%`,
      ariaLabel: `État d'Alerte, ${pa('OVERWATCH')}, raccourci O`,
      variant: getActionVariant('overwatch'),
      tooltip: `Passer en État d'Alerte : tire automatiquement pendant la phase Sporulée sur toute cible en vue (${pa('OVERWATCH')}) [O]`,
      onClick: () => dispatch({ type: 'OVERWATCH' }),
    });
  }

  if (visible.has('door')) {
    const doorLabel =
      actionableDoors.length > 1
        ? `🚪 Sas (${actionableDoors.length})`
        : frontDoor?.door.open
          ? '🚪 Fermer'
          : '🚪 Ouvrir';
    contextualActions.push({
      key: 'door',
      label: doorLabel,
      sublabel: pa('DOOR'),
      ariaLabel: `${doorLabel}, ${pa('DOOR')}, raccourci E`,
      variant: getActionVariant('door'),
      tooltip:
        actionableDoors.length > 1
          ? `Choisir quel sas pressurisé actionner (${actionableDoors.length} à portée, ${pa('DOOR')}) [E]`
          : `Ouvrir ou fermer le sas pressurisé devant le Ferrailleur (${pa('DOOR')}) [E]`,
      onClick: requestToggleDoor,
    });
  }

  if (visible.has('attack-door') && m) {
    contextualActions.push({
      key: 'attack-door',
      label: '🪓 Enfoncer',
      sublabel: `${pa('ATTACK_DOOR')} · ${m.melee === 'BREACH_SAW' ? 'auto' : '17 %'}`,
      variant: getActionVariant('attack-door'),
      tooltip: `Détruire définitivement le sas fermé devant vous au corps-à-corps (${m.melee === 'BREACH_SAW' ? 'réussite auto' : 'seuil 17 %'}) (${pa('ATTACK_DOOR')})`,
      onClick: () => dispatch({ type: 'ATTACK_DOOR' }),
    });
  }

  if (visible.has('weld-door')) {
    contextualActions.push({
      key: 'weld-door',
      label: '🔩 Souder',
      sublabel: `${pa('WELD_DOOR')} · Verrou`,
      ariaLabel: `Souder un sas étanche, ${pa('WELD_DOOR')}, raccourci B`,
      variant: getActionVariant('weld-door'),
      tooltip: `Souder un sas adjacent : verrouille définitivement le passage des deux camps et renforce sa structure (+${RULES.door.weldBonusHp} PV) (${pa('WELD_DOOR')}) [B]`,
      onClick: () => dispatch({ type: 'WELD_DOOR', doorKey: null }),
    });
  }

  if (visible.has('shoot-door') && m) {
    const firstDoor = getShootableDoorsForSalvager(state, m)[0];
    if (firstDoor) {
      const hp = firstDoor.door.hp ?? RULES.door.baseHp;
      const maxHp = firstDoor.door.maxHp ?? RULES.door.baseHp;
      contextualActions.push({
        key: 'shoot-door',
        label: '🎯 Tirer sas',
        sublabel: `${pa('SHOOT_DOOR')} · ${hp}/${maxHp} PV`,
        variant: getActionVariant('shoot-door'),
        tooltip: `Tirer sur le sas ${firstDoor.door.welded ? 'soudé ' : ''}en ligne de vue pour l'endommager ou le détruire (${hp}/${maxHp} PV) (${pa('SHOOT_DOOR')})`,
        onClick: () => dispatch({ type: 'SHOOT_DOOR', doorKey: firstDoor.key }),
      });
    }
  }

  if (visible.has('guard') && m) {
    contextualActions.push({
      key: 'guard',
      label: '🛡 Garde',
      sublabel: `${pa('GUARD')} · déf. ${getD100MeleeDefenseChance(m, true)}%`,
      ariaLabel: `Position de Garde, ${pa('GUARD')}, raccourci G`,
      variant: getActionVariant('guard'),
      tooltip: `Position de Garde : protège contre les attaques de flanc/dos et ajoute +15 % de parade au corps-à-corps (${pa('GUARD')}) [G]`,
      onClick: () => dispatch({ type: 'GUARD' }),
    });
  }

  if (visible.has('reroll-cp')) {
    contextualActions.push({
      key: 'reroll-cp',
      label: '🎲 Retirer PC',
      sublabel: `${state.cp} PC actuels`,
      variant: getActionVariant('reroll-cp'),
      tooltip:
        "Pouvoir du Chef d'équipe : relancer les Points de Coordination du tour avant la 1re action (le 2e jet est conservé)",
      onClick: () => dispatch({ type: 'REROLL_CP' }),
    });
  }

  if (visible.has('reload')) {
    contextualActions.push({
      key: 'reload',
      label: '🔄 Recharger',
      sublabel: `${pa('RELOAD')} · +${weaponDef?.reloadAmmo ?? 0} tirs`,
      variant: getActionVariant('reload'),
      tooltip: `Recharger le ${weaponDef?.name ?? 'Canon'} (+${weaponDef?.reloadAmmo ?? 0} tirs, 1× par contrat${
        weaponDef?.explodesOnReloadedTriple ? ' ; un triple provoque une explosion' : ''
      }) (${pa('RELOAD')})`,
      onClick: () => dispatch({ type: 'RELOAD' }),
    });
  }

  if (visible.has('recharge-energy') && m?.d100) {
    const gain = computeRechargeGain(m.d100);
    contextualActions.push({
      key: 'recharge-energy',
      label: '🔋 Batterie',
      sublabel: `${pa('RECHARGE_ENERGY')} · +${gain} ÉN`,
      variant: getActionVariant('recharge-energy'),
      tooltip: `Recharger la batterie des servomoteurs (+${gain} ÉN, plafond ${m.d100.maxEnergy}) (${pa('RECHARGE_ENERGY')})`,
      onClick: () => dispatch({ type: 'RECHARGE_ENERGY' }),
    });
  }

  if (visible.has('give')) {
    contextualActions.push({
      key: 'give',
      label: '🤝 Passer balise',
      sublabel: pa('GIVE'),
      variant: getActionVariant('give'),
      tooltip: `Transférer la Boîte Noire au Ferrailleur allié placé juste devant vous (${pa('GIVE')})`,
      onClick: () => dispatch({ type: 'GIVE_ITEM' }),
    });
  }

  if (visible.has('pickup-loot') && m) {
    const nearestLoot = getActionableLootForSalvager(state, m)[0];
    const lootDef = nearestLoot ? LOOT_CATALOG[nearestLoot.kind] : null;
    contextualActions.push({
      key: 'pickup-loot',
      label: '📦 Ramasser',
      sublabel: lootDef
        ? `${pa('PICKUP_LOOT')} · ${lootDef.shortLabel} +${lootDef.value}¤`
        : pa('PICKUP_LOOT'),
      ariaLabel: `Ramasser le butin, ${pa('PICKUP_LOOT')}, raccourci L`,
      variant: getActionVariant('pickup-loot'),
      tooltip: lootDef
        ? `Ramasser ${lootDef.name} (+${lootDef.value} ¤ à l'extraction) (${pa('PICKUP_LOOT')}) [L]`
        : `Ramasser le butin à portée (${pa('PICKUP_LOOT')}) [L]`,
      onClick: () => dispatch({ type: 'PICKUP_LOOT', lootId: nearestLoot?.id ?? null }),
    });
  }

  if (visible.has('seal-spawn') && m) {
    const nearestEntry = getSealableEntriesForSalvager(state, m)[0] ?? null;
    contextualActions.push({
      key: 'seal-spawn',
      label: '🔒 Sceller',
      sublabel: pa('SEAL_SPAWN'),
      ariaLabel: `Sceller la brèche, ${pa('SEAL_SPAWN')}, raccourci K`,
      variant: getActionVariant('seal-spawn'),
      tooltip: `Sceller une brèche d'invasion à portée : bloque définitivement tout renfort (${pa('SEAL_SPAWN')}) [K]`,
      onClick: () => dispatch({ type: 'SEAL_SPAWN', entryPos: nearestEntry }),
    });
  }

  if (visible.has('cem-analyze')) {
    contextualActions.push({
      key: 'cem-analyze',
      label: '⚡ Recyclage',
      sublabel: `${RULES.cem.analyze} CEM · +1 PC`,
      variant: getActionVariant('cem-analyze'),
      tooltip: `Module CEM : récupérer 1 Point de Coordination déjà dépensé ce tour (${RULES.cem.analyze} CEM, 0 PA)`,
      onClick: () => dispatch({ type: 'CEM_ANALYZE' }),
    });
  }

  if (visible.has('cem-barrier')) {
    const active = state.targetMode === 'CEM_BARRIER';
    contextualActions.push({
      key: 'cem-barrier',
      label: active ? '✕ Annuler CEM' : '🛡 Barrière',
      sublabel: `${RULES.cem.barrier} CEM`,
      ariaPressed: active,
      variant: getActionVariant(active ? 'cancel' : 'cem-barrier'),
      active,
      tooltip: `Module CEM : dresser une barrière magnétique infranchissable sur une case vide jusqu'à la fin du tour (${RULES.cem.barrier} CEM, 0 PA)`,
      onClick: () => dispatch({ type: 'CEM_TARGET', mode: 'CEM_BARRIER' }),
    });
  }

  if (visible.has('cem-surge')) {
    const active = state.targetMode === 'CEM_SURGE';
    contextualActions.push({
      key: 'cem-surge',
      label: active ? '✕ Annuler CEM' : '⚡ Arc CEM',
      sublabel: `${RULES.cem.surge} CEM · 2+`,
      ariaPressed: active,
      variant: getActionVariant(active ? 'cancel' : 'cem-surge'),
      active,
      tooltip: `Module CEM : foudroyer un Sporulé ou un Écho jusqu'à ${RULES.cem.surgeRange} cases, neutralisé sur 2+ (${RULES.cem.surge} CEM, 0 PA)`,
      onClick: () => dispatch({ type: 'CEM_TARGET', mode: 'CEM_SURGE' }),
    });
  }

  if (visible.has('cem-surge-section')) {
    const active = state.targetMode === 'CEM_SURGE_SECTION';
    contextualActions.push({
      key: 'cem-surge-section',
      label: active ? '✕ Annuler CEM' : '⚡ Section CEM',
      sublabel: `${RULES.cem.surge} CEM · 4+`,
      ariaPressed: active,
      variant: getActionVariant(active ? 'cancel' : 'cem-surge-section'),
      active,
      tooltip: `Module CEM : saturer tout un compartiment de l'épave, chaque Sporulé détruit sur 4+ (${RULES.cem.surge} CEM, 0 PA)`,
      onClick: () => dispatch({ type: 'CEM_TARGET', mode: 'CEM_SURGE_SECTION' }),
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
      <div className="p-2 min-h-[176px] lg:min-h-[212px] flex flex-col justify-between gap-1.5">
        {/* Cas 1 : Phase Sporulée hors réaction -> uniquement les contrôles utiles */}
        {visible.has('skip-ai') ? (
          <div className="min-h-[112px] p-2.5 rounded-lg bg-lime-950/50 border border-lime-500/50 flex items-center justify-between gap-2">
            <span className="font-orbitron text-xs font-bold text-lime-200 truncate">
              🍄 Mouvement Sporulé…
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <ActionButton
                variant={getActionVariant('ai-speed')}
                size="sm"
                onClick={cycleAiSpeed}
                data-tooltip={`Changer la vitesse d'animation de la phase Sporulée (actuellement ×${aiSpeed})`}
                className="font-orbitron sh-tabular"
              >
                ×{aiSpeed}
              </ActionButton>
              {!skippingAi && (
                <ActionButton
                  variant={getActionVariant('skip-ai')}
                  size="sm"
                  onClick={skipAiTurn}
                  data-tooltip="Passer immédiatement la fin des déplacements Sporulés"
                  className="font-orbitron"
                >
                  ⏩ Accélérer
                </ActionButton>
              )}
            </div>
          </div>
        ) : state.phase === 'GAMEOVER' || !state.started ? (
          /* Cas 2 : Partie terminée ou non démarrée -> uniquement rouvrir le bilan ou choisir mission */
          <div className="min-h-[112px] flex items-center">
            <div className="grid grid-cols-2 gap-1.5 w-full">
              {canReopenEndModal && (
                <ActionButton
                  variant={getActionVariant('view-summary')}
                  size="tac"
                  onClick={reopenEndModal}
                  label="🏆 Bilan"
                  sublabel="Voir résultats"
                  className="font-orbitron text-xs"
                />
              )}
              <ActionButton
                variant={getActionVariant('deploy-mission')}
                size="tac"
                onClick={openMissions}
                label="🗺️ Missions"
                sublabel="Déployer"
                className={`font-orbitron text-xs ${canReopenEndModal ? '' : 'col-span-2'}`}
              />
            </div>
          </div>
        ) : (
          /* Cas 3 : Tour Ferrailleur ou Réaction CP -> zones à hauteur réservée pour zéro saut du plateau */
          <>
            <div className="min-h-[112px] flex flex-col gap-1.5">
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
                    <ActionButton
                      variant={getActionVariant('turn-left')}
                      size="tac"
                      aria-label={`Pivoter à gauche de 90 degrés, ${pa('TURN')}, raccourci Q`}
                      onClick={() => dispatch({ type: 'TURN_SALVAGER', deltaDir: -1 })}
                      data-tooltip={`Pivoter de 90° à gauche pour orienter le champ de vision (${pa('TURN')}) [Q / ←]`}
                      label="↺ 90° G"
                      sublabel={pa('TURN')}
                      className="text-xs"
                    />
                  )}

                  {showLadder && (
                    <ActionButton
                      variant={getActionVariant('ladder')}
                      size="tac"
                      aria-label={`Emprunter l'échelle, ${pa('LADDER')}`}
                      onClick={() => dispatch({ type: 'MOVE_SALVAGER', moveType: 'LADDER' })}
                      data-tooltip={`Changer de niveau via l'échelle située sous le Ferrailleur (${pa('LADDER')})`}
                      label="⇅ Échelle"
                      sublabel={pa('LADDER')}
                      className="text-xs"
                    />
                  )}

                  {showTurns && (
                    <ActionButton
                      variant={getActionVariant('turn-right')}
                      size="tac"
                      aria-label={`Pivoter à droite de 90 degrés, ${pa('TURN')}, raccourci D`}
                      onClick={() => dispatch({ type: 'TURN_SALVAGER', deltaDir: 1 })}
                      data-tooltip={`Pivoter de 90° à droite pour orienter le champ de vision (${pa('TURN')}) [D / →]`}
                      label="↻ 90° D"
                      sublabel={pa('TURN')}
                      className="text-xs"
                    />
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
                    <ActionButton
                      key={act.key}
                      variant={act.variant}
                      size="tac"
                      active={act.active}
                      warn={act.warn}
                      aria-label={act.ariaLabel}
                      aria-pressed={act.ariaPressed}
                      data-tooltip={act.tooltip}
                      onClick={act.onClick}
                      label={act.label}
                      sublabel={act.sublabel}
                      className="text-xs"
                    />
                  ))}
                </div>
              ) : (
                !showTurns &&
                !showLadder &&
                !state.placement && (
                  <p className="min-h-[50px] px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] text-center leading-snug flex items-center justify-center">
                    {showSpendCp
                      ? `${m?.name ?? 'Ce Ferrailleur'} est à 0 PA — dépensez 1 PC (+1 PA) ou sélectionnez un autre équipier.`
                      : squadApLeft > 0
                        ? `${m?.name ?? 'Ce Ferrailleur'} a terminé son activation — sélectionnez un autre équipier.`
                        : "Plus d'action disponible ce tour — lancez Fin du tour."}
                  </p>
                )
              )}
            </div>

            <div
              className="min-h-[50px] flex items-stretch gap-1.5"
              role="group"
              aria-label="Coordination et fin de tour"
            >
              {showSpendCp && (
                <ActionButton
                  variant={getActionVariant('spend-cp')}
                  size="tac"
                  aria-label={`Dépenser 1 point de coordination pour ajouter ${RULES.apPerCommandPoint} PA (${state.cp} PC restants)`}
                  data-tooltip={`Convertir 1 Point de Coordination en +${RULES.apPerCommandPoint} PA pour le Ferrailleur sélectionné [C]`}
                  onClick={() => dispatch({ type: 'SPEND_CP' })}
                  label={`⚡ +${RULES.apPerCommandPoint} PA`}
                  sublabel={`${state.cp} PC dispo`}
                  className="font-orbitron text-xs flex-1 min-w-0"
                />
              )}

              {showUndo && (
                <ActionButton
                  variant={getActionVariant('undo')}
                  size="tac"
                  aria-label="Annuler la dernière action (U ou Ctrl+Z)"
                  data-tooltip="Annuler la dernière action sans lancer de dé (mouvement, pivot, sas) [U / Ctrl+Z]"
                  onClick={undo}
                  label="↶"
                  sublabel="Annuler"
                  className="font-orbitron text-xs px-3 shrink-0"
                />
              )}

              {showReactionPass && (
                <ActionButton
                  variant={getActionVariant('reaction-pass')}
                  size="tac"
                  onClick={() => dispatch({ type: 'REACTION_PASS' })}
                  data-tooltip="Ne pas dépenser de PC en réaction et reprendre la phase Sporulée [Espace]"
                  label="PASSER ⏭"
                  sublabel="Fin réaction"
                  className="font-orbitron text-xs flex-1 min-w-0"
                />
              )}

              {showEndTurn && (
                <ActionButton
                  variant={getActionVariant('end-turn')}
                  size="tac"
                  active={readyToEndTurn}
                  aria-label={`Terminer le tour des Ferrailleurs (${squadApLeft} PA restants dans l'équipe)`}
                  data-tooltip="Clore le tour des Ferrailleurs et lancer l'activation de la Verdure [Espace]"
                  onClick={requestEndTurn}
                  label="FIN DU TOUR ⏭"
                  sublabel={
                    readyToEndTurn
                      ? 'Équipe prête'
                      : `${squadApLeft} PA restant${squadApLeft > 1 ? 's' : ''}`
                  }
                  className="font-orbitron text-xs flex-1 min-w-0"
                />
              )}
            </div>
          </>
        )}
      </div>

      {/* Journal Télémétrie complet visible sur grand écran */}
      <section
        aria-label="Journal Télémétrie"
        className="hidden lg:flex flex-col flex-1 min-h-0 border-t border-[var(--border-subtle)] bg-slate-950/80 p-2.5"
      >
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-orbitron text-xs font-bold text-[var(--lidar-400)] tracking-wider">
            JOURNAL TÉLÉMÉTRIE
          </span>
          <span className="text-xs text-[var(--spore-300)] font-semibold sh-tabular">
            Sporulés : {state.kills}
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
