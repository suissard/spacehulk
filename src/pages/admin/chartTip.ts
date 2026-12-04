import { useRef, useState, type MouseEvent, type ReactNode } from 'react';

export interface ChartTip {
  x: number;
  y: number;
  content: ReactNode;
}

/** État d'infobulle d'un graphique : position relative au conteneur `ref`. */
export function useChartTip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<ChartTip | null>(null);
  const show = (e: MouseEvent, content: ReactNode) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, content });
  };
  const hide = () => setTip(null);
  return { ref, tip, show, hide };
}
