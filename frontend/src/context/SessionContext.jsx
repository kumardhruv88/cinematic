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
    // Series you opened (TMDB ids) — seeds "Series for you"
    const [seenSeries, setSeenSeries] = useState(() => load('cinematiq_tvseen', []));
    // Streaming services you pay for, and where you watch from
    const [services, setServices] = useState(() => load('cinematiq_services', null));
    const [region, setRegion] = useState(() => load('cinematiq_region', 'IN'));

    useEffect(() => save('cinematiq_watched', watchedMovies), [watchedMovies]);
    useEffect(() => save('cinematiq_mylist', myList), [myList]);
    useEffect(() => save('cinematiq_liked', liked), [liked]);
    useEffect(() => save('cinematiq_skipped', skipped), [skipped]);
    useEffect(() => save('cinematiq_tvseen', seenSeries), [seenSeries]);
    useEffect(() => save('cinematiq_services', services), [services]);
    useEffect(() => save('cinematiq_region', region), [region]);

    const addSeenSeries = useCallback((s) => {
        if (!s?.movieId) return;
        setSeenSeries(prev => [slim({ ...s, type: 'tv' }), ...prev.filter(x => x.movieId !== s.movieId)].slice(0, 40));
    }, []);
    const removeSeenSeries = useCallback((id) => setSeenSeries(prev => prev.filter(x => x.movieId !== id)), []);
    const toggleService = useCallback((key, all) => {
        setServices(prev => {
            const cur = prev || all;
            return cur.includes(key) ? cur.filter(k => k !== key) : [...cur, key];
        });
    }, []);
    // Bulk-add from a Letterboxd / IMDb import: loved, so-so (history) and disliked
    const importTaste = useCallback(({ loved = [], seen = [], disliked = [] }) => {
        const lovedIds = new Set(loved.map(m => m.movieId));
        const dislikedIds = new Set(disliked.map(m => m.movieId));
        setLiked(prev => [...loved.map(slim), ...prev.filter(m => !lovedIds.has(m.movieId) && !dislikedIds.has(m.movieId))].slice(0, 300));
        setSkipped(prev => [...disliked.map(slim), ...prev.filter(m => !dislikedIds.has(m.movieId) && !lovedIds.has(m.movieId))].slice(0, 300));
        setWatched(prev => [...new Set([...seen.map(m => m.movieId), ...prev])].slice(0, 50));
    }, []);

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
        setLiked([]); setSkipped([]); setWatched([]); setSeenSeries([]);
    }, []);

    const value = useMemo(() => {
        // Only MovieLens films train the recommender (series and brand-new films use TMDB ids)
        const isFilm = (m) => !m.type || m.type === 'movie';
        const movieOnly = (list) => list.filter(isFilm).map(m => m.movieId);
        return {
            watchedMovies, addToHistory,
            myList, addToMyList, removeFromMyList, toggleWatchlist,
            isInMyList: (id) => has(myList, id),
            liked, toggleLike, isLiked: (id) => has(liked, id),
            skipped, toggleSkip, isSkipped: (id) => has(skipped, id),
            clearTaste, importTaste,
            seenSeries, addSeenSeries, removeSeenSeries,
            services, setServices, toggleService, region, setRegion,
            // Enough signal to personalise?
            tasteActive: liked.length + myList.filter(isFilm).length + watchedMovies.length > 0,
            tasteCount: liked.length + myList.length,
            // What every recommendation request sends
            recBody: {
                watched: watchedMovies,
                saved: [...movieOnly(liked), ...movieOnly(myList)],
                skipped: movieOnly(skipped),
            },
        };
    }, [watchedMovies, myList, liked, skipped, seenSeries, services, region, addToHistory, addToMyList, removeFromMyList,
        toggleWatchlist, toggleLike, toggleSkip, clearTaste, importTaste, addSeenSeries, removeSeenSeries, toggleService]);

    return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};
