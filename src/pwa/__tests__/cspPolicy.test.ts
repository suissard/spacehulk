import { describe, expect, it } from 'vitest';

interface NodeChildProcess {
  execFileSync(file: string, args: string[], options: { encoding: string }): string;
}
interface NodeFs {
  existsSync(path: string): boolean;
  readFileSync(path: string, encoding: string): string;
}
interface NodePath {
  resolve(...paths: string[]): string;
}
interface NodeProcessLike {
  env: Record<string, string | undefined>;
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const childProcess = nodeProcess.getBuiltinModule('node:child_process') as NodeChildProcess;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

const REQUIRED_CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
];

describe('A20 — Content-Security-Policy côté serveur (Caddy dev & prod)', () => {
  it('~/bin/caddy-sync génère une CSP complète compatible SW, Web Workers et SVG blob:', () => {
    const caddySyncPath = path.resolve(nodeProcess.env.HOME ?? '/home/admini', 'bin/caddy-sync');
    if (!fs.existsSync(caddySyncPath)) return;
    const rendered = childProcess.execFileSync(caddySyncPath, ['--dry-run'], { encoding: 'utf8' });
    expect(rendered).toContain('Content-Security-Policy');
    for (const directive of REQUIRED_CSP_DIRECTIVES) {
      expect(rendered).toContain(directive);
    }
  });

  it('docs/backend-pocketbase.md documente l’extrait Caddyfile de production avec la même CSP', () => {
    const doc = fs.readFileSync(
      path.resolve(nodeProcess.cwd(), 'docs/backend-pocketbase.md'),
      'utf8',
    );
    expect(doc).toContain('Content-Security-Policy');
    for (const directive of REQUIRED_CSP_DIRECTIVES) {
      expect(doc).toContain(directive);
    }
  });

  it('index.html ne déclare pas de balise meta CSP et aucun script inline bloquant n’est émis', () => {
    const srcHtml = fs.readFileSync(path.resolve(nodeProcess.cwd(), 'index.html'), 'utf8');
    expect(srcHtml).not.toMatch(/http-equiv=["']Content-Security-Policy["']/i);

    const distHtmlPath = path.resolve(nodeProcess.cwd(), 'dist/index.html');
    if (fs.existsSync(distHtmlPath)) {
      const distHtml = fs.readFileSync(distHtmlPath, 'utf8');
      const inlineScripts = [
        ...distHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi),
      ].filter(([, attrs, body]) => !/\bsrc=/.test(attrs) && body.trim().length > 0);
      expect(inlineScripts).toEqual([]);
    }
  });
});
