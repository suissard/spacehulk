import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ActionButton } from '../components/ActionButton';
import { RoleWeaponIcon } from '../components/RoleWeaponIcon';
import {
  ARMOR_CATALOG,
  ARMOR_ORDER,
  getArmorIncompatibilityReason,
  getMinArmorForLoadout,
  isLoadoutCompatibleWithArmor,
  resolveDefaultArmorForLoadout,
} from '../game/armors';
import { composeUnitSpec, resolveLoadoutToUnitSpec } from '../game/catalog';
import { getProceduralMission, SQUAD_SLOTS } from '../game/missions';
import {
  applyWeaponFinishToPalette,
  getPurchasedConsortiumPresets,
  getPurchasedWeaponFinishes,
  type WeaponFinishDef,
} from '../game/shop';
import {
  LOADOUT_CATALOG,
  LOADOUT_ORDER,
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  getMissionSquadConstraints,
  validateSquadLoadout,
} from '../game/squad';
import {
  compareIndividuals,
  formatAffinityEffect,
  getIndividualLoadoutBonus,
} from '../game/individuals';
import type { ArmorId, LoadoutId } from '../game/types';
import {
  describeLoadoutUnlockRequirement,
  getNextRoleUnlock,
  getRoleUnlockRule,
  isLoadoutUnlocked,
} from '../game/unlocks';
import { armorCount, isConsumableArmor } from '../economy/armors';
import { getKitDef, isConsumableKit, kitCount, kitsValue } from '../economy/kits';
import { planSquadDeployment } from '../economy/deployment';
import { useEconomy, useGame, useUiOverlay } from '../hooks/useGame';
import {
  CONSORTIUM_PRESETS,
  createDefaultPalette,
  hashPalette,
  type PaintPalette,
} from '../paint/palette';
import {
  cloneSquadPaintConfig,
  createDefaultSquadPaintConfig,
  getDefaultSalvagerName,
  MAX_SALVAGER_NAME_LENGTH,
  sanitizeSalvagerName,
  type SquadPaintConfig,
} from '../paint/storage';
import { composeSalvagerSvg } from '../paint/salvagerSvg';
import { SPRITE_FILES, buildSpriteUrl } from '../render/sprites';
import { ROLE_WEAPON_ACCENT } from '../utils/uxHelpers';

const PREVIEW_ROTATION_DEG = [180, -90, 0, 90] as const;
const PREVIEW_DIR_LABELS = ['Nord', 'Est', 'Sud', 'Ouest'] as const;

export interface SquadPageProps {
  inModal?: boolean;
}

export function SquadPage({ inModal = false }: SquadPageProps) {
  const {
    state,
    progression,
    economy,
    purchasedLoadouts,
    unlockedLoadouts,
    closePaint,
    openShop,
    paintConfig,
    squadLoadouts,
    squadArmors,
    individualsState,
    assignIndividualToSlot,
    rotateIndividualsPool,
    squadEditorMission,
    applySquadEditorConfig,
  } = useGame();

  const { kitStock, kitsEnforced, armorStock, armorsEnforced } = useEconomy();
  const { setShopCategory } = useUiOverlay();
  const openArmory = () => {
    setShopCategory('dotations');
    openShop();
  };
  const openArmorShop = () => {
    setShopCategory('armures');
    openShop();
  };

  const targetMission = squadEditorMission.isTutorial ? getProceduralMission(1) : squadEditorMission;

  const [paintDraft, setPaintDraft] = useState<SquadPaintConfig>(() =>
    cloneSquadPaintConfig(paintConfig),
  );
  const [loadoutDraft, setLoadoutDraft] = useState<Record<string, LoadoutId>>(() =>
    enforceMissionSquadRequirements(squadLoadouts, targetMission, unlockedLoadouts),
  );
  const [armorDraft, setArmorDraft] = useState<Record<string, ArmorId>>(() => {
    const initialLoadouts = enforceMissionSquadRequirements(
      squadLoadouts,
      targetMission,
      unlockedLoadouts,
    );
    const out: Record<string, ArmorId> = {};
    for (const slot of SQUAD_SLOTS) {
      const lid = initialLoadouts[slot.code] ?? 'HEAVY_RIVETER';
      const saved = squadArmors?.[slot.code];
      out[slot.code] =
        saved && isLoadoutCompatibleWithArmor(lid, saved)
          ? saved
          : resolveDefaultArmorForLoadout(lid);
    }
    return out;
  });
  const [isCustomLoadout, setIsCustomLoadout] = useState<boolean>(() => squadLoadouts !== null);
  const [activeCode, setActiveCode] = useState<string>(SQUAD_SLOTS[0].code);
  const [inspectedLoadoutId, setInspectedLoadoutId] = useState<LoadoutId | null>(null);
  const [nameInput, setNameInput] = useState<string>(
    () => paintConfig.salvagers[SQUAD_SLOTS[0].code]?.name ?? SQUAD_SLOTS[0].name,
  );
  const [showConsortiumOptions, setShowConsortiumOptions] = useState(false);
  const [previewDir, setPreviewDir] = useState<0 | 1 | 2 | 3>(2);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [comparedRecruitId, setComparedRecruitId] = useState<string | null>(null);

  const activeIndividual = individualsState.assignedByCode[activeCode];
  const comparedRecruit =
    individualsState.pool.find((r) => r.id === comparedRecruitId) ??
    individualsState.pool[0] ??
    null;

  const activeSlot = useMemo(
    () => SQUAD_SLOTS.find((t) => t.code === activeCode) ?? SQUAD_SLOTS[0],
    [activeCode],
  );

  const activeEntry = paintDraft.salvagers[activeCode] ?? {
    name: activeSlot.name,
    palette: createDefaultPalette(),
  };

  const activeLoadoutId: LoadoutId = loadoutDraft[activeCode] ?? 'HEAVY_RIVETER';
  const activeArmorId: ArmorId =
    armorDraft[activeCode] ?? resolveDefaultArmorForLoadout(activeLoadoutId);
  const displayedLoadoutId: LoadoutId = inspectedLoadoutId ?? activeLoadoutId;
  const displayedArmorId: ArmorId = isLoadoutCompatibleWithArmor(displayedLoadoutId, activeArmorId)
    ? activeArmorId
    : getMinArmorForLoadout(displayedLoadoutId);
  const activeMeta = LOADOUT_CATALOG[activeLoadoutId];
  const activeArmorDef = ARMOR_CATALOG[activeArmorId];
  const displayedMeta = LOADOUT_CATALOG[displayedLoadoutId];
  const displayedUnlocked = isLoadoutUnlocked(displayedLoadoutId, progression, purchasedLoadouts);
  const displayedArmorIncompat = getArmorIncompatibilityReason(displayedLoadoutId, activeArmorId);
  const nextUnlock = getNextRoleUnlock(progression, purchasedLoadouts);

  // Résolution déclarative via le registre extensible (`src/game/catalog/`)
  const catalogComposition = useMemo(
    () => composeUnitSpec(resolveLoadoutToUnitSpec(displayedLoadoutId, displayedArmorId)),
    [displayedLoadoutId, displayedArmorId],
  );

  const availableConsortiums = useMemo(
    () => [...CONSORTIUM_PRESETS, ...getPurchasedConsortiumPresets(economy)],
    [economy],
  );
  const availableWeaponFinishes = useMemo(
    () => getPurchasedWeaponFinishes(economy),
    [economy],
  );

  const activePaletteHash = useMemo(() => hashPalette(activeEntry.palette), [activeEntry.palette]);
  const activeConsortium = useMemo(
    () => availableConsortiums.find((p) => hashPalette(p.palette) === activePaletteHash) ?? null,
    [availableConsortiums, activePaletteHash],
  );

  const constraints = useMemo(() => getMissionSquadConstraints(targetMission), [targetMission]);

  const validation = useMemo(
    () => validateSquadLoadout(loadoutDraft, targetMission, unlockedLoadouts),
    [loadoutDraft, targetMission, unlockedLoadouts],
  );

  // Dotations d'armes : qui part équipé, qui repasse à la Riveteuse standard faute de stock.
  const deploymentPlan = useMemo(
    () =>
      planSquadDeployment(
        targetMission,
        loadoutDraft,
        unlockedLoadouts,
        kitsEnforced ? kitStock : null,
      ),
    [targetMission, loadoutDraft, unlockedLoadouts, kitsEnforced, kitStock],
  );
  const downgradedNames = deploymentPlan.downgradedCodes
    .map((code) => {
      const kitName = getKitDef(loadoutDraft[code])?.name ?? loadoutDraft[code];
      return `${paintConfig.salvagers[code]?.name ?? code} (${kitName})`;
    })
    .join(', ');

  const mandatoryIds = useMemo(
    () => new Set(constraints.requirements.filter((r) => r.mandatory).map((r) => r.loadoutId)),
    [constraints],
  );

  useEffect(() => {
    if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      setPreviewUrl(null);
      return;
    }
    const composed = composeSalvagerSvg(displayedLoadoutId, activeEntry.palette, displayedArmorId);
    const blob = new Blob([composed], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [displayedLoadoutId, displayedArmorId, activeEntry.palette]);

  const handleSelectSalvager = (code: string) => {
    const committedName = sanitizeSalvagerName(nameInput, activeSlot.name);
    setPaintDraft((prev) => ({
      ...prev,
      salvagers: {
        ...prev.salvagers,
        [activeCode]: {
          ...prev.salvagers[activeCode],
          name: committedName,
        },
      },
    }));
    setActiveCode(code);
    setInspectedLoadoutId(null);
    const nextName =
      code === activeCode
        ? committedName
        : (paintDraft.salvagers[code]?.name ?? getDefaultSalvagerName(code));
    setNameInput(nextName);
  };

  const handleNameChange = (value: string) => {
    setNameInput(value);
    setPaintDraft((prev) => ({
      ...prev,
      salvagers: {
        ...prev.salvagers,
        [activeCode]: {
          ...prev.salvagers[activeCode],
          name: value,
        },
      },
    }));
  };

  const handleSelectArmor = (armorId: ArmorId) => {
    setInspectedLoadoutId(null);
    setArmorDraft((prev) => ({ ...prev, [activeCode]: armorId }));
    if (!isLoadoutCompatibleWithArmor(activeLoadoutId, armorId)) {
      setLoadoutDraft((prev) => ({ ...prev, [activeCode]: 'HEAVY_RIVETER' }));
      setIsCustomLoadout(true);
    }
  };

  const handleSelectLoadout = (id: LoadoutId) => {
    const unlocked = isLoadoutUnlocked(id, progression, purchasedLoadouts);
    if (!unlocked || !isLoadoutCompatibleWithArmor(id, activeArmorId)) {
      setInspectedLoadoutId(id);
      return;
    }
    setInspectedLoadoutId(null);
    setLoadoutDraft((prev) => ({ ...prev, [activeCode]: id }));
    setIsCustomLoadout(true);
  };

  const handleApplyWeaponFinishToCurrent = (finish: WeaponFinishDef) => {
    setPaintDraft((prev) => ({
      ...prev,
      salvagers: {
        ...prev.salvagers,
        [activeCode]: {
          ...prev.salvagers[activeCode],
          palette: applyWeaponFinishToPalette(prev.salvagers[activeCode].palette, finish),
        },
      },
    }));
  };

  const handleRandomSquad = () => {
    setInspectedLoadoutId(null);
    setLoadoutDraft(generateRandomSquadLoadout(targetMission, Math.random, unlockedLoadouts));
    setIsCustomLoadout(true);
  };

  const handleResetDefaultLoadouts = () => {
    setInspectedLoadoutId(null);
    setLoadoutDraft(enforceMissionSquadRequirements(null, targetMission, unlockedLoadouts));
    setIsCustomLoadout(false);
  };

  const handleEnforceMandatory = () => {
    setInspectedLoadoutId(null);
    setLoadoutDraft((prev) =>
      enforceMissionSquadRequirements(prev, targetMission, unlockedLoadouts),
    );
    setIsCustomLoadout(true);
  };

  const handleApplyConsortiumToCurrent = (palette: Readonly<PaintPalette>) => {
    setPaintDraft((prev) => ({
      ...prev,
      salvagers: {
        ...prev.salvagers,
        [activeCode]: {
          ...prev.salvagers[activeCode],
          palette: { ...palette },
        },
      },
    }));
  };

  const handleApplyPaletteToSquad = () => {
    const sourcePalette = { ...activeEntry.palette };
    setPaintDraft((prev) => {
      const nextSalvagers = { ...prev.salvagers };
      for (const tpl of SQUAD_SLOTS) {
        nextSalvagers[tpl.code] = {
          ...nextSalvagers[tpl.code],
          palette: { ...sourcePalette },
        };
      }
      return { ...prev, salvagers: nextSalvagers };
    });
  };

  const handleResetCurrentPaint = () => {
    const defName = getDefaultSalvagerName(activeCode);
    setNameInput(defName);
    setPaintDraft((prev) => ({
      ...prev,
      salvagers: {
        ...prev.salvagers,
        [activeCode]: {
          name: defName,
          palette: createDefaultPalette(),
        },
      },
    }));
  };

  const handleResetAll = () => {
    const reset = createDefaultSquadPaintConfig();
    setPaintDraft(reset);
    setNameInput(reset.salvagers[activeCode]?.name ?? activeSlot.name);
    handleResetDefaultLoadouts();
  };

  const handleApply = () => {
    if (!validation.valid) return;
    const sanitizedPaint = cloneSquadPaintConfig({
      ...paintDraft,
      salvagers: {
        ...paintDraft.salvagers,
        [activeCode]: {
          ...paintDraft.salvagers[activeCode],
          name: sanitizeSalvagerName(nameInput, activeSlot.name),
        },
      },
    });
    applySquadEditorConfig(
      sanitizedPaint,
      isCustomLoadout ? { ...loadoutDraft } : null,
      { ...armorDraft },
    );
    if (inModal) {
      closePaint();
    }
  };

  const fallbackSpriteUrl = buildSpriteUrl(SPRITE_FILES.salvager);
  const displayedPreviewSrc = previewUrl ?? fallbackSpriteUrl;
  const inActivePlay = state.started && state.phase !== 'GAMEOVER';

  return (
    <div
      className={
        inModal
          ? 'flex flex-col flex-1 min-h-0 overflow-hidden'
          : 'rounded-2xl border border-[var(--amber-500)]/60 bg-[var(--surface-panel)] overflow-hidden shadow-xl flex flex-col'
      }
    >
      <div className={inModal ? 'p-3 sm:p-4 overflow-y-auto flex-1 min-h-0 space-y-3' : 'p-3.5 sm:p-5 space-y-3.5'}>
        {squadEditorMission.isTutorial && (
          <div className="px-3 py-2 rounded-lg bg-cyan-950/60 border border-cyan-600/60 text-xs text-cyan-200">
            🎓 Les modules de <strong>Formation</strong> utilisent une dotation fixe. Les rôles
            configurés ici s&apos;appliquent aux contrats Sectoriels et Aléatoires (noms et
            livrées s&apos;appliquent partout).
          </div>
        )}

        {/* Bandeau contrat ciblé + progression des rôles */}
        <div className="p-2.5 rounded-xl bg-slate-950/90 border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-orbitron text-[11px] font-bold px-2 py-0.5 rounded bg-amber-950/90 border border-amber-700/70 text-amber-100">
                {targetMission.code} · {targetMission.title}
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-800 border border-[var(--border-default)] text-[var(--text-secondary)]">
                {isCustomLoadout ? 'Dotation personnalisée' : 'Dotation auto'}
              </span>
            </div>
            {nextUnlock ? (
              <p className="text-xs text-[var(--text-secondary)] leading-snug">
                🔓 Prochain rôle débloqué :{' '}
                <strong className="text-[var(--amber-300)]">
                  {LOADOUT_CATALOG[nextUnlock.loadoutId].icon}{' '}
                  {LOADOUT_CATALOG[nextUnlock.loadoutId].roleLabel}
                </strong>{' '}
                (
                {nextUnlock.altTutorialId
                  ? `Tuto IV ou ${nextUnlock.levelsCompleted}/${nextUnlock.targetLevels} niv.`
                  : `${nextUnlock.levelsCompleted}/${nextUnlock.targetLevels} niv. réussis`}
                )
              </p>
            ) : (
              <p className="text-xs text-cyan-300 leading-snug">
                ✓ Équipement complet : les 8 rôles de Ferrailleur sont débloqués !
              </p>
            )}
            {constraints.notes.length > 0 && (
              <p className="text-xs text-amber-200/95 leading-snug">
                ⚠ {constraints.notes.join(' · ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <ActionButton variant="special" size="sm" onClick={handleRandomSquad} className="font-orbitron">
              🎲 Aléatoire
            </ActionButton>
            <ActionButton variant="neutre" size="sm" onClick={handleResetDefaultLoadouts}>
              ↺ Défaut
            </ActionButton>
          </div>
        </div>

        {kitsEnforced && (
          <div
            role={deploymentPlan.downgradedCodes.length > 0 ? 'alert' : 'status'}
            className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-semibold leading-snug ${
              deploymentPlan.downgradedCodes.length > 0
                ? 'bg-amber-950/90 border-amber-400 text-amber-100'
                : 'bg-slate-900/90 border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <span>
              {deploymentPlan.downgradedCodes.length > 0
                ? `⚠️ Dotations insuffisantes : ${downgradedNames} partira${deploymentPlan.downgradedCodes.length > 1 ? 'ont' : ''} à la Riveteuse standard.`
                : deploymentPlan.deployedKits.length > 0
                  ? `🔫 ${deploymentPlan.deployedKits.length} dotation${deploymentPlan.deployedKits.length > 1 ? 's' : ''} engagée${deploymentPlan.deployedKits.length > 1 ? 's' : ''} (${kitsValue(deploymentPlan.deployedKits)} ¤) : perdue si son porteur tombe.`
                  : '🔫 Aucune dotation engagée : équipe en dotation standard.'}
            </span>
            <ActionButton variant="valider" size="sm" onClick={openArmory} className="shrink-0">
              🛒 Armes
            </ActionButton>
          </div>
        )}

        {!validation.valid && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-orange-950/90 border border-orange-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <div className="text-xs text-orange-100 font-semibold leading-snug">
              🚫 Composition invalide pour {targetMission.code} : {validation.warnings.join(' · ')}
            </div>
            <button
              type="button"
              onClick={handleEnforceMandatory}
              className="min-h-[40px] px-3 rounded-lg bg-orange-700 hover:bg-orange-600 border border-orange-300 text-xs font-orbitron font-bold text-white shrink-0 cursor-pointer"
            >
              Corriger automatiquement
            </button>
          </div>
        )}

        {inActivePlay && (
          <div className="px-3 py-2 rounded-lg bg-sky-950/60 border border-sky-700/60 text-xs text-sky-200">
            ℹ Partie en cours : les <strong>noms et livrées de Consortium</strong> s&apos;appliquent
            tout de suite ; la nouvelle <strong>composition d&apos;armes</strong> s&apos;appliquera
            à votre prochain déploiement.
          </div>
        )}

        {/* Sélecteur des 5 Ferrailleurs */}
        <div
          role="tablist"
          aria-label="Choisir un Ferrailleur à configurer"
          className="grid grid-cols-5 gap-1.5"
        >
          {SQUAD_SLOTS.map((slot) => {
            const entry = paintDraft.salvagers[slot.code];
            const isSelected = slot.code === activeCode;
            const troncColor = entry?.palette.tronc ?? '#52525b';
            const trimColor = entry?.palette.bordureEpauliereGauche ?? '#f59e0b';
            const labelName = sanitizeSalvagerName(entry?.name, slot.name);
            const assignedId = loadoutDraft[slot.code] ?? 'HEAVY_RIVETER';
            const meta = LOADOUT_CATALOG[assignedId];
            const isReq = mandatoryIds.has(assignedId);
            const isLoan = !isLoadoutUnlocked(assignedId, progression, purchasedLoadouts);
            const slotInd = individualsState.assignedByCode[slot.code];
            const slotBonus = getIndividualLoadoutBonus(slotInd, assignedId);
            const slotAffText =
              slotBonus.rangedHitMod !== 0
                ? `${slotBonus.rangedHitMod > 0 ? '+1' : '-1'} Tir`
                : slotBonus.meleeMod !== 0
                  ? `${slotBonus.meleeMod > 0 ? '+1' : '-1'} Mêlée`
                  : null;

            return (
              <button
                key={slot.code}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`${labelName} (${slot.code}), ${meta.roleLabel}`}
                onClick={() => handleSelectSalvager(slot.code)}
                className={`min-h-[58px] px-1.5 py-1.5 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                  isSelected
                    ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1">
                  <span
                    aria-hidden="true"
                    className="w-5 h-5 rounded-md font-orbitron text-[10px] font-bold text-slate-950 flex items-center justify-center border-2 shadow-xs"
                    style={{
                      backgroundColor: troncColor,
                      borderColor: trimColor,
                      color:
                        troncColor === '#e5dcc5' ||
                        troncColor === '#eab308' ||
                        troncColor === '#94a3b8'
                          ? '#0f172a'
                          : '#ffffff',
                    }}
                  >
                    {slot.code}
                  </span>
                  <span className={ROLE_WEAPON_ACCENT[assignedId]}>
                    <RoleWeaponIcon loadout={assignedId} className="w-4 h-4" />
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[var(--text-primary)] w-full text-center truncate leading-tight">
                  {labelName.replace(/^(Chef)\s+/i, '')}
                </span>
                <span
                  className={`text-[10px] w-full text-center truncate leading-tight ${
                    isReq || isLoan ? 'text-orange-300 font-bold' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {meta.shortLabel}
                  {slotAffText ? ` · ${slotAffText}` : ''}
                  {isLoan ? ' (Prêt)' : ''}
                </span>
              </button>
            );
          })}
        </div>

        {/* Fiche du Ferrailleur sélectionné + composition corps / 2 mains du registre */}
        <div className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] flex flex-col sm:flex-row items-center gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[radial-gradient(circle_at_center,#1e293b_0%,#05080f_82%)] border border-[var(--border-strong)] flex items-center justify-center overflow-hidden">
              <img
                src={displayedPreviewSrc}
                alt={`Aperçu de ${sanitizeSalvagerName(nameInput, activeSlot.name)} équipé de ${displayedMeta.weaponLabel} orienté vers le ${PREVIEW_DIR_LABELS[previewDir]}`}
                className="w-20 h-20 sm:w-24 sm:h-24 object-contain select-none"
                style={{
                  transform: `rotate(${PREVIEW_ROTATION_DEG[previewDir]}deg)`,
                }}
                draggable={false}
              />
              {!displayedUnlocked && (
                <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-slate-950/90 border border-amber-500/70 text-[10px] font-bold text-amber-200">
                  Aperçu 🔒
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPreviewDir((d) => (((d + 1) % 4) as 0 | 1 | 2 | 3))}
              aria-label={`Pivoter l'aperçu (actuellement orienté ${PREVIEW_DIR_LABELS[previewDir]})`}
              className="min-h-[44px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              ↻ {PREVIEW_DIR_LABELS[previewDir]}
            </button>
          </div>

          <div className="w-full flex-1 min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="paint-salvager-name"
                className="text-xs font-orbitron font-bold text-[var(--amber-300)] tracking-wide"
              >
                NOM DU FERRAILLEUR ({activeSlot.code})
              </label>
              <span className="text-[11px] text-[var(--text-muted)] font-mono sh-tabular">
                {nameInput.length}/{MAX_SALVAGER_NAME_LENGTH}
              </span>
            </div>
            <input
              id="paint-salvager-name"
              type="text"
              maxLength={MAX_SALVAGER_NAME_LENGTH}
              value={nameInput}
              placeholder={activeSlot.name}
              onChange={(e) => handleNameChange(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-slate-900 border border-[var(--border-strong)] font-orbitron text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <div className="flex items-center gap-1.5 flex-wrap text-xs">
              <span className={`px-2 py-0.5 rounded bg-slate-900 border font-bold ${activeMeta.accentClass}`}>
                {activeMeta.icon} Équipé : {activeMeta.roleLabel}
              </span>
              <span className="text-[var(--text-secondary)] font-semibold">
                {activeMeta.weaponLabel}
              </span>
              {activeConsortium && (
                <span className="px-2 py-0.5 rounded bg-slate-800/90 border border-[var(--border-default)] text-[11px] text-[var(--text-secondary)]">
                  {activeConsortium.name}
                </span>
              )}
            </div>

            {activeIndividual && (
              <div className="space-y-1 pt-0.5">
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Profil : <strong className="text-[var(--text-primary)]">{activeIndividual.name}</strong>{' '}
                  <span className="text-[var(--text-muted)]">· {activeIndividual.trait}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {activeIndividual.affinities.map((aff) => {
                    const wMeta = LOADOUT_CATALOG[aff.loadoutId];
                    const isPositive = aff.rangedHitMod > 0 || aff.meleeMod > 0;
                    return (
                      <span
                        key={aff.loadoutId}
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                          isPositive
                            ? 'bg-emerald-950/75 border-emerald-500/60 text-emerald-200'
                            : 'bg-orange-950/75 border-orange-500/60 text-orange-200'
                        }`}
                      >
                        {wMeta.shortLabel} : {formatAffinityEffect(aff)}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {catalogComposition.ok && (
              <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--text-muted)]">
                <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-[var(--border-subtle)]">
                  Châssis : <strong className="text-[var(--text-secondary)]">{catalogComposition.body.shortName}</strong>
                </span>
                {catalogComposition.equipment.right && (
                  <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-[var(--border-subtle)]">
                    Main D : <strong className="text-[var(--text-secondary)]">{catalogComposition.equipment.right.shortName}</strong>
                  </span>
                )}
                {catalogComposition.equipment.left && (
                  <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-[var(--border-subtle)]">
                    Main G : <strong className="text-[var(--text-secondary)]">{catalogComposition.equipment.left.shortName}</strong>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Vivier d'individus & Comparaison de recrues */}
        <section
          aria-label="Vivier de recrues et comparaison d'affinités"
          className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-orbitron font-bold text-cyan-300 uppercase tracking-wider">
                🧑‍🚀 Vivier de Ferrailleurs
              </h3>
              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-[var(--text-muted)] sh-tabular">
                Cycle #{individualsState.rotationEpoch + 1}
              </span>
            </div>
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={rotateIndividualsPool}
              className="font-orbitron text-[10px]"
            >
              ↻ Renouveler le vivier
            </ActionButton>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {individualsState.pool.map((recruit) => {
              const selected = comparedRecruit?.id === recruit.id;
              const recBonus = getIndividualLoadoutBonus(recruit, activeLoadoutId);
              const recMatch =
                recBonus.rangedHitMod !== 0
                  ? `${recBonus.rangedHitMod > 0 ? '+1' : '-1'} Tir`
                  : recBonus.meleeMod !== 0
                    ? `${recBonus.meleeMod > 0 ? '+1' : '-1'} Mêlée`
                    : 'Neutre';
              return (
                <button
                  key={recruit.id}
                  type="button"
                  onClick={() => setComparedRecruitId(recruit.id)}
                  className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                    selected
                      ? 'bg-cyan-950/60 border-cyan-400'
                      : 'bg-slate-900/80 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-orbitron text-[11px] font-bold text-white truncate">
                      {recruit.name}
                    </span>
                    <span className="text-[10px] font-semibold text-cyan-200 shrink-0">
                      {recMatch}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">
                    {recruit.trait}
                  </div>
                </button>
              );
            })}
          </div>

          {activeIndividual && comparedRecruit && (
            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                <span className="font-semibold text-amber-200">
                  Comparaison sur {activeMeta.shortLabel} :{' '}
                  {compareIndividuals(comparedRecruit, activeIndividual, activeLoadoutId).summary}
                </span>
                <ActionButton
                  variant="valider"
                  size="sm"
                  onClick={() => {
                    const recruitedName = sanitizeSalvagerName(comparedRecruit.name, activeSlot.name);
                    assignIndividualToSlot(activeCode, comparedRecruit.id);
                    handleNameChange(recruitedName);
                    setNameInput(recruitedName);
                  }}
                  className="font-orbitron text-[10px]"
                >
                  ✓ Affecter à {activeSlot.code}
                </ActionButton>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                {[
                  { label: 'Titulaire actuel', ind: activeIndividual },
                  { label: 'Recrue comparée', ind: comparedRecruit },
                ].map(({ label, ind }) => (
                  <div
                    key={`${label}-${ind.id}`}
                    className="p-2 rounded border border-slate-800 bg-slate-950/70 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
                        {label}
                      </span>
                      <span className="font-orbitron font-bold text-white">{ind.name}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {ind.affinities.map((aff) => {
                        const pos = aff.rangedHitMod > 0 || aff.meleeMod > 0;
                        return (
                          <span
                            key={aff.loadoutId}
                            className={`px-1.5 py-0.5 rounded border text-[10px] ${
                              pos
                                ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                                : 'bg-orange-950/70 border-orange-500/50 text-orange-200'
                            }`}
                          >
                            {LOADOUT_CATALOG[aff.loadoutId].shortLabel} : {formatAffinityEffect(aff)}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Sélecteur de Catégorie d'Armure (Châssis & Servomoteurs) */}
        <section aria-label="Choix de l'armure du Ferrailleur" className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-xs font-orbitron font-bold text-[var(--text-secondary)] uppercase tracking-wider">
              Armure &amp; Servomoteurs de {sanitizeSalvagerName(nameInput, activeSlot.name)}
            </h3>
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={openArmorShop}
              className="font-orbitron text-[10px]"
            >
              🛡️ Boutique d&apos;Armures
            </ActionButton>
          </div>

          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
            role="radiogroup"
            aria-label="Catégories d'armure"
          >
            {ARMOR_ORDER.map((aid) => {
              const def = ARMOR_CATALOG[aid];
              const selected = aid === activeArmorId;
              const stockQty = armorCount(armorStock, aid);
              const isFree = def.price === 0;
              return (
                <button
                  key={aid}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleSelectArmor(aid)}
                  className={`p-2 rounded-lg border text-left cursor-pointer flex flex-col justify-between gap-1 transition ${
                    selected
                      ? 'bg-cyan-950/80 border-cyan-400 shadow'
                      : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-orbitron text-[11px] font-bold text-white truncate">
                      {def.icon} {def.shortName}
                    </span>
                    <span
                      className={`px-1 py-0.5 rounded border text-[9px] font-bold shrink-0 sh-tabular ${
                        isFree
                          ? 'bg-emerald-950 border-emerald-500/70 text-emerald-200'
                          : !armorsEnforced || stockQty > 0
                            ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                            : 'bg-orange-950 border-orange-500/70 text-orange-200'
                      }`}
                    >
                      {isFree ? '∞' : `×${stockQty}`}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)] truncate">
                    ⚡ {def.ap} PA
                    {def.meleeBonus > 0 ? ` · +${def.meleeBonus} Mêlée` : ''}
                    {def.defenseDiceMod < 0 ? ` · ${def.defenseDiceMod} dé` : ''}
                  </div>
                  <div className="text-[9px] text-[var(--text-muted)] truncate">
                    ⚙ {def.servoLabel}
                  </div>
                </button>
              );
            })}
          </div>
          {armorsEnforced && isConsumableArmor(activeArmorId) && armorCount(armorStock, activeArmorId) === 0 && (
            <div className="px-2.5 py-1.5 rounded-lg bg-orange-950/70 border border-orange-500/60 text-[11px] text-orange-200 flex items-center justify-between gap-2">
              <span>
                ⚠️ Aucun châssis <strong>{activeArmorDef.shortName}</strong> en stock : ce
                Ferrailleur sera déployé en Scaphandre Standard (sauf prêt de contrat).
              </span>
              <button
                type="button"
                onClick={openArmorShop}
                className="underline font-bold text-amber-200 shrink-0 cursor-pointer"
              >
                Acheter
              </button>
            </div>
          )}
        </section>

        {/* Sélecteur d'Armement / Équipement */}
        <section aria-label="Choix de l'armement" className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-xs font-orbitron font-bold text-[var(--text-secondary)] uppercase tracking-wider">
              Armement de {sanitizeSalvagerName(nameInput, activeSlot.name)}
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              Cliquez sur un équipement verrouillé 🔒 pour consulter ses mécaniques
            </span>
          </div>

          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
            role="radiogroup"
            aria-label="Rôles et armements"
          >
            {LOADOUT_ORDER.map((id, idx) => {
              const meta = LOADOUT_CATALOG[id];
              const rule = getRoleUnlockRule(id);
              const unlocked = isLoadoutUnlocked(id, progression, purchasedLoadouts);
              const armorCompatible = isLoadoutCompatibleWithArmor(id, activeArmorId);
              const reqArmor = ARMOR_CATALOG[getMinArmorForLoadout(id)];
              const equipped = id === activeLoadoutId;
              const inspected = id === displayedLoadoutId && !equipped;
              const isMandatory = mandatoryIds.has(id);

              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={equipped}
                  onClick={() => handleSelectLoadout(id)}
                  style={{ '--stagger-index': idx } as CSSProperties}
                  className={`sh-stagger-item sh-menu-card h-[64px] p-2 rounded-lg border text-left cursor-pointer flex flex-col justify-between gap-1 ${
                    equipped
                      ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                      : inspected
                        ? 'bg-slate-800/95 border-amber-500/70'
                        : unlocked && armorCompatible
                          ? 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                          : 'bg-slate-900/65 border-[var(--border-subtle)] opacity-70 hover:opacity-95'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1 min-w-0 font-orbitron text-[11px] font-bold text-[var(--text-primary)] truncate">
                      <span className={`shrink-0 ${ROLE_WEAPON_ACCENT[id]}`}>
                        <RoleWeaponIcon loadout={id} className="w-4 h-4" />
                      </span>
                      <span className="truncate">
                        {!unlocked ? '🔒 ' : !armorCompatible ? '⚙ ' : ''}
                        {meta.roleLabel}
                      </span>
                    </span>
                    {!armorCompatible && unlocked ? (
                      <span
                        title={`Requiert ${reqArmor.categoryLabel} (${reqArmor.shortName})`}
                        className="px-1 py-0.5 rounded bg-amber-950/90 border border-amber-500/70 text-[9px] font-bold text-amber-200 shrink-0"
                      >
                        {reqArmor.shortName}
                      </span>
                    ) : !unlocked && isMandatory ? (
                      <span className="px-1 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[9px] font-bold text-orange-200 uppercase shrink-0">
                        Prêt
                      </span>
                    ) : !unlocked ? (
                      <span className="px-1 py-0.5 rounded bg-slate-950 border border-[var(--border-default)] text-[9px] font-bold text-amber-300 shrink-0 sh-tabular">
                        {rule.shortRequirement}
                      </span>
                    ) : isMandatory ? (
                      <span className="px-1 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[9px] font-bold text-orange-200 uppercase shrink-0">
                        Requis
                      </span>
                    ) : kitsEnforced && isConsumableKit(id) ? (
                      <span
                        aria-label={`${kitCount(kitStock, id)} dotation(s) en stock`}
                        className={`px-1 py-0.5 rounded border text-[9px] font-bold shrink-0 sh-tabular ${
                          kitCount(kitStock, id) > 0
                            ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                            : 'bg-orange-950 border-orange-500/70 text-orange-200'
                        }`}
                      >
                        ×{kitCount(kitStock, id)}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] leading-tight truncate">
                    {meta.weaponLabel}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="min-h-[180px] p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[var(--border-subtle)] pb-2">
              <div className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                {displayedMeta.icon} {displayedMeta.roleLabel} — {displayedMeta.weaponLabel}
              </div>
              {displayedArmorIncompat && (
                <span className="px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/70 text-[11px] font-bold text-amber-200">
                  ⚙ {displayedArmorIncompat}
                </span>
              )}
              {!displayedUnlocked ? (
                <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950 border border-amber-500/80 text-amber-200 font-semibold">
                  🔒 Rôle verrouillé
                </span>
              ) : mandatoryIds.has(displayedMeta.id) ? (
                <span className="text-[11px] px-2 py-0.5 rounded bg-orange-950 border border-orange-500/70 text-orange-200 font-semibold">
                  Arme requise par le contrat
                </span>
              ) : null}
            </div>

            {!displayedUnlocked && (
              <div className="px-2.5 py-2 rounded-lg bg-amber-950/55 border border-amber-500/60 text-xs text-amber-100 font-semibold flex items-center justify-between gap-2 flex-wrap">
                <span>
                  🔒 {describeLoadoutUnlockRequirement(displayedLoadoutId, progression, purchasedLoadouts)}
                </span>
                <ActionButton variant="valider" size="sm" onClick={openShop}>
                  🛒 Comptoir
                </ActionButton>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <div className="font-orbitron text-[11px] font-bold text-cyan-300 uppercase tracking-wide">
                  ⚙ Mécaniques
                </div>
                <ul className="space-y-1 text-[var(--text-secondary)] leading-snug list-disc pl-4">
                  {displayedMeta.mechanics.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1">
                <div className="font-orbitron text-[11px] font-bold text-amber-300 uppercase tracking-wide">
                  ✦ Avantages tactiques
                </div>
                <ul className="space-y-1 text-[var(--text-secondary)] leading-snug list-disc pl-4">
                  {displayedMeta.advantages.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Option dépliable : Consortiums de Salvage */}
        <section
          aria-label="Choix de la livrée Consortium (optionnel)"
          className="rounded-xl bg-slate-900/75 border border-[var(--border-default)] overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={showConsortiumOptions}
            aria-controls="squad-consortium-options-panel"
            onClick={() => setShowConsortiumOptions((open) => !open)}
            className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left bg-slate-900 hover:bg-slate-800/90 cursor-pointer transition"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span aria-hidden="true" className="text-base leading-none">
                🎨
              </span>
              <span className="font-orbitron text-xs font-bold text-[var(--amber-300)] tracking-wide">
                LIVRÉE CONSORTIUM (OPTIONNEL)
              </span>
              <span className="text-[11px] text-[var(--text-muted)] hidden sm:inline sh-tabular">
                {activeConsortium ? `${activeConsortium.name} · ` : ''}
                {availableConsortiums.length} Consortiums disponibles
              </span>
            </div>
            <span className="text-xs font-bold text-[var(--text-secondary)] shrink-0">
              {showConsortiumOptions ? '▾ Masquer' : '▸ Choisir Livrée'}
            </span>
          </button>

          {showConsortiumOptions && (
            <div
              id="squad-consortium-options-panel"
              className="p-3 border-t border-[var(--border-subtle)] space-y-3"
            >
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
                role="radiogroup"
                aria-label="Consortiums de Salvage"
              >
                {availableConsortiums.map((preset) => {
                  const isCurrent = activeConsortium?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={isCurrent}
                      onClick={() => handleApplyConsortiumToCurrent(preset.palette)}
                      className={`min-h-[46px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                        isCurrent
                          ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                          : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-5 h-5 rounded-full border-2 shrink-0 shadow-xs"
                          style={{
                            backgroundColor: preset.swatch,
                            borderColor: preset.accent,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {preset.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {preset.subtitle}
                          </div>
                        </div>
                      </div>
                      {isCurrent && (
                        <span className="text-xs font-bold text-[var(--amber-300)] shrink-0">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {availableWeaponFinishes.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="text-[11px] font-orbitron font-bold text-[var(--amber-200)] uppercase">
                    ✨ Finitions d&apos;armes acquises
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableWeaponFinishes.map((finish) => (
                      <ActionButton
                        key={finish.id}
                        variant="deplacement"
                        size="sm"
                        onClick={() => handleApplyWeaponFinishToCurrent(finish)}
                      >
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full border shrink-0"
                          style={{ backgroundColor: finish.swatch, borderColor: finish.accent }}
                        />
                        <span>{finish.name}</span>
                      </ActionButton>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <ActionButton variant="deplacement" size="sm" onClick={handleApplyPaletteToSquad}>
                  Appliquer cette livrée aux 5 Ferrailleurs
                </ActionButton>
                <ActionButton variant="neutre" size="sm" onClick={handleResetCurrentPaint}>
                  Rétablir {activeSlot.code}
                </ActionButton>
              </div>
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <ActionButton variant="combat" size="sm" onClick={handleResetAll}>
            Tout réinitialiser (armes, noms &amp; livrée)
          </ActionButton>
        </div>
      </div>

      {/* Pied fixe : Annuler / Appliquer */}
      <div className="p-3 sm:p-4 bg-slate-950/90 border-t border-[var(--border-default)] grid grid-cols-2 gap-2 shrink-0">
        <ActionButton variant="neutre" size="lg" onClick={closePaint} className="font-orbitron">
          {inModal ? 'ANNULER' : '← RETOUR'}
        </ActionButton>
        <ActionButton
          variant="valider"
          size="lg"
          disabled={!validation.valid}
          onClick={handleApply}
          className="font-orbitron tracking-wider"
        >
          ✓ APPLIQUER L&apos;ÉQUIPE
        </ActionButton>
      </div>
    </div>
  );
}
