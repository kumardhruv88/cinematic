import React from 'react';
import PosterCard from '../movie/PosterCard';

export const RowSkeleton = ({ n = 8 }) => (
    <>
        {Array.from({ length: n }, (_, i) => (
            <div key={i} className="skeleton shrink-0 w-[150px] sm:w-[172px] lg:w-[196px] aspect-[2/3]" />
        ))}
    </>
);

/** A responsive wall of posters. */
const PosterGrid = ({ movies = [], loading, figure = 'rating', ranked = false, notes, skeleton = 18 }) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
        {loading
            ? Array.from({ length: skeleton }, (_, i) => <div key={i} className="skeleton aspect-[2/3]" />)
            : movies.map((m, i) => (
                <PosterCard key={`${m.type || 'm'}-${m.movieId}`} movie={m} size="fill" figure={figure}
                    badge={ranked ? i + 1 : undefined} note={notes ? notes(m) : undefined} />
            ))}
    </div>
);

export default PosterGrid;
