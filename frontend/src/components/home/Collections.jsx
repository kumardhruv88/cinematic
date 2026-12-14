import React from 'react';
import { ArrowDownRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../../lib/format';
import Shelf from '../layout/Shelf';

const GRADIENT = {
    ember: 'linear-gradient(180deg,#5FD3DB 0%,#16A6B1 26%,#0B6870 62%,#031C1F 100%)',
    blood: 'linear-gradient(180deg,#c8102e 0%,#8c0a1f 38%,#3a0410 76%,#120205 100%)',
    citrus: 'linear-gradient(180deg,#eaff8f 0%,#D6FF3D 30%,#7f9a12 66%,#1b2200 100%)',
    lagoon: 'linear-gradient(180deg,#0b0907 0%,#f2c48d 10%,#5fc9b8 30%,#13646b 60%,#041d24 100%)',
};

export const collectionUrl = (c) => {
    const p = new URLSearchParams();
    if (c.q) p.set('q', c.q);
    if (c.genres?.length) p.set('genres', c.genres.join(','));
    if (c.lang) p.set('lang', c.lang);
    if (c.sort) p.set('sort', c.sort);
    p.set('collection', c.id);
    return `/search?${p.toString()}`;
};

/** Sunburst rays, drawn once. */
const Rays = ({ className }) => (
    <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className={className}>
        {Array.from({ length: 22 }, (_, i) => {
            const a = (Math.PI * (i + 0.5)) / 22;
            return <line key={i} x1="50" y1="38" x2={50 + 80 * Math.cos(a)} y2={38 + 80 * Math.sin(a)} stroke="currentColor" strokeWidth="0.25" />;
        })}
    </svg>
);

/** A collection's background, shared with its results banner. */
export const Ground = ({ look, backdrop }) => {
    if (look === 'smear' || look === 'ink') return (
        <>
            {backdrop && <img src={backdrop} alt="" aria-hidden="true" className={cn('absolute inset-0 w-full h-full object-cover', look === 'smear' ? 'grayscale contrast-125' : 'opacity-70')} />}
            <div aria-hidden="true" className={cn('absolute inset-0', look === 'smear' ? 'bg-ember mix-blend-multiply' : 'bg-[linear-gradient(180deg,rgba(10,11,12,.2),rgba(10,11,12,.92))]')} />
            {look === 'smear' && <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,11,12,0)_40%,rgba(10,11,12,.85)_100%)]" />}
        </>
    );
    if (look === 'paper') return (
        <>
            <div aria-hidden="true" className="absolute inset-0 bg-cream" />
            {backdrop && <img src={backdrop} alt="" aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[34%] w-full object-cover grayscale" />}
        </>
    );
    return (
        <>
            <div aria-hidden="true" className="absolute inset-0" style={{ background: GRADIENT[look] || GRADIENT.ember }} />
            {(look === 'ember' || look === 'blood') && <Rays className="absolute inset-0 w-full h-full text-cream/25" />}
        </>
    );
};

export const inkFor = (look) => (look === 'paper' || look === 'citrus' ? 'text-ink' : 'text-cream');

const Tile = ({ c, onOpen }) => {
    const backdrop = c.films?.find(f => f.backdropPath)?.backdropPath;
    const words = c.title.split(' ');
    const lines = words.length > 2 ? [words.slice(0, -1).join(' '), words.at(-1)] : words.length === 2 ? words : [c.title];
    const ink = inkFor(c.look);
    return (
        <button type="button" onClick={() => onOpen(c)} aria-label={`${c.title}, ${c.total?.toLocaleString()} films`}
            className="group relative shrink-0 snap-start overflow-hidden rounded-[16px] text-left w-[264px] sm:w-[300px] lg:w-[320px] aspect-square flex flex-col p-4 [container-type:inline-size]">
            <Ground look={c.look} backdrop={backdrop} />
            <h3 className={cn('relative display', ink)} style={{ fontSize: lines.some(l => l.length > 9) ? '15cqw' : '19cqw' }}>
                {lines.map((l, i) => <span key={i} className="block" style={{ paddingLeft: i % 2 ? '22%' : 0 }}>{l}</span>)}
            </h3>
            <ol className={cn('relative mt-auto grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[12px]',
                ink === 'text-ink' ? 'text-ink/80' : 'text-cream/85', c.look === 'paper' && 'mb-[36%]')}>
                {(c.films || []).slice(0, 4).map(f => (
                    <li key={f.movieId} className="contents">
                        <span className="truncate">{f.title}</span><span className="tabular-nums">{f.year}</span>
                    </li>
                ))}
            </ol>
            <span className={cn('relative mt-3 flex items-end justify-between text-[12px] font-medium', c.look === 'paper' ? 'text-cream' : ink)}>
                <span className="tabular-nums">{c.total?.toLocaleString()} films</span>
                <ArrowDownRight className="w-6 h-6 transition-transform group-hover:translate-x-0.5 group-hover:translate-y-0.5" strokeWidth={1.25} />
            </span>
        </button>
    );
};

const Collections = ({ collections = [] }) => {
    const navigate = useNavigate();
    if (!collections.length) return null;
    return (
        <Shelf title="Collections" aside="Searches, set as covers">
            {collections.map(c => <Tile key={c.id} c={c} onOpen={(col) => navigate(collectionUrl(col))} />)}
        </Shelf>
    );
};

export default Collections;
