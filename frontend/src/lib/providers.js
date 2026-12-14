// Deep links into streaming services (search pages), falling back to TMDB/JustWatch
export const providerLink = (provider, title, tmdbLink) => {
    const name = (provider.provider_name || '').toLowerCase();
    const q = encodeURIComponent(title);
    if (name.includes('netflix')) return `https://www.netflix.com/search?q=${q}`;
    if (name.includes('amazon') || name.includes('prime')) return `https://www.amazon.com/s?k=${q}&i=instant-video`;
    if (name.includes('disney')) return `https://www.disneyplus.com/search/${q}`;
    if (name.includes('apple')) return `https://tv.apple.com/search?term=${q}`;
    if (name.includes('hotstar')) return `https://www.hotstar.com/in/search?q=${q}`;
    if (name.includes('jio')) return `https://www.jiocinema.com/search/${q}`;
    if (name.includes('zee')) return `https://www.zee5.com/search?q=${q}`;
    if (name.includes('youtube')) return `https://www.youtube.com/results?search_query=${q}+full+movie`;
    return tmdbLink || `https://www.justwatch.com/in/search?q=${q}`;
};
