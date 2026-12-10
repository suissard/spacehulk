import { useEffect, useMemo, useState } from 'react';
import { ActionButton } from '../components/ActionButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SquadArmorySection } from '../components/ux/SquadArmorySection';
import { SquadRosterSection } from '../components/ux/SquadRosterSection';
import { SquadStatusBanners } from '../components/ux/SquadStatusBanners';
import {
  SQUAD_SUPPLY_SECTION_ID,
  SquadSupplySection,
  type SupplyTab,
} from '../components/ux/SquadSupplySection';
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
import type { ArmorId, LoadoutId } from '../game/types';
import { getKitDef } from '../economy/kits';
import { computeMissingSupplies, planSquadDeployment } from '../economy/deployment';
import { MissingSuppliesBanner } from '../components/ux/MissingSuppliesBanner';
import { SquadPresetsPanel } from '../components/ux/SquadPresetsPanel';
import {
  removeSquadPreset,
  upsertSquadPreset,
  type SquadPreset,
} from '../game/squadPresets';
import { loadSquadPresets, saveSquadPresets } from '../storage/squadPresetStorage';
import { useEconomy, useGameState, usePlayerProfile, useUiOverlay } from '../hooks/useGame';
import { useNavUnlocks } from '../hooks/useNavUnlocks';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { NAV_UNLOCK_HINTS } from '../domain/navUnlocks';
import {
  CONSORTIUM_PRESETS,
  createDefaultPalette,
  hashPalette,
} from '../paint/palette';
import {
  cloneSquadPaintConfig,
  createDefaultSquadPaintConfig,
  getDefaultSalvagerName,
  sanitizeSalvagerName,
  type SquadPaintConfig,
} from '../paint/storage';
import { composeSalvagerSvg } from '../paint/salvagerSvg';
import { SPRITE_FILES, buildSpriteUrl } from '../render/sprites';
import { getCompletedLevelsCount } from '../utils/progression';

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
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const reducedMotion = useReducedMotion();
  const [supplyTab, setSupplyTab] = useState<SupplyTab>('dotations');
  /** Les achats restent dans l'Escouade : on bascule l'onglet et on fait défiler jusqu'au ravitaillement. */
  const openSupply = (tab: SupplyTab) => {
    setSupplyTab(tab);
    window.requestAnimationFrame(() => {
      document
        .getElementById(SQUAD_SUPPLY_SECTION_ID)
        ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    });
  };
  const openArmory = () => openSupply('dotations');
  const openArmorShop = () => openSupply('armures');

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
  const missingSupplies = useMemo(
    () =>
      computeMissingSupplies(
        targetMission,
        loadoutDraft,
        armorDraft,
        unlockedLoadouts,
        kitsEnforced ? kitStock : null,
        armorsEnforced ? armorStock : null,
      ),
    [targetMission, loadoutDraft, armorDraft, unlockedLoadouts, kitsEnforced, kitStock, armorsEnforced, armorStock],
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
    const loadouts = enforceMissionSquadRequirements(preset.loadouts, targetMission, unlockedLoadouts);
    const armors: Record<string, ArmorId> = {};
    for (const slot of SQUAD_SLOTS) {
      const lid = loadouts[slot.code] ?? 'HEAVY_RIVETER';
      const saved = preset.armors[slot.code];
      armors[slot.code] =
        saved && isLoadoutCompatibleWithArmor(lid, saved) ? saved : resolveDefaultArmorForLoadout(lid);
    }
    setLoadoutDraft(loadouts);
    setArmorDraft(armors);
    setIsCustomLoadout(true);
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
    setLoadoutDraft(generateRandomSquadLoadout(targetMission, Math.random, unlockedLoadouts));
    setIsCustomLoadout(true);
  };

  const handleResetDefaultLoadouts = () => {
    setLoadoutDraft(enforceMissionSquadRequirements(null, targetMission, unlockedLoadouts));
    setIsCustomLoadout(false);
  };

  const handleEnforceMandatory = () => {
    setLoadoutDraft((prev) =>
      enforceMissionSquadRequirements(prev, targetMission, unlockedLoadouts),
    );
    setIsCustomLoadout(true);
  };




  const handleResetAll = () => {
    const reset = createDefaultSquadPaintConfig();
    setPaintDraft(reset);
    setNameInput(reset.salvagers[activeCode]?.name ?? activeSlot.name);
    handleResetDefaultLoadouts();
    setHasUnsavedEdits(true);
    setConfirmResetOpen(false);
    notify('Brouillon réinitialisé — cliquez sur « Appliquer l’équipe » pour enregistrer.', 'info');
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

  const fallbackSpriteUrl = buildSpriteUrl(SPRITE_FILES.salvager);
  const displayedPreviewSrc = previewUrl ?? fallbackSpriteUrl;
  const inActivePlay = state.started && state.phase !== 'GAMEOVER';
  const displayedSalvagerName = sanitizeSalvagerName(nameInput, activeSlot.name);

  return (
    <div
      className={
        inModal
          ? 'flex flex-col flex-1 min-h-0 overflow-hidden'
          : 'rounded-2xl border border-[var(--amber-500)]/60 bg-[var(--surface-panel)] overflow-hidden shadow-xl flex flex-col'
      }
    >
      <div
        className={
          inModal
            ? 'p-3 sm:p-4 overflow-y-auto flex-1 min-h-0 space-y-4'
            : 'p-3 sm:p-5 space-y-4'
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

        {navUnlocks.squadPresets && (
          <SquadPresetsPanel
            presets={presets}
            feedback={presetFeedback}
            onSave={handleSavePreset}
            onApply={handleApplyPreset}
            onDelete={handleDeletePreset}
          />
        )}

        {/* Zones 1 & 2 : Équipe (5 emplacements), Ferrailleur actif et Vivier de recrues */}
        <SquadRosterSection
          paintDraft={paintDraft}
          loadoutDraft={loadoutDraft}
          armorDraft={armorDraft}
          activeCode={activeCode}
          nameInput={nameInput}
          previewDir={previewDir}
          displayedPreviewSrc={displayedPreviewSrc}
          activeConsortium={activeConsortium}
          individualsState={individualsState}
          veteranState={veteranState}
          comparedRecruit={comparedRecruit}
          mandatoryIds={mandatoryIds}
          progression={progression}
          purchasedLoadouts={purchasedLoadouts}
          catalogComposition={catalogComposition}
          showIndividuals={navUnlocks.squadIndividuals}
          onSelectSalvager={handleSelectSalvager}
          onRotatePreview={() => setPreviewDir((d) => (((d + 1) % 4) as 0 | 1 | 2 | 3))}
          onNameChange={handleNameChange}
          onSelectRecruit={(id) => setComparedRecruitId(id)}
          onRotatePool={rotateIndividualsPool}
          onAssignRecruit={(recruit) => {
            const recruitedName = sanitizeSalvagerName(recruit.name, activeSlot.name);
            assignIndividualToSlot(activeCode, recruit.id);
            handleNameChange(recruitedName);
            setNameInput(recruitedName);
          }}
        />

        {/* Zone 3 : Armurerie (armures + armes avec modales de détail) */}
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

        {/* Zone 4 : Ravitaillement (achat d'armures et de dotations — débloqué au contrat #4) */}
        {navUnlocks.squadArmors ? (
          <SquadSupplySection tab={supplyTab} onTabChange={setSupplyTab} />
        ) : (
          <div className="p-3 rounded-xl bg-slate-950/60 border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-muted)] space-y-1">
            <div className="font-orbitron font-bold text-[var(--text-secondary)]">
              🔒 Systèmes d&apos;escouade à débloquer
            </div>
            <p className="leading-snug">
              Armures &amp; Ravitaillement ({NAV_UNLOCK_HINTS.squadArmors}) · Vivier de recrues (
              {NAV_UNLOCK_HINTS.squadIndividuals}) · Modèles d&apos;escouade (
              {NAV_UNLOCK_HINTS.squadPresets}).
            </p>
          </div>
        )}

        <div className="flex justify-end">
          <ActionButton variant="combat" size="sm" onClick={() => setConfirmResetOpen(true)}>
            Tout réinitialiser (armes et noms)
          </ActionButton>
        </div>
      </div>

      {/* Pied fixe / collant : Annuler / Appliquer */}
      <div
        className={`${inModal ? '' : 'sticky bottom-0 z-10'} p-3 sm:p-4 bg-slate-950/95 backdrop-blur-sm border-t border-[var(--border-default)] space-y-2 shrink-0`}
      >
        {hasUnsavedEdits && (
          <p role="status" className="text-xs font-semibold text-amber-300 text-center">
            Modifications en attente — validez pour enregistrer l&apos;équipe.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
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

      <ConfirmDialog
        open={confirmResetOpen}
        titleId="squad-reset-confirm-title"
        title="Réinitialiser toute l'équipe ?"
        message="Les noms personnalisés et l'armement de vos 5 Ferrailleurs seront remis par défaut."
        confirmLabel="Réinitialiser"
        cancelLabel="Annuler"
        confirmVariant="combat"
        onConfirm={handleResetAll}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
