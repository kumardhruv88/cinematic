import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Check, Globe2, Tv } from 'lucide-react';
import { getJSON, postJSON } from '../lib/api';
import { cn } from '../lib/format';
import { useSession } from '../context/SessionContext';
import PosterCard from '../components/movie/PosterCard';
import TrailerButton from '../components/movie/TrailerButton';
import Shelf from '../components/layout/Shelf';
import { RowSkeleton } from '../components/layout/PosterGrid';

const DAY = 24 * 60 * 60 * 1000;
const SORTS = [
    { key: 'new', label: 'New releases' },
    { key: 'airing', label: 'New episodes', tvOnly: true },
    { key: 'popular', label: 'Popular now' },
    { key: 'top', label: 'Top rated' },
];
const VIEWS = [
    { key: 'new', label: 'New' },
    { key: 'airing', label: 'New episodes' },
    { key: 'series', label: 'Top series' },
    { key: 'films', label: 'Top films' },
];

/** "3 days ago" for anything in the last fortnight, a date otherwise. */
const when = (iso) => {
    if (!iso) return null;
    const d = new Date(iso);
    const days = Math.round((Date.now() - d.getTime()) / DAY);
    if (days < 0) return `Out ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 15) return `${days} days ago`;
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

const Logo = ({ p, size = 'w-7 h-7' }) => (p?.logo
    ? <img src={p.logo} alt="" className={cn(size, 'rounded-[8px] object-cover shrink-0')} />
    : <span className={cn(size, 'rounded-[8px] bg-panel-hi grid place-items-center shrink-0')}><Tv className="w-3.5 h-3.5" /></span>);

/** A poster with its trailer one tap away, and when it came out. */
const StreamCard = ({ m, rank, inRow, showDate }) => (
    <div className={cn(inRow && 'w-[150px] sm:w-[172px] lg:w-[196px] shrink-0 snap-start')}>
        <PosterCard movie={m} size="fill" badge={rank} note={m.badge || m.why?.[0]} figure={m.match != null ? 'match' : 'rating'} />
        <div className="mt-2 flex items-center gap-2 min-h-8">
            <TrailerButton movie={m} className="h-8 px-3 pill-ghost text-[11px]" />
            {showDate && m.released && <span className="text-[11px] text-cream/50 truncate">{when(m.released)}</span>}
        </div>
    </div>
);

/** One service on the overview: a single row with New / New episodes / Top series / Top films. */
const ServiceShelf = ({ p, region, onOpen }) => {
    const [view, setView] = useState('new');
    const { data, isLoading, isError } = useQuery({
        queryKey: ['streaming-overview', p.key, region],
        queryFn: () => getJSON(`/api/streaming/overview?provider=${p.key}&region=${region}`),
        staleTime: 3 * 60 * 60 * 1000,
    });
    const items = data?.[view] || [];
    const ranked = view === 'series' || view === 'films';
    return (
        <Shelf
            title={<span className="inline-flex items-center gap-3"><Logo p={p} size="w-10 h-10 md:w-12 md:h-12" />{p.name}</span>}
            onShowAll={() => onOpen(p.key, view)}
            controls={(
                <div className="flex flex-wrap gap-1" role="tablist" aria-label={`${p.name} lists`}>
                    {VIEWS.map(v => (
                        <button key={v.key} type="button" role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)}
                            className={cn('pill-sm h-9 px-3.5', view === v.key ? 'bg-cream text-ink' : 'bg-panel-hi text-cream/75 hover:text-cream')}>
                            {v.label}
                        </button>
                    ))}
                </div>
            )}>
            {isLoading ? <RowSkeleton /> : isError ? <p className="px-2 text-cream/60">Couldn’t reach TMDB — try again shortly.</p>
                : items.length ? items.map((m, i) => (
                    <StreamCard key={`${m.kind}-${m.tmdbId}`} m={m} inRow rank={ranked && i < 10 ? i + 1 : undefined} showDate={!ranked} />
                )) : <p className="px-2 text-cream/60">Nothing here for {p.name} in this region.</p>}
        </Shelf>
    );
};

/** One service in depth: series or films, by freshness or rating, by genre. */
const ServiceBrowser = ({ p, region, genres, params, setParam }) => {
    const kind = params.get('kind') === 'movie' ? 'movie' : 'tv';
    const sortRaw = params.get('sort') || 'new';
    const sort = kind === 'movie' && sortRaw === 'airing' ? 'new' : sortRaw;
    const genre = params.get('genre') || '';
    const q = useInfiniteQuery({
        queryKey: ['streaming-titles', p.key, region, kind, sort, genre],
        queryFn: ({ pageParam }) => getJSON(`/api/streaming/titles?provider=${p.key}&region=${region}&kind=${kind}&sort=${sort}&page=${pageParam}${genre ? `&genre=${encodeURIComponent(genre)}` : ''}`),
        initialPageParam: 1,
        getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
        staleTime: 3 * 60 * 60 * 1000,
    });
    const seen = new Set();
    const items = (q.data?.pages || []).flatMap(pg => pg.data).filter(m => !seen.has(m.tmdbId) && seen.add(m.tmdbId));
    const ranked = sort === 'popular' || sort === 'top';

    return (
        <section className="panel p-4 md:p-8">
            <div className="flex flex-wrap items-center gap-3 mb-5">
                <Logo p={p} size="w-12 h-12" />
                <h2 className="display text-[44px] md:text-[64px] mr-auto">{p.name}</h2>
                <div className="flex rounded-full bg-panel-hi p-1" role="tablist" aria-label="Series or films">
                    {[['tv', 'Series'], ['movie', 'Films']].map(([k, l]) => (
                        <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setParam({ kind: k })}
                            className={cn('pill h-9 px-4', kind === k ? 'bg-cream text-ink' : 'text-cream/70 hover:text-cream')}>{l}</button>
                    ))}
                </div>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-3">
                {SORTS.filter(s => !(s.tvOnly && kind === 'movie')).map(s => (
                    <button key={s.key} type="button" onClick={() => setParam({ sort: s.key })} aria-pressed={sort === s.key}
                        className={cn('pill h-10 px-4', sort === s.key ? 'pill-ember' : 'pill-ghost')}>{s.label}</button>
                ))}
            </div>
            <div className="scroller gap-1.5 mb-6" role="group" aria-label="Genre">
                <button type="button" onClick={() => setParam({ genre: '' })} aria-pressed={!genre}
                    className={cn('pill-sm h-9 px-3.5 shrink-0', !genre ? 'bg-lime text-ink' : 'bg-panel-hi text-cream/75 hover:text-cream')}>All genres</button>
                {genres.filter(g => g[kind]).map(g => (
                    <button key={g.name} type="button" onClick={() => setParam({ genre: g.name })} aria-pressed={genre === g.name}
                        className={cn('pill-sm h-9 px-3.5 shrink-0', genre === g.name ? 'bg-lime text-ink' : 'bg-panel-hi text-cream/75 hover:text-cream')}>{g.name}</button>
                ))}
            </div>
            {q.isLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {Array.from({ length: 12 }, (_, i) => <div key={i} className="skeleton aspect-[2/3]" />)}
                </div>
            ) : q.isError ? <p className="text-cream/60">Couldn’t reach TMDB — try again shortly.</p>
                : items.length === 0 ? <p className="text-cream/60">Nothing {genre ? `in ${genre} ` : ''}for this list on {p.name} right now.</p> : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-3 gap-y-5">
                        {items.map((m, i) => <StreamCard key={m.tmdbId} m={m} rank={ranked && i < 10 ? i + 1 : undefined} showDate={!ranked} />)}
                    </div>
                )}
            {q.hasNextPage && (
                <div className="mt-8 flex justify-center">
                    <button type="button" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage} className="pill pill-cream h-11 px-6">
                        {q.isFetchingNextPage ? 'Loading…' : 'Load more'}
                    </button>
                </div>
            )}
        </section>
    );
};

/** What's new and what's big on Netflix, Prime Video, Apple TV+, HBO Max, Disney+… */
const Streaming = () => {
    const { services, toggleService, region, setRegion, seenSeries, myList } = useSession();
    const [params, setParams] = useSearchParams();
    const tab = params.get('p') || '';

    const { data: meta, isLoading } = useQuery({
        queryKey: ['streaming-providers', region],
        queryFn: () => getJSON(`/api/streaming/providers?region=${region}`),
        staleTime: 24 * 60 * 60 * 1000,
    });
    const available = meta?.data || [];
    const allKeys = available.map(p => p.key);
    const mine = (services || allKeys.slice(0, 5)).filter(k => allKeys.includes(k));
    const mineProviders = available.filter(p => mine.includes(p.key));
    const active = available.find(p => p.key === tab);

    // Seeds for "Series for you": shows you opened, then series on your watchlist
    const seeds = useMemo(() => [...seenSeries, ...myList.filter(m => m.type === 'tv')]
        .map(m => m.movieId).filter((v, i, a) => a.indexOf(v) === i).slice(0, 6), [seenSeries, myList]);
    const { data: forYou, isFetching: fyLoading } = useQuery({
        queryKey: ['series-for-you', seeds],
        queryFn: () => postJSON('/api/series/for-you', { seeds, limit: 24 }).then(d => d.data || []),
        enabled: seeds.length > 0,
        staleTime: 60 * 60 * 1000,
    });

    const setParam = (patch) => {
        const next = new URLSearchParams(params);
        Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
        setParams(next, { replace: true });
    };
    const openService = (key, view) => {
        const map = { new: ['tv', 'new'], airing: ['tv', 'airing'], series: ['tv', 'popular'], films: ['movie', 'popular'] };
        const [kind, sort] = map[view] || ['tv', 'new'];
        setParams({ p: key, kind, sort });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="relative overflow-hidden rounded-[24px] p-6 md:p-10 bg-[linear-gradient(160deg,#16A6B1_0%,#0F8A94_45%,#075158_100%)]">
                <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
                    <div>
                        <h1 className="display text-[80px] md:text-[150px] leading-[0.85]">Streaming</h1>
                        <p className="mt-4 max-w-[52ch] text-[16px] text-white/85">
                            What’s new and what’s big on your services — fresh series, new episodes and films, by genre, refreshed through the day.
                        </p>
                    </div>
                    <label className="flex items-center gap-2 pill h-11 px-4 bg-black/20 text-white normal-case tracking-normal text-[14px] w-fit">
                        <Globe2 className="w-4 h-4" />
                        <select value={region} onChange={e => { setRegion(e.target.value); setParams({}); }} aria-label="Region"
                            className="bg-transparent outline-none cursor-pointer [&>option]:text-ink">
                            {(meta?.regions || [{ code: region, name: region }]).map(r => <option key={r.code} value={r.code}>{r.name}</option>)}
                        </select>
                    </label>
                </div>
                <div className="mt-8">
                    <p className="text-[12px] uppercase tracking-[0.18em] font-semibold text-white/70 mb-3">My services</p>
                    <div className="flex flex-wrap gap-2">
                        {isLoading && Array.from({ length: 5 }, (_, i) => <span key={i} className="skeleton h-11 w-32 rounded-full" />)}
                        {available.map(p => {
                            const on = mine.includes(p.key);
                            return (
                                <button key={p.key} type="button" onClick={() => toggleService(p.key, allKeys.slice(0, 5))} aria-pressed={on}
                                    className={cn('pill h-11 pl-1.5 pr-4 normal-case tracking-normal text-[14px]', on ? 'bg-white text-ink' : 'bg-black/20 text-white/80 hover:bg-black/30')}>
                                    <Logo p={p} size="w-8 h-8" /> {p.name} {on && <Check className="w-4 h-4" />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </section>

            <nav aria-label="Services" className="panel p-2 scroller gap-1.5">
                <button type="button" onClick={() => setParams({})} aria-current={!active ? 'page' : undefined}
                    className={cn('pill h-12 px-5 shrink-0', !active ? 'bg-cream text-ink' : 'text-cream/75 hover:bg-panel-hi')}>Overview</button>
                {[...mineProviders, ...available.filter(p => !mine.includes(p.key))].map(p => (
                    <button key={p.key} type="button" onClick={() => setParams({ p: p.key })} aria-current={active?.key === p.key ? 'page' : undefined}
                        className={cn('pill h-12 pl-2 pr-4 shrink-0 normal-case tracking-normal text-[14px]',
                            active?.key === p.key ? 'bg-cream text-ink' : 'text-cream/75 hover:bg-panel-hi', !mine.includes(p.key) && 'opacity-60')}>
                        <Logo p={p} /> {p.name}
                    </button>
                ))}
            </nav>

            {active ? (
                <ServiceBrowser p={active} region={region} genres={meta?.genres || []} params={params} setParam={setParam} />
            ) : (
                <>
                    {seeds.length > 0 && (
                        <Shelf title="Series for you" accent="text-lime" aside={`From ${seenSeries[0]?.title || 'the shows you opened'}${seeds.length > 1 ? ` and ${seeds.length - 1} more` : ''}`}>
                            {fyLoading && !forYou ? <RowSkeleton /> : (forYou || []).map(m => <StreamCard key={m.movieId} m={m} inRow />)}
                        </Shelf>
                    )}
                    {mineProviders.map(p => <ServiceShelf key={`${p.key}-${region}`} p={p} region={region} onOpen={openService} />)}
                    {!isLoading && mineProviders.length === 0 && (
                        <section className="panel p-8"><p className="text-cream/70">Pick the services you use above to see what’s new on them.</p></section>
                    )}
                    <p className="px-4 py-3 text-[12px] text-cream/40">
                        Availability from TMDB / JustWatch for {meta?.regions?.find(r => r.code === region)?.name || region}. Services don’t publish the day a title joined their catalogue, so “new” means premiered or released recently while streaming there.
                    </p>
                </>
            )}
        </div>
    );
};

export default Streaming;
