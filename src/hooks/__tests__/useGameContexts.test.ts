import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PwaProvider } from '../../pwa/usePwa';
import {
  GameProvider,
  useEconomy,
  useGame,
  useGameDispatch,
  useGameState,
  usePreferences,
  useUiOverlay,
} from '../useGame';

const RAW_SRC_FILES = import.meta.glob<string>('../../**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function normalizePath(path: string): string {
  const parts = path.split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

describe('M6 architecture: modular contexts, zero TS module cycles, pure src/game', () => {
  it('exposes all granular context hooks and compatible useGame() facade inside GameProvider', () => {
    let snapshot: {
      activeScreen: string;
      economyMode: string;
      audioEnabled: boolean;
      phase: string;
      hasDispatch: boolean;
      facadeMatches: boolean;
    } | null = null;

    function Probe() {
      const ui = useUiOverlay();
      const prefs = usePreferences();
      const eco = useEconomy();
      const gameState = useGameState();
      const gameDispatch = useGameDispatch();
      const facade = useGame();

      snapshot = {
        activeScreen: ui.activeScreen,
        economyMode: eco.economyMode,
        audioEnabled: prefs.audioEnabled,
        phase: gameState.state.phase,
        hasDispatch: typeof gameDispatch.dispatch === 'function',
        facadeMatches:
          facade.state === gameState.state &&
          facade.economy === eco.economy &&
          facade.progression === prefs.progression &&
          facade.activeScreen === ui.activeScreen &&
          facade.dispatch === gameDispatch.dispatch,
      };
      return createElement('div', null, snapshot.activeScreen);
    }

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/'] },
        createElement(
          PwaProvider,
          null,
          createElement(GameProvider, null, createElement(Probe)),
        ),
      ),
    );

    expect(html).toContain('home');
    expect(snapshot).toEqual({
      activeScreen: 'home',
      economyMode: 'local',
      audioEnabled: true,
      phase: 'MENU',
      hasDispatch: true,
      facadeMatches: true,
    });
  });

  it('has zero inter-module TypeScript dependency cycles across src/', () => {
    const prodEntries = Object.entries(RAW_SRC_FILES)
      .filter(([key]) => !key.includes('__tests__'))
      .map(([key, content]) => [key.replace(/^\.\.\/\.\.\//, ''), content] as const);

    const knownDirs = new Set<string>();
    for (const [rel] of prodEntries) {
      if (rel.includes('/')) knownDirs.add(rel.split('/')[0]);
    }

    const adj = new Map<string, Set<string>>();
    const importRe = /(?:import|export)\s+(?:type\s+)?[\s\S]*?from\s+['"]([^'"]+)['"]/g;

    for (const [rel, content] of prodEntries) {
      const srcMod = rel.includes('/') ? rel.split('/')[0] : '(root)';
      const baseDir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
      for (const match of content.matchAll(importRe)) {
        const target = match[1];
        if (!target.startsWith('.') || target.includes('?') || target.endsWith('.css')) continue;
        const resolved = normalizePath(baseDir ? `${baseDir}/${target}` : target);
        const dstMod = resolved.includes('/')
          ? resolved.split('/')[0]
          : knownDirs.has(resolved)
            ? resolved
            : '(root)';
        if (dstMod !== srcMod) {
          let set = adj.get(srcMod);
          if (!set) {
            set = new Set();
            adj.set(srcMod, set);
          }
          set.add(dstMod);
        }
      }
    }

    const cycles = new Set<string>();
    for (const start of [...adj.keys()].sort()) {
      const stack: Array<{ node: string; path: string[] }> = [{ node: start, path: [start] }];
      while (stack.length > 0) {
        const { node, path } = stack.pop()!;
        for (const nxt of adj.get(node) ?? []) {
          if (nxt === start) {
            const minIdx = path.reduce((best, val, idx) => (val < path[best] ? idx : best), 0);
            cycles.add([...path.slice(minIdx), ...path.slice(0, minIdx)].join(' -> '));
          } else if (!path.includes(nxt)) {
            stack.push({ node: nxt, path: [...path, nxt] });
          }
        }
      }
    }

    expect([...cycles]).toEqual([]);
  });

  it('keeps src/game/ free of direct window.localStorage calls', () => {
    const offenders: string[] = [];
    for (const [key, content] of Object.entries(RAW_SRC_FILES)) {
      const rel = key.replace(/^\.\.\/\.\.\//, '');
      if (!rel.startsWith('game/') || rel.includes('__tests__')) continue;
      const withoutComments = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      if (/\b(?:window\.)?localStorage\b/.test(withoutComments)) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps all components, pages and router free of deprecated useGame() calls (A1)', () => {
    const callers: string[] = [];
    for (const [key, content] of Object.entries(RAW_SRC_FILES)) {
      if (key.includes('__tests__') || key.endsWith('.test.ts') || key.endsWith('/useGame.ts')) {
        continue;
      }
      if (/\buseGame\s*\(/.test(content)) {
        callers.push(key.replace(/^\.\.\/\.\.\//, ''));
      }
    }
    expect(callers).toEqual([]);
  });

  it('keeps all components, pages, router and hooks free of deprecated usePreferences() calls (A2)', () => {
    const callers: string[] = [];
    for (const [key, content] of Object.entries(RAW_SRC_FILES)) {
      if (
        key.includes('__tests__') ||
        key.endsWith('.test.ts') ||
        key.endsWith('/usePreferencesContext.ts') ||
        key.endsWith('/useGame.ts')
      ) {
        continue;
      }
      if (/\busePreferences\s*\(/.test(content)) {
        callers.push(key.replace(/^\.\.\/\.\.\//, ''));
      }
    }
    expect(callers).toEqual([]);
  });

  it('keeps src/hooks/ free of direct localStorage calls (A2)', () => {
    const offenders: string[] = [];
    for (const [key, content] of Object.entries(RAW_SRC_FILES)) {
      const rel = key.replace(/^\.\.\/\.\.\//, '');
      if (!rel.startsWith('hooks/') || rel.includes('__tests__')) continue;
      const withoutComments = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      if (/\b(?:window\.)?localStorage\b/.test(withoutComments)) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });
});
