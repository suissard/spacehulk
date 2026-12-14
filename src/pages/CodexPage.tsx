import { BODY_LIST, EQUIPMENT_LIST } from '../game/catalog';
import { ArchivesTabs } from '../components/ArchivesTabs';
import { D100_BODIES } from '../game/d100/catalogs';
import { RULES } from '../game/rules';
import {
  describeEnemyStats,
  describeEnemyTraits,
  ENEMY_PRESETS,
  enemyCompositionOf,
  getEnemyProfileOf,
} from '../game/enemyProfile';
import { ENEMY_ROSTER_WEIGHTS } from '../game/generator/difficulty';

/** Paliers de contrat où une composition peut apparaître (hors Mycète-Mère, liée au contrat). */
function tiersOf(presetId: string): number[] {
  return Object.entries(ENEMY_ROSTER_WEIGHTS)
    .filter(([, weights]) => (weights[presetId] ?? 0) > 0)
    .map(([tier]) => Number(tier));
}
import { usePlayerProfile, useUiOverlay } from '../hooks/useGame';
import { getSalvagerConfig } from '../paint/storage';
import { ActionButton } from '../components/ActionButton';

export interface CodexPageProps {
  inModal?: boolean;
}

export function CodexPage({ inModal = false }: CodexPageProps) {
  const { paintConfig } = usePlayerProfile();
  const { openOnboarding } = useUiOverlay();
  const torchName = getSalvagerConfig(paintConfig, 'Z').name;
  const foremanName = getSalvagerConfig(paintConfig, 'L').name;
  const c = RULES.salvagerCosts;

  return (
    <div
      className={
        inModal
          ? 'p-4 overflow-y-auto space-y-3.5 text-sm text-[var(--text-secondary)] leading-relaxed flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-4 sm:p-5 space-y-4 text-sm text-[var(--text-secondary)] leading-relaxed shadow-xl'
      }
    >
      <ArchivesTabs inModal={inModal} />
      <div className="space-y-3">
        <p>
          <strong className="text-[var(--text-primary)]">PA &amp; Coordination :</strong> Chaque
          Ferrailleur dispose de <strong>{RULES.salvagerAp} PA</strong> par tour (modulés par son
          châssis). Chaque tour, l&apos;escouade reçoit{' '}
          <strong>autant de PC que de membres en vie, +{RULES.cpPerTurnBonus}</strong> (Points de
          Coordination) pour octroyer des PA bonus.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Déplacements &amp; Sas :</strong>{' '}
          Avancer (ou diag. avant) = <strong>{c.forward} PA</strong>, Pivot 90° ={' '}
          <strong>{c.turn} PA</strong>, Reculer = <strong>{c.back} PA</strong>. Les sas pressurisés
          sont situés <em>entre deux cases</em> et coûtent <strong>{c.door} PA</strong> à
          ouvrir/fermer.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Tir d100 &amp; Tir Soutenu :</strong>{' '}
          <strong>{c.shoot} PA</strong> dans l&apos;arc frontal 90° (précision selon la compétence
          de tir, l&apos;arme, la portée, le couvert et l&apos;esquive de la cible). Tirer de
          nouveau sur la même cible active le <strong>Tir Soutenu</strong> (+10 % de précision).{' '}
          <strong>Tir automatique en avançant :</strong> toute arme directe à munitions limitées
          (Autocanon, Plasma, Frelon…) tire automatiquement à chaque case avancée vers
          l&apos;avant ou en diagonale dès qu&apos;un ennemi est en vue (jusqu&apos;à 1 tir/case,
          0 PA supplémentaires, -1 munition/tir, précision ×{RULES.moveAndShoot.accuracyMultiplier}).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Ligne de vue &amp; passages :</strong>{' '}
          On voit et tire <strong>au travers d&apos;une unité</strong>, alliée ou ennemie : il en
          faut deux pour masquer la vue. Les grosses armures (Lourde, Super-lourde) et les grosses
          souches la masquent à elles seules. Un Ferrailleur peut <strong>traverser la case d&apos;un
          allié</strong> sans s&apos;y arrêter, sauf si l&apos;un des deux porte une armure
          supérieure au standard.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">État d&apos;Alerte :</strong>{' '}
          Coûte <strong>{c.overwatch} PA</strong> et <strong>met fin à son tour</strong> (PA
          restants perdus). Le Ferrailleur tire automatiquement à chaque
          action ennemie dans sa ligne de vue ; certaines armes comme la Riveteuse{' '}
          <strong>s&apos;enrayent sur échec critique</strong> ({c.unjam} PA pour désenrayer).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">
            Chalumeau Purgeur ({torchName}) :
          </strong>{' '}
          <strong>{c.torch} PA</strong> ({RULES.torchAmmo} charges non rechargeables), portée{' '}
          {RULES.torchRange} cases, <strong>Alerte et Tir Soutenu interdits</strong>. Embrase{' '}
          <strong>toute une section</strong> (baie, coursive ou carrefour — tir ami inclus) avec
          dégâts thermiques et brûlure (les hôtes insensibles au feu, comme le Mycète-Mère, sont
          épargnés).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Corps-à-Corps &amp; Garde :</strong>{' '}
          Résolution au d100 opposant la mêlée de l&apos;attaquant à la parade et l&apos;esquive du
          défenseur ({foremanName} possède un entraînement supérieur au contact). De flanc ou de
          dos, le défenseur ne peut parer et pivote s&apos;il survit. La{' '}
          <strong>Garde ({c.guard} PA, met fin à son tour)</strong> protège les flancs et ajoute
          +15 % en parade.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Échos Spores :</strong> Chaque Écho
          cache <strong>1 à {RULES.maxBlipSize} Sporulés</strong>. Aucun Écho ne peut apparaître
          sur une brèche fongique tant qu&apos;un Ferrailleur a une ligne de vue dessus.
        </p>
      </div>

      {/* Bestiaire : compositions de la Verdure, statistiques tirées du catalogue */}
      <section
        aria-label="Bestiaire de la Verdure"
        className="p-3 rounded-xl bg-slate-950/85 border border-lime-700/50 space-y-2"
      >
        <h2 className="font-orbitron text-xs font-bold text-lime-300 uppercase tracking-wider">
          Bestiaire de la Verdure ({ENEMY_PRESETS.length})
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          Chaque hôte est un corps et des appendices. À la révélation d&apos;un Écho, chaque
          Sporulé tire sa forme selon le palier du contrat ; au palier 1, seul le Sporulé
          ordinaire apparaît.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {ENEMY_PRESETS.map((preset) => {
            const profile = getEnemyProfileOf(enemyCompositionOf(preset.id));
            const tiers = tiersOf(preset.id);
            return (
              <div
                key={preset.id}
                className="p-2.5 rounded-lg bg-slate-900/90 border border-[var(--border-subtle)] space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-orbitron font-bold text-[var(--text-primary)] truncate">
                    {preset.name}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold uppercase bg-lime-950 border border-lime-500/60 text-lime-200 shrink-0">
                    {preset.isMyceliumMother
                      ? 'Contrats Mère'
                      : tiers.length > 0
                        ? `Palier ${tiers[0]}+`
                        : 'Hors tirage'}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] sh-tabular">
                  {describeEnemyStats(profile)}
                </div>
                {preset.description && (
                  <div className="text-[11px] text-[var(--text-muted)]">{preset.description}</div>
                )}
                {describeEnemyTraits(profile).map((t) => (
                  <div key={t} className="text-[11px] text-lime-200/80">
                    • {t}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section catalogue extensible : châssis & équipements enregistrés */}
      <section
        aria-label="Châssis et équipements du registre"
        className="p-3 rounded-xl bg-slate-950/85 border border-[var(--border-default)] space-y-2"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-orbitron text-xs font-bold text-[var(--amber-300)] uppercase tracking-wider">
            Registre des Châssis ({BODY_LIST.length}) &amp; Équipements ({EQUIPMENT_LIST.length})
          </h2>
          <ActionButton variant="neutre" size="sm" onClick={openOnboarding}>
            🎓 Formation terrain
          </ActionButton>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {BODY_LIST.map((body) => (
            <div
              key={body.id}
              className="p-2.5 rounded-lg bg-slate-900/90 border border-[var(--border-subtle)] space-y-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-orbitron font-bold text-[var(--text-primary)] truncate">
                  {body.name}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[11px] font-bold uppercase ${
                    body.playable
                      ? 'bg-cyan-950 border border-cyan-500/60 text-cyan-200'
                      : 'bg-lime-950 border border-lime-500/60 text-lime-200'
                  }`}
                >
                  {body.playable ? 'Équipe' : 'Verdure'}
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] sh-tabular">
                {body.baseStats.ap} PA · {D100_BODIES[body.id]?.maxHP ?? 26} PV · Mêlée{' '}
                {D100_BODIES[body.id]?.meleeSkill ?? 70}%
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
        <strong className="text-[var(--text-secondary)]">Raccourcis clavier (ordinateur) :</strong>{' '}
        <code>Z/S/Q/D</code> ou Flèches (mouvement/pivot), <code>A</code>/<code>R</code>{' '}
        (diagonale gauche/droite), <code>1–5</code> ou <code>N</code> / <code>Maj+N</code>{' '}
        (Ferrailleur suivant/précédent), <code>F</code>{' '}
        (tir/CàC), <code>O</code> (Alerte), <code>E</code> (sas), <code>G</code> (Garde),{' '}
        <code>C</code> (+{RULES.apPerCommandPoint} PA contre 1 PC), <code>V</code> (portées
        Sporulés), <code>U</code> ou <code>Ctrl+Z</code> (annuler), <code>P</code> (pause),{' '}
        <code>Espace</code> (fin du tour), <code>Échap</code> (annuler ciblage / fermer).
      </div>
    </div>
  );
}
