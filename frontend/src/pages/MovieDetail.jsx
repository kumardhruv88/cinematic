import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowUpRight, Play } from 'lucide-react';
import { getJSON } from '../lib/api';
import { names, runtime } from '../lib/format';
import { useSession } from '../context/SessionContext';
import { useStage } from '../context/StageContext';
import PosterCard, { Figure } from '../components/movie/PosterCard';
import Shelf from '../components/layout/Shelf';
import { RowSkeleton } from '../components/layout/PosterGrid';
import TasteActions from '../components/taste/TasteActions';
import { CastRow, Providers, TrailerModal } from '../components/movie/Extras';

const bigScreen = () => window.innerWidth * (window.devicePixelRatio || 1) > 1600;

const MovieDetail = () => {
    const { id } = useParams();
    const movieId = parseInt(id, 10);
    const navigate = useNavigate();
    const stage = useStage();
    const { addToHistory } = useSession();
    const [showTrailer, setShowTrailer] = useState(false);

    const { data: movie, isLoading, isError } = useQuery({
        queryKey: ['movie', movieId],
        queryFn: () => getJSON(`/api/movie/${movieId}`).then(d => d.data),
        staleTime: 60 * 60 * 1000,
        retry: 1,
    });
    const { data: similar } = useQuery({
        queryKey: ['similar', movieId],
        queryFn: () => getJSON(`/api/similar/${movieId}?limit=24`),
        staleTime: 60 * 60 * 1000,
        enabled: !!movie,
    });
    const { data: videos } = useQuery({
        queryKey: ['videos', movieId],
        queryFn: () => getJSON(`/api/movie/${movieId}/videos`).then(d => d.data || []),
        staleTime: 24 * 60 * 60 * 1000,
        enabled: !!movie,
    });
    const { data: providers } = useQuery({
        queryKey: ['providers', movieId],
        queryFn: () => getJSON(`/api/movie/${movieId}/providers`).then(d => d.data || {}),
        staleTime: 24 * 60 * 60 * 1000,
        enabled: !!movie,
    });

    useEffect(() => { window.scrollTo(0, 0); }, [movieId]);
    useEffect(() => { if (movie) addToHistory(movieId); }, [movie, movieId, addToHistory]);

    if (isLoading) return <div className="h-[80vh] rounded-[24px] bg-panel animate-pulse" aria-label="Loading" />;
    if (isError || !movie) return (
        <section className="panel p-10"><h1 className="display text-[56px]">Film not found</h1>
            <button type="button" className="pill pill-cream mt-6" onClick={() => navigate('/')}>Back to browsing</button></section>
    );

    const backdrop = (bigScreen() && movie.backdropOriginal) || movie.backdropPath || movie.posterPath;
    const credits = movie.credits || {};
    const trailerKey = videos?.[0]?.key;

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="relative overflow-hidden rounded-[24px] bg-panel min-h-[min(86vh,760px)] flex flex-col">
                {backdrop && <img src={backdrop} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover object-[center_25%]" />}
                <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,rgba(10,11,12,.97)_0%,rgba(10,11,12,.7)_38%,rgba(10,11,12,.15)_72%),linear-gradient(to_right,rgba(10,11,12,.75)_0%,rgba(10,11,12,0)_60%)]" />
                <div className="relative p-5 md:p-8">
                    <button type="button" onClick={() => navigate(-1)} className="round-btn bg-ink/50 backdrop-blur" aria-label="Back"><ArrowLeft className="w-4 h-4" /></button>
                </div>
                <div className="relative mt-auto p-5 md:p-10 flex flex-col lg:flex-row lg:items-end gap-8">
                    <div className="hidden md:block w-[220px] shrink-0 aspect-[2/3] rounded-[20px] overflow-hidden ring-1 ring-cream/20 shadow-2xl">
                        {movie.posterPath && <img src={movie.posterPath} alt={`${movie.title} poster`} className="w-full h-full object-cover" />}
                    </div>
                    <div className="flex-1 min-w-0">
                        {credits.director && <p className="text-[14px] text-cream/75">Directed by <span className="text-cream font-semibold">{credits.director}</span>{credits.writer && credits.writer !== credits.director ? <> · Written by <span className="text-cream">{credits.writer}</span></> : null}</p>}
                        <h1 className="display text-[clamp(52px,8vw,132px)] mt-3 max-w-[14ch] [text-wrap:balance]">{movie.title}</h1>
                        <div className="mt-5 flex flex-wrap gap-1.5">
                            {movie.genres?.map(g => (
                                <button key={g} type="button" onClick={() => navigate(`/search?genres=${encodeURIComponent(g)}`)}
                                    className="pill h-8 px-3.5 bg-cream text-ink normal-case tracking-normal text-[13px] hover:bg-white">{g}</button>
                            ))}
                            {movie.year && <span className="pill h-8 px-3.5 border border-cream/40 normal-case tracking-normal text-[13px]">{movie.year}</span>}
                            {movie.runtime ? <span className="pill h-8 px-3.5 border border-cream/40 normal-case tracking-normal text-[13px]">{runtime(movie.runtime)}</span> : null}
                            {movie.language && <span className="pill h-8 px-3.5 border border-cream/40 normal-case tracking-normal text-[13px]">{movie.language}</span>}
                        </div>
                        <div className="mt-6 flex flex-wrap gap-2">
                            <button type="button" onClick={() => setShowTrailer(true)} className="pill pill-ember h-11 px-5"><Play className="w-4 h-4 fill-current" /> Trailer</button>
                            <button type="button" onClick={() => stage.open(movie)} className="pill pill-cream h-11 px-5">24 matches <ArrowUpRight className="w-4 h-4" /></button>
                            <TasteActions movie={movie} />
                        </div>
                    </div>
                    {movie.rating ? (
                        <div className="lg:text-right">
                            <Figure movie={movie} className="text-[88px] md:text-[128px]" />
                            <p className="mt-2 text-[12px] text-cream/70 tabular-nums">{movie.ratingCount?.toLocaleString()} MovieLens ratings</p>
                        </div>
                    ) : null}
                </div>
            </section>

            <section className="grid lg:grid-cols-[1.3fr_1fr] gap-1.5 md:gap-2.5">
                <div className="panel p-6 md:p-9">
                    <h2 className="display text-[36px] md:text-[48px]">The story</h2>
                    <p className="mt-4 text-[16px] leading-relaxed text-cream/80 max-w-[68ch]">{movie.description || 'No synopsis available.'}</p>
                    {movie.tags?.length ? (
                        <>
                            <h3 className="mt-8 text-[12px] uppercase tracking-[0.18em] text-cream/50 font-semibold">What people say it is</h3>
                            <div className="mt-3 flex flex-wrap gap-1.5">
                                {movie.tags.map(t => (
                                    <button key={t} type="button" onClick={() => navigate(`/search?q=${encodeURIComponent(t)}`)}
                                        className="pill-sm h-7 px-3 bg-panel-hi hover:bg-ember hover:text-white transition-colors">{t}</button>
                                ))}
                            </div>
                        </>
                    ) : null}
                    {movie.cast?.length || movie.directors?.length ? (
                        <p className="mt-6 text-[13px] text-cream/50">{names(movie.directors, 3)}{movie.cast?.length ? ` · ${names(movie.cast, 4)}` : ''}</p>
                    ) : null}
                </div>
                <div className="panel p-6 md:p-9">
                    <h2 className="display text-[36px] md:text-[48px]">Where to watch</h2>
                    <div className="mt-5"><Providers providers={providers} title={movie.title} /></div>
                </div>
            </section>

            <section className="panel p-6 md:p-9">
                <h2 className="display text-[36px] md:text-[48px] mb-5">Cast</h2>
                <CastRow cast={credits.cast} />
            </section>

            <Shelf title="More like this" aside="Match % — taste and content similarity" onShowAll={() => stage.open(movie)}>
                {similar?.data ? similar.data.map(m => <PosterCard key={m.movieId} movie={m} figure="match" note={m.why?.[0]} />) : <RowSkeleton />}
            </Shelf>

            <AnimatePresence>
                {showTrailer && <TrailerModal videoKey={trailerKey} title={movie.title} onClose={() => setShowTrailer(false)} />}
            </AnimatePresence>
        </div>
    );
};

export default MovieDetail;
