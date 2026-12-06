import { Link } from 'react-router-dom';
import { ROUTES } from '../../domain/routes';
import { kitsValue } from '../../economy/kits';
import type { DeploymentPlan } from '../../economy/deployment';
import type { MissionDef } from '../../game/types';
import { ActionButton } from '../ActionButton';

export interface SquadStatusBannersProps {
  inModal: boolean;
  isTutorialMission: boolean;
  targetMission: MissionDef;
  isCustomLoadout: boolean;
  constraintNotes: readonly string[];
  kitsEnforced: boolean;
  deploymentPlan: Pick<DeploymentPlan, 'downgradedCodes' | 'deployedKits'>;
  downgradedNames: string;
  validation: { valid: boolean; warnings: readonly string[] };
  inActivePlay: boolean;
  onRandomSquad: () => void;
  onResetDefaultLoadouts: () => void;
  onOpenArmory: () => void;
  onEnforceMandatory: () => void;
}

/** Bandeaux d'état, de contraintes de contrat et d'alertes de dotation de l'Atelier d'équipe. */
export function SquadStatusBanners({
  inModal,
  isTutorialMission,
  targetMission,
  isCustomLoadout,
  constraintNotes,
  kitsEnforced,
  deploymentPlan,
  downgradedNames,
  validation,
  inActivePlay,
  onRandomSquad,
  onResetDefaultLoadouts,
  onOpenArmory,
  onEnforceMandatory,
}: SquadStatusBannersProps) {
  return (
    <>
      {isTutorialMission && (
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
          <p className="text-xs text-[var(--text-secondary)] leading-snug">
            <Link
              to={inModal ? ROUTES.gameTimeline : ROUTES.timeline}
              className="inline-flex items-center gap-1 font-semibold text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline"
            >
              📅 Consulter les prochains déblocages dans la chronologie →
            </Link>
          </p>
          {constraintNotes.length > 0 && (
            <p className="text-xs text-amber-200/95 leading-snug">
              ⚠ {constraintNotes.join(' · ')}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <ActionButton variant="special" size="sm" onClick={onRandomSquad} className="font-orbitron">
            🎲 Aléatoire
          </ActionButton>
          <ActionButton variant="neutre" size="sm" onClick={onResetDefaultLoadouts}>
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
          <ActionButton variant="valider" size="sm" onClick={onOpenArmory} className="shrink-0">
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
            onClick={onEnforceMandatory}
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
    </>
  );
}
