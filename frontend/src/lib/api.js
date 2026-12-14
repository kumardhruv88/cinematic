// One place that knows how to talk to the Flask API.
export async function getJSON(url, { signal } = {}) {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.json();
}

export async function postJSON(url, body, { signal } = {}) {
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.json();
}

/** Build /api/search?… from a query and explicit filters. */
export function searchUrl(q, f = {}, { limit = 60, facets = true } = {}) {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (f.genres?.length) p.set('genres', f.genres.join(','));
    if (f.year_min) p.set('year_min', f.year_min);
    if (f.year_max) p.set('year_max', f.year_max);
    if (f.lang) p.set('lang', f.lang);
    if (f.runtime_max) p.set('runtime_max', f.runtime_max);
    if (f.min_rating) p.set('min_rating', f.min_rating);
    if (f.sort && f.sort !== 'relevance') p.set('sort', f.sort);
    p.set('limit', limit);
    if (!facets) p.set('facets', '0');
    return `/api/search?${p.toString()}`;
}
