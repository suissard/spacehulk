import { useEffect, useMemo, useState } from 'react';
import { ActionButton } from '../components/ActionButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MissingSuppliesBanner } from '../components/ux/MissingSuppliesBanner';
import { SquadArmorySection } from '../components/ux/SquadArmorySection';
import { SquadPresetsPanel } from '../components/ux/SquadPresetsPanel';
import {
  SquadIndividualsPanel,
  SquadMemberHeader,
  SquadRosterList,
} from '../components/ux/SquadRosterSection';
import { SquadStatusBanners } from '../components/ux/SquadStatusBanners';
import {
  SQUAD_SUPPLY_SECTION_ID,
  SquadSupplySection,
  type SupplyTab,
} from '../components/ux/SquadSupplySection';
import { handleRovingKeyDown } from '../components/ux/ariaRoving';
import { NAV_UNLOCK_HINTS } from '../domain/navUnlocks';
import { getKitDef } from '../economy/kits';
import { isLoadoutCompatibleWithArmor, resolveDefaultArmorForLoadout } from '../game/armors';
import { composeUnitSpec, resolveLoadoutToUnitSpec } from '../game/catalog';
import { getProceduralMission, SQUAD_SLOTS } from '../game/missions';
import { getPurchasedConsortiumPresets } from '../game/shop';
import {
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  getMissionSquadConstraints,
  validateSquadLoadout,
} from '../game/squad';
import {
  removeSquadPreset,
  upsertSquadPreset,
  type SquadPreset,
} from '../game/squadPresets';
import type { ArmorId, LoadoutId } from '../game/types';
import { useEconomy, useGameState, usePlayerProfile, useUiOverlay } from '../hooks/useGame';
import { useNavUnlocks } from '../hooks/useNavUnlocks';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  CONSORTIUM_PRESETS,
  createDefaultPalette,
  hashPalette,
} from '../paint/palette';
import { composeSalvagerSvg } from '../paint/salvagerSvg';
import {
  cloneSquadPaintConfig,
  createDefaultSquadPaintConfig,
  getDefaultSalvagerName,
  sanitizeSalvagerName,
  type SquadPaintConfig,
} from '../paint/storage';
import { SPRITE_FILES, buildSpriteUrl } from '../render/sprites';
import { loadSquadPresets, saveSquadPresets } from '../storage/squadPresetStorage';
import { formatCurrencyAmount } from '../utils/layoutStability';
import { getCompletedLevelsCount } from '../utils/progression';
import { computeSquadLiveSummary } from '../components/ux/squadUx';

export type SquadWorkspaceTab = 'equipement' | 'vivier' | 'modeles' | 'ravitaillement';

export interface SquadPageProps {
  inModal?: boolean;
}

export function SquadPage({ inModal = false }: SquadPageProps) {
  const { state, squadEditorMission } = useGameState();
  const {
    progression,
    paintConfig,
    squadLoadouts,
    squadArmors,
    individualsState,
    veteranState,
    assignIndividualToSlot,
    rotateIndividualsPool,
    applySquadEditorConfig,
  } = usePlayerProfile();
  const {
    economy,
    purchasedLoadouts,
    unlockedLoadouts,
    kitStock,
    kitsEnforced,
    armorStock,
    armorsEnforced,
  } = useEconomy();
  const { closePaint, openWorkshop, notify } = useUiOverlay();
  const navUnlocks = useNavUnlocks();
  const reducedMotion = useReducedMotion();

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<SquadWorkspaceTab>('equipement');
  const [supplyTab, setSupplyTab] = useState<SupplyTab>('dotations');

  /** Bascule sur l'onglet Ravitaillement (armures ou dotations) sans perdre le brouillon. */
  const openSupply = (tab: SupplyTab) => {
    setSupplyTab(tab);
    setWorkspaceTab('ravitaillement');
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      window.requestAnimationFrame(() => {
        document
          .getElementById(SQUAD_SUPPLY_SECTION_ID)
          ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
      });
    }
  };
  const openArmory = () => openSupply('dotations');
  const openArmorShop = () => openSupply('armures');

  const targetMission = squadEditorMission.isTutorial
    ? getProceduralMission(1)
    : squadEditorMission;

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
  const [nameInput, setNameInput] = useState<string>(
    () => paintConfig.salvagers[SQUAD_SLOTS[0].code]?.name ?? SQUAD_SLOTS[0].name,
  );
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
  const completedLevels = getCompletedLevelsCount(progression);

  const catalogComposition = useMemo(
    () => composeUnitSpec(resolveLoadoutToUnitSpec(activeLoadoutId, activeArmorId)),
    [activeLoadoutId, activeArmorId],
  );

  const availableConsortiums = useMemo(
    () => [...CONSORTIUM_PRESETS, ...getPurchasedConsortiumPresets(economy)],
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

  const liveSummary = useMemo(
    () =>
      computeSquadLiveSummary({
        targetMission,
        loadoutDraft,
        armorDraft,
        unlockedLoadouts,
        kitStock: kitsEnforced ? kitStock : null,
        armorStock: armorsEnforced ? armorStock : null,
        balance: economy.balance,
        validation,
      }),
    [
      targetMission,
      loadoutDraft,
      armorDraft,
      unlockedLoadouts,
      kitsEnforced,
      kitStock,
      armorsEnforced,
      armorStock,
      economy.balance,
      validation,
    ],
  );

  const missingSupplies = liveSummary.missingSupplies;
  const deploymentPlan = {
    downgradedCodes: liveSummary.fullPlan.downgradedKitCodes,
    deployedKits: liveSummary.fullPlan.deployedKits,
  };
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
    const composed = composeSalvagerSvg(activeLoadoutId, activeEntry.palette, activeArmorId);
    const blob = new Blob([composed], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [activeLoadoutId, activeArmorId, activeEntry.palette]);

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
    const nextName =
      code === activeCode
        ? committedName
        : (paintDraft.salvagers[code]?.name ?? getDefaultSalvagerName(code));
    setNameInput(nextName);
  };

  const handleNameChange = (value: string) => {
    setNameInput(value);
    setHasUnsavedEdits(true);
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
    setHasUnsavedEdits(true);
    setArmorDraft((prev) => ({ ...prev, [activeCode]: armorId }));
    if (!isLoadoutCompatibleWithArmor(activeLoadoutId, armorId)) {
      setLoadoutDraft((prev) => ({ ...prev, [activeCode]: 'HEAVY_RIVETER' }));
      setIsCustomLoadout(true);
    }
  };

  const handleEquipLoadout = (id: LoadoutId, overrideArmorId?: ArmorId) => {
    setHasUnsavedEdits(true);
    if (overrideArmorId) {
      setArmorDraft((prev) => ({ ...prev, [activeCode]: overrideArmorId }));
    }
    setLoadoutDraft((prev) => ({ ...prev, [activeCode]: id }));
    setIsCustomLoadout(true);
  };

  const [presets, setPresets] = useState<SquadPreset[]>(() => loadSquadPresets());
  const [presetFeedback, setPresetFeedback] = useState<string | null>(null);

  const handleSavePreset = (name: string) => {
    const result = upsertSquadPreset(presets, {
      name: name.trim() || `Modèle ${presets.length + 1}`,
      loadouts: loadoutDraft,
      armors: armorDraft,
    });
    if ('error' in result) {
      setPresetFeedback(result.error);
      return;
    }
    setPresets(result.presets);
    saveSquadPresets(result.presets);
    setPresetFeedback(result.replaced ? 'Modèle mis à jour.' : 'Modèle enregistré.');
  };

  /** Applique un modèle au brouillon : armes verrouillées ou exigences du contrat corrigées, armures incompatibles remplacées. */
  const handleApplyPreset = (preset: SquadPreset) => {
    const loadouts = enforceMissionSquadRequirements(
      preset.loadouts,
      targetMission,
      unlockedLoadouts,
    );
    const armors: Record<string, ArmorId> = {};
    for (const slot of SQUAD_SLOTS) {
      const lid = loadouts[slot.code] ?? 'HEAVY_RIVETER';
      const saved = preset.armors[slot.code];
      armors[slot.code] =
        saved && isLoadoutCompatibleWithArmor(lid, saved)
          ? saved
          : resolveDefaultArmorForLoadout(lid);
    }
    setLoadoutDraft(loadouts);
    setArmorDraft(armors);
    setIsCustomLoadout(true);
    setHasUnsavedEdits(true);
    const adjusted = SQUAD_SLOTS.some(
      (slot) => preset.loadouts[slot.code] && preset.loadouts[slot.code] !== loadouts[slot.code],
    );
    setPresetFeedback(
      `« ${preset.name} » appliqué${adjusted ? ' (ajusté au contrat et aux déblocages)' : ''} : validez avec « Appliquer l’équipe ».`,
    );
  };

  const handleDeletePreset = (preset: SquadPreset) => {
    const next = removeSquadPreset(presets, preset.id);
    setPresets(next);
    saveSquadPresets(next);
    setPresetFeedback(`Modèle « ${preset.name} » supprimé.`);
  };

  const handleRandomSquad = () => {
    const nextLoadouts = generateRandomSquadLoadout(targetMission, Math.random, unlockedLoadouts);
    const nextArmors: Record<string, ArmorId> = { ...armorDraft };
    for (const slot of SQUAD_SLOTS) {
      const lid = nextLoadouts[slot.code] ?? 'HEAVY_RIVETER';
      if (!isLoadoutCompatibleWithArmor(lid, nextArmors[slot.code] ?? 'MEDIUM')) {
        nextArmors[slot.code] = resolveDefaultArmorForLoadout(lid);
      }
    }
    setLoadoutDraft(nextLoadouts);
    setArmorDraft(nextArmors);
    setIsCustomLoadout(true);
    setHasUnsavedEdits(true);
  };

  const handleResetDefaultLoadouts = () => {
    const nextLoadouts = enforceMissionSquadRequirements(null, targetMission, unlockedLoadouts);
    const nextArmors: Record<string, ArmorId> = {};
    for (const slot of SQUAD_SLOTS) {
      const lid = nextLoadouts[slot.code] ?? 'HEAVY_RIVETER';
      nextArmors[slot.code] = resolveDefaultArmorForLoadout(lid);
    }
    setLoadoutDraft(nextLoadouts);
    setArmorDraft(nextArmors);
    setIsCustomLoadout(false);
    setHasUnsavedEdits(true);
  };

  const handleEnforceMandatory = () => {
    setLoadoutDraft((prev) =>
      enforceMissionSquadRequirements(prev, targetMission, unlockedLoadouts),
    );
    setIsCustomLoadout(true);
    setHasUnsavedEdits(true);
  };

  const handleResetAll = () => {
    const reset = createDefaultSquadPaintConfig();
    setPaintDraft(reset);
    setNameInput(reset.salvagers[activeCode]?.name ?? activeSlot.name);
    handleResetDefaultLoadouts();
    setHasUnsavedEdits(true);
    setConfirmResetOpen(false);
    notify(
      'Brouillon réinitialisé — cliquez sur « Appliquer l’équipe » pour enregistrer.',
      'info',
    );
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
    setHasUnsavedEdits(false);
    if (inModal) {
      closePaint();
    } else {
      notify('Équipe enregistrée pour les prochains contrats.', 'success');
    }
  };

  const workspaceTabs = useMemo<
    readonly { id: SquadWorkspaceTab; label: string; icon: string; badge?: string }[]
  >(() => {
    const tabs: { id: SquadWorkspaceTab; label: string; icon: string; badge?: string }[] = [
      { id: 'equipement', label: 'Équipement', icon: '⚔️' },
    ];
    if (navUnlocks.squadIndividuals) {
      tabs.push({
        id: 'vivier',
        label: 'Vivier & Recrues',
        icon: '👥',
        badge: `#${individualsState.rotationEpoch + 1}`,
      });
    }
    if (navUnlocks.squadPresets) {
      tabs.push({
        id: 'modeles',
        label: 'Modèles',
        icon: '📋',
        badge: String(presets.length),
      });
    }
    if (navUnlocks.squadArmors) {
      tabs.push({
        id: 'ravitaillement',
        label: 'Ravitaillement',
        icon: '🛒',
      });
    }
    return tabs;
  }, [
    navUnlocks.squadIndividuals,
    navUnlocks.squadPresets,
    navUnlocks.squadArmors,
    individualsState.rotationEpoch,
    presets.length,
  ]);

  const effectiveTab: SquadWorkspaceTab = workspaceTabs.some((t) => t.id === workspaceTab)
    ? workspaceTab
    : 'equipement';

  const fallbackSpriteUrl = buildSpriteUrl(SPRITE_FILES.salvager);
  const displayedPreviewSrc = previewUrl ?? fallbackSpriteUrl;
  const inActivePlay = state.started && state.phase !== 'GAMEOVER';
  const displayedSalvagerName = sanitizeSalvagerName(nameInput, activeSlot.name);

  return (
    <div
      className={
        inModal
          ? 'flex flex-col flex-1 min-h-0 overflow-hidden'
          : 'rounded-2xl border border-[var(--amber-500)]/60 bg-[var(--surface-panel)] shadow-xl flex flex-col'
      }
    >
      <div
        className={
          inModal
            ? 'p-3 sm:p-4 overflow-y-auto flex-1 min-h-0 space-y-3'
            : 'p-3 sm:p-4 space-y-3'
        }
      >
        <SquadStatusBanners
          inModal={inModal}
          isTutorialMission={Boolean(squadEditorMission.isTutorial)}
          targetMission={targetMission}
          isCustomLoadout={isCustomLoadout}
          constraintNotes={constraints.notes}
          kitsEnforced={kitsEnforced && missingSupplies.count === 0}
          deploymentPlan={deploymentPlan}
          downgradedNames={downgradedNames}
          validation={validation}
          inActivePlay={inActivePlay}
          onRandomSquad={handleRandomSquad}
          onResetDefaultLoadouts={handleResetDefaultLoadouts}
          onOpenArmory={openArmory}
          onEnforceMandatory={handleEnforceMandatory}
        />

        <MissingSuppliesBanner missing={missingSupplies} />

        {/* Disposition deux colonnes : effectif à gauche, détail & équipement à droite */}
        <div
          data-squad-layout="two-column"
          className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-3 items-start"
        >
          {/* Colonne gauche : 5 Ferrailleurs sélectionnables directement + réinitialisation */}
          <aside className="space-y-2.5 lg:sticky lg:top-2">
            <SquadRosterList
              paintDraft={paintDraft}
              loadoutDraft={loadoutDraft}
              armorDraft={armorDraft}
              activeCode={activeCode}
              individualsState={individualsState}
              mandatoryIds={mandatoryIds}
              progression={progression}
              purchasedLoadouts={purchasedLoadouts}
              stacked
              onSelectSalvager={handleSelectSalvager}
            />

            <div className="pt-1 flex justify-end lg:justify-start">
              <ActionButton
                variant="combat"
                size="sm"
                onClick={() => setConfirmResetOpen(true)}
                className="w-full lg:w-auto"
              >
                Tout réinitialiser (armes et noms)
              </ActionButton>
            </div>
          </aside>

          {/* Colonne droite : Ferrailleur sélectionné + onglets (Équipement, Vivier, Modèles, Ravitaillement) */}
          <div className="min-w-0 space-y-3">
            <SquadMemberHeader
              activeCode={activeCode}
              activeLoadoutId={activeLoadoutId}
              activeArmorId={activeArmorId}
              nameInput={nameInput}
              previewDir={previewDir}
              displayedPreviewSrc={displayedPreviewSrc}
              activeConsortium={activeConsortium}
              activeIndividual={activeIndividual}
              catalogComposition={catalogComposition}
              onRotatePreview={() => setPreviewDir((d) => (((d + 1) % 4) as 0 | 1 | 2 | 3))}
              onNameChange={handleNameChange}
            />

            {workspaceTabs.length > 1 && (
              <div
                role="tablist"
                aria-label="Sections de l'escouade"
                data-squad-tabs="true"
                className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-950/90 border border-[var(--border-default)]"
              >
                {workspaceTabs.map((tab, idx) => {
                  const selected = effectiveTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={`squad-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={`squad-panel-${tab.id}`}
                      tabIndex={selected ? 0 : -1}
                      onKeyDown={(e) =>
                        handleRovingKeyDown(e, workspaceTabs, idx, (next) =>
                          setWorkspaceTab(next.id),
                        )
                      }
                      onClick={() => setWorkspaceTab(tab.id)}
                      className={`min-h-[44px] px-3 py-1.5 rounded-lg border font-orbitron text-xs font-bold flex items-center gap-1.5 cursor-pointer transition flex-1 justify-center ${
                        selected
                          ? 'bg-amber-950/85 border-amber-400 text-amber-100 shadow-xs'
                          : 'bg-slate-900/70 border-transparent text-[var(--text-secondary)] hover:bg-slate-800/80 hover:border-[var(--border-default)]'
                      }`}
                    >
                      <span aria-hidden="true">{tab.icon}</span>
                      <span>{tab.label}</span>
                      {tab.badge && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-[10px] text-cyan-200 sh-tabular">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Onglet Vivier & Recrues (débloqué au contrat #5) */}
            {navUnlocks.squadIndividuals && (
              <div
                id="squad-panel-vivier"
                role="tabpanel"
                aria-labelledby="squad-tab-vivier"
                hidden={effectiveTab !== 'vivier'}
              >
                <SquadIndividualsPanel
                  activeCode={activeCode}
                  activeLoadoutId={activeLoadoutId}
                  individualsState={individualsState}
                  veteranState={veteranState}
                  comparedRecruit={comparedRecruit}
                  onSelectRecruit={(id) => setComparedRecruitId(id)}
                  onRotatePool={rotateIndividualsPool}
                  onAssignRecruit={(recruit) => {
                    const recruitedName = sanitizeSalvagerName(recruit.name, activeSlot.name);
                    assignIndividualToSlot(activeCode, recruit.id);
                    handleNameChange(recruitedName);
                    setNameInput(recruitedName);
                  }}
                />
              </div>
            )}

            {/* Onglet Équipement (actif par défaut) */}
            <div
              id="squad-panel-equipement"
              role="tabpanel"
              aria-labelledby="squad-tab-equipement"
              hidden={effectiveTab !== 'equipement'}
              className="space-y-3"
            >
              <SquadArmorySection
                salvagerCode={activeSlot.code}
                salvagerName={displayedSalvagerName}
                activeLoadoutId={activeLoadoutId}
                activeArmorId={activeArmorId}
                activeIndividual={activeIndividual}
                individualsState={individualsState}
                progression={progression}
                purchasedLoadouts={purchasedLoadouts}
                completedLevels={completedLevels}
                mandatoryIds={mandatoryIds}
                kitStock={kitStock}
                kitsEnforced={kitsEnforced}
                armorStock={armorStock}
                armorsEnforced={armorsEnforced}
                activeConsortium={activeConsortium}
                showArmors={navUnlocks.squadArmors}
                onOpenWorkshop={openWorkshop}
                onEquipArmor={handleSelectArmor}
                onEquipLoadout={handleEquipLoadout}
                onOpenArmorShop={openArmorShop}
              />

              {!navUnlocks.squadArmors && (
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-muted)] space-y-1">
                  <div className="font-orbitron font-bold text-[var(--text-secondary)]">
                    🔒 Systèmes d&apos;escouade à débloquer
                  </div>
                  <p className="leading-snug">
                    Armures &amp; Ravitaillement ({NAV_UNLOCK_HINTS.squadArmors}) · Vivier de
                    recrues ({NAV_UNLOCK_HINTS.squadIndividuals}) · Modèles d&apos;escouade (
                    {NAV_UNLOCK_HINTS.squadPresets}).
                  </p>
                </div>
              )}
            </div>

            {/* Onglet Modèles (débloqué au contrat #6) */}
            {navUnlocks.squadPresets && (
              <div
                id="squad-panel-modeles"
                role="tabpanel"
                aria-labelledby="squad-tab-modeles"
                hidden={effectiveTab !== 'modeles'}
              >
                <SquadPresetsPanel
                  presets={presets}
                  feedback={presetFeedback}
                  onSave={handleSavePreset}
                  onApply={handleApplyPreset}
                  onDelete={handleDeletePreset}
                />
              </div>
            )}

            {/* Onglet Ravitaillement (débloqué au contrat #4) */}
            {navUnlocks.squadArmors && (
              <div
                id="squad-panel-ravitaillement"
                role="tabpanel"
                aria-labelledby="squad-tab-ravitaillement"
                hidden={effectiveTab !== 'ravitaillement'}
              >
                <SquadSupplySection tab={supplyTab} onTabChange={setSupplyTab} />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Barre d'action collante en bas : coût total en direct, conséquences et validation */}
      <div
        data-sticky-action-bar="true"
        className={`${
          inModal ? '' : 'sticky bottom-0 z-20 rounded-b-2xl'
        } px-3 py-2.5 sm:px-4 sm:py-3 bg-slate-950/95 backdrop-blur-md border-t border-[var(--border-default)] shadow-[0_-6px_20px_rgba(0,0,0,0.45)] space-y-2 shrink-0`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              data-live-cost="true"
              className="px-2 py-0.5 rounded-lg bg-slate-900 border border-[var(--border-default)] font-orbitron font-bold text-[var(--amber-300)] sh-tabular"
            >
              {liveSummary.missingTotalCost > 0
                ? `À acheter : ${formatCurrencyAmount(liveSummary.missingTotalCost)}`
                : `Engagé : ${formatCurrencyAmount(liveSummary.engagedTotalCost)}`}
            </span>
            <span className="text-[var(--text-muted)] font-semibold sh-tabular">
              Solde :{' '}
              <strong className="text-[var(--text-primary)]">
                {formatCurrencyAmount(liveSummary.balance)}
              </strong>
            </span>
            <span
              role={liveSummary.tone === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              data-live-consequence="true"
              className={`font-semibold leading-snug ${
                liveSummary.tone === 'error'
                  ? 'text-orange-200'
                  : liveSummary.tone === 'warn'
                    ? 'text-amber-200'
                    : 'text-cyan-200'
              }`}
            >
              {liveSummary.consequenceText}
            </span>
          </div>

          {hasUnsavedEdits && (
            <span className="px-2 py-0.5 rounded bg-amber-950/85 border border-amber-500/70 text-[11px] font-semibold text-amber-200 shrink-0">
              Non enregistré
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <ActionButton variant="neutre" size="md" onClick={closePaint} className="font-orbitron">
            {inModal ? 'ANNULER' : '← RETOUR'}
          </ActionButton>
          <ActionButton
            variant="valider"
            size="md"
            disabled={!validation.valid}
            onClick={handleApply}
            className="font-orbitron tracking-wider"
          >
            ✓ APPLIQUER L&apos;ÉQUIPE
          </ActionButton>
        </div>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        titleId="squad-reset-confirm-title"
        title="Réinitialiser toute l'équipe ?"
        message={`Les noms personnalisés et l'armement de vos ${SQUAD_SLOTS.length} Ferrailleurs seront remis par défaut.`}
        confirmLabel="Réinitialiser"
        cancelLabel="Annuler"
        confirmVariant="combat"
        onConfirm={handleResetAll}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
