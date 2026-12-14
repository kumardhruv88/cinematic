import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Plus, Search, UserPlus, X } from 'lucide-react';
import { getJSON, postJSON } from '../lib/api';
import { cn } from '../lib/format';
import PosterGrid from '../components/layout/PosterGrid';

const MAX_PEOPLE = 4;
const MAX_PICKS = 5;
const blank = (n) => ({ name: '', picks: [], key: `${Date.now()}-${n}` });

/** One person: a name and up to five films they love. */
const Person = ({ n, person, onChange, onRemove }) => {
    const [q, setQ] = useState('');
    const [films, setFilms] = useState([]);
    useEffect(() => {
        const term = q.trim();
        if (term.length < 2) { setFilms([]); return undefined; }
        const ctrl = new AbortController();
        const t = setTimeout(() => {
            getJSON(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
                .then(d => setFilms((d.films || []).filter(f => f.type !== 'tv').slice(0, 5))).catch(() => {});
        }, 160);
        return () => { clearTimeout(t); ctrl.abort(); };
    }, [q]);
    const add = (f) => {
        if (person.picks.length >= MAX_PICKS || person.picks.some(p => p.movieId === f.movieId)) return;
        onChange({ ...person, picks: [...person.picks, f] });
        setQ('');
    };
    const full = person.picks.length >= MAX_PICKS;

    return (
        <div className="panel p-5 md:p-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
                <span className="w-9 h-9 rounded-full bg-lime text-ink grid place-items-center font-bold shrink-0">{n + 1}</span>
                <input value={person.name} onChange={e => onChange({ ...person, name: e.target.value })} placeholder={`Person ${n + 1}`}
                    aria-label={`Name of person ${n + 1}`} maxLength={24}
                    className="flex-1 min-w-0 bg-transparent outline-none text-[22px] font-semibold placeholder:text-cream/35" />
                {onRemove && <button type="button" onClick={onRemove} className="round-btn w-9 h-9" aria-label={`Remove person ${n + 1}`}><X className="w-4 h-4" /></button>}
            </div>
            <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-cream/50" />
                <input value={q} onChange={e => setQ(e.target.value)} disabled={full}
                    onKeyDown={e => { if (e.key === 'Enter' && films[0]) { e.preventDefault(); add(films[0]); } }}
                    placeholder={full ? 'Five is plenty' : 'A film they love…'} aria-label={`Add a film for person ${n + 1}`}
                    className="w-full h-11 pl-11 pr-4 rounded-full bg-panel-hi outline-none text-[14px] placeholder:text-cream/40 focus:ring-2 focus:ring-ember disabled:opacity-50" />
                {films.length > 0 && (
                    <ul className="absolute z-20 left-0 right-0 top-12 rounded-[18px] bg-panel-hi p-1.5 shadow-2xl ring-1 ring-cream/10">
                        {films.map(f => (
                            <li key={f.movieId}>
                                <button type="button" onClick={() => add(f)} className="w-full flex items-center gap-3 p-1.5 rounded-[12px] text-left hover:bg-ink/60">
                                    <span className="w-8 h-12 shrink-0 rounded-md overflow-hidden bg-ink">{f.posterPath && <img src={f.posterPath} alt="" className="w-full h-full object-cover" />}</span>
                                    <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold truncate">{f.title}</span><span className="text-[12px] text-cream/50">{f.year}</span></span>
                                    <Plus className="w-4 h-4 text-cream/60" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: MAX_PICKS }, (_, i) => {
                    const f = person.picks[i];
                    return f ? (
                        <button key={f.movieId} type="button" onClick={() => onChange({ ...person, picks: person.picks.filter(p => p.movieId !== f.movieId) })}
                            className="group relative aspect-[2/3] rounded-[10px] overflow-hidden bg-panel-hi" aria-label={`Remove ${f.title}`} title={f.title}>
                            {f.posterPath ? <img src={f.posterPath} alt="" className="w-full h-full object-cover" /> : <span className="p-1 text-[10px]">{f.title}</span>}
                            <span className="absolute inset-0 grid place-items-center bg-ink/70 opacity-0 group-hover:opacity-100 transition-opacity"><X className="w-4 h-4" /></span>
                        </button>
                    ) : <span key={i} className="aspect-[2/3] rounded-[10px] border border-dashed border-cream/15" />;
                })}
            </div>
        </div>
    );
};

/** Watch party: everyone names films they love; the engine finds what suits all of you. */
const Party = () => {
    const [people, setPeople] = useState([blank(0), blank(1)]);
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const ready = people.filter(p => p.picks.length > 0).length >= 2;

    const find = async () => {
        setLoading(true); setError(false);
        try {
            const d = await postJSON('/api/party', {
                people: people.map((p, i) => ({ name: p.name || `Person ${i + 1}`, ids: p.picks.map(f => f.movieId) })),
                limit: 24,
            });
            setResult(d);
            setTimeout(() => document.getElementById('party-results')?.scrollIntoView({ behavior: 'smooth' }), 50);
        } catch { setError(true); } finally { setLoading(false); }
    };

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="rounded-[24px] bg-lime text-ink p-6 md:p-12">
                <h1 className="display text-[72px] md:text-[150px] leading-[0.85]">Watch party</h1>
                <p className="mt-5 max-w-[58ch] text-[16px] md:text-[18px]">
                    Everyone adds a few films they love. Instead of averaging your tastes — which picks something nobody’s excited about —
                    the engine favours films that fit <em>everyone</em>, and shows how well each one suits each of you.
                </p>
            </section>

            <div className="grid md:grid-cols-2 gap-1.5 md:gap-2.5">
                {people.map((p, i) => (
                    <Person key={p.key} n={i} person={p}
                        onChange={(np) => setPeople(ps => ps.map((x, j) => (j === i ? np : x)))}
                        onRemove={people.length > 2 ? () => setPeople(ps => ps.filter((_, j) => j !== i)) : null} />
                ))}
            </div>

            <section className="panel p-4 md:p-6 flex flex-wrap items-center gap-3">
                {people.length < MAX_PEOPLE && (
                    <button type="button" onClick={() => setPeople(ps => [...ps, blank(ps.length)])} className="pill pill-ghost h-12 px-5">
                        <UserPlus className="w-4 h-4" /> Add a person
                    </button>
                )}
                <button type="button" onClick={find} disabled={!ready || loading} className={cn('pill h-12 px-6 pill-ember disabled:opacity-40')}>
                    {loading ? 'Finding…' : 'Find our film'} <ArrowUpRight className="w-4 h-4" />
                </button>
                {!ready && <span className="text-[14px] text-cream/55">Add at least one film for two people.</span>}
                {error && <span className="text-[14px] text-cream/70">Something went wrong — try again.</span>}
            </section>

            {result && (
                <section id="party-results" className="panel p-4 md:p-8 scroll-mt-28">
                    <h2 className="display text-[44px] md:text-[64px]">Films for {result.people.join(', ')}</h2>
                    <p className="mt-2 mb-6 text-[14px] text-cream/60">The big number is the fit for whoever it suits least; below it, how it suits each of you.</p>
                    {result.data.length
                        ? <PosterGrid movies={result.data} figure="match" notes={(m) => m.why?.[0]} />
                        : <p className="text-cream/60">Couldn’t match those films — try a few better-known favourites.</p>}
                </section>
            )}
        </div>
    );
};

export default Party;
