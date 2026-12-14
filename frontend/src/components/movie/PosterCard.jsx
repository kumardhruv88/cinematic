import React, { memo, useState } from 'react';
import { Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useStage } from '../../context/StageContext';
import { cn, rating, runtime } from '../../lib/format';

const WIDTH = {
    sm: 'w-[116px]',
    md: 'w-[150px] sm:w-[172px] lg:w-[196px]',
    fill: 'w-full',
};

/** The number struck large in the corner: a rating out of 10, or a match %. */
export const Figure = ({ movie, kind = 'rating', className }) => {
    const v = kind === 'match' ? movie.match : rating(movie.rating);
    if (v == null) return null;
    return (
        <span className={cn('numeral inline-flex items-start text-cream [text-shadow:0_1px_14px_rgba(0,0,0,.55)]', className)}>
            {v}
            {kind === 'match'
                ? <span className="text-[0.36em] font-normal tracking-normal ml-[0.05em] mt-[0.04em] text-lime">%</span>
                : <Star className="w-[0.28em] h-[0.28em] ml-[0.08em] mt-[0.06em] fill-ember text-ember" />}
        </span>
    );
};

/** No artwork: the title, set on an ember-to-ink ground. */
const NoArt = ({ title }) => (
    <div className="absolute inset-0 flex items-end p-4 pb-20 bg-[linear-gradient(160deg,#0F8A94_0%,#06393E_55%,#0A0B0C_100%)]">
        <span className="display text-[26px] text-cream/90 break-words">{title}</span>
    </div>
);

/**
 * A film as a card. Clicking a film opens its match stage; a series opens its page.
 * figure: 'rating' | 'match' | 'none'.  badge: a rank disc in the top-left.
 */
const PosterCard = ({ movie, figure = 'rating', badge, size = 'md', className, onSelect, note }) => {
    const [failed, setFailed] = useState(false);
    const stage = useStage();
    const navigate = useNavigate();
    if (!movie) return null;
    const isTv = movie.type === 'tv';
    const src = movie.posterPath && !failed ? movie.posterPath : null;

    const open = () => {
        if (onSelect) return onSelect(movie);
        if (isTv) return navigate(`/series/${movie.movieId}`);
        stage.open(movie);
    };

    const label = [movie.title, movie.year,
        figure === 'match' && movie.match != null ? `${movie.match}% match` : null,
        figure === 'rating' && movie.rating ? `rated ${rating(movie.rating)} of 10` : null].filter(Boolean).join(', ');

    return (
        <button
            type="button"
            onClick={open}
            aria-label={label}
            className={cn(
                'group relative shrink-0 snap-start overflow-hidden text-left bg-panel-hi aspect-[2/3]',
                size === 'sm' ? 'rounded-[12px]' : 'rounded-[18px]',
                WIDTH[size], className,
            )}
        >
            {src
                ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)}
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                : <NoArt title={movie.title} />}

            <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(10,11,12,.5)_0%,rgba(10,11,12,0)_24%,rgba(10,11,12,0)_44%,rgba(10,11,12,.84)_70%,rgba(10,11,12,.97)_100%)]" />
            {figure !== 'none' && (
                <span aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(85%_45%_at_100%_0%,rgba(10,11,12,.62)_0%,rgba(10,11,12,0)_75%)]" />
            )}

            {badge != null && (
                <span className={cn('absolute top-2.5 left-2.5 grid place-items-center rounded-full font-bold tabular-nums',
                    typeof badge === 'string' ? 'h-8 px-3.5 bg-cream text-ink text-[11px] uppercase tracking-wider'
                        : size === 'sm' ? 'w-5 h-5 text-[10px] bg-ember text-white' : 'min-w-7 h-7 px-1.5 text-[12px] bg-ember text-white')}>
                    {badge}
                </span>
            )}

            {figure !== 'none' && (
                <Figure movie={movie} kind={figure}
                    className={cn('absolute top-2.5 right-3', size === 'sm' ? 'text-[22px]' : 'text-[34px] lg:text-[40px]')} />
            )}

            <span className={cn('absolute inset-x-0 bottom-0 flex flex-col', size === 'sm' ? 'p-2' : 'p-3.5')}>
                {note && <span className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-lime line-clamp-1">{note}</span>}
                <span className={cn('font-semibold leading-[1.15] line-clamp-2 text-cream', size === 'sm' ? 'text-[11px]' : 'text-[15px]')}>
                    {movie.title}
                </span>
                {size !== 'sm' && (
                    <span className="mt-2 flex gap-1">
                        {movie.year && <span className="pill-sm border border-cream/30 text-cream/90">{movie.year}</span>}
                        {movie.runtime ? <span className="pill-sm border border-cream/30 text-cream/90">{runtime(movie.runtime)}</span> : null}
                        {isTv && <span className="pill-sm bg-cream/15 text-cream/90">Series</span>}
                    </span>
                )}
            </span>

            <span aria-hidden="true" className={cn('absolute inset-0 ring-1 ring-inset ring-cream/10 group-hover:ring-ember transition-[box-shadow]',
                size === 'sm' ? 'rounded-[12px]' : 'rounded-[18px]')} />
        </button>
    );
};

export default memo(PosterCard);
