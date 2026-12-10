import { useMemo, useState } from 'react';
import { ArchivesTabs } from '../components/ArchivesTabs';
import {
  buildEncyclopediaEntries,
  filterAndSortEncyclopediaEntries,
  type EncyclopediaCategory,
  type EncyclopediaEntry,
  type EncyclopediaFilterCategory,
  type EncyclopediaSortMode,
} from '../components/encyclopedia/encyclopediaModel';
import { EncyclopediaCard } from '../components/encyclopedia/EncyclopediaCard';
import { EncyclopediaDetailModal } from '../components/encyclopedia/EncyclopediaDetailModal';
import { handleRovingKeyDown } from '../components/ux/ariaRoving';

export interface EncyclopediaPageProps {
  inModal?: boolean;
}

const SECTION_META: readonly {
  category: EncyclopediaCategory;
  title: string;
  subtitle: string;
  accentClass: string;
}[] = [
  {
    category: 'weapon',
    title: 'Armes',
    subtitle: 'Armes à distance et outils de corps-à-corps des Ferrailleurs',
    accentClass: 'text-amber-300 border-amber-500/40',
  },
  {
    category: 'armor',
    title: 'Armures',
    subtitle: 'Châssis, servomoteurs et blindages du Consortium',
    accentClass: 'text-cyan-300 border-cyan-500/40',
  },
  {
    category: 'monster',
    title: 'Monstres',
    subtitle: 'Hôtes et variantes de la Verdure rencontrés dans les épaves',
    accentClass: 'text-lime-300 border-lime-500/40',
  },
];

export function EncyclopediaPage({ inModal = false }: EncyclopediaPageProps) {
  const allEntries = useMemo(() => buildEncyclopediaEntries(), []);
  const [category, setCategory] = useState<EncyclopediaFilterCategory>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<EncyclopediaSortMode>('catalog');
  const [selectedEntry, setSelectedEntry] = useState<EncyclopediaEntry | null>(null);

  const counts = useMemo(() => {
    let weapon = 0;
    let armor = 0;
    let monster = 0;
    for (const e of allEntries) {
      if (e.category === 'weapon') weapon += 1;
      else if (e.category === 'armor') armor += 1;
      else monster += 1;
    }
    return { all: allEntries.length, weapon, armor, monster };
  }, [allEntries]);

  const filteredEntries = useMemo(
    () => filterAndSortEncyclopediaEntries(allEntries, { category, query, sort }),
    [allEntries, category, query, sort],
  );

  const visibleSections = useMemo(() => {
    return SECTION_META.filter((s) => category === 'all' || category === s.category).map((s) => ({
      ...s,
      items: filteredEntries.filter((e) => e.category === s.category),
    }));
  }, [category, filteredEntries]);

  const filterTabs: readonly { id: EncyclopediaFilterCategory; label: string; count: number }[] = [
    { id: 'all', label: 'Tout', count: counts.all },
    { id: 'weapon', label: 'Armes', count: counts.weapon },
    { id: 'armor', label: 'Armures', count: counts.armor },
    { id: 'monster', label: 'Monstres', count: counts.monster },
  ];

  return (
    <div
      className={
        inModal
          ? 'p-4 overflow-y-auto space-y-5 flex-1 min-h-0 min-w-0'
          : 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-4 sm:p-5 space-y-5 shadow-xl min-w-0'
      }
    >
      <ArchivesTabs inModal={inModal} />
      {/* Barre de filtres, recherche et tri */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Filtrer par catégorie"
          className="flex flex-wrap gap-2"
        >
          {filterTabs.map((tab, idx) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                id={`encyclopedia-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) =>
                  handleRovingKeyDown(e, filterTabs, idx, (next) => setCategory(next.id))
                }
                onClick={() => setCategory(tab.id)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-orbitron font-bold transition-colors ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-[var(--border-subtle)] bg-slate-900/80 text-[var(--text-secondary)] hover:border-slate-500'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 min-w-0">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Rechercher dans l’encyclopédie"
              placeholder="Rechercher une arme, armure ou monstre…"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/90 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          <div className="sm:w-52 shrink-0">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as EncyclopediaSortMode)}
              aria-label="Trier les entrées"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-slate-950/90 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <option value="catalog">Tri : Ordre du catalogue</option>
              <option value="name">Tri : Nom (A → Z)</option>
              <option value="cost">Tri : Coût croissant</option>
            </select>
          </div>
        </div>
      </div>

      {/* Annonce accessible du nombre de résultats filtrés */}
      <p role="status" aria-live="polite" className="text-xs text-[var(--text-muted)] sh-tabular">
        {filteredEntries.length} fiche{filteredEntries.length > 1 ? 's' : ''} affichée
        {filteredEntries.length > 1 ? 's' : ''}
      </p>

      {/* Sections de contenu */}
      {filteredEntries.length === 0 ? (
        <div
          role="status"
          className="p-6 rounded-xl border border-[var(--border-subtle)] bg-slate-950/70 text-center space-y-3"
        >
          <p className="text-sm text-[var(--text-secondary)]">
            Aucune entrée ne correspond à votre recherche.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              setQuery('');
            }}
            className="sh-btn sh-btn--neutre min-h-[44px] px-4 text-xs font-orbitron"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleSections.map((section) => {
            if (section.items.length === 0) return null;
            const headingId = `encyclopedia-section-${section.category}`;
            return (
              <section key={section.category} aria-labelledby={headingId} className="space-y-3">
                <div className={`border-b pb-2 ${section.accentClass}`}>
                  <h2
                    id={headingId}
                    className="font-orbitron text-sm sm:text-base font-bold uppercase tracking-wider"
                  >
                    {section.title} ({section.items.length})
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">{section.subtitle}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {section.items.map((entry) => (
                    <EncyclopediaCard
                      key={entry.id}
                      entry={entry}
                      onSelect={setSelectedEntry}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <EncyclopediaDetailModal
        entry={selectedEntry}
        onClose={() => setSelectedEntry(null)}
      />
    </div>
  );
}
