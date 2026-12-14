import os
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import numpy as np
import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from config import Config
from engine import RecommendationEngine

TMDB_IMG = "https://image.tmdb.org/t/p"
MIN_BROWSE_VOTES = 20   # browse rows / search ranking ignore titles with too few ratings


class APIService:
    _instance = None

    def __init__(self):
        self.movies_df = pd.DataFrame()
        self.engine = None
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

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = APIService()
            cls._instance.initialize()
        return cls._instance

    def initialize(self):
        catalog_path = os.path.join(Config.PROCESSED_DATA_DIR, 'movies.csv.gz')
        df = pd.read_csv(catalog_path, keep_default_na=False, na_values={'bayes': [''], 'ml_rating': ['']})
        df['genres'] = df['genres'].map(lambda g: [x for x in str(g).split('|') if x])
        df['search_key'] = (df['display_title'] + ' ' + df['title']).str.lower()
        self.movies_df = df.set_index('movieId', drop=False)
        self.genres = sorted({g for gs in df['genres'] for g in gs})

        engine_path = os.path.join(Config.MODEL_DIR, 'engine.npz')
        try:
            self.engine = RecommendationEngine.load(engine_path)
        except Exception as e:
            print(f"Recommendation engine unavailable ({e}); falling back to popularity.")

    # ------------------------------------------------------------- records
    def _record(self, movie_id):
        """Base record for a movie in the shape the frontend expects."""
        row = self.movies_df.loc[movie_id]
        ml = float(row['ml_rating'] or 0)
        return {
            'movieId': int(row['movieId']),
            'title': row['display_title'],
            'year': int(row['year']) or None,
            'genres': list(row['genres']),
            'tmdbId': int(row['tmdbId']),
            'vote_count': int(row['vote_count']),
            # Fallback rating on a 10-point scale until TMDB's arrives
            'rating': round(ml * 2, 1) if row['vote_count'] >= MIN_BROWSE_VOTES else None,
        }

    def tmdb_id_for(self, movie_id):
        if movie_id in self.movies_df.index:
            return int(self.movies_df.at[movie_id, 'tmdbId']) or None
        return None

    def _records(self, movie_ids):
        return [self._record(m) for m in movie_ids if m in self.movies_df.index]

    @lru_cache(maxsize=4000)
    def fetch_tmdb_data(self, tmdb_id):
        if not tmdb_id:
            return {}
        try:
            res = self.http.get(f"{self.tmdb_base_url}/movie/{tmdb_id}", timeout=3)
            if res.status_code == 200:
                d = res.json()
                return {
                    'poster_path': d.get('poster_path'),
                    'backdrop_path': d.get('backdrop_path'),
                    'overview': d.get('overview'),
                    'vote_average': d.get('vote_average'),
                    'vote_count': d.get('vote_count'),
                    'runtime': d.get('runtime'),
                }
        except requests.RequestException:
            pass
        return {}

    def enrich_movie(self, movie):
        tmdb = self.fetch_tmdb_data(movie.get('tmdbId'))
        if tmdb.get('poster_path'):
            movie['posterPath'] = f"{TMDB_IMG}/w500{tmdb['poster_path']}"
        if tmdb.get('backdrop_path'):
            movie['backdropPath'] = f"{TMDB_IMG}/w1280{tmdb['backdrop_path']}"
        if tmdb.get('overview'):
            movie['description'] = tmdb['overview']
        if tmdb.get('vote_average') and (tmdb.get('vote_count') or 0) >= 50:
            movie['rating'] = round(float(tmdb['vote_average']), 1)
        if tmdb.get('runtime'):
            movie['runtime'] = tmdb['runtime']
        return movie

    def enrich_movies_parallel(self, movies):
        return list(self.executor.map(self.enrich_movie, movies)) if movies else []

    def _enriched_with_posters(self, items, limit):
        """Enrich ranked items and keep the first `limit` that have a poster."""
        enriched = self.enrich_movies_parallel(items)
        return [m for m in enriched if m.get('posterPath')][:limit]

    # ------------------------------------------------------- recommendations
    def get_recommendations(self, watched_ids, top_n=20, genre=None, saved_ids=None, exclude_ids=None):
        if self.engine is None:
            return self.get_trending(limit=top_n, genre=genre)

        ranked = self.engine.recommend(
            watched_ids, top_n=top_n + 10, genre=genre, saved=saved_ids, exclude=exclude_ids)
        titles = self.movies_df['display_title']
        items = []
        for r in ranked:
            if r['movieId'] not in self.movies_df.index:
                continue
            rec = self._record(r['movieId'])
            rec['score'] = r['score']
            rec['reason'] = r['reason']
            if r['because'] in titles.index:
                rec['because'] = {'movieId': r['because'], 'title': titles.loc[r['because']]}
            items.append(rec)
        return self._enriched_with_posters(items, top_n)

    def get_trending(self, limit=20, genre=None):
        if self.engine is not None:
            ids = [r['movieId'] for r in self.engine.popular(top_n=limit + 10, genre=genre)]
        else:
            df = self._browse_pool(genre).sort_values('bayes', ascending=False)
            ids = df['movieId'].head(limit + 10).tolist()
        return self._enriched_with_posters(self._records(ids), limit)

    # ---------------------------------------------------------------- browse
    def _browse_pool(self, genre=None):
        df = self.movies_df[self.movies_df['vote_count'] >= MIN_BROWSE_VOTES]
        if genre:
            df = df[df['genres'].map(lambda gs: genre in gs)]
        return df

    def get_movies(self, page=1, limit=20, genre=None, year=None, min_rating=0, sort_by='popularity', max_duration=None):
        df = self._browse_pool(genre)
        if year:
            try:
                df = df[df['year'] == int(year)]
            except ValueError:
                pass
        if min_rating and float(min_rating) > 0:
            # UI slider is on a 10-point scale; MovieLens ratings are out of 5.
            df = df[df['bayes'] * 2 >= float(min_rating)]

        if sort_by == 'latest':
            df = df.sort_values(['year', 'vote_count'], ascending=False)
        elif sort_by == 'rating':
            df = df.sort_values('bayes', ascending=False)   # Bayesian average: no 5.0-from-1-vote
        elif sort_by == 'votes':
            df = df.sort_values('vote_count', ascending=False)
        else:  # popularity: widely watched, recently watched, and well liked
            score = (np.log1p(df['vote_count']) + 0.6 * np.log1p(df['recent'])) * df['bayes']
            df = df.assign(_pop=score).sort_values('_pop', ascending=False)

        total = len(df)
        pages = max(1, (total + limit - 1) // limit)
        start = (page - 1) * limit
        data = self.enrich_movies_parallel(self._records(df['movieId'].iloc[start:start + limit].tolist()))

        if max_duration:
            try:
                max_d = int(max_duration)
                data = [m for m in data if not m.get('runtime') or m['runtime'] <= max_d]
            except ValueError:
                pass
        return {'data': data, 'total': total, 'page': page, 'pages': pages}

    def search_movies(self, query, limit=10):
        q = query.lower().strip()
        if not q:
            return []
        df = self.movies_df[self.movies_df['search_key'].str.contains(q, regex=False)]
        if df.empty:
            return []
        title = df['display_title'].str.lower()
        rank = np.where(title == q, 0, np.where(title.str.startswith(q), 1, 2))
        df = df.assign(_rank=rank).sort_values(['_rank', 'vote_count'], ascending=[True, False])
        return self.enrich_movies_parallel(self._records(df['movieId'].head(limit).tolist()))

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
        if movie_id not in self.movies_df.index:
            return None
        movie = self._record(movie_id)
        tmdb_id = movie['tmdbId']
        f_credits = self.executor.submit(self.get_movie_credits, tmdb_id)
        self.enrich_movie(movie)
        try:
            movie['credits'] = f_credits.result(timeout=4)
        except Exception:
            movie['credits'] = {'cast': [], 'director': None, 'writer': None}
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
            'posterPath': f"{TMDB_IMG}/w500{tv['poster_path']}" if tv.get('poster_path') else None,
            'rating': tv.get('vote_average'),
            'description': tv.get('overview'),
            'genres': [g['name'] for g in tv.get('genres', [])],
            'type': 'tv',
        }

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
        credits = f_credits.result() or {}
        crew = credits.get('crew', [])
        details['credits'] = {
            'cast': self._cast(credits.get('cast', [])),
            'creator': ([c['name'] for c in raw.get('created_by', [])] or [None])[0]
            or next((c['name'] for c in crew if c.get('job') in ('Executive Producer', 'Series Director')), None),
        }
        recs = [self._normalize_tv_data(t) for t in (f_recs.result() or {}).get('results', [])[:10]]
        return {'details': details, 'recommendations': recs}

    def get_series_season(self, tv_id, season_number):
        data = self._tmdb_get(f'/tv/{tv_id}/season/{season_number}') or {}
        return [{
            'episode_number': ep.get('episode_number'),
            'name': ep.get('name'),
            'overview': ep.get('overview'),
            'still_path': f"{TMDB_IMG}/w500{ep['still_path']}" if ep.get('still_path') else None,
            'air_date': ep.get('air_date'),
        } for ep in data.get('episodes', [])]
