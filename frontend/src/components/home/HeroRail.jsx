import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useStage } from '../../context/StageContext';
import { cn, names, runtime } from '../../lib/format';
import { Figure } from '../movie/PosterCard';
import TasteActions from '../taste/TasteActions';

const bigScreen = () => typeof window !== 'undefined' && window.innerWidth * (window.devicePixelRatio || 1) > 1600;

/**
 * The opening rail: one film full-bleed, the next peeking at the edge so it is
 * obvious the rail moves. Scroll-snap does the work, so trackpads, touch and
 * the arrow buttons all land on a whole slide. Advances on its own until touched.
 */
const HeroRail = ({ films = [] }) => {
    const rail = useRef(null);
    const [index, setIndex] = useState(0);
    const [touched, setTouched] = useState(false);
    const stage = useStage();
    const hiRes = bigScreen();

    const onScroll = useCallback(() => {
        const el = rail.current;
        const first = el?.firstElementChild;
        if (!el || !first) return;
        setIndex(Math.round(el.scrollLeft / (first.offsetWidth + 12)));
    }, []);

    const go = useCallback((i) => {
        const el = rail.current;
        const n = films.length;
        const target = el?.children[((i % n) + n) % n];
        if (el && target) el.scrollTo({ left: target.offsetLeft - el.offsetLeft, behavior: 'smooth' });
    }, [films.length]);

    useEffect(() => {
        if (touched || films.length < 2) return;
        const t = setInterval(() => go(index + 1), 7000);
        return () => clearInterval(t);
    }, [index, touched, go, films.length]);

    return (
        <section aria-roledescription="carousel" aria-label="Featured films" className="relative"
            onPointerDown={() => setTouched(true)} onWheel={() => setTouched(true)}>
            <div ref={rail} onScroll={onScroll} className="scroller gap-3">
                {films.map((m, i) => {
                    const active = i === index;
                    const src = hiRes && m.backdropOriginal ? m.backdropOriginal : m.backdropPath;
                    return (
                        <article key={m.movieId} aria-roledescription="slide" aria-label={`${i + 1} of ${films.length}: ${m.title}`}
                            onClick={() => !active && go(i)}
                            className={cn('relative shrink-0 snap-start overflow-hidden rounded-[24px] bg-panel',
                                'w-[calc(100%-36px)] md:w-[calc(100%-120px)] h-[min(78vh,680px)] min-h-[460px]', !active && 'cursor-pointer')}>
                            {src && <img src={src} alt="" loading={i < 2 ? 'eager' : 'lazy'} decoding="async"
                                className="absolute inset-0 w-full h-full object-cover object-[center_25%]" />}
                            <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,rgba(10,11,12,.94)_0%,rgba(10,11,12,.55)_34%,rgba(10,11,12,0)_64%),linear-gradient(to_right,rgba(10,11,12,.6)_0%,rgba(10,11,12,0)_55%)]" />

                            {m.directors?.length ? (
                                <p className="absolute top-5 right-5 hidden sm:block px-3.5 py-2 rounded-full bg-ink/60 backdrop-blur-md text-[13px] text-cream/75">
                                    Directed by <span className="text-cream font-medium">{names(m.directors, 2)}</span>
                                </p>
                            ) : null}

                            <div className="absolute inset-x-0 bottom-0 p-5 md:p-9 flex flex-col md:flex-row md:items-end gap-6">
                                <div className="flex-1 min-w-0">
                                    <h2 className="display text-[clamp(48px,7.4vw,118px)] max-w-[14ch] [text-wrap:balance]">{m.title}</h2>
                                    {m.description && <p className="mt-4 max-w-[54ch] text-[14px] md:text-[15px] leading-[1.55] text-cream/80 line-clamp-3">{m.description}</p>}
                                    <div className="mt-5 flex flex-wrap gap-1.5">
                                        {m.genres?.slice(0, 3).map(g => <span key={g} className="pill h-8 px-3.5 bg-cream text-ink normal-case tracking-normal text-[13px]">{g}</span>)}
                                        {m.year && <span className="pill h-8 px-3.5 border border-cream/40 normal-case tracking-normal text-[13px]">{m.year}</span>}
                                        {m.runtime ? <span className="pill h-8 px-3.5 border border-cream/40 normal-case tracking-normal text-[13px]">{runtime(m.runtime)}</span> : null}
                                    </div>
                                </div>
                                <div className="flex flex-wrap md:flex-nowrap md:flex-col items-end justify-between gap-x-5 gap-y-4 md:shrink-0">
                                    <div className="text-right">
                                        <Figure movie={m} className="text-[72px] md:text-[104px]" />
                                        {m.ratingCount ? <p className="mt-2 text-[12px] text-cream/70 tabular-nums">{m.ratingCount.toLocaleString()} ratings</p> : null}
                                    </div>
                                    <div className="flex flex-wrap md:justify-end gap-1.5">
                                        <button type="button" tabIndex={active ? 0 : -1} onClick={(e) => { e.stopPropagation(); stage.open(m); }}
                                            className="pill pill-ember h-10">24 matches <ArrowUpRight className="w-4 h-4" /></button>
                                        <TasteActions movie={m} stop compact />
                                    </div>
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>
            <div className="hidden md:flex absolute top-5 left-6 gap-1.5">
                <button type="button" className="round-btn bg-ink/50 backdrop-blur" aria-label="Previous film"
                    onClick={() => { setTouched(true); go(index - 1); }}><ChevronLeft className="w-4 h-4" /></button>
                <button type="button" className="round-btn bg-ink/50 backdrop-blur" aria-label="Next film"
                    onClick={() => { setTouched(true); go(index + 1); }}><ChevronRight className="w-4 h-4" /></button>
                <span className="self-center ml-2 text-[13px] text-cream/80 tabular-nums" aria-live="polite">{index + 1} / {films.length}</span>
            </div>
        </section>
    );
};

export default HeroRail;
