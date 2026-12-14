import React, { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Play } from 'lucide-react';
import { getJSON } from '../../lib/api';
import { cn } from '../../lib/format';
import { TrailerModal } from './Extras';

/** Where a title's trailer lives on TMDB: a series, or a film by its TMDB id. */
export const tmdbRef = (m) => (m?.type === 'tv'
    ? { kind: 'tv', id: m.tmdbId || m.movieId }
    : { kind: 'movie', id: m?.tmdbId || (m?.type === 'tmovie' ? m.movieId : null) });

/** "▶ Trailer" for any film or series; fetches the key only when pressed. */
const TrailerButton = ({ movie, className, label = 'Trailer' }) => {
    const [open, setOpen] = useState(false);
    const [key, setKey] = useState(undefined);
    const { kind, id } = tmdbRef(movie);
    if (!id) return null;
    const play = async (e) => {
        e.stopPropagation();
        setOpen(true);
        if (key === undefined) {
            try {
                const d = await getJSON(`/api/tmdb/${kind}/${id}/videos`);
                setKey(d.data?.[0]?.key || null);
            } catch { setKey(null); }
        }
    };
    return (
        <>
            <button type="button" onClick={play} className={cn('pill', className)} aria-label={`${label}: ${movie.title}`}>
                <Play className="w-3.5 h-3.5 fill-current" /> {label}
            </button>
            <AnimatePresence>
                {open && key !== undefined && <TrailerModal videoKey={key} title={movie.title} onClose={() => setOpen(false)} />}
            </AnimatePresence>
        </>
    );
};

export default TrailerButton;
