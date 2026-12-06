import { useGameState } from '../hooks/useGame';
import { logToneClass } from '../utils/logTones';

export function LogPage() {
  const { state } = useGameState();

  return (
    <div className="p-3.5 overflow-y-auto space-y-2 text-sm flex-1 min-h-0">
      {state.logs.length === 0 ? (
        <p className="text-[var(--text-muted)]">Aucun événement enregistré pour l&apos;instant.</p>
      ) : (
        state.logs.map((l) => (
          <div key={l.id} className={`${logToneClass(l.tone)} leading-snug`}>
            {l.msg}
          </div>
        ))
      )}
    </div>
  );
}
