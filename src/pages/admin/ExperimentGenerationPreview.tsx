import { useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import type { SegmentDef } from '../../game/generator';
import { experimentVariants, type FactorDef } from '../../game/sim/experiment';
import {
  describeMapSource,
  isGeneratedSource,
  mapSimilarity,
  resolveMapDetailed,
  spawnMetrics,
  type MapSource,
} from '../../game/sim/jobs';
import { pct } from './adminFormat';
import { DataTable } from './adminUi';
import { TableToggle } from './simCharts';

interface PreviewRow {
  map: string;
  setting: string;
  similarity: number;
  fallback: boolean;
  blips: number;
  minBlip: number | null;
  breaches: number;
  minBreach: number | null;
}

/** Nombre maximal de cartes régénérées dans l'aperçu (coût de génération). */
const PREVIEW_MAX_MAPS = 8;

/**
 * Aperçu des facteurs de génération : régénère chaque carte pour chaque combinaison de
 * réglages et la compare à la carte d'origine (disposition, Échos, distances réelles).
 */
export function ExperimentGenerationPreview({
  factors,
  maps,
  customSegments,
}: {
  factors: FactorDef[];
  maps: MapSource[];
  customSegments: readonly SegmentDef[];
}) {
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const gen = factors.filter((f) => f.target.kind === 'generation');
  const signature = JSON.stringify([gen, maps.length]);
  const [computedFor, setComputedFor] = useState('');
  const generated = maps.filter(isGeneratedSource);

  const compute = () => {
    const combos = experimentVariants(gen);
    const out: PreviewRow[] = [];
    for (const source of generated.slice(0, PREVIEW_MAX_MAPS)) {
      const base = resolveMapDetailed(source, customSegments).mission;
      for (const v of combos) {
        const r = resolveMapDetailed(source, customSegments, v.generation);
        const m = spawnMetrics(r.mission);
        out.push({
          map: describeMapSource(source),
          setting: v.label,
          similarity: mapSimilarity(base, r.mission),
          fallback: r.fallback,
          blips: m.blips,
          minBlip: m.minBlipDistance,
          breaches: m.breaches,
          minBreach: m.minBreachDistance,
        });
      }
    }
    setRows(out);
    setComputedFor(signature);
  };

  const identical = rows?.filter((r) => r.similarity === 1).length ?? 0;
  const fallbacks = rows?.filter((r) => r.fallback).length ?? 0;
  const stale = rows && computedFor !== signature;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[var(--text-primary)]">
          Effet sur les cartes
          <span className="ml-2 font-normal text-[var(--text-muted)]">
            {generated.length === 0
              ? 'aucune carte générée : les facteurs de génération seront sans effet'
              : `régénération de ${Math.min(generated.length, PREVIEW_MAX_MAPS)} carte(s) sur ${generated.length}`}
          </span>
        </div>
        <ActionButton
          variant="neutre"
          size="sm"
          disabled={generated.length === 0}
          onClick={compute}
        >
          {rows ? 'Revérifier' : 'Vérifier les cartes'}
        </ActionButton>
      </div>
      {rows && (
        <>
          <p
            className={`text-[11px] ${stale ? 'text-[var(--amber-300)]' : 'text-[var(--text-secondary)]'}`}
          >
            {stale && 'Réglages modifiés depuis la vérification. '}
            {identical}/{rows.length} carte(s) à disposition identique
            {fallbacks > 0 && ` · ${fallbacks} contrat(s) de secours (aucune carte valide)`} ·
            distance réelle = plus courte distance (en cases) entre le déploiement et un Écho ou une
            brèche.
          </p>
          <TableToggle>
            <DataTable
              rows={rows}
              columns={[
                { key: 'map', label: 'Carte', render: (r) => r.map },
                { key: 'set', label: 'Réglages', render: (r) => r.setting },
                {
                  key: 'same',
                  label: 'Disposition',
                  render: (r) =>
                    r.fallback ? (
                      <span className="text-[var(--rust-400)]">secours</span>
                    ) : r.similarity === 1 ? (
                      'identique'
                    ) : (
                      <span className="text-[var(--amber-300)]">
                        {r.similarity ? `${pct(r.similarity)} des cases` : 'autre taille'}
                      </span>
                    ),
                },
                { key: 'blips', label: 'Échos', align: 'right', render: (r) => r.blips },
                {
                  key: 'dblip',
                  label: 'Dist. min. Échos',
                  align: 'right',
                  render: (r) => r.minBlip ?? '—',
                },
                { key: 'br', label: 'Brèches', align: 'right', render: (r) => r.breaches },
                {
                  key: 'dbr',
                  label: 'Dist. min. brèches',
                  align: 'right',
                  render: (r) => r.minBreach ?? '—',
                },
              ]}
            />
          </TableToggle>
        </>
      )}
    </div>
  );
}
