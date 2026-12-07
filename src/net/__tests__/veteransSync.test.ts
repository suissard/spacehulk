import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VETERAN_STORAGE_KEY,
  createEmptyVeteranState,
  mergeVeteranStates,
  parseVeteranState,
  recordCombatData,
} from '../../game/veterans';
import {
  SYNC_KINDS,
  createDefaultPayload,
  parseEnvelope,
  purgeSessionStorage,
  resolveDoc,
  type SyncKind,
} from '../syncMerge';
import type { PlayerProfileContextValue } from '../../hooks/usePlayerProfileContext';

const MIGRATIONS = import.meta.glob('/server/pb_migrations/*.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function installDom(storage: Map<string, string>) {
  class MiniNode {
    nodeType: number;
    nodeName: string;
    tagName?: string;
    childNodes: MiniNode[] = [];
    parentNode: MiniNode | null = null;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    _textContent = '';

    constructor(nodeType: number, nodeName: string) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
    }
    get firstChild() {
      return this.childNodes[0] ?? null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }
    get nextSibling(): MiniNode | null {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get ownerDocument() {
      return doc;
    }
    get textContent(): string {
      if (this.nodeType === 3 || this.nodeType === 8) return this._textContent;
      return this.childNodes.map((c) => c.textContent).join('');
    }
    set textContent(v: string) {
      if (this.nodeType === 3 || this.nodeType === 8) {
        this._textContent = String(v);
        return;
      }
      this.childNodes = [];
      if (v !== '' && v != null) this.appendChild(doc.createTextNode(String(v)));
    }
    appendChild(child: MiniNode) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child: MiniNode, ref: MiniNode | null) {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      child.parentNode = this;
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child: MiniNode) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    setAttribute(k: string, v: string) {
      this.attributes.set(k, String(v));
    }
    getAttribute(k: string) {
      return this.attributes.get(k) ?? null;
    }
    removeAttribute(k: string) {
      this.attributes.delete(k);
    }
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() {
      return true;
    }
    contains(other: unknown): boolean {
      if (other === this) return true;
      return this.childNodes.some((c) => c.contains(other));
    }
    getElementsByTagName() {
      return [];
    }
    querySelectorAll() {
      return [];
    }
    querySelector() {
      return null;
    }
  }

  const localStorageMock = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storage.set(k, v);
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
    clear: () => {
      storage.clear();
    },
  };

  const win: Record<string, unknown> = {
    HTMLIFrameElement: class {},
    HTMLElement: class {},
    Element: class {},
    localStorage: localStorageMock,
    innerWidth: 1280,
    location: { pathname: '/' },
    navigator: { onLine: true },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };

  const doc: Record<string, unknown> & {
    createElement: (tag: string) => MiniNode;
    createTextNode: (t: string) => MiniNode;
    body: MiniNode;
    documentElement: MiniNode;
    head: MiniNode;
  } = {
    nodeType: 9,
    defaultView: win,
    documentElement: null as unknown as MiniNode,
    head: null as unknown as MiniNode,
    body: null as unknown as MiniNode,
    activeElement: null,
    visibilityState: 'visible',
    createElement: (tag: string) => {
      const el = new MiniNode(1, tag.toUpperCase());
      el.tagName = el.nodeName;
      return el;
    },
    createElementNS: (_ns: string, tag: string) => {
      const el = new MiniNode(1, tag.toUpperCase());
      el.tagName = el.nodeName;
      return el;
    },
    createTextNode: (t: string) => {
      const n = new MiniNode(3, '#text');
      n._textContent = String(t);
      return n;
    },
    createComment: (t: string) => {
      const n = new MiniNode(8, '#comment');
      n._textContent = String(t);
      return n;
    },
    createDocumentFragment: () => new MiniNode(11, '#document-fragment'),
    addEventListener: () => {},
    removeEventListener: () => {},
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  win.document = doc;
  doc.documentElement = doc.createElement('html');
  doc.head = doc.createElement('head');
  doc.body = doc.createElement('body');
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);

  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).window = win;
  (globalThis as Record<string, unknown>).localStorage = localStorageMock;
  (globalThis as Record<string, unknown>).Element = win.Element;
  (globalThis as Record<string, unknown>).HTMLElement = win.HTMLElement;
  (globalThis as Record<string, unknown>).HTMLIFrameElement = win.HTMLIFrameElement;

  return { doc };
}

describe('Axe 5b — synchronisation des vétérans, hors ligne et règles PocketBase', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
    delete (globalThis as Record<string, unknown>).Element;
    delete (globalThis as Record<string, unknown>).HTMLElement;
    delete (globalThis as Record<string, unknown>).HTMLIFrameElement;
    delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
  });

  it('sérialise, assainit et fusionne sans perte la progression vétéran', () => {
    expect(SYNC_KINDS).toContain('veterans');
    const local = recordCombatData(createEmptyVeteranState(), 55).next;
    const env = parseEnvelope('veterans', {
      v: 1,
      updatedAt: 1000,
      payload: local,
    });
    expect(env?.payload).toEqual(local);
    expect(parseVeteranState('{invalid')).toEqual(createEmptyVeteranState());

    const remote = recordCombatData(createEmptyVeteranState(), 130).next;
    expect(mergeVeteranStates(local, remote)).toEqual({
      version: 1,
      totalData: 130,
      baseLevel: 2,
      missionsRecorded: 1,
    });

    // Changement de compte -> aucune fuite locale vers le compte B
    const cross = resolveDoc('veterans', local, { updatedAt: 9999, dirty: true }, null, false);
    expect(cross.value).toEqual(createDefaultPayload('veterans'));
    expect(cross.push).toBe(false);

    // Déconnexion purge terranullius_veterans_v1
    const store = new Map([[VETERAN_STORAGE_KEY, JSON.stringify(local)]]);
    purgeSessionStorage({ removeItem: (k) => store.delete(k) });
    expect(store.has(VETERAN_STORAGE_KEY)).toBe(false);
  });

  it('conserve la progression locale hors ligne puis resynchronise au retour du serveur', async () => {
    const remoteRecords = new Map<string, { recordId: string; data: unknown }>();
    let serverOnline = false;
    const authUser = { id: 'user-vet-1', email: 'vet@terranullius.local' };
    const storage = new Map<string, string>();
    const { doc } = installDom(storage);

    vi.doMock('../../net/pocketbase', () => ({
      pb: {
        authStore: {
          isValid: true,
          record: authUser,
          clear() {},
          onChange: () => () => {},
        },
        health: {
          check: async () => {
            if (!serverOnline) throw new TypeError('Failed to fetch');
            return { code: 200 };
          },
        },
        collection: () => ({
          authRefresh: async () => ({}),
        }),
      },
    }));

    vi.doMock('../../net/cloudSync', async (importOriginal) => {
      const actual = await importOriginal<typeof import('../../net/cloudSync')>();
      const { parseEnvelope: parseEnv } = await import('../syncMerge');
      return {
        ...actual,
        fetchRemoteDoc: vi.fn(async (_client: unknown, kind: SyncKind, userId: string) => {
          if (!serverOnline) throw new TypeError('Failed to fetch');
          const found = remoteRecords.get(`${userId}:${kind}`);
          if (!found) return null;
          return { recordId: found.recordId, envelope: parseEnv(kind, found.data) };
        }),
        pushRemoteDoc: vi.fn(
          async (_c: unknown, kind: SyncKind, userId: string, envelope: unknown, recordId?: string) => {
            if (!serverOnline) throw new TypeError('Failed to fetch');
            const id = recordId ?? `rec-${kind}-1`;
            remoteRecords.set(`${userId}:${kind}`, { recordId: id, data: structuredClone(envelope) });
            return id;
          },
        ),
      };
    });

    const { UiOverlayProvider } = await import('../../hooks/useUiOverlayContext');
    const { PlayerProfileProvider, usePlayerProfile } = await import(
      '../../hooks/usePlayerProfileContext'
    );

    const holder: { api: PlayerProfileContextValue | null } = { api: null };
    function Probe() {
      holder.api = usePlayerProfile();
      return null;
    }

    const container = doc.createElement('div');
    doc.body.appendChild(container);
    const root = createRoot(container as unknown as HTMLElement);

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(
            UiOverlayProvider,
            null,
            createElement(PlayerProfileProvider, null, createElement(Probe)),
          ),
        ),
      );
    });

    // Attend la fin de la synchro initiale puis vérifie le passage hors ligne sans perte locale
    await act(async () => {
      holder.api!.recordMissionCombatData(65, []);
    });
    expect(holder.api!.veteranState.totalData).toBe(65);
    expect(holder.api!.veteranState.baseLevel).toBe(1);
    expect(JSON.parse(storage.get(VETERAN_STORAGE_KEY)!).totalData).toBe(65);

    await vi.waitFor(() => {
      expect(holder.api!.cloud.status).toBe('offline');
    });
    // Toujours présent en local malgré l'échec réseau
    expect(holder.api!.veteranState.totalData).toBe(65);
    expect(remoteRecords.has(`${authUser.id}:veterans`)).toBe(false);

    // Le serveur revient en ligne : la resynchronisation pousse la progression locale sans perte
    serverOnline = true;
    await act(async () => {
      await holder.api!.cloud.syncNow();
    });
    await vi.waitFor(() => {
      expect(holder.api!.cloud.status).toBe('synced');
    });
    expect(remoteRecords.has(`${authUser.id}:veterans`)).toBe(true);
    const syncedPayload = (remoteRecords.get(`${authUser.id}:veterans`)!.data as { payload: { totalData: number; baseLevel: number } }).payload;
    expect(syncedPayload.totalData).toBe(65);
    expect(syncedPayload.baseLevel).toBe(1);

    await act(async () => {
      root.unmount();
    });
  });

  it('impose des règles d’accès strictes par propriétaire sur la migration PocketBase veterans', () => {
    const entry = Object.entries(MIGRATIONS).find(([file]) => file.includes('veterans_collection'));
    expect(entry).toBeDefined();
    const src = entry![1];
    expect(src).toContain("name: 'veterans'");
    expect(src).toContain('user = @request.auth.id');
    expect(src).toContain('@request.body.user = @request.auth.id');
    expect(src).toContain('listRule: OWNER_RULE');
    expect(src).toContain('viewRule: OWNER_RULE');
    expect(src).toContain('deleteRule: OWNER_RULE');
    expect(src).toContain('updateRule:');
    expect(src).toContain('createRule:');
  });
});
