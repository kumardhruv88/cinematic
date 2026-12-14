import React from 'react';
import { Link } from 'react-router-dom';

const Footer = () => (
    <footer className="mt-1.5 md:mt-2.5 rounded-[24px] bg-panel px-6 md:px-10 py-10 grid md:grid-cols-[1.4fr_1fr_1fr] gap-8 text-[14px]">
        <div>
            <p className="display text-[56px] md:text-[80px] leading-[0.85] text-ember">Cinematiq</p>
            <p className="mt-4 max-w-[46ch] text-cream/60">
                A hybrid recommender trained on 32 million MovieLens ratings — collaborative filtering, taste embeddings and content, reranked for variety.
            </p>
        </div>
        <nav aria-label="Footer" className="flex flex-col gap-2">
            <p className="text-[12px] uppercase tracking-[0.18em] text-cream/40 font-semibold mb-1">Explore</p>
            {[['/', 'Browse'], ['/discover', 'Discover'], ['/streaming', 'Streaming'], ['/party', 'Watch party'], ['/top50', 'Top 50'], ['/trending', 'Trending'], ['/series', 'Series'], ['/taste', 'Your taste'], ['/how-it-works', 'How it works']]
                .map(([to, l]) => <Link key={to} to={to} className="text-cream/75 hover:text-ember w-fit">{l}</Link>)}
        </nav>
        <div className="text-cream/50 space-y-3">
            <p className="text-[12px] uppercase tracking-[0.18em] text-cream/40 font-semibold">Data</p>
            <p>Ratings and tags from <a className="underline hover:text-cream" href="https://grouplens.org/datasets/movielens/" target="_blank" rel="noopener noreferrer">MovieLens 32M</a> (GroupLens).</p>
            <p>Posters, cast and streaming data from <a className="underline hover:text-cream" href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        </div>
    </footer>
);

export default Footer;
