import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

const STAGES = [
    { n: '01', title: 'Item-to-item neighbours', idea: 'Amazon', body: 'For each of 23,350 films, the 50 films most loved by the same people — cosine over 25M implicit preferences, damped for films with little support.' },
    { n: '02', title: 'Taste vector', idea: 'Netflix', body: '64-dimensional latent factors from a randomized SVD. Your session becomes one vector — the weighted mean of what you opened and loved — matched against every film.' },
    { n: '03', title: 'What a film is', idea: 'Spotify', body: 'Genres, 2M community tags and era, compressed to a content vector, so thin-data titles and niche tastes still get a signal.' },
    { n: '04', title: 'Your signals', idea: 'Session', body: 'Recent films count more (decay 0.85 per step). Loved and watchlisted films count 1.5×. “Not for me” removes a film and pushes its look-alikes down.' },
    { n: '05', title: 'Quality prior', idea: 'Bayesian', body: 'Relevance is weighed against a Bayesian-average rating, so films with a handful of perfect votes never outrank The Godfather. Under 20 ratings, a film is never recommended.' },
    { n: '06', title: 'Diversity', idea: 'MMR', body: 'Maximal Marginal Relevance re-ranks the top 300, so a shelf isn’t six sequels of the same film.' },
];

const RESULTS = [
    ['Popular & acclaimed only', '0.032', '0.023', '4.17'],
    ['Previous model (had seen the test users)', '0.051', '0.044', '3.40'],
    ['CINEMATIQ hybrid', '0.102', '0.079', '3.89'],
];

const HowItWorks = () => {
    const navigate = useNavigate();
    return (
        <div className="space-y-1.5 md:space-y-2.5">
            <section className="relative overflow-hidden rounded-[24px] bg-panel p-6 md:p-12">
                <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(60%_90%_at_100%_0%,rgba(15,138,148,.35)_0%,rgba(21,23,24,0)_70%)]" />
                <p className="relative text-[12px] uppercase tracking-[0.2em] text-ember font-semibold">How it works</p>
                <h1 className="relative display text-[56px] md:text-[128px] mt-4 max-w-[12ch]">Three signals, one shelf</h1>
                <p className="relative mt-6 max-w-[64ch] text-[16px] text-cream/75 leading-relaxed">
                    CINEMATIQ is trained offline on MovieLens 32M — 32 million ratings from 200,000 people — and serves
                    its model as a few compact arrays, so each request is scored in about 6 ms. Every recommendation can say why it’s there.
                </p>
            </section>

            <section className="grid md:grid-cols-2 xl:grid-cols-3 gap-1.5 md:gap-2.5">
                {STAGES.map(s => (
                    <article key={s.n} className="panel p-6 md:p-8 min-h-[260px] flex flex-col">
                        <div className="flex items-start justify-between">
                            <span className="numeral text-[64px] text-ember">{s.n}</span>
                            <span className="pill-sm bg-cream/10 text-cream/70 uppercase tracking-wider">{s.idea}</span>
                        </div>
                        <h2 className="display text-[30px] md:text-[36px] mt-auto pt-8">{s.title}</h2>
                        <p className="mt-3 text-[14px] text-cream/70 leading-relaxed">{s.body}</p>
                    </article>
                ))}
            </section>

            <section className="panel p-6 md:p-12 grid lg:grid-cols-2 gap-10">
                <div>
                    <h2 className="display text-[44px] md:text-[72px]">Reading a mood</h2>
                    <p className="mt-5 text-[15px] text-cream/75 leading-relaxed max-w-[56ch]">
                        Search and Discover read plain language into hard filters — genre, decade, language, runtime, director or actor, exclusions
                        (“nothing scary”) — and a meaning used for ranking: anchor films (“feels like Interstellar”) go through the recommender,
                        and mood words (“uplifting”, “unreliable narrator”) are matched against tags and keywords through an IDF-weighted index.
                    </p>
                    <button type="button" onClick={() => navigate('/discover?q=' + encodeURIComponent('like Interstellar but more emotional'))}
                        className="pill pill-lime mt-6">Try “like Interstellar but more emotional” <ArrowUpRight className="w-4 h-4" /></button>
                </div>
                <div>
                    <h2 className="display text-[44px] md:text-[72px]">Measured</h2>
                    <p className="mt-5 text-[14px] text-cream/70 max-w-[56ch]">
                        3,000 people held out of training entirely. Given their 15 most recent loved films, how many of the next 5 they loved
                        appear in the top 12?
                    </p>
                    <div className="mt-5 overflow-x-auto">
                        <table className="w-full text-[14px] tabular-nums">
                            <thead className="text-left text-cream/50 text-[12px] uppercase tracking-wider">
                                <tr><th className="py-2 pr-4 font-medium">Model</th><th className="py-2 pr-4 font-medium">Recall@12</th><th className="py-2 pr-4 font-medium">NDCG@12</th><th className="py-2 font-medium">Avg rating</th></tr>
                            </thead>
                            <tbody>
                                {RESULTS.map((r, i) => (
                                    <tr key={r[0]} className={i === RESULTS.length - 1 ? 'text-lime font-semibold' : 'text-cream/80'}>
                                        <td className="py-2.5 pr-4 border-t border-cream/10">{r[0]}</td>
                                        <td className="py-2.5 pr-4 border-t border-cream/10">{r[1]}</td>
                                        <td className="py-2.5 pr-4 border-t border-cream/10">{r[2]}</td>
                                        <td className="py-2.5 border-t border-cream/10">{r[3]} / 5</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </section>

            <section className="rounded-[24px] bg-cream text-ink p-6 md:p-12">
                <h2 className="display text-[44px] md:text-[72px]">Private by design</h2>
                <p className="mt-5 max-w-[64ch] text-[15px] leading-relaxed">
                    There are no accounts. Your loved, saved and skipped films live in this browser and travel with each request;
                    the server ranks and forgets. Ratings and tags: MovieLens (GroupLens Research). Posters, cast and streaming: TMDB.
                </p>
            </section>
        </div>
    );
};

export default HowItWorks;
