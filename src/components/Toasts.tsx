import { useGame } from '../hooks/useGame';

export function Toasts() {
  const { toast } = useGame();
  if (!toast) return null;

  return (
    <div
      id="toastBox"
      className="absolute bottom-2 left-1/2 -translate-x-1/2 max-w-[92%] px-3 py-1.5 rounded-lg bg-slate-900/95 border border-amber-500/80 text-amber-200 text-xs font-semibold text-center shadow-xl pointer-events-none z-30"
    >
      {toast}
    </div>
  );
}
