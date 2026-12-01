import { BODY_LIST, EQUIPMENT_LIST } from '../game/catalog';
import { RULES } from '../game/rules';
import { useGame } from '../hooks/useGame';
import { getTerminatorConfig } from '../paint/storage';
import { ActionButton } from '../components/ActionButton';

export interface CodexPageProps {
  inModal?: boolean;
}

export function CodexPage({ inModal = false }: CodexPageProps) {
  const { paintConfig, openOnboarding } = useGame();
  const flamerName = getTerminatorConfig(paintConfig, 'Z').name;
  const sergeantName = getTerminatorConfig(paintConfig, 'L').name;
  const c = RULES.marineCosts;
  const d = RULES.dice;

  return (
    <div
      className={
        inModal
          ? 'p-4 overflow-y-auto space-y-3.5 text-sm text-[var(--text-secondary)] leading-relaxed flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-4 sm:p-5 space-y-4 text-sm text-[var(--text-secondary)] leading-relaxed shadow-xl'
      }
    >
      <div className="space-y-3">
        <p>
          <strong className="text-[var(--text-primary)]">PA &amp; Commandement :</strong> Chaque
          Terminator dispose de <strong>{RULES.marineAp} PA</strong> par tour. Vous tirez{' '}
          <strong>1D6 PC</strong> (Points de Commandement) au début du tour pour octroyer des PA
          bonus.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Déplacements &amp; Portes :</strong>{' '}
          Avancer (ou diag. avant) = <strong>{c.forward} PA</strong>, Pivot 90° ={' '}
          <strong>{c.turn} PA</strong>, Reculer = <strong>{c.back} PA</strong>. Les portes blindées
          sont situées <em>entre deux cases</em> et coûtent <strong>{c.door} PA</strong> à
          ouvrir/fermer.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Fulgurant &amp; Tir Soutenu :</strong>{' '}
          <strong>{c.shoot} PA</strong>, {d.bolterDice}D6 dans l&apos;arc frontal 90° (touche sur{' '}
          <strong>{d.bolterHit}</strong>). Tirer de nouveau sur la même cible active le{' '}
          <strong>Tir Soutenu</strong> (touche sur <strong>{d.sustainedHit}+</strong>).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">État d&apos;Alerte (Overwatch) :</strong>{' '}
          Coûte <strong>{c.overwatch} PA</strong>. Le Marine tire automatiquement à chaque action
          ennemie dans sa ligne de vue, mais son Fulgurant{' '}
          <strong>s&apos;enraye sur tout double</strong> ({c.unjam} PA pour désenrayer).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">
            Lance-Flammes Lourd ({flamerName}) :
          </strong>{' '}
          <strong>{c.flamer} PA</strong> ({RULES.flamerAmmo} charges non rechargeables), portée{' '}
          {RULES.flamerRange} cases, <strong>Alerte et Tir Soutenu interdits</strong>. Embrase{' '}
          <strong>toute une section</strong> (salle, couloir ou intersection — tir ami inclus) et
          détruit chaque figurine ou Blip sur <strong>{d.flamerKill}+</strong> (le Genestealer Alpha
          est immunisé).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Corps-à-Corps &amp; Garde :</strong> Un
          Genestealer lance <strong>{d.stealerMeleeDice}D6</strong> contre <strong>1D6</strong>{' '}
          pour un Marine (+1 pour {sergeantName}). De flanc ou de dos, le défenseur ne peut pas tuer
          : s&apos;il tient (≥), il pivote face à l&apos;attaquant. La{' '}
          <strong>Garde ({c.guard} PA)</strong> permet de relancer un dé.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Échos Radar (Blips) :</strong> Chaque Blip
          cache <strong>1 à {RULES.maxBlipSize} Genestealers</strong>. Aucun Blip ne peut apparaître
          sur une entrée Genestealer tant qu&apos;un Terminator a une ligne de vue dessus.
        </p>
      </div>

      {/* Section catalogue extensible : châssis & arsenal enregistrés */}
      <section
        aria-label="Châssis et équipements du registre"
        className="p-3 rounded-xl bg-slate-950/85 border border-[var(--border-default)] space-y-2"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-orbitron text-xs font-bold text-[var(--amber-300)] uppercase tracking-wider">
            Registre des Châssis ({BODY_LIST.length}) &amp; Équipements ({EQUIPMENT_LIST.length})
          </h3>
          <ActionButton variant="neutre" size="sm" onClick={openOnboarding}>
            🎓 Camp d&apos;entraînement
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
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                    body.playable
                      ? 'bg-emerald-950 border border-emerald-500/60 text-emerald-200'
                      : 'bg-purple-950 border border-purple-500/60 text-purple-200'
                  }`}
                >
                  {body.playable ? 'Jouable' : 'Xenos'}
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] sh-tabular">
                {body.baseStats.ap} PA · Mêlée {body.baseStats.meleeDice}D6 · Ancrages G/D (
                {body.anchors.left.x.toFixed(2)}, {body.anchors.right.x.toFixed(2)})
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
        <strong className="text-[var(--text-secondary)]">Raccourcis clavier :</strong>{' '}
        <code>Z/S/Q/D</code> ou Flèches (mouvement/pivot), <code>A</code>/<code>R</code>{' '}
        (diagonale gauche/droite), <code>1–5</code> ou <code>N</code> / <code>Maj+N</code> (Marine
        suivant/précédent), <code>F</code>{' '}
        (tir/CàC), <code>O</code> (Alerte), <code>E</code> (porte), <code>G</code> (Garde),{' '}
        <code>C</code> (+{RULES.apPerCommandPoint} PA contre 1 PC), <code>V</code> (portées
        Xenos), <code>U</code> ou <code>Ctrl+Z</code> (annuler), <code>P</code> (pause),{' '}
        <code>Espace</code> (fin du tour), <code>Échap</code> (annuler ciblage / fermer).
      </div>
    </div>
  );
}
