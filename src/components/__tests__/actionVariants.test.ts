import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ACTION_VARIANT_MAP,
  SEMANTIC_COLOR_TOKENS,
  computeContrastRatio,
  getActionVariant,
  getFireActionKey,
  type ActionVariant,
  type GameSemanticAction,
} from '../../utils/actionVariants';
import { ActionButton } from '../ActionButton';

const VALID_VARIANTS: readonly ActionVariant[] = [
  'combat',
  'deplacement',
  'defense',
  'special',
  'valider',
  'neutre',
];

describe('semantic action variant mapping and WCAG contrast', () => {
  it('maps every GameSemanticAction exhaustively to its expected color variant', () => {
    const entries = Object.entries(ACTION_VARIANT_MAP) as [GameSemanticAction, ActionVariant][];
    expect(entries.length).toBeGreaterThanOrEqual(45);

    for (const [action, variant] of entries) {
      expect(VALID_VARIANTS).toContain(variant);
      expect(getActionVariant(action)).toBe(variant);
    }

    // Combat -> rouge
    expect(getActionVariant('fire-shoot')).toBe('combat');
    expect(getActionVariant('fire-melee')).toBe('combat');
    expect(getActionVariant('fire-attack-door')).toBe('combat');
    expect(getActionVariant('shoot-and-move')).toBe('combat');
    expect(getActionVariant('attack-door')).toBe('combat');
    expect(getActionVariant('reaction-fire')).toBe('combat');

    // Déplacement / orientation -> bleu
    expect(getActionVariant('turn-left')).toBe('deplacement');
    expect(getActionVariant('turn-right')).toBe('deplacement');
    expect(getActionVariant('ladder')).toBe('deplacement');
    expect(getActionVariant('door')).toBe('deplacement');
    expect(getActionVariant('give')).toBe('deplacement');

    // Défense -> ambre
    expect(getActionVariant('overwatch')).toBe('defense');
    expect(getActionVariant('guard')).toBe('defense');
    expect(getActionVariant('end-turn')).toBe('defense');
    expect(getActionVariant('spend-cp')).toBe('defense');
    expect(getActionVariant('reroll-cp')).toBe('defense');
    expect(getActionVariant('fire-unjam')).toBe('defense');
    expect(getActionVariant('reload')).toBe('defense');

    // Spécial -> cyan / ambre
    expect(getActionVariant('fire-torch')).toBe('special');
    expect(getActionVariant('shoot-torch')).toBe('special');
    expect(getActionVariant('cem-analyze')).toBe('special');
    expect(getActionVariant('cem-barrier')).toBe('special');
    expect(getActionVariant('cem-surge')).toBe('special');
    expect(getActionVariant('cem-surge-section')).toBe('special');
    expect(getActionVariant('skip-ai')).toBe('special');

    // Valider -> vert
    expect(getActionVariant('play-primary')).toBe('valider');
    expect(getActionVariant('deploy-mission')).toBe('valider');
    expect(getActionVariant('shop-buy')).toBe('valider');
    expect(getActionVariant('apply-squad')).toBe('valider');
    expect(getActionVariant('pwa-install')).toBe('valider');

    // Neutre -> gris
    expect(getActionVariant('cancel')).toBe('neutre');
    expect(getActionVariant('undo')).toBe('neutre');
    expect(getActionVariant('reaction-pass')).toBe('neutre');
    expect(getActionVariant('nav-home')).toBe('neutre');
    expect(getActionVariant('nav-shop')).toBe('neutre');

    // Fire mode mapping
    expect(getFireActionKey('SHOOT')).toBe('fire-shoot');
    expect(getFireActionKey('MELEE')).toBe('fire-melee');
    expect(getFireActionKey('ATTACK_DOOR')).toBe('fire-attack-door');
    expect(getFireActionKey('TORCH')).toBe('fire-torch');
    expect(getFireActionKey('TORCH', true)).toBe('cancel');
    expect(getFireActionKey('UNJAM')).toBe('fire-unjam');
  });

  it('guarantees >= 4.5:1 WCAG contrast on rest, hover, and disabled states for all 6 tokens', () => {
    expect(SEMANTIC_COLOR_TOKENS).toHaveLength(6);
    for (const token of SEMANTIC_COLOR_TOKENS) {
      expect(computeContrastRatio(token.rest.bg, token.rest.text)).toBeGreaterThanOrEqual(4.5);
      expect(computeContrastRatio(token.hover.bg, token.hover.text)).toBeGreaterThanOrEqual(4.5);
      expect(computeContrastRatio(token.disabled.bg, token.disabled.text)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it('renders ActionButton with semantic variant classes, tabular sublabel, and aria-disabled', () => {
    for (const variant of VALID_VARIANTS) {
      const html = renderToStaticMarkup(
        createElement(ActionButton, {
          variant,
          size: 'tac',
          label: 'Action',
          sublabel: '1 PA',
        }),
      );
      expect(html).toContain(`data-variant="${variant}"`);
      expect(html).toContain(`sh-btn--${variant}`);
      expect(html).toContain('sh-btn--tac');
      expect(html).toContain('sh-tabular');
    }

    const ariaDisabledHtml = renderToStaticMarkup(
      createElement(ActionButton, {
        variant: 'valider',
        ariaDisabled: true,
        active: true,
        warn: true,
        children: 'Verrouillé',
      }),
    );
    expect(ariaDisabledHtml).toContain('aria-disabled="true"');
    expect(ariaDisabledHtml).not.toContain(' disabled=""');
    expect(ariaDisabledHtml).toContain('sh-btn--active');
    expect(ariaDisabledHtml).toContain('sh-btn--warn');
  });
});
