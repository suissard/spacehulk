import { useEffect, useMemo, useState } from 'react';
import { ActionButton } from '../components/ActionButton';
import { SquadArmorySection } from '../components/ux/SquadArmorySection';
import { SquadRosterSection } from '../components/ux/SquadRosterSection';
import { SquadStatusBanners } from '../components/ux/SquadStatusBanners';
import { isLoadoutCompatibleWithArmor, resolveDefaultArmorForLoadout } from '../game/armors';
import { composeUnitSpec, resolveLoadoutToUnitSpec } from '../game/catalog';
import { getProceduralMission, SQUAD_SLOTS } from '../game/missions';
import {
  applyWeaponFinishToPalette,
  getPurchasedConsortiumPresets,
  getPurchasedWeaponFinishes,
  type WeaponFinishDef,
} from '../game/shop';
import {
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  getMissionSquadConstraints,
  validateSquadLoadout,
} from '../game/squad';
import type { ArmorId, LoadoutId } from '../game/types';
import { getKitDef } from '../economy/kits';
import { planSquadDeployment } from '../economy/deployment';
import { useEconomy, useGameState, usePlayerProfile, useUiOverlay } from '../hooks/useGame';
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
  const { closePaint, openShop, setShopCategory } = useUiOverlay();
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
  const completedLevels = getCompletedLevelsCount(progression);

  const catalogComposition = useMemo(
    () => composeUnitSpec(resolveLoadoutToUnitSpec(activeLoadoutId, activeArmorId)),
    [activeLoadoutId, activeArmorId],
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
    setArmorDraft((prev) => ({ ...prev, [activeCode]: armorId }));
    if (!isLoadoutCompatibleWithArmor(activeLoadoutId, armorId)) {
      setLoadoutDraft((prev) => ({ ...prev, [activeCode]: 'HEAVY_RIVETER' }));
      setIsCustomLoadout(true);
    }
  };

  const handleEquipLoadout = (id: LoadoutId, overrideArmorId?: ArmorId) => {
    if (overrideArmorId) {
      setArmorDraft((prev) => ({ ...prev, [activeCode]: overrideArmorId }));
    }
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
          kitsEnforced={kitsEnforced}
          deploymentPlan={deploymentPlan}
          downgradedNames={downgradedNames}
          validation={validation}
          inActivePlay={inActivePlay}
          onRandomSquad={handleRandomSquad}
          onResetDefaultLoadouts={handleResetDefaultLoadouts}
          onOpenArmory={openArmory}
          onEnforceMandatory={handleEnforceMandatory}
        />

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

        {/* Zone 3 : Armurerie (armures + armes avec modales de détail) & Livrée Consortium */}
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
          availableConsortiums={availableConsortiums}
          availableWeaponFinishes={availableWeaponFinishes}
          activeConsortium={activeConsortium}
          showConsortiumOptions={showConsortiumOptions}
          onToggleConsortiumOptions={() => setShowConsortiumOptions((o) => !o)}
          onEquipArmor={handleSelectArmor}
          onEquipLoadout={handleEquipLoadout}
          onOpenArmorShop={openArmorShop}
          onApplyConsortium={handleApplyConsortiumToCurrent}
          onApplyWeaponFinish={handleApplyWeaponFinishToCurrent}
          onApplyPaletteToSquad={handleApplyPaletteToSquad}
          onResetCurrentPaint={handleResetCurrentPaint}
        />

        <div className="flex justify-end">
          <ActionButton variant="combat" size="sm" onClick={handleResetAll}>
            Tout réinitialiser (armes, noms &amp; livrée)
          </ActionButton>
        </div>
      </div>

      {/* Pied fixe : Annuler / Appliquer */}
      <div className="p-3 sm:p-4 bg-slate-950/95 border-t border-[var(--border-default)] grid grid-cols-2 gap-2 shrink-0">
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
