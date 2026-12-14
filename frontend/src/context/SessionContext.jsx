import React, { createContext, useContext, useState, useEffect } from 'react';

const SessionContext = createContext();

export const useSession = () => useContext(SessionContext);

export const SessionProvider = ({ children }) => {
    const [watchedMovies, setWatchedMovies] = useState(() => {
        const stored = localStorage.getItem('cinematiq_watched');
        return stored ? JSON.parse(stored) : [];
    });

    // myList stores full movie/series objects so we can render them without refetching
    const [myList, setMyList] = useState(() => {
        const stored = localStorage.getItem('cinematiq_mylist');
        return stored ? JSON.parse(stored) : [];
    });

    useEffect(() => {
        localStorage.setItem('cinematiq_watched', JSON.stringify(watchedMovies));
    }, [watchedMovies]);

    useEffect(() => {
        localStorage.setItem('cinematiq_mylist', JSON.stringify(myList));
    }, [myList]);

    // Most recent first: re-opening a title moves it back to the front,
    // so the recommender's recency weighting reflects current taste.
    const addToHistory = (movieId) => {
        setWatchedMovies(prev => [movieId, ...prev.filter(id => id !== movieId)].slice(0, 50));
    };

    const addToMyList = (movie) => {
        setMyList(prev => {
            const exists = prev.some(m => m.movieId === movie.movieId);
            if (exists) return prev;
            return [movie, ...prev];
        });
    };

    const removeFromMyList = (movieId) => {
        setMyList(prev => prev.filter(m => m.movieId !== movieId));
    };

    const isInMyList = (movieId) => myList.some(m => m.movieId === movieId);

    return (
        <SessionContext.Provider value={{
            watchedMovies,
            addToHistory,
            myList,
            addToMyList,
            removeFromMyList,
            isInMyList
        }}>
            {children}
        </SessionContext.Provider>
    );
};
