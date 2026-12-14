export const runtime = (mins) => {
    if (!mins) return null;
    const h = Math.floor(mins / 60), m = mins % 60;
    return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
};

export const rating = (r) => (r || r === 0 ? Number(r).toFixed(1) : null);

export const names = (list = [], n = 2) => list.slice(0, n).join(', ');

export const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n ?? ''));

export const cn = (...xs) => xs.filter(Boolean).join(' ');
