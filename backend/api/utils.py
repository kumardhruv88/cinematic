import datetime
import os
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import numpy as np
import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from config import Config
from engine import RecommendationEngine
from engine.discover import CatalogSearch, LANG_NAMES

TMDB_IMG = "https://image.tmdb.org/t/p"
MIN_VOTES = 20   # a title needs this many MovieLens ratings to be browsable / recommendable

# Editorial collections: each one is a real search, shown as a cover tile.
COLLECTIONS = [
    {'id': 'korean-thrillers', 'title': 'Korean thrillers', 'q': 'korean thrillers', 'look': 'ember'},
    {'id': 'mind-bending', 'title': 'Mind-bending', 'q': 'mind-bending', 'look': 'smear'},
    {'id': 'nolan', 'title': 'Christopher Nolan', 'q': 'christopher nolan', 'look': 'ink'},
    {'id': 'feel-good', 'title': 'Feel-good nights', 'q': 'feel good', 'look': 'citrus'},
    {'id': 'ghibli', 'title': 'Studio Ghibli', 'q': 'studio ghibli', 'look': 'smear'},
    {'id': 'horror', 'title': 'The best horror', 'genres': ['Horror'], 'sort': 'rating', 'look': 'blood'},
    {'id': '80s-sci-fi', 'title': '80s sci-fi', 'q': '80s sci-fi', 'look': 'lagoon'},
    {'id': 'heist', 'title': 'Heist night', 'q': 'heist', 'look': 'ember'},
    {'id': 'hindi', 'title': 'Hindi cinema', 'lang': 'hi', 'sort': 'rating', 'look': 'citrus'},
    {'id': 'french', 'title': 'French cinema', 'lang': 'fr', 'sort': 'rating', 'look': 'paper'},
]
TRY_TITLES = ['Inception', 'Parasite', 'Spirited Away', 'Heat', 'Before Sunrise', 'Mad Max: Fury Road']


def _split(v):
    return [x for x in str(v or '').split('|') if x]


class APIService:
    _instance = None

    def __init__(self):
        self.engine = None
        self.search = None
        self.tmdb_base_url = "https://api.themoviedb.org/3"
        self.tmdb_headers = {
            "accept": "application/json",
            "Authorization": f"Bearer {Config.TMDB_ACCESS_TOKEN}",
        }
        self.executor = ThreadPoolExecutor(max_workers=20)
        # One pooled session with retries: TMDB occasionally resets connections
        self.http = requests.Session()
        retry = Retry(total=2, backoff_factor=0.3, status_forcelist=(429, 500, 502, 503, 504),
                      allowed_methods=('GET',))
        self.http.mount('https://', HTTPAdapter(max_retries=retry, pool_maxsize=20))
        self.http.headers.update(self.tmdb_headers)
        self._home = None

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = APIService()
            cls._instance.initialize()
        return cls._instance

    # ---------------------------------------------------------------- loading
    def initialize(self):
        read = dict(keep_default_na=False, na_values={'bayes': [''], 'ml_rating': ['']})
        movies = pd.read_csv(os.path.join(Config.PROCESSED_DATA_DIR, 'movies.csv.gz'), **read)
        tmdb_path = os.path.join(Config.PROCESSED_DATA_DIR, 'tmdb.csv.gz')
        if os.path.exists(tmdb_path):
            tmdb = pd.read_csv(tmdb_path, keep_default_na=False).drop(columns=['tmdbId'], errors='ignore')
            movies = movies.merge(tmdb, on='movieId', how='left')
        for col in ('poster', 'backdrop', 'lang', 'countries', 'overview', 'directors', 'cast', 'keywords', 'release'):
            if col not in movies:
                movies[col] = ''
            movies[col] = movies[col].fillna('').astype(str)
        for col in ('runtime', 'tmdb_rating', 'tmdb_votes'):
            if col not in movies:
                movies[col] = 0
            movies[col] = pd.to_numeric(movies[col], errors='coerce').fillna(0)
        movies['runtime'] = movies['runtime'].astype(int)
        movies['genres'] = movies['genres'].map(_split)
        movies['search_key'] = (movies['display_title'] + ' ' + movies['title']).str.lower()
        movies['popscore'] = (np.log1p(movies['vote_count']) + 0.6 * np.log1p(movies['recent'])) * movies['bayes']
        self.all_movies = movies.set_index('movieId', drop=False)

        cat = movies[movies['vote_count'] >= MIN_VOTES].reset_index(drop=True)
        self.catalog = cat.set_index('movieId', drop=False)
        self.genres = sorted({g for gs in cat['genres'] for g in gs})

        try:
            self.engine = RecommendationEngine.load(os.path.join(Config.MODEL_DIR, 'engine.npz'))
        except Exception as e:
            print(f"Recommendation engine unavailable ({e}); falling back to popularity.")
        self.search = CatalogSearch(cat, self.engine)
        self.genre_counts = {g: int(self.search.genre_mask[g].sum()) for g in self.genres}

    # ---------------------------------------------------------------- records
    def _rating(self, row):
        """Out of 10: TMDB's when it has enough votes, else the MovieLens average doubled."""
        if row['tmdb_votes'] >= 50 and row['tmdb_rating']:
            return round(float(row['tmdb_rating']), 1)
        if row['vote_count'] >= MIN_VOTES and row['ml_rating']:
            return round(float(row['ml_rating']) * 2, 1)
        return None

    def _record(self, movie_id, full=False):
        row = self.all_movies.loc[movie_id]
        rec = {
            'movieId': int(row['movieId']),
            'title': row['display_title'],
            'year': int(row['year']) or None,
            'genres': list(row['genres']),
            'tmdbId': int(row['tmdbId']),
            'rating': self._rating(row),
            'ratingCount': int(row['vote_count']),
            'runtime': int(row['runtime']) or None,
            'posterPath': f"{TMDB_IMG}/w342{row['poster']}" if row['poster'] else None,
            'backdropPath': f"{TMDB_IMG}/w1280{row['backdrop']}" if row['backdrop'] else None,
            'directors': _split(row['directors']),
            'lang': row['lang'] or None,
            'description': row['overview'] or None,
        }
        if full:
            rec['tags'] = _split(row['tags'])[:10]
            rec['keywords'] = _split(row['keywords'])[:12]
            rec['cast'] = _split(row['cast'])
            rec['language'] = LANG_NAMES.get(row['lang'], row['lang'].upper()) if row['lang'] else None
            rec['countries'] = _split(row['countries'])
            if row['poster']:
                rec['posterPath'] = f"{TMDB_IMG}/w500{row['poster']}"
            if row['backdrop']:
                rec['backdropOriginal'] = f"{TMDB_IMG}/original{row['backdrop']}"
        return rec

    def _records(self, movie_ids, full=False):
        return [self._record(m, full) for m in movie_ids if m in self.all_movies.index]

    def tmdb_id_for(self, movie_id):
        if movie_id in self.all_movies.index:
            return int(self.all_movies.at[movie_id, 'tmdbId']) or None
        return None

    @lru_cache(maxsize=4000)
    def fetch_tmdb_data(self, tmdb_id):
        if not tmdb_id:
            return {}
        try:
            res = self.http.get(f"{self.tmdb_base_url}/movie/{tmdb_id}", timeout=3)
            if res.status_code == 200:
                d = res.json()
                return {k: d.get(k) for k in ('poster_path', 'backdrop_path', 'overview', 'vote_average',
                                              'vote_count', 'runtime')}
        except requests.RequestException:
            pass
        return {}

    def enrich_movie(self, movie):
        """Only titles the offline ingest missed need a live TMDB call."""
        if movie.get('posterPath') and movie.get('description') and movie.get('runtime'):
            return movie
        tmdb = self.fetch_tmdb_data(movie.get('tmdbId'))
        if tmdb.get('poster_path') and not movie.get('posterPath'):
            movie['posterPath'] = f"{TMDB_IMG}/w342{tmdb['poster_path']}"
        if tmdb.get('backdrop_path') and not movie.get('backdropPath'):
            movie['backdropPath'] = f"{TMDB_IMG}/w1280{tmdb['backdrop_path']}"
        if tmdb.get('overview') and not movie.get('description'):
            movie['description'] = tmdb['overview']
        if tmdb.get('runtime') and not movie.get('runtime'):
            movie['runtime'] = tmdb['runtime']
        if tmdb.get('vote_average') and (tmdb.get('vote_count') or 0) >= 50 and not movie.get('rating'):
            movie['rating'] = round(float(tmdb['vote_average']), 1)
        return movie

    def enrich_movies_parallel(self, movies):
        return list(self.executor.map(self.enrich_movie, movies)) if movies else []

    def _with_posters(self, items, limit):
        enriched = self.enrich_movies_parallel(items)
        return [m for m in enriched if m.get('posterPath')][:limit]

    # ------------------------------------------------------- recommendations
    def get_recommendations(self, watched_ids, top_n=20, genre=None, saved_ids=None, exclude_ids=None, skipped_ids=None,
                            stretch=0.0):
        if self.engine is None:
            return self.get_trending(limit=top_n, genre=genre)
        ranked = self.engine.recommend(watched_ids, top_n=top_n + 10, genre=genre, saved=saved_ids,
                                       exclude=exclude_ids, skipped=skipped_ids, stretch=stretch)
        titles = self.all_movies['display_title']
        items = []
        for r in ranked:
            if r['movieId'] not in self.all_movies.index:
                continue
            rec = self._record(r['movieId'])
            rec['score'] = r['score']
            rec['reason'] = r['reason']
            if r['because'] in titles.index:
                rec['because'] = {'movieId': r['because'], 'title': titles.loc[r['because']]}
            items.append(rec)
        return self._with_posters(items, top_n)

    # ------------------------------------------------------------ watch party
    def get_party(self, people, limit=24):
        """Films for a group. people: [{'name', 'ids': [movieId, ...]}].
        Each result says how well it fits each person."""
        if self.engine is None:
            return {'people': [], 'data': []}
        crew = [{'name': (p.get('name') or '').strip()[:24] or f'Person {n + 1}',
                 'ids': [i for i in p.get('ids', []) if i in self.engine.index][:10]}
                for n, p in enumerate(people[:6])]
        crew = [c for c in crew if c['ids']]
        if not crew:
            return {'people': [], 'data': []}
        ranked = self.engine.blend([c['ids'] for c in crew], top_n=limit + 8)
        items = []
        for r in ranked:
            rec = self._record(r['movieId'])
            rec['fits'] = [{'name': c['name'], 'pct': int(round(100 * f))} for c, f in zip(crew, r['fits'])]
            rec['match'] = min(f['pct'] for f in rec['fits'])
            rec['why'] = [' · '.join(f"{f['name']} {f['pct']}%" for f in rec['fits'])]
            items.append(rec)
        return {'people': [c['name'] for c in crew], 'data': self._with_posters(items, limit)}

    # ---------------------------------------------------------- ratings import
    @staticmethod
    def _title_key(title):
        t = unicodedata.normalize('NFKD', str(title)).encode('ascii', 'ignore').decode().lower()
        t = re.sub(r'\s*\(\d{4}\)\s*$', '', t)
        t = re.sub(r'^(the|a|an)\s+', '', t)
        t = re.sub(r',\s*(the|a|an)$', '', t)
        return re.sub(r'[^a-z0-9]+', '', t)

    def _import_maps(self):
        if '_imports' not in self.__dict__:
            known = self.engine.index if self.engine is not None else {}
            df = self.all_movies[self.all_movies.index.isin(list(known))]
            by_imdb = {int(i): int(m) for m, i in zip(df.index, df['imdbId']) if i == i and i}
            by_title = {}
            for m, a, b, y in zip(df.index, df['display_title'], df['title'], df['year']):
                for t in (a, b):
                    by_title.setdefault((self._title_key(t), int(y or 0)), int(m))
            self._imports = (by_imdb, by_title)
        return self._imports

    def import_ratings(self, items):
        """Match a Letterboxd / IMDb export to the catalogue.
        items: [{'title', 'year', 'imdb': 'tt…'|None, 'rating': 0–10|None}]."""
        by_imdb, by_title = self._import_maps()
        found, seen = [], set()
        for it in items[:5000]:
            mid = None
            imdb = re.sub(r'\D', '', str(it.get('imdb') or ''))
            if imdb:
                mid = by_imdb.get(int(imdb))
            if mid is None and it.get('title'):
                key = self._title_key(it['title'])
                try:
                    year = int(it.get('year') or 0)
                except (TypeError, ValueError):
                    year = 0
                for y in (year, year - 1, year + 1) if year else (0,):
                    mid = by_title.get((key, y))
                    if mid is not None:
                        break
            if mid is None or mid in seen:
                continue
            seen.add(mid)
            try:
                rating = float(it['rating']) if it.get('rating') not in (None, '') else None
            except (TypeError, ValueError):
                rating = None
            rec = self._record(mid)
            rec['yourRating'] = rating
            found.append(rec)
        return {'matched': found, 'total': len(items), 'unmatched': len(items) - len(found)}

    @property
    def streaming(self):
        if '_streaming' not in self.__dict__:
            from .streaming import Streaming
            self._streaming = Streaming(self)
        return self._streaming

    def get_similar(self, movie_id, limit=24):
        """The match stage: neighbours of one film, each with a match % and reasons."""
        if self.engine is None or movie_id not in self.engine.index:
            return None
        i = self.engine.index[movie_id]
        ranked = self.engine.recommend([movie_id], top_n=limit + 8)
        e, c = self.engine.emb, self.engine.content
        src = self.all_movies.loc[movie_id]
        src_tags = set(_split(src['tags']))
        src_dirs = set(_split(src['directors']))
        src_genres = set(src['genres'])
        neighbours = set(self.engine.nbr_idx[i][:20].tolist())
        out = []
        for r in ranked:
            j = self.engine.index[r['movieId']]
            # Match = similarity in taste space and in content space, as a percentage
            sim = 0.6 * float(e[i] @ e[j]) + 0.4 * float(c[i] @ c[j])
            rec = self._record(r['movieId'])
            rec['match'] = int(round(100 * max(0.0, min(1.0, sim))))
            row = self.all_movies.loc[r['movieId']]
            why = []
            if j in neighbours:
                why.append(f"Fans of {src['display_title']} love it")
            shared_dirs = src_dirs & set(_split(row['directors']))
            if shared_dirs:
                why.append(f"Also by {next(iter(shared_dirs))}")
            shared_tags = [t for t in _split(row['tags']) if t in src_tags][:2]
            if shared_tags:
                why.append(', '.join(shared_tags).capitalize())
            elif src_genres & set(row['genres']):
                why.append(' · '.join(sorted(src_genres & set(row['genres']))[:2]))
            rec['why'] = why[:2]
            out.append(rec)
        out.sort(key=lambda m: -m['match'])
        return {'source': self._record(movie_id, full=True), 'data': self._with_posters(out, limit)}

    # ------------------------------------------------------------------- home
    def get_home(self):
        if self._home is None:
            self._home = self._build_home()
        return self._home

    def _pick_hero(self):
        """Acclaimed, widely seen films with artwork; rotates daily, at most 3 per lead genre."""
        cat = self.catalog
        pool = cat[(cat['backdrop'] != '') & (cat['overview'] != '') & (cat['vote_count'] >= 3000)]
        pool = pool.assign(_s=pool['bayes'] * np.log1p(pool['vote_count'])).sort_values('_s', ascending=False).head(60)
        rng = np.random.default_rng(datetime.date.today().toordinal())
        picks, per_genre = [], {}
        for pos in rng.permutation(len(pool)):
            row = pool.iloc[pos]
            lead = row['genres'][0] if row['genres'] else ''
            if per_genre.get(lead, 0) >= 3:
                continue
            per_genre[lead] = per_genre.get(lead, 0) + 1
            picks.append(int(row['movieId']))
            if len(picks) == 12:
                break
        return picks

    def _build_home(self):
        cat = self.catalog
        top = cat[cat['vote_count'] >= 1000].sort_values('bayes', ascending=False).head(50)
        rows = []
        for g in sorted(self.genres, key=lambda g: -self.genre_counts[g]):
            if g == 'IMAX':
                continue
            in_genre = cat[cat['genres'].map(lambda gs, g=g: g in gs) & (cat['poster'] != '')]
            ids = in_genre.sort_values('popscore', ascending=False)['movieId'].head(20).tolist()
            rows.append({'genre': g, 'count': self.genre_counts[g], 'items': self._records(ids)})

        collections = []
        for c in COLLECTIONS:
            res = self.run_search(c.get('q', ''), genres=c.get('genres'), lang=c.get('lang'),
                                  sort=c.get('sort', 'relevance'), limit=4, facets=False)
            collections.append({**c, 'films': res['data'], 'total': res['total']})

        try_ids = []
        for t in TRY_TITLES:
            row = self.search.find_title(t)
            if row is not None:
                try_ids.append(int(self.search.ids[row]))

        return {
            'hero': self._records(self._pick_hero(), full=True),
            'top50': self._records(top['movieId'].tolist()),
            'rows': rows,
            'collections': collections,
            'try': self._records(try_ids),
            'total': int(len(cat)),
        }

    def get_trending(self, limit=20, genre=None):
        if self.engine is not None:
            ids = [r['movieId'] for r in self.engine.popular(top_n=limit + 10, genre=genre)]
        else:
            ids = self.catalog.sort_values('popscore', ascending=False)['movieId'].head(limit + 10).tolist()
        return self._with_posters(self._records(ids), limit)

    # ----------------------------------------------------------------- search
    def run_search(self, q, genres=None, year_min=None, year_max=None, lang=None, sort='relevance',
                   limit=24, facets=True, runtime_max=None, min_rating=None):
        """Natural-language search. Explicit filters override what the text implied."""
        overrides = {'genres': genres, 'year_min': year_min, 'year_max': year_max, 'lang': lang,
                     'runtime_max': runtime_max, 'min_rating': min_rating}
        explicit = any(v for v in overrides.values())
        res = self.search.search(q, limit=limit, sort=sort, overrides=overrides)
        r = res['reading']
        ids = [int(self.search.ids[i]) for i in res['rows']]

        # A typed title goes first ("dark knight"). If the query was read as structure
        # (genre, language, person...), only a title that starts with it still leads.
        title_hits = []
        if q and len(q.strip()) >= 2 and not explicit and sort == 'relevance':
            structural = any(c['kind'] not in ('mood',) for c in r.chips)
            title_hits = self.title_matches(q, limit=6, prefix_only=structural or bool(r.chips))
            if title_hits and not r.chips and self.engine is not None and title_hits[0] in self.engine.index:
                # A plain title: show it, then the films most like it
                like = [x['movieId'] for x in self.engine.recommend([title_hits[0]], top_n=limit)]
                ids = title_hits + [m for m in like if m not in title_hits]
                res['total'] = len(ids)
                res['facet_rows'] = np.array([self.search.row_of[m] for m in ids if m in self.search.row_of])
            else:
                ids = title_hits + [m for m in ids if m not in title_hits]
        data = []
        for mid in ids[:limit]:
            rec = self._record(mid)
            row = self.search.row_of.get(mid)
            rec['why'] = res['why'].get(row, []) if row is not None else []
            data.append(rec)
        return {
            'data': data,
            'total': max(res['total'], len(data)),
            'filters': {**r.filters(), 'sort': sort},
            'chips': r.chips,
            'relaxed': r.relaxed,
            'facets': self.search.facets(res['facet_rows']) if facets else None,
        }

    def title_matches(self, q, limit=6, prefix_only=False):
        key = q.lower().strip()
        if not key:
            return []
        df = self.all_movies
        hit = df[df['search_key'].str.contains(key, regex=False)]
        if hit.empty:
            return []
        title = hit['display_title'].str.lower()
        bare = title.str.replace(r'^(the|a|an) ', '', regex=True)
        rank = np.where((title == key) | (bare == key), 0,
                        np.where(title.str.startswith(key) | bare.str.startswith(key), 1, 2))
        hit = hit.assign(_r=rank)
        if prefix_only:
            hit = hit[(hit['_r'] <= 1) & (hit['vote_count'] >= 200)]
        hit = hit.sort_values(['_r', 'vote_count'], ascending=[True, False])
        return [int(m) for m in hit['movieId'].head(limit)]

    def search_movies(self, query, limit=10):
        """Plain title search (navbar dropdown)."""
        return self.enrich_movies_parallel(self._records(self.title_matches(query, limit)))

    def suggest(self, q, limit=5):
        key = q.lower().strip()
        pool = self.catalog[self.catalog['search_key'].str.contains(key, regex=False)] if key else self.catalog.iloc[:0]
        if not pool.empty:
            title = pool['display_title'].str.lower().str.replace(r'^(the|a|an) ', '', regex=True)
            starts = title.str.startswith(key.removeprefix('the ').removeprefix('a '))
            pool = pool.assign(_k=np.where(starts, 1.0, 0.0) * 3 + np.log1p(pool['vote_count']) / 4)
            pool = pool.sort_values('_k', ascending=False)
        films = self._records(pool['movieId'].head(limit).tolist())
        cats = []
        if key:
            r = self.search.read(q)
            cats = [c for c in r.chips if c['kind'] in ('genre', 'language', 'era', 'person', 'mood', 'like')]
            if not any(c['kind'] == 'language' for c in cats) and len(key) >= 3:
                cats += [{'kind': 'language', 'label': name, 'value': code}
                         for code, name in LANG_NAMES.items() if name.lower().startswith(key)][:1]
            if not any(c['kind'] == 'person' for c in cats):
                cats += self.search.people_matching(key)
            ql = q.lower().strip()
            for g in self.genres:
                if g.lower().startswith(ql) and not any(c['label'] == g for c in cats):
                    cats.append({'kind': 'genre', 'label': g, 'count': self.genre_counts[g]})
        return {'films': films, 'categories': cats[:5]}

    def discover(self, q, limit=24):
        res = self.run_search(q, limit=limit, facets=False)
        return {'data': res['data'], 'total': res['total'], 'chips': res['chips'], 'relaxed': res['relaxed']}

    def categories(self):
        return self.search.facets(np.arange(self.search.n))

    # ----------------------------------------------------------------- browse
    def get_movies(self, page=1, limit=20, genre=None, year=None, min_rating=0, sort_by='popularity', max_duration=None):
        df = self.catalog
        if genre:
            df = df[df['genres'].map(lambda gs: genre in gs)]
        if year:
            try:
                df = df[df['year'] == int(year)]
            except ValueError:
                pass
        if min_rating and float(min_rating) > 0:
            df = df[df['bayes'] * 2 >= float(min_rating)]   # UI slider is out of 10, MovieLens out of 5
        if max_duration:
            try:
                df = df[(df['runtime'] == 0) | (df['runtime'] <= int(max_duration))]
            except ValueError:
                pass
        if sort_by == 'latest':
            df = df.sort_values(['year', 'vote_count'], ascending=False)
        elif sort_by == 'rating':
            df = df.sort_values('bayes', ascending=False)
        elif sort_by == 'votes':
            df = df.sort_values('vote_count', ascending=False)
        else:
            df = df.sort_values('popscore', ascending=False)
        total = len(df)
        start = (page - 1) * limit
        data = self.enrich_movies_parallel(self._records(df['movieId'].iloc[start:start + limit].tolist()))
        return {'data': data, 'total': total, 'page': page, 'pages': max(1, (total + limit - 1) // limit)}

    def get_genres(self):
        return self.genres

    # ----------------------------------------------------------------- detail
    def get_movie_credits(self, tmdb_id):
        empty = {'cast': [], 'director': None, 'writer': None}
        if not tmdb_id:
            return empty
        try:
            res = self.http.get(f"{self.tmdb_base_url}/movie/{int(tmdb_id)}/credits", timeout=3)
            if res.status_code == 200:
                data = res.json()
                crew = data.get('crew', [])
                return {
                    'cast': self._cast(data.get('cast', [])),
                    'director': next((c['name'] for c in crew if c.get('job') == 'Director'), None),
                    'writer': next((c['name'] for c in crew if c.get('job') in ('Screenplay', 'Writer', 'Story')), None),
                }
        except requests.RequestException as e:
            print(f"Error fetching movie credits: {e}")
        return empty

    @staticmethod
    def _cast(cast_raw):
        return [{
            'name': c.get('name'),
            'character': c.get('character'),
            'profile_path': f"{TMDB_IMG}/w185{c['profile_path']}" if c.get('profile_path') else None,
        } for c in cast_raw[:12]]

    def get_movie_details(self, movie_id):
        if movie_id not in self.all_movies.index:
            return None
        movie = self._record(movie_id, full=True)
        f_credits = self.executor.submit(self.get_movie_credits, movie['tmdbId'])
        self.enrich_movie(movie)
        try:
            movie['credits'] = f_credits.result(timeout=4)
        except Exception:
            movie['credits'] = {'cast': [], 'director': None, 'writer': None}
        if not movie['credits'].get('director') and movie['directors']:
            movie['credits']['director'] = movie['directors'][0]
        return movie

    # ----------------------------------------------------------------- series
    def _normalize_tv_data(self, tv):
        if not tv:
            return None
        return {
            'movieId': tv.get('id'),
            'tmdbId': tv.get('id'),
            'title': tv.get('name'),
            'year': (tv.get('first_air_date') or '')[:4],
            'posterPath': f"{TMDB_IMG}/w342{tv['poster_path']}" if tv.get('poster_path') else None,
            'backdropPath': f"{TMDB_IMG}/w1280{tv['backdrop_path']}" if tv.get('backdrop_path') else None,
            'rating': round(tv['vote_average'], 1) if tv.get('vote_average') else None,
            'description': tv.get('overview'),
            'genres': [g['name'] for g in tv.get('genres', [])] or self.genre_names('tv', tv.get('genre_ids')),
            'seasons': tv.get('number_of_seasons'),
            'ratingCount': tv.get('vote_count'),
            'type': 'tv',
        }

    def genre_names(self, kind, ids):
        """TMDB genre ids → names (lists from /discover carry ids only)."""
        maps = self.__dict__.setdefault('_genre_maps', {})
        if kind not in maps:
            d = self._tmdb_get(f'/genre/{kind}/list')
            if not d:
                return []
            maps[kind] = {g['id']: g['name'] for g in d.get('genres', [])}
        return [maps[kind][i] for i in ids or [] if i in maps[kind]]

    @property
    def tmdb_to_ml(self):
        """TMDB movie id → MovieLens id, for films the engine knows."""
        if '_tmdb_to_ml' not in self.__dict__:
            known = self.engine.index if self.engine is not None else {}
            self._tmdb_to_ml = {int(t): int(m) for m, t in zip(self.all_movies.index, self.all_movies['tmdbId'])
                                if t and int(m) in known}
        return self._tmdb_to_ml

    def normalize_tmdb_movie(self, raw):
        """A TMDB movie as a card. Films in the MovieLens catalogue become full records
        (so they open the CF match stage); newer ones are typed 'tmovie'."""
        ml = self.tmdb_to_ml.get(raw.get('id'))
        if ml is not None:
            rec = self._record(ml)
            rec['posterPath'] = rec['posterPath'] or (f"{TMDB_IMG}/w342{raw['poster_path']}" if raw.get('poster_path') else None)
            return rec
        return {
            'movieId': raw.get('id'),
            'tmdbId': raw.get('id'),
            'title': raw.get('title'),
            'year': (raw.get('release_date') or '')[:4] or None,
            'posterPath': f"{TMDB_IMG}/w342{raw['poster_path']}" if raw.get('poster_path') else None,
            'backdropPath': f"{TMDB_IMG}/w1280{raw['backdrop_path']}" if raw.get('backdrop_path') else None,
            'rating': round(raw['vote_average'], 1) if raw.get('vote_average') and raw.get('vote_count', 0) >= 10 else None,
            'ratingCount': raw.get('vote_count'),
            'runtime': raw.get('runtime') or None,
            'description': raw.get('overview'),
            'genres': [g['name'] for g in raw.get('genres', [])] or self.genre_names('movie', raw.get('genre_ids')),
            'type': 'tmovie',
        }

    def tmdb_videos(self, kind, tmdb_id):
        """YouTube trailers for a TMDB movie or show, official trailers first."""
        d = self._tmdb_get(f'/{kind}/{tmdb_id}/videos') or {}
        yt = [v for v in d.get('results', []) if v.get('site') == 'YouTube']
        rank = lambda v: (v.get('type') != 'Trailer', v.get('type') != 'Teaser', not v.get('official'))
        return [{'key': v['key'], 'name': v.get('name'), 'type': v.get('type')} for v in sorted(yt, key=rank)[:3]]

    def _tmdb_get(self, path, params=None):
        try:
            res = self.http.get(f"{self.tmdb_base_url}{path}", params=params, timeout=3)
            if res.status_code == 200:
                return res.json()
        except requests.RequestException as e:
            print(f"TMDB error on {path}: {e}")
        return None

    def get_popular_series(self, page=1):
        data = self._tmdb_get('/tv/popular', {'page': page}) or {}
        return [self._normalize_tv_data(t) for t in data.get('results', [])]

    def search_series(self, query):
        if not query:
            return []
        data = self._tmdb_get('/search/tv', {'query': query}) or {}
        return [self._normalize_tv_data(t) for t in data.get('results', [])]

    def get_series_details(self, tv_id):
        f_details = self.executor.submit(self._tmdb_get, f'/tv/{tv_id}')
        f_credits = self.executor.submit(self._tmdb_get, f'/tv/{tv_id}/credits')
        f_recs = self.executor.submit(self._tmdb_get, f'/tv/{tv_id}/recommendations')
        raw = f_details.result()
        if not raw:
            return None
        details = self._normalize_tv_data(raw)
        if raw.get('backdrop_path'):
            details['backdropOriginal'] = f"{TMDB_IMG}/original{raw['backdrop_path']}"
        credits = f_credits.result() or {}
        crew = credits.get('crew', [])
        details['credits'] = {
            'cast': self._cast(credits.get('cast', [])),
            'creator': ([c['name'] for c in raw.get('created_by', [])] or [None])[0]
            or next((c['name'] for c in crew if c.get('job') in ('Executive Producer', 'Series Director')), None),
        }
        details['seasonList'] = [
            {'season_number': s.get('season_number'), 'name': s.get('name'), 'episode_count': s.get('episode_count')}
            for s in raw.get('seasons', []) if s.get('season_number')
        ]
        recs = [self._normalize_tv_data(t) for t in (f_recs.result() or {}).get('results', [])[:12]]
        return {'details': details, 'recommendations': recs}

    # ------------------------------------------------------- series matching
    # True of too many shows to explain a match on their own.
    GENERIC_TV_KEYWORDS = {'based on novel or book', 'based on comic', 'miniseries', 'british', 'london, england',
                           'new york city', 'remake', 'sequel', 'woman director', 'reboot', 'anthology', 'sitcom',
                           'drama', 'thriller', 'comedy', 'based on true story', 'tv series', 'duringcreditsstinger'}

    def _tmdb_profile(self, kind, tmdb_id):
        """A title's details plus keywords, cached; failures are not cached."""
        cache = self.__dict__.setdefault('_tmdb_profiles', {})
        key = (kind, tmdb_id)
        if key not in cache:
            raw = self._tmdb_get(f'/{kind}/{tmdb_id}', {'append_to_response': 'keywords'})
            if not raw:
                return None
            if len(cache) > 4000:
                cache.clear()
            cache[key] = raw
        return cache[key]

    @staticmethod
    def _tmdb_traits(kind, raw):
        kw = raw.get('keywords') or {}
        return {
            'keywords': [k['name'] for k in kw.get('results', kw.get('keywords', []))],
            'genres': {g['name'] for g in raw.get('genres', [])},
            'creators': [c['name'] for c in raw.get('created_by', [])],
            # series: the network; films: the studio ("Also from A24")
            'networks': [n['name'] for n in (raw.get('networks') if kind == 'tv' else raw.get('production_companies', [])[:2]) or []],
        }

    def get_series_similar(self, tv_id, limit=24):
        return self.get_tmdb_similar('tv', tv_id, limit)

    def get_tmdb_similar(self, kind, tmdb_id, limit=24):
        """Titles like this TMDB show or film, each with a match % and the reasons behind it.

        TMDB has no ratings matrix, so the "audience" signal is its viewer-based
        recommendations (rank-decayed), blended with what the titles are about:
        shared keywords weighted by rarity, genres, creators and network/studio,
        plus a Bayesian quality prior. Used for series and for films too new for
        MovieLens.
        """
        cache = self.__dict__.setdefault('_tmdb_similar', {})
        if (kind, tmdb_id, limit) in cache:
            return cache[(kind, tmdb_id, limit)]
        tv_id = tmdb_id
        f_src = self.executor.submit(self._tmdb_profile, kind, tv_id)
        f_rec1 = self.executor.submit(self._tmdb_get, f'/{kind}/{tv_id}/recommendations', {'page': 1})
        f_rec2 = self.executor.submit(self._tmdb_get, f'/{kind}/{tv_id}/recommendations', {'page': 2})
        f_sim = self.executor.submit(self._tmdb_get, f'/{kind}/{tv_id}/similar', {'page': 1})
        src = f_src.result()
        if not src:
            return None

        recs = [t for page in (f_rec1.result(), f_rec2.result()) for t in (page or {}).get('results', [])]
        sims = (f_sim.result() or {}).get('results', [])
        rec_rank, sim_rank, order = {}, {}, []
        for i, t in enumerate(recs):
            if t['id'] != tv_id and t['id'] not in rec_rank:
                rec_rank[t['id']] = i
                order.append(t['id'])
        for i, t in enumerate(sims):
            if t['id'] != tv_id and t['id'] not in sim_rank:
                sim_rank[t['id']] = i
                if t['id'] not in rec_rank:
                    order.append(t['id'])
        votes = {t['id']: t.get('vote_count', 0) for t in recs + sims}
        order = [i for i in order if votes.get(i, 0) >= 15][:36]

        profiles = dict(zip(order, self.executor.map(lambda i: self._tmdb_profile(kind, i), order)))
        cands = [(i, profiles[i]) for i in order if profiles[i] and profiles[i].get('poster_path')]
        me = self._tmdb_traits(kind, src)
        src_name = src.get('name') or src.get('title')

        # Keyword rarity within this neighbourhood: "british" or "based on novel"
        # say less than "mi5" or "spy".
        df = {}
        for _, raw in cands:
            for k in set(self._tmdb_traits(kind, raw)['keywords']):
                df[k] = df.get(k, 0) + 1
        n = max(1, len(cands))
        idf = lambda k: np.log(1 + n / (1 + df.get(k, 0)))
        my_kw = set(me['keywords'])
        my_norm = np.sqrt(sum(idf(k) ** 2 for k in my_kw)) or 1.0

        scored = []
        for i, raw in cands:
            t = self._tmdb_traits(kind, raw)
            kw = set(t['keywords'])
            shared = sorted(my_kw & kw, key=idf, reverse=True)
            their_norm = np.sqrt(sum(idf(k) ** 2 for k in kw)) or 1.0
            kw_sim = sum(idf(k) ** 2 for k in shared) / (my_norm * their_norm)
            g_sim = len(me['genres'] & t['genres']) / max(1, len(me['genres'] | t['genres']))
            collab = max(1 - rec_rank[i] / 40 if i in rec_rank else 0,
                         0.5 * (1 - sim_rank[i] / 20) if i in sim_rank else 0)
            v, r = raw.get('vote_count', 0), raw.get('vote_average', 0)
            quality = np.clip((((v * r) + 150 * 7.0) / (v + 150) - 5.5) / 3, 0, 1)
            same_creator = [c for c in t['creators'] if c in me['creators']]
            same_network = [x for x in t['networks'] if x in me['networks']]
            score = (0.40 * collab + 0.34 * min(1, kw_sim * 1.6) + 0.12 * g_sim + 0.09 * quality
                     + 0.05 * (1 if same_creator else 0.5 if same_network else 0))

            why = []
            if same_creator:
                why.append(f"Also created by {same_creator[0]}")
            telling = [k for k in shared if k not in self.GENERIC_TV_KEYWORDS]
            if telling:
                why.append('Shared themes: ' + ', '.join(telling[:3]))
            if i in rec_rank and rec_rank[i] < 12:
                why.append(f"Viewers of {src_name} recommend it")
            if same_network and not same_creator:
                why.append(f"Also {'on' if kind == 'tv' else 'from'} {same_network[0]}")
            if not why and me['genres'] & t['genres']:
                why.append(', '.join(sorted(me['genres'] & t['genres'])[:2]))

            rec = self._normalize_tv_data(raw) if kind == 'tv' else self.normalize_tmdb_movie(raw)
            rec['match'] = int(round(min(99, 100 * score / 0.72)))
            rec['why'] = why[:3]
            rec['creators'] = t['creators']
            rec['networks'] = t['networks'][:2]
            scored.append((score, rec))

        scored.sort(key=lambda x: -x[0])
        source = self._normalize_tv_data(src) if kind == 'tv' else self.normalize_tmdb_movie(src)
        if src.get('backdrop_path'):
            source['backdropOriginal'] = f"{TMDB_IMG}/original{src['backdrop_path']}"
        source.update({'tags': me['keywords'][:12], 'creators': me['creators'], 'networks': me['networks'][:2]})
        result = {'source': source, 'data': [r for _, r in scored[:limit]]}
        if len(cache) > 500:
            cache.clear()
        cache[(kind, tmdb_id, limit)] = result
        return result

    def get_series_season(self, tv_id, season_number):
        data = self._tmdb_get(f'/tv/{tv_id}/season/{season_number}') or {}
        return [{
            'episode_number': ep.get('episode_number'),
            'name': ep.get('name'),
            'overview': ep.get('overview'),
            'still_path': f"{TMDB_IMG}/w500{ep['still_path']}" if ep.get('still_path') else None,
            'air_date': ep.get('air_date'),
            'runtime': ep.get('runtime'),
        } for ep in data.get('episodes', [])]
