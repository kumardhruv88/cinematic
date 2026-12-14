import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { postJSON } from '../lib/api';
import { cn } from '../lib/format';
import PosterGrid from '../components/layout/PosterGrid';

const EXAMPLES = [
    'Psychological thrillers with unreliable narrators and a shocking ending',
    'Something uplifting under two hours for tonight',
    'A heist movie that isn’t too violent',
    'Korean thrillers from the 2000s',
    'Funny 80s films, nothing scary',
    'Japanese animation with a quiet, beautiful mood',
];
const DEFAULT = 'Movies that feel like Interstellar but are more emotional';

/* How each part of the reading is coloured. */
const CHIP = {
    like: 'bg-cream text-ink',
    mood: 'bg-lime text-ink',
    without: 'border border-cream/40 text-cream',
};

/** Describe a mood in plain words; the engine reads it into filters and a feeling. */
const Discover = () => {
    const [params, setParams] = useSearchParams();
    const asked = params.get('q') || '';
    const [text, setText] = useState(asked || DEFAULT);
    useEffect(() => { if (asked) setText(asked); }, [asked]);

    const { data, isFetching, isError } = useQuery({
        queryKey: ['discover', asked],
        queryFn: () => postJSON('/api/discover', { q: asked, limit: 36 }),
        enabled: !!asked,
        staleTime: 30 * 60 * 1000,
    });

    const run = (q) => {
        const t = (q ?? text).trim();
        if (t) setParams({ q: t });
    };
    const films = data?.data || [];

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="rounded-[24px] bg-[linear-gradient(160deg,#16A6B1_0%,#0F8A94_50%,#0B737C_100%)] text-white p-6 md:p-12">
                <p className="max-w-[40ch] text-[17px] md:text-[20px] leading-snug text-white/85">
                    Describe what you’re in the mood for: a feeling, a film it should be like, how long you’ve got.
                </p>
                <form onSubmit={(e) => { e.preventDefault(); run(); }}>
                    <textarea
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onFocus={(e) => { if (!asked && text === DEFAULT) e.target.select(); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } }}
                        rows={2}
                        aria-label="Describe what you're in the mood for"
                        className="mt-6 w-full resize-none bg-transparent outline-none text-[40px] md:text-[84px] leading-[1.02] font-semibold tracking-[-0.04em] text-white placeholder:text-white/40 [field-sizing:content] min-h-[2.1em]"
                    />
                    <div className="mt-8 flex flex-wrap gap-2">
                        <button type="submit" className="pill h-12 px-6 bg-white text-ink hover:bg-cream">
                            Find films <ArrowUpRight className="w-4 h-4" />
                        </button>
                        {EXAMPLES.map(x => (
                            <button key={x} type="button" onClick={() => { setText(x); run(x); }}
                                className="pill h-12 px-5 normal-case tracking-normal text-[15px] font-medium bg-black/15 hover:bg-black/25 text-white">
                                {x}
                            </button>
                        ))}
                    </div>
                </form>
            </section>

            {asked && (
                <section className="panel p-4 md:p-8">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[16px] text-cream/60 mr-1">I read that as</span>
                        {isFetching && <span className="skeleton h-10 w-40 rounded-full" />}
                        {!isFetching && data?.chips?.map(c => (
                            <span key={c.kind + c.label} className={cn('pill h-10 px-4 normal-case tracking-normal text-[15px] font-medium', CHIP[c.kind] || 'bg-ember text-white')}>
                                {c.label}
                            </span>
                        ))}
                        {!isFetching && data && !data.chips?.length && <span className="text-[15px] text-cream/80">just the best-loved films — try “funny”, “tense”, “like Heat”…</span>}
                    </div>
                    {data?.relaxed?.length ? <p className="mt-3 text-[13px] text-cream/55">Nothing fit every part, so the {data.relaxed.join(' and ')} filter was relaxed.</p> : null}
                    <p className="mt-6 mb-4 text-[15px] text-cream/60">
                        {isFetching ? 'Ranking…' : `The ${films.length} closest, ranked from ${(data?.total || 0).toLocaleString()} films`}
                    </p>
                    {isError ? <p className="text-cream/70">Discovery failed — try again.</p>
                        : <PosterGrid movies={films} loading={isFetching} notes={(m) => m.why?.[0]} skeleton={12} />}
                </section>
            )}
        </div>
    );
};

export default Discover;
