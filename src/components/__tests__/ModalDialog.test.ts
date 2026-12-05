import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ModalDialog } from '../ModalDialog';
import {
  activateModalSession,
  getFocusableElements,
  handleModalKeyDown,
  type DocumentLike,
  type FocusableElementLike,
  type ModalContainerLike,
} from '../ux/modalA11y';

function makeBtn(label: string, extra: Partial<FocusableElementLike> = {}): FocusableElementLike & { label: string } {
  return {
    label,
    isConnected: true,
    focus: vi.fn(),
    getAttribute: () => null,
    hasAttribute: () => false,
    ...extra,
  };
}

describe('ModalDialog (primitive modale unique)', () => {
  it('ne rend rien quand open=false et expose role=dialog, aria-modal, titre et feuille mobile quand open=true', () => {
    const closed = renderToStaticMarkup(
      createElement(
        ModalDialog,
        {
          open: false,
          onClose: () => undefined,
          titleId: 'test-title',
          title: 'Détail arme',
        },
        createElement('p', null, 'Contenu'),
      ),
    );
    expect(closed).toBe('');

    const opened = renderToStaticMarkup(
      createElement(
        ModalDialog,
        {
          open: true,
          onClose: () => undefined,
          titleId: 'weapon-detail-title',
          descriptionId: 'weapon-detail-desc',
          title: 'Chalumeau Purgeur',
          subtitle: 'Opérateur Thermique',
          maxWidthClass: 'max-w-xl',
          footer: createElement('button', { type: 'button' }, 'Confirmer'),
        },
        createElement('div', null, 'Statistiques complètes'),
      ),
    );

    expect(opened).toContain('role="dialog"');
    expect(opened).toContain('aria-modal="true"');
    expect(opened).toContain('aria-labelledby="weapon-detail-title"');
    expect(opened).toContain('aria-describedby="weapon-detail-desc"');
    expect(opened).toContain('id="weapon-detail-title"');
    expect(opened).toContain('id="weapon-detail-desc"');
    expect(opened).toContain('sh-modal-scrim--sheet');
    expect(opened).toContain('sh-modal-surface--sheet');
    expect(opened).toContain('sh-modal-body');
    expect(opened).toContain('max-w-xl');
    expect(opened).toContain('sh-btn--icon');
    expect(opened).toContain('aria-label="Fermer la fenêtre"');
  });

  it('place le focus initial dans la modale, verrouille le scroll et rend le focus au déclencheur à la fermeture', () => {
    const trigger = makeBtn('Carte Chalumeau');
    const closeBtn = makeBtn('Fermer');
    const buyBtn = makeBtn('Acheter');
    const doc: DocumentLike = {
      activeElement: trigger,
      body: { style: { overflow: 'auto' } },
      contains: () => true,
    };
    const container: ModalContainerLike = {
      querySelectorAll: () => [closeBtn, buyBtn],
      focus: vi.fn(),
      contains: (node) => node === closeBtn || node === buyBtn,
    };

    const cleanup = activateModalSession(container, doc);

    expect(doc.body?.style?.overflow).toBe('hidden');
    expect(closeBtn.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(trigger.focus).not.toHaveBeenCalled();

    cleanup();

    expect(doc.body?.style?.overflow).toBe('auto');
    expect(trigger.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('ferme la modale sur Échap et piège Tab / Shift+Tab à l’intérieur', () => {
    const first = makeBtn('Fermer');
    const last = makeBtn('Acheter');
    const hidden = makeBtn('Caché', {
      getAttribute: (name) => (name === 'aria-hidden' ? 'true' : null),
    });
    const container: ModalContainerLike = {
      querySelectorAll: () => [hidden, first, last],
      focus: vi.fn(),
      contains: (node) => node === first || node === last,
    };

    expect(getFocusableElements(container)).toEqual([first, last]);

    const onClose = vi.fn();
    const escEvent = {
      key: 'Escape',
      shiftKey: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    expect(handleModalKeyDown(escEvent, container, onClose, first)).toBe(true);
    expect(escEvent.preventDefault).toHaveBeenCalled();
    expect(escEvent.stopPropagation).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    const tabOnLast = {
      key: 'Tab',
      shiftKey: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    expect(handleModalKeyDown(tabOnLast, container, onClose, last)).toBe(true);
    expect(tabOnLast.preventDefault).toHaveBeenCalled();
    expect(first.focus).toHaveBeenCalled();

    const shiftTabOnFirst = {
      key: 'Tab',
      shiftKey: true,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    expect(handleModalKeyDown(shiftTabOnFirst, container, onClose, first)).toBe(true);
    expect(shiftTabOnFirst.preventDefault).toHaveBeenCalled();
    expect(last.focus).toHaveBeenCalled();
  });

  it('n’essaie pas de rendre le focus à un déclencheur retiré du DOM', () => {
    const detachedTrigger = makeBtn('Ancien déclencheur', { isConnected: false });
    const closeBtn = makeBtn('Fermer');
    const doc: DocumentLike = {
      activeElement: detachedTrigger,
      body: { style: { overflow: '' } },
      contains: () => false,
    };
    const container: ModalContainerLike = {
      querySelectorAll: () => [closeBtn],
      focus: vi.fn(),
    };

    const cleanup = activateModalSession(container, doc);
    cleanup();

    expect(detachedTrigger.focus).not.toHaveBeenCalled();
  });
});
