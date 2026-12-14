import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, Play, Search, Star, X } from 'lucide-react';
import { getJSON } from '../../lib/api';
import { cn, names, rating, runtime } from '../../lib/format';
import { useSession } from '../../context/SessionContext';
import PosterCard from '../movie/PosterCard';
import TasteActions from '../taste/TasteActions';
import TrailerButton from '../movie/TrailerButton';

/* Where a card sits in the fan, by its distance d from the focused card. */
const place = (d) => {
    const a = Math.abs(d);
    if (a === 0) return { x: '0%', scale: 1, z: 50, dim: 0 };
    const x = (0.86 + (a - 1) * 0.47) * Math.sign(d) * 100;
    return { x: `${x}%`, scale: Math.max(0.52, 0.86 - (a - 1) * 0.07), z: 50 - a, dim: Math.min(0.75, 0.18 + a * 0.1) };
};

/** "Switch to another film…" — title suggestions from /api/suggest. */
const Switcher = ({ onPick }) => {
    const [q, setQ] = useState('');
    const [films, setFilms] = useState([]);
    useEffect(() => {
        const term = q.trim();
        if (term.length < 2) { setFilms([]); return undefined; }
        const ctrl = new AbortController();
        const t = setTimeout(() => {
            getJSON(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
                .then(d => setFilms((d.films || []).filter(f => f.type !== 'tv').slice(0, 6))).catch(() => {});
        }, 160);
        return () => { clearTimeout(t); ctrl.abort(); };
    }, [q]);
    return (
        <div className="relative w-full md:w-[380px]">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-cream/50" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Switch to another film…" aria-label="Switch to another film"
                onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { setQ(''); e.currentTarget.blur(); } if (e.key === 'Enter' && films[0]) { onPick(films[0]); setQ(''); } }}
                className="w-full h-12 pl-11 pr-4 rounded-full bg-panel-hi text-[15px] outline-none placeholder:text-cream/45 focus:ring-2 focus:ring-ember" />
            {films.length > 0 && (
                <ul className="absolute right-0 left-0 top-14 z-[5] rounded-[20px] bg-panel-hi p-1.5 shadow-2xl ring-1 ring-cream/10">
                    {films.map(f => (
                        <li key={f.movieId}>
                            <button type="button" onClick={() => { onPick(f); setQ(''); }}
                                className="w-full flex items-center gap-3 p-1.5 rounded-[14px] text-left hover:bg-ink/60">
                                <span className="w-9 h-[54px] shrink-0 rounded-md overflow-hidden bg-ink">{f.posterPath && <img src={f.posterPath} alt="" className="w-full h-full object-cover" />}</span>
                                <span className="min-w-0"><span className="block text-[14px] font-semibold truncate">{f.title}</span><span className="text-[12px] text-cream/50">{f.year}</span></span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

/**
 * The match stage. Your pick sits in the centre; its 24 closest films fan out
 * on either side, nearest first (1 right, 2 left, 3 right…). Match strength
 * blends what its audience also loved (32M ratings) with what the film is about.
 */
const MatchStage = ({ pick, onClose }) => {
    const [current, setCurrent] = useState(pick);
    const [focus, setFocus] = useState(0);              // position in the left→right order, 0 = centre
    const { addToHistory, addSeenSeries } = useSession();
    const navigate = useNavigate();
    const dialog = useRef(null);

    useEffect(() => { setCurrent(pick); }, [pick]);
    // Viewing history feeds the film recommender; TMDB series ids are a different id space.
    useEffect(() => {
        setFocus(0);
        if (!current?.movieId) return;
        if (current.type === 'tv') addSeenSeries(current);
        else if (current.type !== 'tmovie') addToHistory(current.movieId);
    }, [current?.movieId, current?.type, addToHistory, addSeenSeries]); // eslint-disable-line react-hooks/exhaustive-deps

    const isTv = current.type === 'tv';
    const isNewFilm = current.type === 'tmovie';      // too new for MovieLens: matched via TMDB
    const isTmdb = isTv || isNewFilm;
    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: [isTv ? 'series-similar' : isNewFilm ? 'tmdb-similar' : 'similar', current.movieId],
        queryFn: () => getJSON(isTv ? `/api/series/${current.movieId}/similar?limit=24`
            : isNewFilm ? `/api/tmdb/movie/${current.movieId}/similar?limit=24`
                : `/api/similar/${current.movieId}?limit=24`),
        staleTime: 60 * 60 * 1000,
        retry: 1,
    });
    const film = useMemo(() => ({ ...current, ...(data?.source || {}) }), [current, data]);
    const matches = data?.data || [];

    // Left→right order: …, 4, 2, pick, 1, 3, 5, …  Positions run from -left to +right.
    const order = useMemo(() => {
        const left = matches.map((m, i) => ({ m, rank: i + 1 })).filter(x => x.rank % 2 === 0).reverse();
        const right = matches.map((m, i) => ({ m, rank: i + 1 })).filter(x => x.rank % 2 === 1);
        return [...left.map((x, i) => ({ ...x, pos: i - left.length })), { m: film, rank: 0, pos: 0 }, ...right.map((x, i) => ({ ...x, pos: i + 1 }))];
    }, [matches, film]);
    const minPos = order[0]?.pos ?? 0;
    const maxPos = order[order.length - 1]?.pos ?? 0;
    const focused = order.find(o => o.pos === focus) || order.find(o => o.pos === 0);
    const f = focused.m;
    const isPick = focused.rank === 0;

    const move = useCallback((step) => setFocus(p => Math.max(minPos, Math.min(maxPos, p + step))), [minPos, maxPos]);
    const follow = useCallback((m) => setCurrent(m), []);

    // Keys: ← → move, Enter follows the focused match, Esc closes. The page behind stops scrolling.
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
            else if (e.key === 'Enter' && !isPick && e.target === dialog.current) follow(f);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, move, follow, f, isPick]);
    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        dialog.current?.focus();
        return () => { document.body.style.overflow = prev; };
    }, []);

    const details = (m) => {
        if (m.type === 'tmovie') { window.open(`https://www.themoviedb.org/movie/${m.movieId}`, '_blank', 'noopener'); return; }
        onClose(); navigate(m.type === 'tv' ? `/series/${m.movieId}` : `/movie/${m.movieId}`);
    };
    const ticks = maxPos - minPos + 1;

    return (
        <motion.div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Matches for ${film.title}`}
            className="fixed inset-0 z-[60] p-1.5 md:p-4 bg-ember outline-none"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <motion.div className="relative h-full overflow-y-auto overflow-x-hidden rounded-[28px] bg-ink"
                initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 16, opacity: 0 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>

                <header className="relative z-20 flex flex-wrap items-center gap-3 md:gap-4 px-4 md:px-8 pt-4 md:pt-6">
                    <button type="button" onClick={onClose} className="round-btn w-12 h-12 border border-cream/25" aria-label="Close"><X className="w-5 h-5" /></button>
                    <p className="flex-1 min-w-0 text-[15px] text-cream/60 truncate">{isTv ? 'Shows like' : 'Matches for'} <span className="ml-1 text-cream font-semibold">{film.title}</span></p>
                    <p className="hidden lg:block text-[13px] text-cream/50">Move with ← →, close with Esc</p>
                    <Switcher onPick={follow} />
                </header>

                {/* The fan */}
                <section aria-label="Matches" className="relative [--w:clamp(150px,19vw,280px)] h-[calc(var(--w)*1.5+90px)] mt-4 select-none">
                    <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(42%_60%_at_50%_50%,rgba(15,138,148,.42)_0%,rgba(7,81,88,.18)_45%,rgba(10,11,12,0)_75%)]" />
                    <motion.div className="absolute inset-0" drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.15}
                        onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 60) move(i.offset.x < 0 ? 1 : -1); }}>
                        {isLoading && Array.from({ length: 8 }, (_, i) => {
                            const d = i < 4 ? i - 4 : i - 3; const p = place(d);
                            return <motion.div key={`s${i}`} className="absolute top-[45px] left-[calc(50%-var(--w)/2)] w-[var(--w)] aspect-[2/3] skeleton"
                                style={{ zIndex: p.z }} initial={false} animate={{ x: p.x, scale: p.scale, opacity: 0.5 }} />;
                        })}
                        {order.map(({ m, rank, pos }) => {
                            const d = pos - focus;
                            if (Math.abs(d) > 8) return null;
                            const p = place(d);
                            const at = d === 0;
                            return (
                                <motion.div key={`${m.movieId}-${rank}`}
                                    className="absolute top-[45px] left-[calc(50%-var(--w)/2)] w-[var(--w)]"
                                    style={{ zIndex: p.z }}
                                    initial={{ opacity: 0, x: '0%', scale: 0.7 }}
                                    animate={{ opacity: 1, x: p.x, scale: p.scale }}
                                    transition={{ type: 'spring', stiffness: 260, damping: 32 }}>
                                    <div className={cn('relative rounded-[20px]', at && 'ring-[3px] ring-cream shadow-[0_30px_80px_-20px_rgba(15,138,148,.6)]')}>
                                        <PosterCard movie={m} size="fill" figure={rank === 0 ? 'rating' : 'match'}
                                            badge={rank === 0 ? 'Your pick' : rank}
                                            onSelect={() => (at ? (rank === 0 ? details(m) : follow(m)) : setFocus(pos))} />
                                        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[18px] bg-ink transition-opacity duration-300" style={{ opacity: p.dim }} />
                                    </div>
                                </motion.div>
                            );
                        })}
                    </motion.div>
                    <button type="button" onClick={() => move(-1)} disabled={focus <= minPos} aria-label="Previous"
                        className="absolute z-[60] left-3 md:left-8 top-1/2 -translate-y-1/2 round-btn w-12 h-12 bg-ink/80 border border-cream/25 disabled:opacity-30"><ChevronLeft className="w-5 h-5" /></button>
                    <button type="button" onClick={() => move(1)} disabled={focus >= maxPos} aria-label="Next"
                        className="absolute z-[60] right-3 md:right-8 top-1/2 -translate-y-1/2 round-btn w-12 h-12 bg-ink/80 border border-cream/25 disabled:opacity-30"><ChevronRight className="w-5 h-5" /></button>
                </section>

                {/* Scrubber */}
                {ticks > 1 && (
                    <div className="flex justify-center items-end gap-[14px] h-9" role="group" aria-label="Position">
                        {order.map(({ pos, m }) => (
                            <button key={pos} type="button" onClick={() => setFocus(pos)} aria-label={m.title}
                                className={cn('w-[2px] rounded-full transition-all', pos === focus ? 'h-8 bg-cream' : pos === 0 ? 'h-5 bg-ember' : 'h-3.5 bg-cream/45 hover:bg-cream')} />
                        ))}
                    </div>
                )}

                {/* The focused film */}
                <section className="grid lg:grid-cols-2 gap-8 px-5 md:px-12 pt-8 pb-12">
                    <div>
                        <p className="text-[15px] text-cream/60">
                            {isPick ? 'Your pick' : <>Match {focused.rank} of {matches.length} · <span className="text-lime font-semibold">{f.match}% match</span></>}
                        </p>
                        <h2 className="mt-2 text-[40px] md:text-[64px] font-semibold leading-[1.02] tracking-[-0.035em] [text-wrap:balance]">{f.title}</h2>
                        <div className="mt-5 flex flex-wrap gap-2">
                            {f.year && <span className="pill h-10 px-4 border border-cream/30 normal-case tracking-normal text-[14px]">{f.year}</span>}
                            {f.runtime ? <span className="pill h-10 px-4 border border-cream/30 normal-case tracking-normal text-[14px]">{runtime(f.runtime)}</span> : null}
                            {f.seasons ? <span className="pill h-10 px-4 border border-cream/30 normal-case tracking-normal text-[14px]">{f.seasons} season{f.seasons > 1 ? 's' : ''}</span> : null}
                            {f.networks?.[0] ? <span className="pill h-10 px-4 border border-cream/30 normal-case tracking-normal text-[14px]">{f.networks[0]}</span> : null}
                            {f.rating ? (
                                <span className="pill h-10 px-4 border border-cream/30 normal-case tracking-normal text-[14px]">
                                    {rating(f.rating)} <Star className="w-3.5 h-3.5 fill-ember text-ember" />
                                    {f.ratingCount ? <span className="text-cream/60">from {f.ratingCount.toLocaleString()} ratings</span> : null}
                                </span>
                            ) : null}
                        </div>
                        {f.directors?.length ? <p className="mt-4 text-[14px] text-cream/60">Directed by <span className="text-cream">{names(f.directors)}</span></p> : null}
                        {f.creators?.length ? <p className="mt-4 text-[14px] text-cream/60">Created by <span className="text-cream">{names(f.creators)}</span></p> : null}
                        <div className="mt-6 flex flex-wrap gap-2">
                            {!isPick && <button type="button" onClick={() => follow(f)} className="pill pill-ember h-11 px-5">Its matches <ArrowUpRight className="w-4 h-4" /></button>}
                            <button type="button" onClick={() => details(f)} className={cn('pill h-11 px-5', isPick ? 'pill-ember' : 'pill-cream')}>
                                <Play className={'w-4 h-4 fill-current'} /> {f.type === 'tmovie' ? 'Details on TMDB' : f.type === 'tv' ? 'Series page' : 'Details & trailer'}
                            </button>
                            {(f.type === 'tv' || f.type === 'tmovie') && <TrailerButton movie={f} className="h-11 px-5 pill-ghost" />}
                            <TasteActions movie={f} compact />
                        </div>
                    </div>
                    <div className="lg:pt-8">
                        {isError ? (
                            <div><p className="text-cream/70">Couldn't load matches for this film.</p>
                                <button type="button" onClick={() => refetch()} className="pill pill-cream mt-4">Try again</button></div>
                        ) : isPick ? (
                            <>
                                <p className="max-w-[52ch] text-[16px] leading-relaxed text-cream/75">
                                    {matches.length ? `Its ${matches.length} closest ${isTv ? 'shows' : 'films'} fan out on either side, nearest first. ` : isLoading ? `Finding its closest ${isTv ? 'shows' : 'films'}… ` : `Not enough data to match this ${isTv ? 'show' : 'film'} yet. `}
                                    {isTmdb
                                        ? 'Match strength blends what its viewers went on to watch with shared themes, genres, creators and network.'
                                        : 'Match strength comes from 32 million ratings, reranked by what the films are about.'}
                                </p>
                                {f.description && <p className="mt-4 max-w-[60ch] text-[14px] leading-relaxed text-cream/55 line-clamp-4">{f.description}</p>}
                                {f.tags?.length ? (
                                    <>
                                        <p className="mt-6 text-[15px] text-cream/60">Themes</p>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {f.tags.slice(0, 10).map(t => (
                                                <button key={t} type="button" onClick={() => { onClose(); navigate(`/search?q=${encodeURIComponent(t)}`); }}
                                                    className="pill h-9 px-4 border border-cream/25 normal-case tracking-normal text-[14px] font-medium text-cream/80 hover:border-ember hover:text-cream">{t}</button>
                                            ))}
                                        </div>
                                    </>
                                ) : null}
                            </>
                        ) : (
                            <>
                                <p className="text-[15px] text-cream/60">Why it matches {film.title}</p>
                                <ul className="mt-3 space-y-2">
                                    {(f.why?.length ? f.why : [isTmdb ? 'Watched by the same viewers' : 'Loved by the same audience']).map(w => (
                                        <li key={w} className="flex items-start gap-2.5 text-[16px] text-cream/85"><span className="mt-2 w-1.5 h-1.5 rounded-full bg-lime shrink-0" />{w}</li>
                                    ))}
                                </ul>
                                {f.genres?.length ? (
                                    <div className="mt-6 flex flex-wrap gap-2">
                                        {f.genres.slice(0, 4).map(g => <span key={g} className="pill h-9 px-4 border border-cream/25 normal-case tracking-normal text-[14px] font-medium text-cream/80">{g}</span>)}
                                    </div>
                                ) : null}
                                {f.description && <p className="mt-5 max-w-[60ch] text-[14px] leading-relaxed text-cream/55 line-clamp-4">{f.description}</p>}
                            </>
                        )}
                    </div>
                </section>
            </motion.div>
        </motion.div>
    );
};

export default MatchStage;
