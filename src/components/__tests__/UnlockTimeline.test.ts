import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildUnlockTimeline } from '../../economy/unlockTimeline';
import { UnlockDetailModal } from '../UnlockDetailModal';
import { UnlockTimeline } from '../UnlockTimeline';

describe('UnlockTimeline & UnlockDetailModal', () => {
  it('rend tous les éléments de la chronologie, le repère joueur et des cibles ≥ 44 px', () => {
    const items = buildUnlockTimeline({ completedContracts: 2 });
    const html = renderToStaticMarkup(
      createElement(UnlockTimeline, {
        items,
        completedContracts: 2,
      }),
    );

    expect(html).toContain('role="list"');
    expect(html).toContain('aria-label="Chronologie de déblocage du matériel"');
    expect(html).toContain('data-timeline-marker="player"');
    expect(html).toContain('Vous êtes ici');
    expect(html).toContain('2 contrats');
    expect(html).toContain('sh-timeline-rail');
    expect(html).toContain('sh-timeline-item');

    const buttonMatches = html.match(/<button\b/g) ?? [];
    expect(buttonMatches).toHaveLength(items.length);

    // Chaque bouton porte min-h-[44px] et une largeur fixe de carte (w-[124px])
    const minHeightMatches = html.match(/min-h-\[44px\]/g) ?? [];
    expect(minHeightMatches.length).toBeGreaterThanOrEqual(items.length);
  });

  it('met en évidence le prochain palier et différencie les catégories', () => {
    const items = buildUnlockTimeline({ completedContracts: 1 });
    const html = renderToStaticMarkup(
      createElement(UnlockTimeline, {
        items,
        completedContracts: 1,
      }),
    );

    expect(html).toContain('Prochain palier');
    expect(html).toContain('border-t-amber-400');
    expect(html).toContain('border-t-cyan-400');
    expect(html).toContain('border-t-teal-400');
    expect(html).toContain('border-t-indigo-400');
    expect(html).toContain('border-t-orange-400');
    expect(html).toContain('border-t-pink-400');
  });

  it('ouvre la fiche de détail avec les stats encyclopédie pour une arme ou armure', () => {
    const items = buildUnlockTimeline({ completedContracts: 2 });
    const autocannon = items.find((i) => i.id === 'ranged:ROTARY_AUTOCANNON')!;
    expect(autocannon).toBeDefined();

    const modalHtml = renderToStaticMarkup(
      createElement(UnlockDetailModal, {
        item: autocannon,
        completedContracts: 2,
        onClose: () => undefined,
      }),
    );

    expect(modalHtml).toContain('role="dialog"');
    expect(modalHtml).toContain('aria-modal="true"');
    expect(modalHtml).toContain('Autocanon Rotatif');
    expect(modalHtml).toContain('Prochain déblocage');
    expect(modalHtml).toContain('3 contrats');
    // Données issues de l'encyclopédie
    expect(modalHtml).toContain('Munitions');
    expect(modalHtml).toContain('Alerte');
  });
});
