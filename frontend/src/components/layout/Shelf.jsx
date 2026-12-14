import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/format';

/**
 * A titled panel with one horizontal row: big condensed title, a note beside it,
 * "Show all" and paging arrows. Children are the row's items.
 */
const Shelf = ({ title, aside, controls, onShowAll, children, className, id, accent }) => {
    const row = useRef(null);
    const [edges, setEdges] = useState({ start: true, end: false });

    const measure = useCallback(() => {
        const el = row.current;
        if (!el) return;
        setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
    }, []);

    useEffect(() => {
        measure();
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [measure, children]);

    const page = (dir) => {
        const el = row.current;
        if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' });
    };

    return (
        <section id={id} className={cn('panel py-6 md:py-8 scroll-mt-28', className)}>
            <header className="px-5 md:px-9 mb-5 md:mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <div className="flex items-end gap-x-4 gap-y-1 flex-wrap min-w-0">
                    <h2 className={cn('display text-[44px] md:text-[64px]', accent)}>{title}</h2>
                    {aside && <p className="pb-1 text-[15px] md:text-[17px] text-cream/60">{aside}</p>}
                </div>
                <div className="flex items-center gap-2">
                    {controls}
                    {onShowAll && (
                        <button type="button" onClick={onShowAll} className="pill pill-ghost">
                            Show all <ArrowUpRight className="w-4 h-4" />
                        </button>
                    )}
                    <button type="button" className="round-btn hidden sm:inline-flex" aria-label="Scroll left"
                        disabled={edges.start} onClick={() => page(-1)}><ChevronLeft className="w-4 h-4" /></button>
                    <button type="button" className="round-btn hidden sm:inline-flex" aria-label="Scroll right"
                        disabled={edges.end} onClick={() => page(1)}><ChevronRight className="w-4 h-4" /></button>
                </div>
            </header>
            <div ref={row} onScroll={measure} className="scroller gap-3 px-5 md:px-9 scroll-px-5 md:scroll-px-9">
                {children}
            </div>
        </section>
    );
};

export default Shelf;
