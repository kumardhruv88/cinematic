"""
What's on the streaming services: new, popular and top-rated series and films
per provider (Netflix, Prime Video, Apple TV+, HBO Max, Disney+/JioHotstar…),
by region and genre, live from TMDB's watch-provider data.

TMDB does not publish the day a title was added to a catalogue, so:
  new     — series that premiered in the last 120 days, films released in the last 90
  airing  — series with an episode out in the last 30 days (new seasons included)
  popular — what's most watched on the service right now
  top     — best rated, with enough votes to trust
"""
import datetime
import time
from concurrent.futures import ThreadPoolExecutor

TMDB_LOGO = "https://image.tmdb.org/t/p/w92"
CACHE_TTL = 3 * 60 * 60          # streaming catalogues change daily; 3h is fresh enough

# (key, label, TMDB names it goes by), in display order
SERVICES = [
    ('netflix', 'Netflix', {'netflix'}),
    ('prime', 'Prime Video', {'amazon prime video'}),
    ('apple', 'Apple TV+', {'apple tv', 'apple tv plus', 'apple tv+'}),
    ('max', 'HBO Max', {'max', 'hbo max'}),
    ('disney', 'Disney+', {'disney plus', 'disney+'}),
    ('hotstar', 'JioHotstar', {'jiohotstar', 'disney+ hotstar', 'hotstar'}),
    ('hulu', 'Hulu', {'hulu'}),
    ('paramount', 'Paramount+', {'paramount plus', 'paramount+', 'paramount plus essential', 'paramount+ with showtime'}),
    ('peacock', 'Peacock', {'peacock', 'peacock premium'}),
    ('zee5', 'ZEE5', {'zee5'}),
    ('sonyliv', 'SonyLIV', {'sonyliv', 'sony liv'}),
    ('mubi', 'MUBI', {'mubi'}),
]
REGIONS = {'IN': 'India', 'US': 'United States', 'GB': 'United Kingdom', 'CA': 'Canada', 'AU': 'Australia'}

# One genre list for both kinds; TMDB uses different ids for films and series.
# None = TMDB has no such series genre, so the chip only applies to films.
GENRES = {
    'Action': ('28', '10759'),
    'Adventure': ('12', '10759'),
    'Comedy': ('35', '35'),
    'Crime': ('80', '80'),
    'Drama': ('18', '18'),
    'Thriller': ('53', '80|9648'),
    'Mystery': ('9648', '9648'),
    'Sci-Fi': ('878', '10765'),
    'Fantasy': ('14', '10765'),
    'Horror': ('27', None),
    'Romance': ('10749', None),
    'Animation': ('16', '16'),
    'Documentary': ('99', '99'),
    'Family': ('10751', '10751'),
    'Reality': (None, '10764'),
    'War & Politics': ('10752', '10768'),
}
SORTS = ('new', 'airing', 'popular', 'top')
# Daily talk, news, soaps, kids' and reality shows would otherwise fill every list
# (the Reality genre chip still shows reality).
TV_NOISE = '10763,10767,10766,10762,10764'


class Streaming:
    def __init__(self, service):
        self.svc = service
        self._cache = {}
        # Own pool for fan-out: these jobs wait on work that runs in the service's pool.
        self.pool = ThreadPoolExecutor(max_workers=8)

    # ------------------------------------------------------------------ cache
    def _cached(self, key, fn):
        hit = self._cache.get(key)
        if hit and time.time() - hit[0] < CACHE_TTL:
            return hit[1]
        value = fn()
        if value is not None:
            if len(self._cache) > 2000:
                self._cache.clear()
            self._cache[key] = (time.time(), value)
        return value

    # -------------------------------------------------------------- providers
    def providers(self, region='IN'):
        """The services available in a region, in display order, with TMDB ids and logos."""
        region = region if region in REGIONS else 'IN'

        def load():
            found = {}
            for kind in ('tv', 'movie'):
                d = self.svc._tmdb_get(f'/watch/providers/{kind}', {'watch_region': region}) or {}
                for p in d.get('results', []):
                    found.setdefault(p['provider_name'].strip().lower(), p)
            if not found:
                return None
            out = []
            for key, label, names in SERVICES:
                p = next((found[n] for n in names if n in found), None)
                if p:
                    out.append({'key': key, 'name': label, 'id': p['provider_id'],
                                'logo': f"{TMDB_LOGO}{p['logo_path']}" if p.get('logo_path') else None})
            return out
        return self._cached(('providers', region), load) or []

    def _provider(self, key, region):
        return next((p for p in self.providers(region) if p['key'] == key), None)

    # ---------------------------------------------------------------- listing
    def _discover(self, kind, provider_id, region, sort, genre, page):
        today = datetime.date.today()
        params = {
            'with_watch_providers': provider_id,
            'watch_region': region,
            'with_watch_monetization_types': 'flatrate|free|ads',
            'include_adult': 'false',
            'page': page,
        }
        gid = GENRES.get(genre, (None, None))[0 if kind == 'movie' else 1] if genre else None
        if genre and gid is None:
            return None                      # e.g. "Horror" series: TMDB has no such genre
        if gid:
            params['with_genres'] = gid
        if kind == 'tv' and not gid:
            params['without_genres'] = TV_NOISE
        if sort == 'airing' and kind == 'movie':
            sort = 'new'
        if sort == 'new':
            params['sort_by'] = 'popularity.desc'
            if kind == 'tv':                 # brand-new series
                params['first_air_date.gte'] = (today - datetime.timedelta(days=120)).isoformat()
                params['first_air_date.lte'] = today.isoformat()
            else:
                params['primary_release_date.gte'] = (today - datetime.timedelta(days=90)).isoformat()
                params['primary_release_date.lte'] = today.isoformat()
        elif sort == 'airing':               # new episodes / new seasons this month
            params['sort_by'] = 'popularity.desc'
            params['air_date.gte'] = (today - datetime.timedelta(days=30)).isoformat()
            params['air_date.lte'] = today.isoformat()
            params['vote_count.gte'] = 30
        elif sort == 'top':
            params['sort_by'] = 'vote_average.desc'
            params['vote_count.gte'] = 300 if kind == 'movie' else 150
        else:
            params['sort_by'] = 'popularity.desc'
            params['vote_count.gte'] = 20
        return self.svc._tmdb_get(f'/discover/{kind}', params)

    def _card(self, kind, raw, sort):
        rec = self.svc._normalize_tv_data(raw) if kind == 'tv' else self.svc.normalize_tmdb_movie(raw)
        if not rec or not rec.get('posterPath'):
            return None
        rec['kind'] = kind
        rec['tmdbId'] = raw['id']
        rec['popularity'] = raw.get('popularity', 0)
        date = raw.get('first_air_date') if kind == 'tv' else raw.get('release_date')
        rec['released'] = date or None
        if sort == 'new':
            rec['badge'] = 'New series' if kind == 'tv' else 'New film'
        elif sort == 'airing':
            rec['badge'] = 'New episodes'
        return rec

    def titles(self, provider, region='IN', kind='tv', sort='popular', genre=None, page=1):
        """One page of a service's series or films. Returns {data, page, pages, provider}."""
        region = region if region in REGIONS else 'IN'
        kind = 'movie' if kind == 'movie' else 'tv'
        sort = sort if sort in SORTS else 'popular'
        p = self._provider(provider, region)
        if not p:
            return {'data': [], 'page': 1, 'pages': 0, 'provider': None}

        def load():
            d = self._discover(kind, p['id'], region, sort, genre, page)
            if d is None:
                return {'data': [], 'page': 1, 'pages': 0}
            cards = [c for c in (self._card(kind, r, sort) for r in d.get('results', [])) if c]
            return {'data': cards, 'page': d.get('page', page), 'pages': min(d.get('total_pages', 1), 20)}
        out = self._cached(('titles', provider, region, kind, sort, genre, page), load) or {'data': [], 'page': 1, 'pages': 0}
        return {**out, 'provider': p}

    def overview(self, provider, region='IN'):
        """A service at a glance: what's new (series + films), top series, top films."""
        region = region if region in REGIONS else 'IN'

        def load():
            wanted = [('tv', 'new'), ('movie', 'new'), ('tv', 'airing'), ('tv', 'popular'), ('movie', 'popular')]
            jobs = {k: self.pool.submit(self.titles, provider, region, *k) for k in wanted}
            res = {k: f.result()['data'] for k, f in jobs.items()}
            new = sorted(res[('tv', 'new')] + res[('movie', 'new')], key=lambda r: -r['popularity'])
            return {'new': new[:24], 'airing': res[('tv', 'airing')][:20],
                    'series': res[('tv', 'popular')][:20], 'films': res[('movie', 'popular')][:20]}
        return {**self._cached(('overview', provider, region), load), 'provider': self._provider(provider, region)}

    # -------------------------------------------------------- series for you
    def series_for_you(self, seeds, exclude=(), limit=24):
        """Shows for someone who watched `seeds` (TMDB tv ids, most recent first).

        Each seed's matches are weighted by recency and summed, so a show close to
        several things you watched rises; every pick says which show it came from.
        """
        seeds = [s for s in dict.fromkeys(seeds) if s][:6]
        if not seeds:
            return []
        results = list(self.pool.map(lambda s: self.svc.get_tmdb_similar('tv', s, 24), seeds))
        skip = set(seeds) | set(exclude)
        pool = {}
        for rank, (seed, res) in enumerate(zip(seeds, results)):
            if not res:
                continue
            w = 0.85 ** rank
            for item in res['data']:
                if item['movieId'] in skip:
                    continue
                e = pool.setdefault(item['movieId'], {'item': item, 'score': 0.0, 'from': []})
                e['score'] += w * item['match'] / 100
                e['from'].append(res['source']['title'])
        ranked = sorted(pool.values(), key=lambda e: -e['score'])[:limit]
        out = []
        for e in ranked:
            item = dict(e['item'])
            item['because'] = {'title': e['from'][0]}
            item['why'] = [f"Because you watched {' & '.join(e['from'][:2])}"] + [w for w in item.get('why', []) if not w.startswith('Viewers of')][:2]
            out.append(item)
        return out


def genre_list():
    return [{'name': g, 'movie': m is not None, 'tv': t is not None} for g, (m, t) in GENRES.items()]
