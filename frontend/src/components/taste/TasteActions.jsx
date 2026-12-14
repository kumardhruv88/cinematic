import React from 'react';
import { Bookmark, Heart, ThumbsDown } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { cn } from '../../lib/format';

/** Like · Not for me · Watchlist — the signals the recommender learns from. */
const TasteActions = ({ movie, compact = false, stop = false, className }) => {
    const { isLiked, toggleLike, isSkipped, toggleSkip, isInMyList, toggleWatchlist } = useSession();
    if (!movie) return null;
    const liked = isLiked(movie.movieId), skipped = isSkipped(movie.movieId), saved = isInMyList(movie.movieId);
    const wrap = (fn) => (e) => { if (stop) e.stopPropagation(); fn(movie); };
    // Love / Not for me train the film recommender (MovieLens ids); a series can only be saved.
    const isTv = movie.type === 'tv' || movie.type === 'tmovie';

    return (
        <div className={cn('flex flex-wrap gap-1.5', className)}>
            {!isTv && <button type="button" onClick={wrap(toggleLike)} aria-pressed={liked}
                className={cn('pill h-10', liked ? 'pill-lime' : 'pill-ghost')}>
                <Heart className={cn('w-4 h-4', liked && 'fill-ink')} /> {!compact && (liked ? 'Loved' : 'Love it')}
            </button>}
            <button type="button" onClick={wrap(toggleWatchlist)} aria-pressed={saved} aria-label="Watchlist"
                className={cn(compact ? 'round-btn w-10 h-10' : 'pill h-10', saved ? 'bg-cream text-ink border-cream' : compact ? '' : 'pill-ghost')}>
                <Bookmark className={cn('w-4 h-4', saved && 'fill-ink')} /> {!compact && (saved ? 'Saved' : 'Watchlist')}
            </button>
            {!isTv && <button type="button" onClick={wrap(toggleSkip)} aria-pressed={skipped} aria-label="Not for me"
                className={cn('round-btn w-10 h-10', skipped && 'bg-ember text-white border-ember')}>
                <ThumbsDown className="w-4 h-4" />
            </button>}
        </div>
    );
};

export default TasteActions;
