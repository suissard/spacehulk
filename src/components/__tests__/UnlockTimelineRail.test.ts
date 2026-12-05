import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { buildUnlockTimeline, type UnlockTimelineItem } from '../../economy/unlockTimeline';
import { UnlockMilestoneModal } from '../UnlockMilestoneModal';
import {
  UnlockTimelineRail,
  UnlockTimelineRailTrack,
} from '../UnlockTimelineRail';
import {
  RAIL_HEIGHT_PX,
  RAIL_HIT_SIZE_PX,
  buildRailLayout,
  groupTimelineMilestones,
  type TimelineMilestone,
} from '../unlockTimelineRailLayout';

function makeSyntheticItems(thresholds: number[]): UnlockTimelineItem[] {
  return thresholds.map((req, idx) => ({
    id: `role:SYNTH_${idx}`,
    sourceId: `SYNTH_${idx}`,
    name: `Équipement ${req}`,
    shortName: `Éq ${req}`,
    category: 'role',
    categoryLabel: 'Rôle',
    icon: { kind: 'loadout', loadoutId: 'FOREMAN_CUTTER' },
    requiredContracts: req,
    status: 'locked',
    remainingContracts: req,
  }));
}

function collectButtonElements(node: ReactNode, acc: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) collectButtonElements(child, acc);
    return acc;
  }
  if (!isValidElement(node)) return acc;
  if (node.type === 'button') {
    acc.push(node);
  }
  const props = node.props as { children?: ReactNode };
  if (props?.children) {
    collectButtonElements(props.children, acc);
  }
  return acc;
}

describe('UnlockTimelineRail & buildRailLayout', () => {
  it('regroupe les 65 objets en paliers distincts (1 point par seuil, même si 15 objets partagent un seuil)', () => {
    const items = buildUnlockTimeline({ completedContracts: 0 });
    const milestones = groupTimelineMilestones(items);
    const distinctThresholds = new Set(items.map((i) => i.requiredContracts));

    expect(milestones).toHaveLength(distinctThresholds.size);
    expect(milestones).toHaveLength(13);

    const html = renderToStaticMarkup(
      createElement(UnlockTimelineRail, {
        milestones,
        completedContracts: 0,
      }),
    );
    const buttons = html.match(/<button\b/g) ?? [];
    expect(buttons).toHaveLength(13);

    // Cas d'un palier à 15 objets : reste 1 seul point sur le rail
    const fifteenAtSameThreshold: UnlockTimelineItem[] = Array.from({ length: 15 }, (_, idx) => ({
      id: `role:PACK_${idx}`,
      sourceId: `PACK_${idx}`,
      name: `Objet ${idx + 1}`,
      shortName: `Obj ${idx + 1}`,
      category: 'role',
      categoryLabel: 'Rôle',
      icon: { kind: 'loadout', loadoutId: 'TORCH_PURGER' },
      requiredContracts: 3,
      status: 'locked',
      remainingContracts: 3,
    }));
    const groupedPack = groupTimelineMilestones(fifteenAtSameThreshold);
    expect(groupedPack).toHaveLength(1);
    expect(groupedPack[0].items).toHaveLength(15);
  });

  it('calcule exactement le ratio de remplissage à 0, moitié et total', () => {
    const milestones = groupTimelineMilestones(makeSyntheticItems([0, 2, 4]));

    expect(buildRailLayout(milestones, 0).fillRatio).toBe(0);
    expect(buildRailLayout(milestones, 2).fillRatio).toBe(0.5);
    expect(buildRailLayout(milestones, 4).fillRatio).toBe(1);
    expect(buildRailLayout(milestones, 99).fillRatio).toBe(1);

    // Interpolation entre deux paliers (3 est à mi-chemin entre 2 et 4)
    expect(buildRailLayout(milestones, 3).fillRatio).toBeCloseTo(0.75, 5);
  });

  it('attribue correctement les états acquired / current / future à 0, 1, 5 et 99 contrats', () => {
    const checkStates = (completed: number) => {
      const items = buildUnlockTimeline({ completedContracts: completed });
      const milestones = groupTimelineMilestones(items);
      return buildRailLayout(milestones, completed);
    };

    const l0 = checkStates(0);
    expect(l0.nodes.find((n) => n.milestone.requiredContracts === 0)?.state).toBe('acquired');
    expect(l0.nodes.find((n) => n.milestone.requiredContracts === 1)?.state).toBe('current');
    expect(l0.nodes.find((n) => n.milestone.requiredContracts === 2)?.state).toBe('future');

    const l1 = checkStates(1);
    expect(l1.nodes.filter((n) => n.state === 'acquired').map((n) => n.milestone.requiredContracts)).toEqual([0, 1]);
    expect(l1.nodes.find((n) => n.milestone.requiredContracts === 2)?.state).toBe('current');

    const l5 = checkStates(5);
    expect(l5.nodes.filter((n) => n.state === 'acquired').map((n) => n.milestone.requiredContracts)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(l5.nodes.find((n) => n.milestone.requiredContracts === 6)?.state).toBe('current');
    expect(l5.nodes.find((n) => n.milestone.requiredContracts === 14)?.state).toBe('future');

    const l99 = checkStates(99);
    expect(l99.nodes.every((n) => n.state === 'acquired')).toBe(true);
    expect(l99.fillRatio).toBe(1);
  });

  it('garantit aucun chevauchement à 15 paliers (pas >= 44 px, positions strictement croissantes)', () => {
    const thresholds = Array.from({ length: 15 }, (_, i) => i);
    const milestones = groupTimelineMilestones(makeSyntheticItems(thresholds));
    const layout = buildRailLayout(milestones, 4);

    expect(layout.nodes).toHaveLength(15);
    expect(layout.minStepPx).toBeGreaterThan(RAIL_HIT_SIZE_PX);
    expect(layout.minWidthPx).toBe(15 * layout.minStepPx);

    const stepPx = layout.minWidthPx / (layout.nodes.length - 1);
    expect(stepPx).toBeGreaterThanOrEqual(RAIL_HIT_SIZE_PX);

    for (let i = 1; i < layout.nodes.length; i += 1) {
      expect(layout.nodes[i].positionPct).toBeGreaterThan(layout.nodes[i - 1].positionPct);
    }
  });

  it('remonte le palier exact lors du clic et respecte la hauteur ≤ 64 px et cibles ≥ 44 px', () => {
    const items = buildUnlockTimeline({ completedContracts: 2 });
    const milestones = groupTimelineMilestones(items);
    const layout = buildRailLayout(milestones, 2);

    const onSelect = vi.fn<(milestone: TimelineMilestone) => void>();
    const tree = UnlockTimelineRailTrack({
      layout,
      onSelectNode: (node) => onSelect(node.milestone),
    });

    const buttons = collectButtonElements(tree);
    expect(buttons).toHaveLength(milestones.length);

    // Clic sur le palier 3 contrats
    const targetIdx = milestones.findIndex((m) => m.requiredContracts === 3);
    expect(targetIdx).toBeGreaterThan(0);
    const targetProps = buttons[targetIdx].props as { onClick: () => void; 'aria-label': string };
    expect(targetProps['aria-label']).toContain('palier 3 contrats :');
    targetProps.onClick();

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(milestones[targetIdx]);

    const html = renderToStaticMarkup(
      createElement(UnlockTimelineRail, {
        milestones,
        completedContracts: 2,
      }),
    );
    expect(RAIL_HEIGHT_PX).toBeLessThanOrEqual(64);
    expect(html).toContain('role="list"');
    expect(html).toContain(`height:${RAIL_HEIGHT_PX}px`);
    expect(html).toContain('min-w-[44px]');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('data-rail-fill="true"');
  });

  it('rend UnlockMilestoneModal avec ModalDialog et liste tous les objets du palier', () => {
    const items = buildUnlockTimeline({ completedContracts: 2 });
    const milestones = groupTimelineMilestones(items);
    const palier3 = milestones.find((m) => m.requiredContracts === 3)!;

    const modalHtml = renderToStaticMarkup(
      createElement(UnlockMilestoneModal, {
        milestone: palier3,
        state: 'current',
        completedContracts: 2,
        onClose: () => undefined,
      }),
    );

    expect(modalHtml).toContain('role="dialog"');
    expect(modalHtml).toContain('Palier · 3 contrats');
    expect(modalHtml).toContain('Prochain palier');
    expect(modalHtml).toContain('encore');
    for (const item of palier3.items) {
      expect(modalHtml).toContain(item.name);
    }
  });
});
