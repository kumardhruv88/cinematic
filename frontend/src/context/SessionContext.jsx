import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Your taste, kept in this browser (no accounts):
 *   views     — films opened, most recent first (a weak signal)
 *   liked     — "I loved this" (strong positive)
 *   watchlist — saved to watch (positive)  [stored as cinematiq_mylist for older visitors]
 *   skipped   — "not for me" (excluded, and its look-alikes are pushed down)
 * Every request to /api/recommendations carries these; the server stores nothing.
 */
const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

const load = (key, fallback) => {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
};
const save = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage off */ }
};

// Keep only what lists need to render
const slim = (m) => ({
    movieId: m.movieId, title: m.title, year: m.year, posterPath: m.posterPath,
    rating: m.rating, runtime: m.runtime, genres: m.genres, type: m.type,
});

export const SessionProvider = ({ children }) => {
    const [watchedMovies, setWatched] = useState(() => load('cinematiq_watched', []));
    const [myList, setMyList] = useState(() => load('cinematiq_mylist', []));
    const [liked, setLiked] = useState(() => load('cinematiq_liked', []));
    const [skipped, setSkipped] = useState(() => load('cinematiq_skipped', []));

    useEffect(() => save('cinematiq_watched', watchedMovies), [watchedMovies]);
    useEffect(() => save('cinematiq_mylist', myList), [myList]);
    useEffect(() => save('cinematiq_liked', liked), [liked]);
    useEffect(() => save('cinematiq_skipped', skipped), [skipped]);

    // Most recent first: re-opening a title moves it back to the front
    const addToHistory = useCallback((movieId) => {
        setWatched(prev => [movieId, ...prev.filter(id => id !== movieId)].slice(0, 50));
    }, []);

    const has = (list, id) => list.some(m => m.movieId === id);
    const without = (list, id) => list.filter(m => m.movieId !== id);

    const toggleLike = useCallback((m) => {
        setLiked(prev => (has(prev, m.movieId) ? without(prev, m.movieId) : [slim(m), ...prev].slice(0, 300)));
        setSkipped(prev => without(prev, m.movieId));
    }, []);

    const toggleSkip = useCallback((m) => {
        setSkipped(prev => (has(prev, m.movieId) ? without(prev, m.movieId) : [slim(m), ...prev].slice(0, 300)));
        setLiked(prev => without(prev, m.movieId));
        setMyList(prev => without(prev, m.movieId));
    }, []);

    const addToMyList = useCallback((m) => {
        setMyList(prev => (has(prev, m.movieId) ? prev : [slim(m), ...prev]));
        setSkipped(prev => without(prev, m.movieId));
    }, []);
    const removeFromMyList = useCallback((id) => setMyList(prev => without(prev, id)), []);
    const toggleWatchlist = useCallback((m) => {
        setMyList(prev => (has(prev, m.movieId) ? without(prev, m.movieId) : [slim(m), ...prev]));
        setSkipped(prev => without(prev, m.movieId));
    }, []);

    const clearTaste = useCallback(() => {
        setLiked([]); setSkipped([]); setWatched([]);
    }, []);

    const value = useMemo(() => {
        const movieOnly = (list) => list.filter(m => m.type !== 'tv').map(m => m.movieId);
        return {
            watchedMovies, addToHistory,
            myList, addToMyList, removeFromMyList, toggleWatchlist,
            isInMyList: (id) => has(myList, id),
            liked, toggleLike, isLiked: (id) => has(liked, id),
            skipped, toggleSkip, isSkipped: (id) => has(skipped, id),
            clearTaste,
            // Enough signal to personalise?
            tasteActive: liked.length + myList.filter(m => m.type !== 'tv').length + watchedMovies.length > 0,
            tasteCount: liked.length + myList.length,
            // What every recommendation request sends
            recBody: {
                watched: watchedMovies,
                saved: [...movieOnly(liked), ...movieOnly(myList)],
                skipped: movieOnly(skipped),
            },
        };
    }, [watchedMovies, myList, liked, skipped, addToHistory, addToMyList, removeFromMyList,
        toggleWatchlist, toggleLike, toggleSkip, clearTaste]);

    return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};
