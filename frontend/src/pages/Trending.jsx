import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { getJSON } from '../lib/api';
import PosterGrid from '../components/layout/PosterGrid';

const Trending = () => {
    const { data, isLoading } = useQuery({
        queryKey: ['trending', 60],
        queryFn: () => getJSON('/api/trending?limit=60').then(d => d.data || []),
        staleTime: 60 * 60 * 1000,
    });
    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="relative overflow-hidden rounded-[24px] p-6 md:p-12 min-h-[300px] flex flex-col justify-end bg-[linear-gradient(180deg,#0b0907_0%,#f2c48d_10%,#5fc9b8_34%,#13646b_66%,#041d24_100%)]">
                <h1 className="display text-[88px] md:text-[180px]">Trending</h1>
                <p className="mt-4 max-w-[60ch] text-[15px] text-cream/85">
                    Well loved, widely seen and watched a lot lately — spread across tastes so it isn’t one genre wall.
                </p>
            </section>
            <section className="panel p-3 md:p-5">
                <PosterGrid movies={data || []} loading={isLoading} />
            </section>
        </div>
    );
};

export default Trending;
