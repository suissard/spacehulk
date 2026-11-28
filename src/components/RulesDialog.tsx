import { RULES } from '../game/rules';
import { useGame } from '../hooks/useGame';
import { getTerminatorConfig } from '../paint/storage';
import { ModalDialog } from './ModalDialog';

export function RulesDialog() {
  const { paintConfig, showRules, closeRules, openOnboarding } = useGame();
  const flamerName = getTerminatorConfig(paintConfig, 'Z').name;
  const sergeantName = getTerminatorConfig(paintConfig, 'L').name;
  // Toutes les valeurs affichées viennent de RULES : le Codex suit les règles du moteur.
  const c = RULES.marineCosts;
  const d = RULES.dice;

  return (
    <ModalDialog
      open={showRules}
      onClose={closeRules}
      titleId="rules-dialog-title"
      borderClass="border-[var(--border-default)]"
    >
      <div className="p-3 bg-slate-800 border-b border-[var(--border-default)] flex items-center justify-between gap-2">
        <h2
          id="rules-dialog-title"
          className="font-orbitron text-sm font-bold text-[var(--amber-300)]"
        >
          CODEX — RÈGLES STRICTES
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-tooltip="Ouvrir le guide rapide de démarrage"
            onClick={() => {
              closeRules();
              openOnboarding();
            }}
            className="min-h-[44px] px-3 rounded-lg bg-slate-900 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
          >
            Guide rapide
          </button>
          <button
            type="button"
            onClick={closeRules}
            aria-label="Fermer le Codex des règles"
            data-tooltip="Fermer le Codex des règles"
            className="hud-icon-btn text-sm font-bold"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="p-4 overflow-y-auto space-y-3 text-sm text-[var(--text-secondary)] leading-relaxed">
        <p>
          <strong className="text-[var(--text-primary)]">PA &amp; Commandement :</strong> Chaque
          Terminator dispose de <strong>{RULES.marineAp} PA</strong> par tour. Vous tirez <strong>1D6 PC</strong>{' '}
          (Points de Commandement) au début du tour pour octroyer des PA bonus.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Déplacements &amp; Portes :</strong>{' '}
          Avancer (ou diag. avant) = <strong>{c.forward} PA</strong>, Pivot 90° ={' '}
          <strong>{c.turn} PA</strong>, Reculer = <strong>{c.back} PA</strong>. Les portes blindées sont situées{' '}
          <em>entre deux cases</em> et coûtent <strong>{c.door} PA</strong> à ouvrir/fermer.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Fulgurant &amp; Tir Soutenu :</strong>{' '}
          <strong>{c.shoot} PA</strong>, {d.bolterDice}D6 dans l&apos;arc frontal 90° (touche sur{' '}
          <strong>{d.bolterHit}</strong>).
          Tirer de nouveau sur la même cible active le <strong>Tir Soutenu</strong> (touche sur{' '}
          <strong>{d.sustainedHit}+</strong>).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">État d&apos;Alerte (Overwatch) :</strong>{' '}
          Coûte <strong>{c.overwatch} PA</strong>. Le Marine tire automatiquement à chaque action ennemie dans
          sa ligne de vue, mais son Fulgurant <strong>s&apos;enraye sur tout double</strong> ({c.unjam}{' '}
          PA pour désenrayer).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">
            Lance-Flammes Lourd ({flamerName}) :
          </strong>{' '}
          <strong>{c.flamer} PA</strong> ({RULES.flamerAmmo} charges non rechargeables), portée{' '}
          {RULES.flamerRange} cases, <strong>Alerte et Tir Soutenu interdits</strong>. Embrase{' '}
          <strong>toute une section</strong> (salle, couloir ou intersection — tir ami inclus) et
          détruit chaque figurine ou Blip sur <strong>{d.flamerKill}+</strong> (le Genestealer Alpha
          est immunisé). Jusqu&apos;à la fin du tour : la section en feu bloque la vue derrière elle,
          tue sur {d.flamerKill}+ à chaque case traversée, interdit tout placement/conversion de Blip
          sur ses cases et empêche l&apos;ouverture des portes qui y donnent accès.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Corps-à-Corps &amp; Garde :</strong> Un
          Genestealer lance <strong>{d.stealerMeleeDice}D6</strong> contre <strong>1D6</strong> pour un
          Marine (+1 pour{' '}
          {sergeantName}). De flanc ou de dos, le défenseur ne peut pas tuer : s&apos;il tient (≥), il pivote face à
          l&apos;attaquant. La <strong>Garde ({c.guard} PA)</strong> permet de relancer un dé.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Échos Radar (Blips) :</strong> Chaque Blip
          cache <strong>1 à {RULES.maxBlipSize} Genestealers</strong>. Aucun Blip ne peut apparaître sur une entrée
          Genestealer (flèche violette) tant qu&apos;un Terminator a une{' '}
          <strong>ligne de vue</strong> dessus. S&apos;il est{' '}
          <strong>révélé volontairement</strong> avant de dépenser le moindre PA, les Genestealers
          reçoivent <strong>{RULES.stealerAp} PA</strong>. S&apos;il est révélé{' '}
          <strong>après avoir bougé ou ouvert une porte</strong>, les Genestealers apparaissent avec{' '}
          <strong>0 PA</strong> pour le reste du tour. Le premier Genestealer apparaît sur la case du
          Blip, les suivants en colonne derrière lui ; s&apos;il n&apos;y a pas la place (mur, porte
          fermée, case occupée), ils ne peuvent pas apparaître.
        </p>
        <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
          <strong className="text-[var(--text-secondary)]">Raccourcis clavier :</strong>{' '}
          <code>Z/S/Q/D</code> ou Flèches (mouvement/pivot), <code>A</code>/<code>R</code>{' '}
          (diagonale gauche/droite), <code>1–5</code> ou <code>Tab</code> (Marine),{' '}
          <code>F</code> (tir/CàC), <code>O</code> (Alerte), <code>E</code> (porte), <code>G</code>{' '}
          (Garde), <code>C</code> (+{RULES.apPerCommandPoint} PA contre 1 PC), <code>V</code> (portées Xenos),{' '}
          <code>U</code> ou <code>Ctrl+Z</code> (annuler), <code>P</code> (pause),{' '}
          <code>Espace</code> (fin du tour, deux fois s&apos;il reste des PA), <code>Échap</code>{' '}
          (annuler ciblage / fermer).
        </div>
      </div>
    </ModalDialog>
  );
}
