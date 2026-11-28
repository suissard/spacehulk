import { useGame } from '../hooks/useGame';
import { getTerminatorConfig } from '../paint/storage';
import { ModalDialog } from './ModalDialog';

export function RulesDialog() {
  const { paintConfig, showRules, closeRules, openOnboarding } = useGame();
  const flamerName = getTerminatorConfig(paintConfig, 'Z').name;
  const sergeantName = getTerminatorConfig(paintConfig, 'L').name;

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
            className="hud-icon-btn text-sm font-bold"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="p-4 overflow-y-auto space-y-3 text-sm text-[var(--text-secondary)] leading-relaxed">
        <p>
          <strong className="text-[var(--text-primary)]">PA &amp; Commandement :</strong> Chaque
          Terminator dispose de <strong>4 PA</strong> par tour. Vous tirez <strong>1D6 PC</strong>{' '}
          (Points de Commandement) au début du tour pour octroyer des PA bonus.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Déplacements &amp; Portes :</strong>{' '}
          Avancer (ou diag. avant) = <strong>1 PA</strong>, Pivot 90° = <strong>1 PA</strong>,
          Reculer = <strong>2 PA</strong>. Les portes blindées sont situées{' '}
          <em>entre deux cases</em> et coûtent <strong>1 PA</strong> à ouvrir/fermer.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Fulgurant &amp; Tir Soutenu :</strong>{' '}
          <strong>1 PA</strong>, 2D6 dans l&apos;arc frontal 90° (touche sur <strong>6</strong>).
          Tirer de nouveau sur la même cible active le <strong>Tir Soutenu</strong> (touche sur{' '}
          <strong>5+</strong>).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">État d&apos;Alerte (Overwatch) :</strong>{' '}
          Coûte <strong>2 PA</strong>. Le Marine tire automatiquement à chaque action ennemie dans
          sa ligne de vue, mais son Fulgurant <strong>s&apos;enraye sur tout double</strong> (1 PA
          pour désenrayer).
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">
            Lance-Flammes Lourd ({flamerName}) :
          </strong>{' '}
          <strong>2 PA</strong> (6 charges), portée 12 cases. Embrase une zone 3×3 (tue sur 2+) qui
          bloque les déplacements et la ligne de vue jusqu&apos;à la fin du tour suivant.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Corps-à-Corps &amp; Garde :</strong> Un
          Genestealer lance <strong>3D6</strong> contre <strong>1D6</strong> pour un Marine (+1 pour{' '}
          {sergeantName}). De flanc ou de dos, le Marine meurt instantanément sauf s&apos;il est
          en <strong>Garde (2 PA)</strong>.
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Échos Radar (Blips) :</strong> Chaque Blip
          cache <strong>1 à 3 Genestealers</strong>. Aucun Blip ne peut apparaître sur une entrée
          Genestealer (flèche violette) tant qu&apos;un Terminator a une{' '}
          <strong>ligne de vue</strong> dessus. S&apos;il est{' '}
          <strong>révélé volontairement</strong> avant de dépenser le moindre PA, les Genestealers
          reçoivent <strong>6 PA</strong>. S&apos;il est révélé{' '}
          <strong>après avoir bougé ou ouvert une porte</strong>, les Genestealers apparaissent avec{' '}
          <strong>0 PA</strong> pour le reste du tour.
        </p>
        <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
          <strong className="text-[var(--text-secondary)]">Raccourcis clavier :</strong>{' '}
          <code>Z/S/Q/D</code> ou Flèches (mouvement/pivot), <code>A</code>/<code>R</code>{' '}
          (diagonale gauche/droite), <code>1–5</code> ou <code>Tab</code> (Marine),{' '}
          <code>F</code> (tir/CàC), <code>O</code> (Alerte), <code>E</code> (porte), <code>G</code>{' '}
          (Garde), <code>C</code> (+1 PA contre 1 PC), <code>V</code> (portées Xenos),{' '}
          <code>U</code> ou <code>Ctrl+Z</code> (annuler), <code>P</code> (pause),{' '}
          <code>Espace</code> (fin du tour, deux fois s&apos;il reste des PA), <code>Échap</code>{' '}
          (annuler ciblage / fermer).
        </div>
      </div>
    </ModalDialog>
  );
}
