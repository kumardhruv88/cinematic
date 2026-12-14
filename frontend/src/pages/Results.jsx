import React, { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { getJSON, searchUrl } from '../lib/api';
import { cn } from '../lib/format';
import PosterGrid from '../components/layout/PosterGrid';
import FilterBar from '../components/search/FilterBar';
import { Ground, inkFor } from '../components/home/Collections';
import { useHome } from './Home';

const num = (v) => (v ? Number(v) : null);

/** Search results, genre "show all", collections and plain browsing all land here. */
const Results = () => {
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const q = params.get('q') || '';
    const explicit = useMemo(() => ({
        genres: (params.get('genres') || '').split(',').filter(Boolean),
        lang: params.get('lang') || null,
        year_min: num(params.get('year_min')),
        year_max: num(params.get('year_max')),
        runtime_max: num(params.get('runtime_max')),
        min_rating: num(params.get('min_rating')),
        sort: params.get('sort') || 'relevance',
    }), [params]);
    const collectionId = params.get('collection');
    const { data: home } = useHome();
    const collection = home?.collections?.find(c => c.id === collectionId);

    const { data, isFetching, isError } = useQuery({
        queryKey: ['search', q, explicit],
        queryFn: () => getJSON(searchUrl(q, explicit, { limit: 60 })),
        placeholderData: keepPreviousData,
        staleTime: 10 * 60 * 1000,
    });
    const { data: vocab } = useQuery({
        queryKey: ['categories'],
        queryFn: () => getJSON('/api/categories').then(d => d.data),
        staleTime: Infinity,
    });

    // What is selected: explicit filters, else what the server read from the query
    const shown = {
        ...explicit,
        genres: explicit.genres.length ? explicit.genres : (data?.filters?.genres || []),
        lang: explicit.lang || data?.filters?.lang || null,
        year_min: explicit.year_min || data?.filters?.year_min || null,
        year_max: explicit.year_max || data?.filters?.year_max || null,
    };

    const update = (f) => {
        const p = new URLSearchParams();
        if (q) p.set('q', q);
        if (collectionId && f.genres.join() === shown.genres.join() && f.lang === shown.lang) p.set('collection', collectionId);
        if (f.genres.length) p.set('genres', f.genres.join(','));
        ['lang', 'year_min', 'year_max', 'runtime_max', 'min_rating'].forEach(k => f[k] && p.set(k, f[k]));
        if (f.sort && f.sort !== 'relevance') p.set('sort', f.sort);
        setParams(p);
    };

    const title = collection?.title || (q ? `“${q}”` : shown.genres.length ? shown.genres.join(' & ') : 'All films');
    const look = collection?.look;
    const backdrop = collection?.films?.find(f => f.backdropPath)?.backdropPath || data?.data?.find(f => f.backdropPath)?.backdropPath;
    const chips = data?.chips || [];

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className={cn('relative overflow-hidden rounded-[24px] min-h-[260px] md:min-h-[340px] p-5 md:p-9 flex flex-col', look ? '' : 'bg-panel')}>
                {look ? <Ground look={look} backdrop={backdrop} /> : backdrop && (
                    <>
                        <img src={backdrop} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover opacity-35" />
                        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,#171412_10%,rgba(23,20,18,.4))]" />
                    </>
                )}
                <button type="button" onClick={() => navigate(-1)} className={cn('relative round-btn', look && inkFor(look) === 'text-ink' && 'text-ink border-ink/30')} aria-label="Back">
                    <ArrowLeft className="w-4 h-4" />
                </button>
                <div className={cn('relative mt-auto pt-10', look ? inkFor(look) : '')}>
                    <h1 className="display text-[52px] md:text-[104px] break-words">{title}</h1>
                    <div className="mt-4 flex flex-wrap items-center gap-2 text-[14px]">
                        <span className="opacity-80 tabular-nums">{isFetching && !data ? 'Searching…' : `${(data?.total ?? 0).toLocaleString()} films`}</span>
                        {chips.length > 0 && <span className="opacity-60">· understood as</span>}
                        {chips.map(c => (
                            <span key={c.kind + c.label} className={cn('pill-sm', look && inkFor(look) === 'text-ink' ? 'bg-ink text-cream' : 'bg-cream text-ink')}>
                                <span className="opacity-60 mr-1">{c.kind}</span>{c.label}
                            </span>
                        ))}
                    </div>
                    {data?.relaxed?.length ? (
                        <p className="mt-3 text-[13px] opacity-75">Nothing matched every part, so the {data.relaxed.join(' and ')} filter was relaxed.</p>
                    ) : null}
                </div>
            </section>

            <FilterBar filters={shown} onChange={update} vocab={data?.facets || vocab} />

            <section className="panel p-3 md:p-5">
                {isError ? <p className="p-6 text-cream/70">Search failed — try again in a moment.</p>
                    : (!isFetching && data?.data?.length === 0)
                        ? <div className="p-6 md:p-10"><p className="display text-[40px]">No films</p><p className="mt-3 text-cream/60">Try fewer filters, or describe the mood on Discover.</p></div>
                        : <div className={cn('transition-opacity', isFetching && data && 'opacity-60')}>
                            <PosterGrid movies={data?.data || []} loading={!data} notes={(m) => m.why?.[0]} />
                        </div>}
            </section>
        </div>
    );
};

export default Results;
