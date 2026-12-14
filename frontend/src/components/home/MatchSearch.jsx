import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Layers } from 'lucide-react';
import { getJSON } from '../../lib/api';
import { cn } from '../../lib/format';
import { useStage } from '../../context/StageContext';

/** "Type a film you love" — pick one and see the 24 films closest to it. */
const MatchSearch = ({ tryFilms = [] }) => {
    const [q, setQ] = useState('');
    const [films, setFilms] = useState([]);
    const [chosen, setChosen] = useState(null);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const stage = useStage();
    const box = useRef(null);

    useEffect(() => {
        const term = q.trim();
        if (term.length < 2 || (chosen && chosen.title === q)) { setFilms([]); return; }
        const ctrl = new AbortController();
        const t = setTimeout(() => {
            getJSON(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
                .then(d => { setFilms((d.films || []).slice(0, 6)); setActive(0); setOpen(true); })
                .catch(() => {});
        }, 150);
        return () => { clearTimeout(t); ctrl.abort(); };
    }, [q, chosen]);

    useEffect(() => {
        const onDoc = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, []);

    const pick = (m) => { setChosen(m); setQ(m.title); setOpen(false); stage.open(m); };
    const submit = (e) => {
        e.preventDefault();
        if (chosen && chosen.title === q) stage.open(chosen);
        else if (films[active]) pick(films[active]);
    };

    return (
        <section className="panel p-3 md:p-4 relative overflow-visible bg-[radial-gradient(70%_120%_at_100%_100%,rgba(15,138,148,.22)_0%,rgba(21,23,24,0)_60%)]">
            <div ref={box} className="relative">
                <form onSubmit={submit} className="flex items-center gap-2 rounded-full bg-cream p-1.5 pl-1.5">
                    <span className="pill h-11 md:h-14 px-4 md:px-6 bg-ink text-cream text-[12px] md:text-[14px]">
                        <Layers className="w-4 h-4 md:w-5 md:h-5" /> <span className="hidden sm:inline">Find matches</span>
                    </span>
                    <input
                        value={q}
                        onChange={(e) => { setQ(e.target.value); setChosen(null); }}
                        onFocus={() => films.length && setOpen(true)}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(films.length - 1, a + 1)); }
                            if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
                            if (e.key === 'Escape') setOpen(false);
                        }}
                        placeholder="Type a film you love…"
                        aria-label="A film you love"
                        className="flex-1 min-w-0 bg-transparent outline-none text-ink placeholder:text-ink/40 text-[18px] md:text-[24px] px-2"
                    />
                    <button type="submit" disabled={!chosen && !films.length}
                        className="pill h-11 md:h-14 px-4 md:px-6 pill-ember text-[12px] md:text-[14px]">
                        24 matches <ArrowUpRight className="w-4 h-4" />
                    </button>
                </form>

                {open && films.length > 0 && (
                    <ul role="listbox" className="absolute z-30 left-0 right-0 top-[calc(100%+8px)] rounded-[20px] bg-panel ring-1 ring-cream/10 p-2 shadow-2xl">
                        {films.map((m, i) => (
                            <li key={m.movieId}>
                                <button type="button" role="option" aria-selected={i === active}
                                    onMouseEnter={() => setActive(i)} onClick={() => pick(m)}
                                    className={cn('w-full flex items-center gap-3 p-1.5 rounded-[14px] text-left', i === active && 'bg-panel-hi')}>
                                    <span className="w-9 h-[54px] rounded-[8px] overflow-hidden bg-panel-hi shrink-0">
                                        {m.posterPath && <img src={m.posterPath} alt="" className="w-full h-full object-cover" />}
                                    </span>
                                    <span className="flex-1 min-w-0">
                                        <span className="block font-medium truncate">{m.title}</span>
                                        <span className="block text-[12px] text-cream/50">{[m.year, m.directors?.[0]].filter(Boolean).join(' · ')}</span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {tryFilms.length > 0 && (
                <div className="mt-3 flex items-center gap-2 scroller px-1">
                    <span className="text-[13px] text-cream/50 shrink-0">Try</span>
                    {tryFilms.map(m => (
                        <button key={m.movieId} type="button" onClick={() => stage.open(m)}
                            className="pill h-10 pl-1 pr-4 normal-case tracking-normal text-[14px] font-medium border border-cream/20 hover:border-ember">
                            <span className="w-8 h-8 rounded-full overflow-hidden bg-panel-hi">
                                {m.posterPath && <img src={m.posterPath} alt="" className="w-full h-full object-cover" />}
                            </span>
                            {m.title}
                        </button>
                    ))}
                </div>
            )}
        </section>
    );
};

export default MatchSearch;
