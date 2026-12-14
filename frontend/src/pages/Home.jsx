import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getJSON, postJSON } from '../lib/api';
import { useSession } from '../context/SessionContext';
import MatchSearch from '../components/home/MatchSearch';
import HeroRail from '../components/home/HeroRail';
import Collections from '../components/home/Collections';
import Shelf from '../components/layout/Shelf';
import PosterCard from '../components/movie/PosterCard';
import { RowSkeleton } from '../components/layout/PosterGrid';

export const useHome = () => useQuery({
    queryKey: ['home'],
    queryFn: () => getJSON('/api/home').then(d => d.data),
    staleTime: 6 * 60 * 60 * 1000,
});

const Home = () => {
    const navigate = useNavigate();
    const { tasteActive, recBody } = useSession();
    const [genre, setGenre] = useState('');
    const { data: home, isError, refetch } = useHome();

    const { data: recs, isFetching: recsLoading } = useQuery({
        queryKey: ['recommendations', recBody, genre],
        queryFn: () => postJSON('/api/recommendations', { ...recBody, genre: genre || null, limit: 24 }).then(d => d.data || []),
        enabled: tasteActive,
        staleTime: 10 * 60 * 1000,
        placeholderData: keepPreviousData,
    });

    const { data: trending } = useQuery({
        queryKey: ['trending', 20],
        queryFn: () => getJSON('/api/trending?limit=20').then(d => d.data || []),
        staleTime: 60 * 60 * 1000,
    });

    if (isError) {
        return (
            <section className="panel p-6 md:p-10">
                <h1 className="display text-[44px] md:text-[72px]">Can’t reach the catalogue</h1>
                <p className="mt-4 max-w-[56ch] text-cream/70">The API didn’t answer. If you’re running locally, start the Flask backend on port 5000.</p>
                <button type="button" className="pill pill-cream mt-6" onClick={() => refetch()}>Try again</button>
            </section>
        );
    }

    const genres = home?.rows?.map(r => r.genre) || [];
    const firstReason = recs?.find(r => r.because)?.because?.title;
    const genreSelect = (
        <select value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filter recommendations by genre"
            className="pill pill-ghost bg-transparent appearance-none pr-4 cursor-pointer [&>option]:text-ink">
            <option value="">All genres</option>
            {genres.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
    );

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <MatchSearch tryFilms={home?.try || []} />

            {home ? <HeroRail films={home.hero} />
                : <div className="h-[min(78vh,680px)] min-h-[460px] rounded-[24px] bg-panel animate-pulse" aria-label="Loading" />}

            {tasteActive ? (
                <Shelf id="for-you" title="For you" accent="text-lime"
                    aside={firstReason ? `Because you loved ${firstReason}` : 'Learned from what you love'}
                    controls={genreSelect} onShowAll={() => navigate('/taste')}>
                    {recs && !recsLoading ? recs.map(m => (
                        <PosterCard key={m.movieId} movie={m} note={m.because ? `Because: ${m.because.title}` : undefined} />
                    )) : <RowSkeleton />}
                    {recs && recs.length === 0 && <p className="text-cream/60 py-10">Nothing in this genre yet — try another.</p>}
                </Shelf>
            ) : (
                <Shelf id="for-you" title="Recommended" aside="Highest rated across 32M ratings"
                    controls={<span className="hidden xl:inline mr-2 text-[13px] text-cream/60">Love a few films and this shelf becomes yours</span>}
                    onShowAll={() => navigate('/top50')}>
                    {home ? home.top50.slice(0, 24).map((m, i) => <PosterCard key={m.movieId} movie={m} badge={i < 10 ? i + 1 : undefined} />)
                        : <RowSkeleton />}
                </Shelf>
            )}

            <Collections collections={home?.collections} />

            {trending?.length ? (
                <Shelf title="Trending now" aside="Watched most, lately" onShowAll={() => navigate('/trending')}>
                    {trending.map(m => <PosterCard key={m.movieId} movie={m} />)}
                </Shelf>
            ) : null}

            {home?.rows?.map(r => (
                <Shelf key={r.genre} title={r.genre} aside={`${r.count.toLocaleString()} films`}
                    onShowAll={() => navigate(`/search?genres=${encodeURIComponent(r.genre)}`)}
                    className="[content-visibility:auto] [contain-intrinsic-size:auto_460px]">
                    {r.items.map(m => <PosterCard key={m.movieId} movie={m} />)}
                </Shelf>
            ))}
        </div>
    );
};

export default Home;
