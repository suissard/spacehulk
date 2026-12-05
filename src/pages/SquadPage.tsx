import { useEffect, useMemo, useState } from 'react';
import { ActionButton } from '../components/ActionButton';
import { SquadArmorySection } from '../components/ux/SquadArmorySection';
import { SquadRosterSection } from '../components/ux/SquadRosterSection';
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
  LOADOUT_CATALOG,
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  getMissionSquadConstraints,
  validateSquadLoadout,
} from '../game/squad';
import type { ArmorId, LoadoutId } from '../game/types';
import { getNextRoleUnlock } from '../game/unlocks';
import { kitsValue, getKitDef } from '../economy/kits';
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
  const nextUnlock = getNextRoleUnlock(progression, purchasedLoadouts);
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
        {squadEditorMission.isTutorial && (
          <div className="px-3 py-2.5 rounded-xl bg-cyan-950/60 border border-cyan-600/60 text-xs text-cyan-200 leading-snug">
            🎓 Les modules de <strong>Formation</strong> utilisent une dotation fixe. Les rôles
            configurés ici s&apos;appliquent aux contrats Sectoriels et Aléatoires (noms et
            livrées s&apos;appliquent partout).
          </div>
        )}

        {/* Bandeau contrat ciblé + actions globales */}
        <div className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-orbitron text-xs font-bold px-2 py-0.5 rounded bg-amber-950/90 border border-amber-700/70 text-amber-100">
                {targetMission.code} · {targetMission.title}
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-800 border border-[var(--border-default)] text-[var(--text-secondary)]">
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
                ✓ Équipement complet : tous les rôles de Ferrailleur sont débloqués !
              </p>
            )}
            {constraints.notes.length > 0 && (
              <p className="text-xs text-amber-200/95 leading-snug">
                ⚠ {constraints.notes.join(' · ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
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
            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-semibold leading-snug ${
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
            className="p-3 rounded-xl bg-orange-950/90 border border-orange-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <div className="text-xs text-orange-100 font-semibold leading-snug">
              🚫 Composition invalide pour {targetMission.code} : {validation.warnings.join(' · ')}
            </div>
            <ActionButton
              variant="combat"
              size="sm"
              onClick={handleEnforceMandatory}
              className="font-orbitron shrink-0"
            >
              Corriger automatiquement
            </ActionButton>
          </div>
        )}

        {inActivePlay && (
          <div className="px-3 py-2.5 rounded-xl bg-sky-950/60 border border-sky-700/60 text-xs text-sky-200 leading-snug">
            ℹ Partie en cours : les <strong>noms et livrées de Consortium</strong> s&apos;appliquent
            tout de suite ; la nouvelle <strong>composition d&apos;armes</strong> s&apos;appliquera
            à votre prochain déploiement.
          </div>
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
          onOpenShop={openShop}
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
