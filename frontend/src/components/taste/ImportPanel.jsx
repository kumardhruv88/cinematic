import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { postJSON } from '../../lib/api';
import { useSession } from '../../context/SessionContext';

/* A small RFC 4180 CSV reader: quoted fields, escaped quotes, CRLF. */
const parseCSV = (text) => {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
            else if (c === '"') quoted = false;
            else field += c;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field); field = '';
            if (row.some(v => v !== '')) rows.push(row);
            row = [];
        } else field += c;
    }
    row.push(field);
    if (row.some(v => v !== '')) rows.push(row);
    return rows;
};

/** Letterboxd (ratings.csv, watched.csv, diary.csv) or IMDb (ratings.csv) → [{title, year, imdb, rating /10}] */
export const readExport = (text) => {
    const [head, ...rows] = parseCSV(text.replace(/^\uFEFF/, ''));
    if (!head) return { items: [], source: null };
    const col = (name) => head.findIndex(h => h.trim().toLowerCase() === name);
    if (col('const') >= 0 && col('your rating') >= 0) {
        const [c, r, t, y, type] = ['const', 'your rating', 'title', 'year', 'title type'].map(col);
        return {
            source: 'IMDb',
            items: rows.filter(x => type < 0 || /movie|tvmovie|video/i.test(x[type] || 'movie'))
                .map(x => ({ imdb: x[c], title: x[t], year: x[y], rating: x[r] ? Number(x[r]) : null })),
        };
    }
    if (col('name') >= 0 && col('year') >= 0) {
        const [n, y, r] = ['name', 'year', 'rating'].map(col);
        return {
            source: 'Letterboxd',
            items: rows.map(x => ({ title: x[n], year: x[y], rating: r >= 0 && x[r] ? Number(x[r]) * 2 : null })).reverse(),
        };
    }
    return { items: [], source: null };
};

/** Bring your history from Letterboxd or IMDb so recommendations start warm. */
const ImportPanel = () => {
    const { importTaste } = useSession();
    const input = useRef(null);
    const [state, setState] = useState({ status: 'idle' });

    const onFile = async (file) => {
        if (!file) return;
        setState({ status: 'reading' });
        try {
            const { items, source } = readExport(await file.text());
            if (!source || !items.length) {
                setState({ status: 'error', message: 'That doesn’t look like a Letterboxd or IMDb export.' });
                return;
            }
            const res = await postJSON('/api/import', { items: items.slice(0, 5000) });
            const loved = [], seen = [], disliked = [];
            res.matched.forEach(m => {
                if (m.yourRating == null) seen.push(m);
                else if (m.yourRating >= 7) loved.push(m);
                else if (m.yourRating <= 4) disliked.push(m);
                else seen.push(m);
            });
            importTaste({ loved, seen, disliked });
            setState({ status: 'done', source, total: res.total, matched: res.matched.length, loved: loved.length, disliked: disliked.length, seen: seen.length });
        } catch {
            setState({ status: 'error', message: 'Import failed — try again.' });
        } finally {
            if (input.current) input.current.value = '';
        }
    };

    return (
        <section className="panel p-5 md:p-8 grid md:grid-cols-[1fr_auto] gap-6 items-center">
            <div>
                <h2 className="display text-[36px] md:text-[48px]">Import your ratings</h2>
                <p className="mt-2 max-w-[62ch] text-[14px] text-cream/65">
                    Letterboxd: Settings → Import & Export → Export your data, then pick <span className="text-cream">ratings.csv</span> (or watched.csv).
                    IMDb: Your ratings → ⋯ → Export. Films you rated 3.5★ / 7 or more become loves, 2★ / 4 or less become “not for me”, the rest count as watched.
                    The file is read in your browser; only titles and ratings are sent to be matched.
                </p>
                {state.status === 'done' && (
                    <p className="mt-3 text-[14px] text-lime">
                        {state.source}: matched {state.matched} of {state.total} — {state.loved} loved, {state.disliked} not for me, {state.seen} watched.
                    </p>
                )}
                {state.status === 'error' && <p className="mt-3 text-[14px] text-cream/80">{state.message}</p>}
            </div>
            <div>
                <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
                <button type="button" onClick={() => input.current?.click()} disabled={state.status === 'reading'} className="pill pill-ember h-12 px-6">
                    <Upload className="w-4 h-4" /> {state.status === 'reading' ? 'Matching…' : 'Choose CSV'}
                </button>
            </div>
        </section>
    );
};

export default ImportPanel;
