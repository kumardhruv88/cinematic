import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, Bookmark, BookmarkCheck, Play } from 'lucide-react';
import { getJSON } from '../lib/api';
import { cn, runtime } from '../lib/format';
import { useSession } from '../context/SessionContext';
import { useStage } from '../context/StageContext';
import PosterCard, { Figure } from '../components/movie/PosterCard';
import Shelf from '../components/layout/Shelf';
import { CastRow } from '../components/movie/Extras';

const SeriesDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { toggleWatchlist, isInMyList, addSeenSeries } = useSession();
    const stage = useStage();
    const [season, setSeason] = useState(1);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['series', id],
        queryFn: () => getJSON(`/api/series/${id}`).then(d => d.data),
        staleTime: 60 * 60 * 1000,
        retry: 1,
    });
    const show = data?.details;
    const seasons = show?.seasonList?.length ? show.seasonList : show?.seasons ? Array.from({ length: show.seasons }, (_, i) => ({ season_number: i + 1, name: `Season ${i + 1}` })) : [];

    const { data: episodes, isFetching: loadingEps } = useQuery({
        queryKey: ['series', id, 'season', season],
        queryFn: () => getJSON(`/api/series/${id}/season/${season}`).then(d => d.data || []),
        staleTime: 60 * 60 * 1000,
        enabled: !!show,
    });

    const { data: alike } = useQuery({
        queryKey: ['series-similar', Number(id)],
        queryFn: () => getJSON(`/api/series/${id}/similar?limit=24`),
        staleTime: 60 * 60 * 1000,
        enabled: !!show,
    });

    useEffect(() => { window.scrollTo(0, 0); setSeason(1); }, [id]);
    useEffect(() => { if (show) addSeenSeries(show); }, [show?.movieId]); // eslint-disable-line react-hooks/exhaustive-deps

    if (isLoading) return <div className="h-[80vh] rounded-[24px] bg-panel animate-pulse" aria-label="Loading" />;
    if (isError || !show) return (
        <section className="panel p-10"><h1 className="display text-[56px]">Series not found</h1>
            <button type="button" className="pill pill-cream mt-6" onClick={() => navigate('/series')}>All series</button></section>
    );

    const backdrop = show.backdropOriginal || show.backdropPath || show.posterPath;
    const saved = isInMyList(show.movieId);

    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="relative overflow-hidden rounded-[24px] bg-panel min-h-[min(80vh,700px)] flex flex-col">
                {backdrop && <img src={backdrop} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover object-[center_25%]" />}
                <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,rgba(10,11,12,.97)_0%,rgba(10,11,12,.7)_38%,rgba(10,11,12,.15)_72%),linear-gradient(to_right,rgba(10,11,12,.75)_0%,rgba(10,11,12,0)_60%)]" />
                <div className="relative p-5 md:p-8">
                    <button type="button" onClick={() => navigate(-1)} className="round-btn bg-ink/50 backdrop-blur" aria-label="Back"><ArrowLeft className="w-4 h-4" /></button>
                </div>
                <div className="relative mt-auto p-5 md:p-10 flex flex-col lg:flex-row lg:items-end gap-8">
                    <div className="hidden md:block w-[200px] shrink-0 aspect-[2/3] rounded-[20px] overflow-hidden ring-1 ring-cream/20 shadow-2xl">
                        {show.posterPath && <img src={show.posterPath} alt={`${show.title} poster`} className="w-full h-full object-cover" />}
                    </div>
                    <div className="flex-1 min-w-0">
                        {show.credits?.creator && <p className="text-[14px] text-cream/75">Created by <span className="text-cream font-semibold">{show.credits.creator}</span></p>}
                        <h1 className="display text-[clamp(52px,8vw,128px)] mt-3 max-w-[14ch] [text-wrap:balance]">{show.title}</h1>
                        <div className="mt-5 flex flex-wrap gap-1.5">
                            {show.genres?.map(g => <span key={g} className="pill h-8 px-3.5 bg-cream text-ink normal-case tracking-normal text-[13px]">{g}</span>)}
                            {show.year && <span className="pill h-8 px-3.5 border border-cream/40 normal-case tracking-normal text-[13px]">{show.year}</span>}
                            {show.seasons ? <span className="pill h-8 px-3.5 border border-cream/40 normal-case tracking-normal text-[13px]">{show.seasons} season{show.seasons > 1 ? 's' : ''}</span> : null}
                        </div>
                        {show.description && <p className="mt-5 max-w-[62ch] text-[15px] leading-relaxed text-cream/80 line-clamp-4">{show.description}</p>}
                        <div className="mt-6 flex flex-wrap gap-2">
                            <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${show.title} official trailer`)}`} target="_blank" rel="noopener noreferrer" className="pill pill-ember h-11 px-5"><Play className="w-4 h-4 fill-current" /> Trailer</a>
                            <button type="button" onClick={() => stage.open({ ...show, type: 'tv' })} className="pill pill-cream h-11 px-5">Shows like this <ArrowUpRight className="w-4 h-4" /></button>
                            <button type="button" onClick={() => toggleWatchlist(show)} aria-pressed={saved}
                                className={cn('pill h-11 px-5', saved ? 'pill-lime' : 'pill-ghost')}>
                                {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />} {saved ? 'On your watchlist' : 'Watchlist'}
                            </button>
                        </div>
                    </div>
                    {show.rating ? <div className="lg:text-right"><Figure movie={show} className="text-[88px] md:text-[120px]" /><p className="mt-2 text-[12px] text-cream/70">TMDB rating</p></div> : null}
                </div>
            </section>

            <section className="panel p-6 md:p-9">
                <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
                    <h2 className="display text-[36px] md:text-[48px]">Episodes</h2>
                    {seasons.length > 0 && (
                        <div className="scroller gap-1.5 max-w-full" role="tablist" aria-label="Seasons">
                            {seasons.map(s => (
                                <button key={s.season_number} type="button" role="tab" aria-selected={season === s.season_number} onClick={() => setSeason(s.season_number)}
                                    className={cn('pill-sm h-9 px-4 shrink-0', season === s.season_number ? 'bg-ember text-white' : 'bg-panel-hi text-cream/80 hover:text-cream')}>
                                    {s.name || `Season ${s.season_number}`}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                {loadingEps ? (
                    <div className="space-y-3">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-24" />)}</div>
                ) : episodes?.length ? (
                    <ol className="grid md:grid-cols-2 gap-3">
                        {episodes.map(ep => (
                            <li key={ep.episode_number} className="flex gap-4 p-3 rounded-[18px] bg-panel-hi">
                                <div className="w-36 md:w-44 aspect-video shrink-0 rounded-[12px] overflow-hidden bg-ink">
                                    {ep.still_path && <img src={ep.still_path} alt="" loading="lazy" className="w-full h-full object-cover" />}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[12px] text-cream/50 tabular-nums">E{ep.episode_number}{ep.runtime ? ` · ${runtime(ep.runtime)}` : ''}{ep.air_date ? ` · ${ep.air_date}` : ''}</p>
                                    <h3 className="mt-1 text-[15px] font-semibold leading-tight line-clamp-1">{ep.name}</h3>
                                    <p className="mt-1 text-[13px] text-cream/60 line-clamp-2">{ep.overview}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                ) : <p className="text-cream/60">No episodes listed for this season.</p>}
            </section>

            <section className="panel p-6 md:p-9">
                <h2 className="display text-[36px] md:text-[48px] mb-5">Cast</h2>
                <CastRow cast={show.credits?.cast} />
            </section>

            {alike?.data?.length ? (
                <Shelf title="More like this" aside="Match % — what its viewers watched next, shared themes and creators" onShowAll={() => stage.open({ ...show, type: 'tv' })}>
                    {alike.data.map(s => <PosterCard key={s.movieId} movie={s} figure="match" note={s.why?.[0]} />)}
                </Shelf>
            ) : data.recommendations?.length ? (
                <Shelf title="More like this" aside="Recommended by TMDB">
                    {data.recommendations.filter(Boolean).map(s => <PosterCard key={s.movieId} movie={s} />)}
                </Shelf>
            ) : null}
        </div>
    );
};

export default SeriesDetail;
