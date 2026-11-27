import { getSelectedMarine } from '../game/board';
import { useGame } from '../hooks/useGame';

export function SquadBar() {
  const { state, dispatch } = useGame();
  const sel = getSelectedMarine(state);

  let status = 'PRÊT';
  if (sel) {
    if (sel.jammed) status = 'ENRAYÉ !';
    else if (sel.overwatch) status = 'ALERTE';
    else if (sel.guard) status = 'GARDE';
    else if (sel.hasCat) status = 'PORTE C.A.T.';
  }

  return (
    <div className="px-2 py-1.5 border-b border-slate-800 bg-slate-900">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-5 h-5 rounded bg-red-800 border border-amber-400 font-orbitron text-[10px] font-bold flex items-center justify-center shrink-0">
            {sel?.code ?? 'L'}
          </span>
          <div className="truncate">
            <span className="font-orbitron text-xs font-bold text-white">
              {sel?.name ?? 'Sgt. Lorenzo'}
            </span>
            <span className="text-[11px] text-amber-300 ml-1">
              {sel?.weapon ?? 'Fulgurant'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
            {status}
          </span>
          <span className="font-orbitron text-xs font-bold px-2 py-0.5 rounded bg-emerald-900/80 border border-emerald-500/60 text-emerald-300">
            {sel ? `${sel.ap} PA` : '4 PA'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1">
        {state.marines.map((u) => {
          const active = sel?.id === u.id;
          const cls = !u.alive
            ? 'bg-slate-950 border-slate-800 text-slate-600 line-through opacity-50'
            : active
              ? 'bg-red-900/90 border-amber-400 text-white'
              : 'bg-slate-800 border-slate-700 text-slate-300';

          return (
            <button
              key={u.id}
              type="button"
              disabled={!u.alive}
              onClick={() => dispatch({ type: 'SELECT_MARINE', marineId: u.id })}
              className={`rounded px-1 py-0.5 border text-[10px] font-orbitron font-bold flex items-center justify-between cursor-pointer ${cls}`}
            >
              <span>{u.code}</span>
              <span className={u.ap > 0 && u.alive ? 'text-emerald-400' : 'text-slate-500'}>
                {u.alive ? u.ap : '☠'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
