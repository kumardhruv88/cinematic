import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ExternalLink, User, X, Youtube } from 'lucide-react';
import { providerLink } from '../../lib/providers';

export const TrailerModal = ({ videoKey, title, onClose }) => {
    const search = `https://www.youtube.com/results?search_query=${encodeURIComponent((title || '') + ' official trailer')}`;
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/90 backdrop-blur-sm p-4" onClick={onClose}
            role="dialog" aria-modal="true" aria-label={`${title} trailer`}>
            <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
                className="relative w-full max-w-5xl rounded-[24px] overflow-hidden bg-panel ring-2 ring-ember" onClick={e => e.stopPropagation()}>
                {videoKey ? (
                    <div className="aspect-video">
                        <iframe src={`https://www.youtube-nocookie.com/embed/${videoKey}?autoplay=1&rel=0&modestbranding=1`}
                            title={`${title} trailer`} allow="autoplay; encrypted-media; fullscreen" allowFullScreen className="w-full h-full" />
                    </div>
                ) : (
                    <div className="aspect-video flex flex-col items-center justify-center gap-4">
                        <p className="display text-[40px]">No trailer found</p>
                        <a href={search} target="_blank" rel="noopener noreferrer" className="pill pill-ember"><Youtube className="w-4 h-4" /> Search YouTube</a>
                    </div>
                )}
                <div className="flex items-center justify-between px-5 py-3 text-[12px] text-cream/60">
                    <span>Blocked? Open it on YouTube.</span>
                    <a href={videoKey ? `https://www.youtube.com/watch?v=${videoKey}` : search} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-ember hover:text-ember-hi font-semibold"><Youtube className="w-3.5 h-3.5" /> YouTube</a>
                </div>
                <button type="button" onClick={onClose} className="absolute top-3 right-3 round-btn bg-ink/70" aria-label="Close trailer"><X className="w-4 h-4" /></button>
            </motion.div>
        </motion.div>
    );
};

const CastCard = ({ m }) => {
    const [err, setErr] = useState(false);
    return (
        <div className="shrink-0 w-[104px] snap-start text-center">
            <div className="w-[88px] h-[88px] mx-auto rounded-full overflow-hidden bg-panel-hi ring-1 ring-cream/10">
                {m.profile_path && !err
                    ? <img src={m.profile_path} alt="" loading="lazy" onError={() => setErr(true)} className="w-full h-full object-cover" />
                    : <div className="w-full h-full grid place-items-center text-cream/30"><User className="w-7 h-7" /></div>}
            </div>
            <p className="mt-2 text-[13px] font-semibold leading-tight line-clamp-2">{m.name}</p>
            {m.character && <p className="text-[11px] text-cream/50 line-clamp-1 mt-0.5">{m.character}</p>}
        </div>
    );
};

export const CastRow = ({ cast = [] }) => cast.length ? (
    <div className="scroller gap-2">{cast.map((m, i) => <CastCard key={`${m.name}-${i}`} m={m} />)}</div>
) : <p className="text-cream/50 text-[14px]">Cast not available.</p>;

export const Providers = ({ providers, title }) => {
    const all = providers ? [...(providers.flatrate || []), ...(providers.rent || []), ...(providers.buy || [])]
        .filter((p, i, arr) => arr.findIndex(x => x.provider_id === p.provider_id) === i) : [];
    const kind = (p) => providers.flatrate?.some(x => x.provider_id === p.provider_id) ? 'Stream'
        : providers.rent?.some(x => x.provider_id === p.provider_id) ? 'Rent' : 'Buy';
    if (!providers) return <div className="h-14 skeleton rounded-full" />;
    if (!all.length) return (
        <a href={`https://www.justwatch.com/in/search?q=${encodeURIComponent(title)}`} target="_blank" rel="noopener noreferrer"
            className="pill pill-ghost">Check JustWatch <ExternalLink className="w-3.5 h-3.5" /></a>
    );
    return (
        <div className="flex flex-wrap gap-2">
            {all.slice(0, 10).map(p => (
                <a key={p.provider_id} href={providerLink(p, title, providers.link)} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-2.5 pl-1.5 pr-4 h-12 rounded-full bg-panel-hi hover:ring-1 hover:ring-ember transition-shadow">
                    <img src={`https://image.tmdb.org/t/p/w92${p.logo_path}`} alt="" className="w-9 h-9 rounded-full object-cover" />
                    <span className="leading-tight">
                        <span className="block text-[13px] font-semibold">{p.provider_name}</span>
                        <span className="block text-[11px] text-cream/50 uppercase tracking-wider">{kind(p)}</span>
                    </span>
                </a>
            ))}
        </div>
    );
};
