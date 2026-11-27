import { useGame } from '../hooks/useGame';

export function RulesDialog() {
  const { showRules, closeRules } = useGame();
  if (!showRules) return null;

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 z-50">
      <div className="w-full max-w-lg max-h-[88dvh] flex flex-col bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
        <div className="p-3 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
          <h2 className="font-orbitron text-sm font-bold text-amber-400">
            CODEX — RÈGLES STRICTES
          </h2>
          <button
            type="button"
            onClick={closeRules}
            className="w-8 h-8 rounded-lg bg-slate-700 text-white font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="p-3 overflow-y-auto space-y-2.5 text-xs text-slate-300 leading-relaxed">
          <p>
            <strong className="text-white">PA &amp; Commandement :</strong> Chaque Terminator
            dispose de <strong>4 PA</strong> par tour. Vous tirez <strong>1D6 PC</strong> (Points de
            Commandement) au début du tour pour octroyer des PA bonus.
          </p>
          <p>
            <strong className="text-white">Déplacements &amp; Portes :</strong> Avancer (ou diag.
            avant) = <strong>1 PA</strong>, Pivot 90° = <strong>1 PA</strong>, Reculer ={' '}
            <strong>2 PA</strong>. Les portes blindées sont situées <em>entre deux cases</em> et
            coûtent <strong>1 PA</strong> à ouvrir/fermer.
          </p>
          <p>
            <strong className="text-white">Fulgurant &amp; Tir Soutenu :</strong>{' '}
            <strong>1 PA</strong>, 2D6 dans l&apos;arc frontal 90° (touche sur <strong>6</strong>).
            Tirer de nouveau sur la même cible active le <strong>Tir Soutenu</strong> (touche sur{' '}
            <strong>5+</strong>).
          </p>
          <p>
            <strong className="text-white">État d&apos;Alerte (Overwatch) :</strong> Coûte{' '}
            <strong>2 PA</strong>. Le Marine tire automatiquement à chaque action ennemie dans sa
            ligne de vue, mais son Fulgurant <strong>s&apos;enraye sur tout double</strong> (1 PA
            pour désenrayer).
          </p>
          <p>
            <strong className="text-white">Lance-Flammes Lourd (Frère Zael) :</strong>{' '}
            <strong>2 PA</strong> (6 charges), portée 12 cases. Embrase une zone 3×3 (tue sur 2+)
            qui bloque les déplacements et la ligne de vue jusqu&apos;à la fin du tour suivant.
          </p>
          <p>
            <strong className="text-white">Corps-à-Corps &amp; Garde :</strong> Un Genestealer lance{' '}
            <strong>3D6</strong> contre <strong>1D6</strong> pour un Marine (+1 pour le Sergent
            Lorenzo). De flanc ou de dos, le Marine meurt instantanément sauf s&apos;il est en{' '}
            <strong>Garde (2 PA)</strong>.
          </p>
          <p>
            <strong className="text-white">Échos Radar (Blips) :</strong> Chaque Blip cache{' '}
            <strong>1 à 3 Genestealers</strong>. S&apos;il est <strong>révélé volontairement</strong>{' '}
            avant de dépenser le moindre PA, les Genestealers reçoivent <strong>6 PA</strong>.
            S&apos;il est révélé <strong>après avoir bougé ou ouvert une porte</strong>, les
            Genestealers apparaissent avec <strong>0 PA</strong> pour le reste du tour.
          </p>
        </div>
      </div>
    </div>
  );
}
