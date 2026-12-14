import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Search, Sparkles, User, Film, Globe2, CalendarDays, Tag, Heart } from 'lucide-react';
import { getJSON } from '../../lib/api';
import { cn } from '../../lib/format';
import { useSession } from '../../context/SessionContext';
import { useStage } from '../../context/StageContext';
import VoiceSearch from '../common/VoiceSearch';

const NAV = [
    { to: '/', label: 'Browse', end: true },
    { to: '/discover', label: 'Discover' },
    { to: '/streaming', label: 'Streaming' },
    { to: '/top50', label: 'Top 50' },
    { to: '/trending', label: 'Trending' },
    { to: '/series', label: 'Series' },
    { to: '/party', label: 'Watch party' },
    { to: '/how-it-works', label: 'How it works' },
];

const KIND_ICON = { genre: Film, language: Globe2, era: CalendarDays, person: User, mood: Tag, like: Sparkles };

export const Logo = () => (
    <span className="flex items-center gap-2.5">
        <span aria-hidden="true" className="relative w-8 h-8 rounded-[9px] bg-ink grid place-items-center">
            <span className="absolute left-[7px] top-[8px] w-[6px] h-[16px] rounded-[2px] bg-ember" />
            <span className="absolute left-[15px] top-[8px] w-[10px] h-[16px] rounded-[2px] bg-ember/45" />
            <span className="absolute left-[17px] top-[13px] w-[6px] h-[6px] rounded-full bg-lime" />
        </span>
        <span className="text-[19px] font-extrabold tracking-[0.06em] [font-stretch:80%] text-white">CINEMATIQ</span>
    </span>
);

/** Where a suggestion leads. */
export const categoryUrl = (c) => {
    if (c.kind === 'genre') return `/search?genres=${encodeURIComponent(c.label)}`;
    if (c.kind === 'language' && c.value) return `/search?lang=${c.value}&sort=rating`;
    return `/search?q=${encodeURIComponent(c.label)}`;
};

const CommandSearch = () => {
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(false);
    const [data, setData] = useState(null);
    const [active, setActive] = useState(-1);
    const navigate = useNavigate();
    const stage = useStage();
    const box = useRef(null);
    const location = useLocation();

    useEffect(() => { setOpen(false); }, [location.pathname, location.search]);

    useEffect(() => {
        const term = q.trim();
        if (term.length < 2) { setData(null); return; }
        const ctrl = new AbortController();
        const t = setTimeout(() => {
            getJSON(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
                .then(d => { setData(d); setActive(-1); })
                .catch(() => {});
        }, 160);
        return () => { clearTimeout(t); ctrl.abort(); };
    }, [q]);

    useEffect(() => {
        const onDoc = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, []);

    const items = [
        ...(data?.categories || []).map(c => ({ type: 'cat', c })),
        ...(data?.films || []).map(m => ({ type: 'film', m })),
    ];

    const go = (text) => {
        const term = (text ?? q).trim();
        if (!term) return;
        setOpen(false);
        navigate(`/search?q=${encodeURIComponent(term)}`);
    };
    const choose = (it) => {
        setOpen(false);
        if (it.type === 'film') { setQ(''); stage.open(it.m); }
        else navigate(categoryUrl(it.c));
    };

    const onKey = (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(a => Math.min(items.length - 1, a + 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(-1, a - 1)); }
        else if (e.key === 'Enter') { e.preventDefault(); active >= 0 && items[active] ? choose(items[active]) : go(); }
        else if (e.key === 'Escape') setOpen(false);
    };

    return (
        <div ref={box} className="relative flex-1 min-w-0">
            <form role="search" onSubmit={(e) => { e.preventDefault(); go(); }}
                className="flex items-center h-11 rounded-full bg-black/20 pl-4 pr-1.5 gap-2 ring-1 ring-white/15 focus-within:ring-white/50">
                <Search className="w-4 h-4 text-white/70 shrink-0" aria-hidden="true" />
                <input
                    value={q}
                    onChange={(e) => { setQ(e.target.value); setOpen(true); }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={onKey}
                    placeholder='Search a film, or "korean thrillers", "90s horror"…'
                    aria-label="Search films"
                    aria-expanded={open && items.length > 0}
                    className="field text-[14px] text-cream min-w-0"
                />
                <VoiceSearch onSearch={(t) => { setQ(t); go(t); }} className="w-8 h-8 text-cream/70 hover:text-cream" />
            </form>

            {open && items.length > 0 && (
                <div role="listbox" className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-[20px] bg-panel ring-1 ring-cream/10 shadow-2xl p-2">
                    {items.map((it, i) => it.type === 'cat' ? (
                        <button key={`c-${i}`} type="button" role="option" aria-selected={active === i}
                            onMouseEnter={() => setActive(i)} onClick={() => choose(it)}
                            className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-[14px] text-left', active === i && 'bg-panel-hi')}>
                            {React.createElement(KIND_ICON[it.c.kind] || Tag, { className: 'w-4 h-4 text-ember-hi shrink-0' })}
                            <span className="flex-1 text-[14px]">{it.c.label}</span>
                            <span className="text-[11px] uppercase tracking-wider text-cream/40">{it.c.sublabel || it.c.kind}</span>
                        </button>
                    ) : (
                        <button key={`f-${it.m.movieId}`} type="button" role="option" aria-selected={active === i}
                            onMouseEnter={() => setActive(i)} onClick={() => choose(it)}
                            className={cn('w-full flex items-center gap-3 px-2 py-1.5 rounded-[14px] text-left', active === i && 'bg-panel-hi')}>
                            <span className="w-9 h-[54px] rounded-[8px] overflow-hidden bg-panel-hi shrink-0">
                                {it.m.posterPath && <img src={it.m.posterPath} alt="" className="w-full h-full object-cover" />}
                            </span>
                            <span className="flex-1 min-w-0">
                                <span className="block text-[14px] font-medium truncate">{it.m.title}</span>
                                <span className="block text-[12px] text-cream/50">{[it.m.year, it.m.directors?.[0]].filter(Boolean).join(' · ')}</span>
                            </span>
                            <span className="text-[11px] uppercase tracking-wider text-lime">Matches</span>
                        </button>
                    ))}
                    <button type="button" onClick={() => go()} className="w-full mt-1 px-3 py-2.5 rounded-[14px] text-left text-[13px] text-cream/60 hover:bg-panel-hi">
                        Search everything for “{q.trim()}” →
                    </button>
                </div>
            )}
        </div>
    );
};

const TopBar = () => {
    const { tasteCount } = useSession();
    return (
        <header className="sticky top-1.5 md:top-4 z-40 mb-1.5 md:mb-2.5">
            <div className="rounded-[22px] bg-ember px-3 md:px-4 py-3 flex flex-wrap lg:flex-nowrap items-center gap-x-3 gap-y-3 shadow-[0_10px_30px_-12px_rgba(0,0,0,.6)]">
                <NavLink to="/" aria-label="CINEMATIQ home" className="shrink-0 pl-1"><Logo /></NavLink>
                <nav aria-label="Main" className="order-3 lg:order-none w-full lg:w-auto scroller gap-1">
                    {NAV.map(n => (
                        <NavLink key={n.to} to={n.to} end={n.end}
                            className={({ isActive }) => cn('pill h-11 shrink-0', isActive ? 'bg-white text-ink' : 'bg-white/10 text-white hover:bg-white/20')}>
                            {n.label}
                        </NavLink>
                    ))}
                </nav>
                <CommandSearch />
                <NavLink to="/taste"
                    className={({ isActive }) => cn('pill h-11 pl-1.5 pr-4 shrink-0', isActive ? 'bg-white text-ink' : 'bg-white/10 text-white hover:bg-white/20')}>
                    <span className={cn('w-8 h-8 rounded-full grid place-items-center', tasteCount ? 'bg-lime text-ink' : 'border border-dashed border-current')}>
                        {tasteCount ? <span className="text-[12px] font-bold">{tasteCount}</span> : <Heart className="w-3.5 h-3.5" />}
                    </span>
                    Taste
                </NavLink>
            </div>
        </header>
    );
};

export default TopBar;
