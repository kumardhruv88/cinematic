import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, Eye, Heart, ThumbsDown, X } from 'lucide-react';
import { postJSON } from '../lib/api';
import { useSession } from '../context/SessionContext';
import PosterCard from '../components/movie/PosterCard';
import PosterGrid from '../components/layout/PosterGrid';
import Shelf from '../components/layout/Shelf';
import { RowSkeleton } from '../components/layout/PosterGrid';
import ImportPanel from '../components/taste/ImportPanel';

const Stat = ({ icon: Icon, n, label }) => (
    <div className="rounded-[18px] bg-ink/10 px-4 py-3">
        <Icon className="w-4 h-4" />
        <p className="numeral text-[56px] mt-2">{n}</p>
        <p className="text-[12px] uppercase tracking-wider font-semibold mt-1">{label}</p>
    </div>
);

const ListSection = ({ title, films, onRemove, empty }) => (
    <section className="panel p-4 md:p-8">
        <h2 className="display text-[40px] md:text-[56px] mb-5">{title} <span className="text-cream/40">{films.length}</span></h2>
        {films.length === 0 ? <p className="text-cream/60">{empty}</p> : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-3">
                {films.map(m => (
                    <div key={`${m.type || 'm'}-${m.movieId}`} className="relative group">
                        <PosterCard movie={m} size="fill" figure="none" />
                        <button type="button" onClick={() => onRemove(m)} aria-label={`Remove ${m.title}`}
                            className="absolute top-2 right-2 w-7 h-7 grid place-items-center rounded-full bg-ink/80 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                ))}
            </div>
        )}
    </section>
);

/** Everything the recommender learns from — kept only in this browser. */
const Taste = () => {
    const navigate = useNavigate();
    const { liked, myList, skipped, watchedMovies, toggleLike, removeFromMyList, toggleSkip, clearTaste, tasteActive, recBody,
        seenSeries, removeSeenSeries } = useSession();
    // 0 = familiar favourites … 1 = adventurous, lesser-known picks
    const [stretch, setStretch] = useState(0);
    const [stretchLive, setStretchLive] = useState(0);

    const { data: recs, isFetching } = useQuery({
        queryKey: ['recommendations', recBody, '', 30, stretch],
        queryFn: () => postJSON('/api/recommendations', { ...recBody, limit: 30, stretch }).then(d => d.data || []),
        enabled: tasteActive,
        staleTime: 10 * 60 * 1000,
        placeholderData: (prev) => prev,
    });

    const seeds = useMemo(() => [...seenSeries, ...myList.filter(m => m.type === 'tv')]
        .map(m => m.movieId).filter((v, i, a) => a.indexOf(v) === i).slice(0, 6), [seenSeries, myList]);
    const { data: seriesRecs, isFetching: seriesLoading } = useQuery({
        queryKey: ['series-for-you', seeds],
        queryFn: () => postJSON('/api/series/for-you', { seeds, limit: 24 }).then(d => d.data || []),
        enabled: seeds.length > 0,
        staleTime: 60 * 60 * 1000,
    });

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="rounded-[24px] bg-lime text-ink p-6 md:p-12">
                <h1 className="display text-[72px] md:text-[150px]">Your taste</h1>
                <p className="mt-4 max-w-[60ch] text-[15px] md:text-[17px]">
                    Love films, save them, or say “not for me” — every signal reshapes your recommendations.
                    It all stays in this browser; the server is told only what to rank, never who you are.
                </p>
                <div className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-2 max-w-[760px]">
                    <Stat icon={Heart} n={liked.length} label="Loved" />
                    <Stat icon={Bookmark} n={myList.length} label="Watchlist" />
                    <Stat icon={ThumbsDown} n={skipped.length} label="Not for me" />
                    <Stat icon={Eye} n={watchedMovies.length} label="Opened" />
                </div>
                {(liked.length || skipped.length || watchedMovies.length) ? (
                    <button type="button" onClick={() => { if (window.confirm('Forget your loved, skipped and opened films? Your watchlist stays.')) clearTaste(); }}
                        className="pill h-10 mt-6 bg-ink/10 hover:bg-ink/20">Reset taste</button>
                ) : null}
            </section>

            <section className="panel p-4 md:p-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <h2 className="display text-[40px] md:text-[64px] text-lime">For you</h2>
                    {tasteActive && (
                        <label className="w-full sm:w-[340px] pb-2">
                            <span className="flex justify-between text-[12px] uppercase tracking-[0.14em] font-semibold text-cream/60">
                                <span>Familiar</span><span>Adventurous</span>
                            </span>
                            <input type="range" min="0" max="1" step="0.25" value={stretchLive} aria-label="Familiar to adventurous"
                                onChange={e => setStretchLive(+e.target.value)}
                                onPointerUp={() => setStretch(stretchLive)} onKeyUp={() => setStretch(stretchLive)}
                                className="w-full mt-2 accent-[#D6FF3D]" />
                        </label>
                    )}
                </div>
                {!tasteActive ? (
                    <div className="mt-4">
                        <p className="text-cream/70 max-w-[56ch]">Love a few films — from the home page, any match stage or a film’s page — and your picks appear here.</p>
                        <button type="button" onClick={() => navigate('/top50')} className="pill pill-cream mt-5">Start with the Top 50</button>
                    </div>
                ) : (
                    <div className="mt-6">
                        <PosterGrid movies={recs || []} loading={isFetching && !recs} skeleton={12}
                            notes={(m) => (m.because ? `Because: ${m.because.title}` : undefined)} />
                    </div>
                )}
            </section>

            {seeds.length > 0 && (
                <Shelf title="Series for you" accent="text-lime" aside="From the shows you opened or saved">
                    {seriesLoading && !seriesRecs ? <RowSkeleton /> : (seriesRecs || []).map(m => <PosterCard key={m.movieId} movie={m} figure="match" note={m.why?.[0]} />)}
                </Shelf>
            )}

            <ImportPanel />

            <ListSection title="Loved" films={liked} onRemove={toggleLike} empty="Nothing loved yet." />
            <ListSection title="Watchlist" films={myList} onRemove={(m) => removeFromMyList(m.movieId)} empty="Save films and series to watch later." />
            {skipped.length > 0 && <ListSection title="Not for me" films={skipped} onRemove={toggleSkip} empty="" />}
            {seenSeries.length > 0 && <ListSection title="Series you opened" films={seenSeries} onRemove={(m) => removeSeenSeries(m.movieId)} empty="" />}
        </div>
    );
};

export default Taste;
