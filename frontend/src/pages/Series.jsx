import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { getJSON } from '../lib/api';
import PosterGrid from '../components/layout/PosterGrid';

/** TV series, live from TMDB: what's popular now, or a search. */
const Series = () => {
    const [params, setParams] = useSearchParams();
    const q = params.get('q') || '';
    const [text, setText] = useState(q);
    useEffect(() => { setText(q); }, [q]);

    const popular = useInfiniteQuery({
        queryKey: ['series', 'popular'],
        queryFn: ({ pageParam }) => getJSON(`/api/series?page=${pageParam}`).then(d => d.data || []),
        initialPageParam: 1,
        getNextPageParam: (last, all) => (last.length && all.length < 10 ? all.length + 1 : undefined),
        staleTime: 60 * 60 * 1000,
        enabled: !q,
    });
    const search = useQuery({
        queryKey: ['series', 'search', q],
        queryFn: () => getJSON(`/api/series/search?q=${encodeURIComponent(q)}`).then(d => d.data || []),
        enabled: !!q,
        staleTime: 60 * 60 * 1000,
    });

    const shows = (q ? search.data : popular.data?.pages.flat()) || [];
    const seen = new Set();
    const unique = shows.filter(s => s && !seen.has(s.movieId) && seen.add(s.movieId));
    const loading = q ? search.isLoading : popular.isLoading;

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="relative overflow-hidden rounded-[24px] min-h-[320px] p-6 md:p-10 flex flex-col justify-end bg-[linear-gradient(170deg,#D6FF3D_0%,#9DBF1F_38%,#3A4A05_75%,#141803_100%)]">
                <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
                    <h1 className="display text-[96px] md:text-[176px] leading-[0.82]">Series</h1>
                    <div className="md:max-w-[44ch] pb-2">
                        <p className="text-[16px] font-semibold text-cream">{q ? `Results for “${q}”` : 'Popular right now'}</p>
                        <p className="mt-1 text-[15px] text-cream/80">Live from TMDB, with seasons, episodes and cast</p>
                    </div>
                </div>
            </section>
            <section className="panel p-3 md:p-8">
                <form onSubmit={(e) => { e.preventDefault(); const t = text.trim(); setParams(t ? { q: t } : {}); }}
                    className="relative mb-6 max-w-[560px]">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-cream/50" />
                    <input value={text} onChange={e => setText(e.target.value)} placeholder="Search a series — Dark, Succession, Mirzapur…"
                        aria-label="Search series" className="w-full h-12 pl-11 pr-12 rounded-full bg-panel-hi outline-none text-[15px] placeholder:text-cream/45 focus:ring-2 focus:ring-ember" />
                    {q && <button type="button" onClick={() => setParams({})} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 round-btn w-8 h-8"><X className="w-4 h-4" /></button>}
                </form>
                {!loading && !unique.length
                    ? <p className="text-cream/60">No series found{q ? ` for “${q}”` : ''}.</p>
                    : <PosterGrid movies={unique} loading={loading} />}
                {!q && popular.hasNextPage && (
                    <div className="mt-8 flex justify-center">
                        <button type="button" onClick={() => popular.fetchNextPage()} disabled={popular.isFetchingNextPage} className="pill pill-cream h-11 px-6">
                            {popular.isFetchingNextPage ? 'Loading…' : 'Load more'}
                        </button>
                    </div>
                )}
            </section>
        </div>
    );
};

export default Series;
