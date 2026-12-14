"""
Offline TMDB ingest for the recommendable catalogue.

For every film in data/processed/movies.csv.gz with a TMDB id, fetch
details + credits + keywords once and keep only what the site uses:
poster, backdrop, runtime, language, countries, overview, directors,
top cast, keywords and TMDB's own rating. The site then renders posters,
runtimes and directors without calling TMDB on every page view, and search
can understand "korean", "christopher nolan" or "under two hours".

Resumable: raw answers are appended to data/raw/tmdb_cache.jsonl
(gitignored); rerunning only fetches what is missing.

Usage:  python ingest_tmdb.py            (needs network + TMDB token in config/env)
Output: data/processed/tmdb.csv.gz
"""
import gzip
import json
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from config import Config

CACHE = os.path.join(Config.RAW_DATA_DIR, 'tmdb_cache.jsonl')
OUT = os.path.join(Config.PROCESSED_DATA_DIR, 'tmdb.csv.gz')
MIN_VOTES = 20
WORKERS = 16


def session():
    s = requests.Session()
    retry = Retry(total=6, backoff_factor=0.5, status_forcelist=(429, 500, 502, 503, 504),
                  allowed_methods=('GET',), respect_retry_after_header=True)
    s.mount('https://', HTTPAdapter(max_retries=retry, pool_maxsize=WORKERS))
    s.headers.update({'accept': 'application/json', 'Authorization': f'Bearer {Config.TMDB_ACCESS_TOKEN}'})
    return s


def trim(movie_id, tmdb_id, d):
    if not d:
        return {'movieId': movie_id, 'tmdbId': tmdb_id, 'missing': True}
    crew = (d.get('credits') or {}).get('crew', [])
    cast = (d.get('credits') or {}).get('cast', [])
    return {
        'movieId': movie_id,
        'tmdbId': tmdb_id,
        'poster': d.get('poster_path') or '',
        'backdrop': d.get('backdrop_path') or '',
        'runtime': d.get('runtime') or 0,
        'lang': d.get('original_language') or '',
        'countries': '|'.join(c.get('iso_3166_1', '') for c in d.get('production_countries', [])),
        'overview': (d.get('overview') or '').strip(),
        'directors': '|'.join(c['name'] for c in crew if c.get('job') == 'Director')[:200],
        'cast': '|'.join(c['name'] for c in cast[:5]),
        'keywords': '|'.join(k['name'] for k in (d.get('keywords') or {}).get('keywords', [])[:25]),
        'tmdb_rating': d.get('vote_average') or 0,
        'tmdb_votes': d.get('vote_count') or 0,
        'release': d.get('release_date') or '',
    }


def main():
    movies = pd.read_csv(os.path.join(Config.PROCESSED_DATA_DIR, 'movies.csv.gz'))
    todo = movies[(movies['vote_count'] >= MIN_VOTES) & (movies['tmdbId'] > 0)][['movieId', 'tmdbId']]

    done = {}
    if os.path.exists(CACHE):
        with open(CACHE, encoding='utf-8') as f:
            for line in f:
                try:
                    r = json.loads(line)
                    done[r['movieId']] = r
                except (json.JSONDecodeError, KeyError):
                    continue
    pending = [(int(m), int(t)) for m, t in todo.itertuples(index=False) if int(m) not in done]
    print(f"{len(todo)} films, {len(done)} cached, {len(pending)} to fetch", flush=True)

    s = session()
    lock = threading.Lock()
    t0 = time.time()

    def fetch(pair):
        movie_id, tmdb_id = pair
        try:
            r = s.get(f"https://api.themoviedb.org/3/movie/{tmdb_id}",
                      params={'append_to_response': 'credits,keywords', 'language': 'en-US'}, timeout=15)
            data = r.json() if r.status_code == 200 else None
        except (requests.RequestException, ValueError):
            return None   # transient: left uncached, picked up by the next run
        return trim(movie_id, tmdb_id, data)

    with open(CACHE, 'a', encoding='utf-8') as out, ThreadPoolExecutor(WORKERS) as pool:
        futures = [pool.submit(fetch, p) for p in pending]
        for n, fut in enumerate(as_completed(futures), 1):
            rec = fut.result()
            if rec is None:
                continue
            with lock:
                out.write(json.dumps(rec, ensure_ascii=False) + '\n')
                done[rec['movieId']] = rec
            if n % 1000 == 0:
                rate = n / (time.time() - t0)
                print(f"  {n}/{len(pending)}  {rate:.0f}/s", flush=True)

    rows = [r for r in done.values() if not r.get('missing')]
    df = pd.DataFrame(rows).drop(columns=['missing'], errors='ignore')
    df.to_csv(OUT, index=False, compression='gzip')
    print(f"Wrote {len(df)} films to {OUT} ({os.path.getsize(OUT) / 1e6:.1f} MB)")


if __name__ == '__main__':
    main()
