import React from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/format';

export const SORTS = [
    { value: 'relevance', label: 'Best match' },
    { value: 'rating', label: 'Top rated' },
    { value: 'newest', label: 'Newest' },
    { value: 'oldest', label: 'Oldest' },
    { value: 'title', label: 'A–Z' },
];
const RUNTIMES = [{ value: '', label: 'Any length' }, { value: 90, label: 'Under 1h 30m' }, { value: 120, label: 'Under 2h' }, { value: 150, label: 'Under 2h 30m' }];
const RATINGS = [{ value: '', label: 'Any rating' }, { value: 6, label: '6+' }, { value: 7, label: '7+' }, { value: 8, label: '8+' }];

const Select = ({ value, onChange, label, children }) => (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className={cn('pill appearance-none cursor-pointer bg-transparent [&>option]:text-ink',
            value ? 'bg-cream text-ink' : 'pill-ghost')}>
        {children}
    </select>
);

/**
 * The query box and this bar express the same request. Filters the query
 * implied ("90s" → 1990–1999) arrive selected; changing one makes them explicit.
 */
const FilterBar = ({ filters, onChange, vocab }) => {
    const set = (patch) => onChange({ ...filters, ...patch });
    const decade = filters.year_min && filters.year_max && filters.year_max - filters.year_min === 9 ? filters.year_min : '';
    const toggleGenre = (g) => set({ genres: filters.genres.includes(g) ? filters.genres.filter(x => x !== g) : [...filters.genres, g] });
    const any = filters.genres.length || filters.lang || filters.year_min || filters.runtime_max || filters.min_rating || (filters.sort && filters.sort !== 'relevance');

    return (
        <div className="panel p-4 md:p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
                <Select label="Sort" value={filters.sort === 'relevance' ? '' : filters.sort} onChange={(v) => set({ sort: v || 'relevance' })}>
                    {SORTS.map(s => <option key={s.value} value={s.value === 'relevance' ? '' : s.value}>{s.label}</option>)}
                </Select>
                <Select label="Decade" value={decade} onChange={(v) => set(v ? { year_min: +v, year_max: +v + 9 } : { year_min: null, year_max: null })}>
                    <option value="">Any decade</option>
                    {(vocab?.decades || []).map(d => <option key={d.value} value={d.value}>{d.label} · {d.count}</option>)}
                </Select>
                <Select label="Language" value={filters.lang} onChange={(v) => set({ lang: v || null })}>
                    <option value="">Any language</option>
                    {(vocab?.languages || []).map(l => <option key={l.value} value={l.value}>{l.label} · {l.count}</option>)}
                </Select>
                <Select label="Runtime" value={filters.runtime_max} onChange={(v) => set({ runtime_max: v ? +v : null })}>
                    {RUNTIMES.map(r => <option key={r.label} value={r.value}>{r.label}</option>)}
                </Select>
                <Select label="Minimum rating" value={filters.min_rating} onChange={(v) => set({ min_rating: v ? +v : null })}>
                    {RATINGS.map(r => <option key={r.label} value={r.value}>{r.label}</option>)}
                </Select>
                {any ? (
                    <button type="button" className="pill text-cream/60 hover:text-cream"
                        onClick={() => onChange({ genres: [], sort: 'relevance', lang: null, year_min: null, year_max: null, runtime_max: null, min_rating: null })}>
                        <X className="w-4 h-4" /> Clear
                    </button>
                ) : null}
            </div>
            <div className="flex flex-wrap gap-1.5">
                {(vocab?.genres || []).filter(g => g.value !== 'IMAX').map(g => {
                    const on = filters.genres.includes(g.value);
                    return (
                        <button key={g.value} type="button" onClick={() => toggleGenre(g.value)} aria-pressed={on}
                            className={cn('pill h-8 px-3 normal-case tracking-normal text-[13px] font-medium', on ? 'pill-ember' : 'pill-ghost')}>
                            {g.value} <span className={cn('tabular-nums text-[11px]', on ? 'text-ink/70' : 'text-cream/40')}>{g.count.toLocaleString()}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export default FilterBar;
