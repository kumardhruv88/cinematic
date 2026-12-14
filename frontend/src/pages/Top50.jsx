import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import PosterGrid from '../components/layout/PosterGrid';
import { useHome } from './Home';

/** The 50 best-loved films, by Bayesian average over 32M ratings. */
const Top50 = () => {
    const { data: home } = useHome();
    const navigate = useNavigate();
    const films = home?.top50 || [];
    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="relative overflow-hidden rounded-[24px] min-h-[340px] md:min-h-[400px] p-6 md:p-10 flex flex-col bg-[linear-gradient(180deg,#16A6B1_0%,#0F8A94_30%,#075158_64%,#04272B_100%)]">
                <button type="button" onClick={() => navigate(-1)} aria-label="Back"
                    className="round-btn w-12 h-12 bg-white/10 border border-white/25 text-white hover:bg-white/20"><ArrowLeft className="w-5 h-5" /></button>
                <div className="mt-auto flex flex-col md:flex-row md:items-end md:justify-between gap-6">
                    <h1 className="display text-[96px] md:text-[176px] leading-[0.82]">Top 50</h1>
                    <div className="md:text-left md:max-w-[44ch] pb-2">
                        <p className="text-[16px] font-semibold">{films.length || 50} films</p>
                        <p className="mt-1 text-[15px] text-cream/80">Bayesian average, so a few perfect scores can’t outrank The Godfather</p>
                    </div>
                </div>
            </section>
            <section className="panel p-3 md:p-8">
                <PosterGrid movies={films} loading={!home} ranked />
            </section>
        </div>
    );
};

export default Top50;
