import type { SegmentDef } from '../../game/generator';
import type { MissionDef } from '../../game/types';
import type { DevRecord } from '../../net/devTools';
import { AdminCheck, AdminField, adminInputClass } from './adminUi';
import { parseIntIn } from './adminFormat';
import { WIN_TYPE_OPTIONS, type MapForm, type SegWinType } from './simMapForm';

/** Champs de sélection des cartes (contenu du panneau « Cartes à simuler »). */
export function MapPicker({
  form,
  set,
  editorMaps,
  segments,
}: {
  form: MapForm;
  set: <K extends keyof MapForm>(k: K, v: MapForm[K]) => void;
  editorMaps: readonly DevRecord<MissionDef>[];
  segments: readonly DevRecord<SegmentDef>[];
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-[var(--text-primary)]">
          Contrats du jeu
        </legend>
        <AdminCheck checked={form.campaignOn} onChange={(v) => set('campaignOn', v)}>
          Contrats procéduraux (CONTRAT #n)
        </AdminCheck>
        {form.campaignOn && (
          <div className="grid grid-cols-2 gap-2">
            <AdminField label="Du contrat n°">
              <input
                className={adminInputClass}
                type="number"
                min={1}
                max={500}
                value={form.campaignFrom}
                onChange={(e) => set('campaignFrom', parseIntIn(e.target.value, 1, 500, 1))}
              />
            </AdminField>
            <AdminField label="Au contrat n°">
              <input
                className={adminInputClass}
                type="number"
                min={1}
                max={500}
                value={form.campaignTo}
                onChange={(e) =>
                  set(
                    'campaignTo',
                    parseIntIn(e.target.value, form.campaignFrom, 500, form.campaignFrom),
                  )
                }
              />
            </AdminField>
          </div>
        )}
        {editorMaps.length > 0 && (
          <>
            <div className="text-xs font-semibold text-[var(--text-primary)] pt-1">
              Cartes de l’éditeur
            </div>
            <div className="flex flex-wrap gap-x-4">
              {editorMaps.map((m) => (
                <AdminCheck
                  key={m.id}
                  checked={form.editorMaps.includes(m.id)}
                  onChange={(v) =>
                    set(
                      'editorMaps',
                      v ? [...form.editorMaps, m.id] : form.editorMaps.filter((x) => x !== m.id),
                    )
                  }
                >
                  {m.name}
                </AdminCheck>
              ))}
            </div>
          </>
        )}
      </fieldset>
      <fieldset className="space-y-2">
        <AdminCheck checked={form.segmentsOn} onChange={(v) => set('segmentsOn', v)}>
          Générateur à tronçons
        </AdminCheck>
        {form.segmentsOn && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <AdminField label="Graine de">
              <input
                className={adminInputClass}
                type="number"
                value={form.segFrom}
                onChange={(e) => set('segFrom', parseIntIn(e.target.value, 0, 2 ** 31, 1))}
              />
            </AdminField>
            <AdminField label="à">
              <input
                className={adminInputClass}
                type="number"
                value={form.segTo}
                onChange={(e) =>
                  set(
                    'segTo',
                    parseIntIn(e.target.value, form.segFrom, form.segFrom + 999, form.segFrom),
                  )
                }
              />
            </AdminField>
            <AdminField label="Niveau" hint="équivalent n° de contrat">
              <input
                className={adminInputClass}
                type="number"
                min={1}
                max={200}
                value={form.segLevel}
                onChange={(e) => set('segLevel', parseIntIn(e.target.value, 1, 200, 6))}
              />
            </AdminField>
            <AdminField label="Type de contrat">
              <select
                className={adminInputClass}
                value={form.segWinType}
                onChange={(e) => set('segWinType', e.target.value as SegWinType)}
              >
                {WIN_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </AdminField>
            <AdminField label="Raccords larges (%)">
              <input
                className={adminInputClass}
                type="number"
                min={0}
                max={100}
                value={form.segWide}
                onChange={(e) => set('segWide', parseIntIn(e.target.value, 0, 100, 35))}
              />
            </AdminField>
            <div className="flex flex-col justify-end gap-1">
              <AdminCheck checked={form.segCellsAuto} onChange={(v) => set('segCellsAuto', v)}>
                Taille auto
              </AdminCheck>
              <AdminCheck
                checked={form.useCustomSegments}
                onChange={(v) => set('useCustomSegments', v)}
              >
                Tronçons de l’éditeur ({segments.length})
              </AdminCheck>
            </div>
            {!form.segCellsAuto && (
              <>
                <AdminField label="Tronçons en largeur">
                  <input
                    className={adminInputClass}
                    type="number"
                    min={2}
                    max={6}
                    value={form.segCols}
                    onChange={(e) => set('segCols', parseIntIn(e.target.value, 2, 6, 3))}
                  />
                </AdminField>
                <AdminField label="Tronçons en hauteur">
                  <input
                    className={adminInputClass}
                    type="number"
                    min={2}
                    max={5}
                    value={form.segRows}
                    onChange={(e) => set('segRows', parseIntIn(e.target.value, 2, 5, 2))}
                  />
                </AdminField>
              </>
            )}
          </div>
        )}
      </fieldset>
    </div>
  );
}
