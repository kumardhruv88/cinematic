"""
Offline training for the CINEMATIQ recommendation engine.

Input : MovieLens ml-32m in backend/data/raw (ratings.csv, movies.csv, tags.csv, links.csv)
Output: backend/data/models/engine.npz        - arrays loaded by engine.RecommendationEngine
        backend/data/processed/movies.csv.gz  - catalog metadata used by the API

Usage:
  python train_models.py           # train on all ratings, write artifacts
  python train_models.py --eval    # hold out unseen users, report Recall/NDCG@12

Requires the training extras: pip install -r requirements-train.txt
"""
import argparse
import gc
import os
import re
import time

import numpy as np
import pandas as pd
from scipy import sparse
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfTransformer
from sklearn.utils.extmath import randomized_svd

from config import Config
from engine.recommender import RecommendationEngine

MIN_RATINGS = 20          # a title needs this many ratings to be recommendable
PRIOR_VOTES = 150         # Bayesian-average prior strength
MAX_USER_RATINGS = 1000   # cap very heavy raters so they do not dominate similarities
EMB_DIM = 64
N_NEIGHBORS = 50
SUPPORT_SHRINK = 50       # damp similarities to titles with little support
TREND_WINDOW_DAYS = 3 * 365
EVAL_USERS = 3000
EVAL_K = 12               # two rows of six cards
EVAL_HISTORY = 15
EVAL_TARGETS = 5

ARTICLES = r"(The|A|An|Les|La|Le|L'|Il|Das|Der|Die|El|Los|Las|Den|Det|De|Une|Un|Ein|Eine)"


def log(msg, t0=[time.time()]):
    print(f"[{time.time() - t0[0]:7.1f}s] {msg}", flush=True)


# ---------------------------------------------------------------- loading
class Ratings:
    """32M ratings held as four flat numpy arrays (~512 MB), sorted by user."""

    def __init__(self, raw):
        df = pd.read_csv(
            os.path.join(raw, 'ratings.csv'),
            dtype={'userId': np.int32, 'movieId': np.int32, 'rating': np.float32, 'timestamp': np.int64},
            engine='pyarrow' if _has_pyarrow() else 'c',
        )
        self.u = df['userId'].to_numpy(np.int32)
        self.m = df['movieId'].to_numpy(np.int32)
        self.r = df['rating'].to_numpy(np.float32)
        self.ts = df['timestamp'].to_numpy(np.int64).astype(np.int32)
        del df
        gc.collect()
        if np.any(self.u[1:] < self.u[:-1]):
            order = np.argsort(self.u, kind='stable')
            for name in ('u', 'm', 'r', 'ts'):
                setattr(self, name, getattr(self, name)[order])
            del order

    def __len__(self):
        return len(self.u)


def _has_pyarrow():
    try:
        import pyarrow  # noqa: F401
        return True
    except ImportError:
        return False


def display_title(raw_title):
    """'Dark Knight, The (2008)' -> 'The Dark Knight'; drops year and alt-title."""
    t = re.sub(r'\s*\(\d{4}(?:[-–]\d{0,4})?\)\s*$', '', str(raw_title)).strip()
    while True:  # drop trailing alternate titles: "Léon: The Professional (a.k.a. ...) (Léon)"
        stripped = re.sub(r'\s*\([^()]*\)\s*$', '', t).strip()
        if not stripped or stripped == t:
            break
        t = stripped
    m = re.match(rf'^(.*), {ARTICLES}$', t)
    if m:
        art = m.group(2)
        t = f"{art}{'' if art.endswith(chr(39)) else ' '}{m.group(1)}"
    return t


def build_catalog(raw, R):
    movies = pd.read_csv(os.path.join(raw, 'movies.csv'))
    links = pd.read_csv(os.path.join(raw, 'links.csv'))
    movies['year'] = movies['title'].str.extract(r'\((\d{4})\)\s*$')[0].fillna(0).astype(int)
    movies['display_title'] = movies['title'].map(display_title)
    movies['genres'] = movies['genres'].replace('(no genres listed)', '')

    size = int(max(R.m.max(), movies['movieId'].max())) + 1
    count = np.bincount(R.m, minlength=size)
    total = np.bincount(R.m, weights=R.r, minlength=size)
    recent = np.bincount(R.m[R.ts >= R.ts.max() - TREND_WINDOW_DAYS * 86400], minlength=size)

    ids = movies['movieId'].to_numpy()
    movies['count'] = count[ids]
    movies['mean'] = np.where(count[ids] > 0, total[ids] / np.maximum(count[ids], 1), 0.0)
    movies['recent'] = recent[ids]
    movies = movies.merge(links, on='movieId', how='left')

    global_mean = float(total.sum() / count.sum())
    v, m = movies['count'], PRIOR_VOTES
    movies['bayes'] = (v / (v + m)) * movies['mean'] + (m / (v + m)) * global_mean
    movies['tmdbId'] = movies['tmdbId'].fillna(0).astype(int)
    movies['imdbId'] = movies['imdbId'].fillna(0).astype(int)
    return movies, global_mean


# ------------------------------------------------------------ CF features
def preference_matrix(R, col_lookup, row_mask=None):
    """
    Implicit-preference matrix (users x items): only ratings >= 3 count,
    weighted by enthusiasm (3 -> 0.5 ... 5 -> 2.5); each user keeps at most
    their MAX_USER_RATINGS most recent, and rows are scaled by 1/sqrt(n) so
    prolific raters do not drown everyone else out.
    """
    col = col_lookup[R.m]
    keep = (R.r >= 3.0) & (col >= 0)
    if row_mask is not None:
        keep &= row_mask
    u, c, v, t = R.u[keep], col[keep], R.r[keep], R.ts[keep]
    del col, keep
    gc.collect()

    starts = np.flatnonzero(np.r_[True, u[1:] != u[:-1]])
    counts = np.diff(np.r_[starts, len(u)])
    drop = np.zeros(len(u), dtype=bool)
    for s, n in zip(starts[counts > MAX_USER_RATINGS], counts[counts > MAX_USER_RATINGS]):
        seg = t[s:s + n]
        cutoff = np.partition(seg, n - MAX_USER_RATINGS)[n - MAX_USER_RATINGS]
        drop[s:s + n] = seg < cutoff
    if drop.any():
        u, c, v = u[~drop], c[~drop], v[~drop]
    del t, drop

    starts = np.flatnonzero(np.r_[True, u[1:] != u[:-1]])
    counts = np.diff(np.r_[starts, len(u)])
    indptr = np.r_[0, np.cumsum(counts)].astype(np.int64)
    vals = (v - 2.5) / np.repeat(np.sqrt(counts).astype(np.float32), counts)
    n_items = int(col_lookup.max()) + 1
    X = sparse.csr_matrix((vals.astype(np.float32), c.astype(np.int32), indptr),
                          shape=(len(counts), n_items))
    support = np.bincount(c, minlength=n_items).astype(np.float32)
    return X, support


def item_embeddings(X):
    _, s, vt = randomized_svd(X, n_components=EMB_DIM, n_iter=6, random_state=42)
    emb = (vt.T * s).astype(np.float32)
    return emb / np.maximum(np.linalg.norm(emb, axis=1, keepdims=True), 1e-9)


def item_neighbors(X, support, block=512):
    """Exact item-item cosine on the preference matrix, top-K per item.
    Normalises X's columns in place (X is not needed afterwards)."""
    norms = np.sqrt(np.bincount(X.indices, weights=X.data.astype(np.float64) ** 2, minlength=X.shape[1]))
    X.data *= (1.0 / np.maximum(norms, 1e-9)).astype(np.float32)[X.indices]
    Xn = X
    XnT = Xn.T.tocsr()
    shrink = (support / (support + SUPPORT_SHRINK)).astype(np.float32)
    n = X.shape[1]
    idx = np.zeros((n, N_NEIGHBORS), dtype=np.int32)
    sim = np.zeros((n, N_NEIGHBORS), dtype=np.float32)
    for start in range(0, n, block):
        stop = min(start + block, n)
        S = (XnT[start:stop] @ Xn).toarray()
        S *= shrink[None, :]
        S[np.arange(stop - start), np.arange(start, stop)] = 0.0
        top = np.argpartition(-S, N_NEIGHBORS, axis=1)[:, :N_NEIGHBORS]
        vals = np.take_along_axis(S, top, axis=1)
        order = np.argsort(-vals, axis=1)
        idx[start:stop] = np.take_along_axis(top, order, axis=1)
        sim[start:stop] = np.take_along_axis(vals, order, axis=1)
        if (start // block) % 10 == 0:
            log(f"  neighbours {stop}/{n}")
    return idx, sim


# ------------------------------------------------------- content features
def content_features(raw, cat):
    genre_names = sorted({g for gs in cat['genres'] for g in gs.split('|') if g})
    G = np.zeros((len(cat), len(genre_names)), dtype=np.float32)
    gpos = {g: i for i, g in enumerate(genre_names)}
    for r, gs in enumerate(cat['genres']):
        for g in gs.split('|'):
            if g:
                G[r, gpos[g]] = 1.0

    # Community tags -> TF-IDF -> 48-d semantic vector
    tags = pd.read_csv(os.path.join(raw, 'tags.csv'), usecols=['userId', 'movieId', 'tag'])
    tags['tag'] = tags['tag'].astype(str).str.lower().str.strip()
    tags = tags.drop_duplicates(['userId', 'movieId', 'tag'])
    row_of = pd.Series(np.arange(len(cat)), index=cat['movieId'])
    tags = tags[tags['movieId'].isin(row_of.index)]
    tag_movies = tags.groupby('tag')['movieId'].nunique()
    vocab = tag_movies[tag_movies >= 10].index
    tags = tags[tags['tag'].isin(vocab)]
    # Top tags per film (by how many people applied them) - shown and searched by the site
    per_film = tags.groupby(['movieId', 'tag']).size().rename('n').reset_index()
    per_film = per_film[per_film['n'] >= 2].sort_values(['movieId', 'n'], ascending=[True, False])
    top_tags = per_film.groupby('movieId')['tag'].apply(lambda t: '|'.join(t.head(12)))
    tcol = pd.Series(np.arange(len(vocab)), index=vocab)
    T = sparse.csr_matrix(
        (np.ones(len(tags), dtype=np.float32),
         (row_of.loc[tags['movieId']].to_numpy(), tcol.loc[tags['tag']].to_numpy())),
        shape=(len(cat), len(vocab)))
    T = TfidfTransformer(sublinear_tf=True).fit_transform(T)
    tag_vec = TruncatedSVD(n_components=48, random_state=42).fit_transform(T).astype(np.float32)
    tag_vec /= np.maximum(np.linalg.norm(tag_vec, axis=1, keepdims=True), 1e-9)

    decades = np.clip((cat['year'].to_numpy() - 1900) // 10, 0, 12)
    D = np.zeros((len(cat), 13), dtype=np.float32)
    D[np.arange(len(cat)), decades] = 1.0

    Gn = G / np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-9)
    content = np.hstack([0.65 * Gn, 0.65 * tag_vec, 0.35 * D])
    content /= np.maximum(np.linalg.norm(content, axis=1, keepdims=True), 1e-9)
    return content.astype(np.float32), G.astype(bool), genre_names, top_tags


def scaled(x, lo_q=0.0, hi_q=1.0):
    lo, hi = np.quantile(x, lo_q), np.quantile(x, hi_q)
    return np.clip((x - lo) / max(hi - lo, 1e-9), 0, 1).astype(np.float32)


def build_arrays(R, raw, cat, row_mask=None):
    col_lookup = np.full(int(max(R.m.max(), cat['movieId'].max())) + 1, -1, dtype=np.int32)
    col_lookup[cat['movieId'].to_numpy()] = np.arange(len(cat), dtype=np.int32)
    log("Building preference matrix")
    X, support = preference_matrix(R, col_lookup, row_mask)
    log(f"  {X.shape[0]} users x {X.shape[1]} titles, {X.nnz:,} preferences")
    log("Latent factors (randomized SVD)")
    emb = item_embeddings(X)
    log("Item-to-item neighbours")
    nbr_idx, nbr_sim = item_neighbors(X, support)
    del X
    gc.collect()
    log("Content features (genres + tags + era)")
    content, genre_matrix, genre_names, top_tags = content_features(raw, cat)
    return {
        'movie_ids': cat['movieId'].to_numpy(np.int32),
        'emb': emb.astype(np.float16),
        'content': content.astype(np.float16),
        'nbr_idx': nbr_idx.astype(np.int32),
        'nbr_sim': nbr_sim.astype(np.float16),
        'quality': scaled(cat['bayes'].to_numpy(), 0.05, 0.995),
        'popularity': scaled(np.log1p(cat['count'].to_numpy()), 0.0, 1.0),
        'trend': scaled(np.log1p(cat['recent'].to_numpy()), 0.0, 1.0),
        'genre_names': np.array(genre_names),
        'genre_matrix': genre_matrix,
        '_top_tags': top_tags,
    }


# -------------------------------------------------------------- evaluation
def split_eval_users(R, cat, rng):
    """Pick users who will be completely unseen in training; each becomes an
    anonymous session: their 15 most recent loved titles are the history, the
    5 loved titles that came next are what we hope to recommend."""
    in_cat = np.zeros(int(max(R.m.max(), cat['movieId'].max())) + 1, dtype=bool)
    in_cat[cat['movieId'].to_numpy()] = True
    pos = (R.r >= 4.0) & in_cat[R.m]
    per_user = np.bincount(R.u[pos], minlength=int(R.u.max()) + 1)
    eligible = np.flatnonzero(per_user >= EVAL_HISTORY + EVAL_TARGETS)
    test_users = rng.choice(eligible, size=min(EVAL_USERS, len(eligible)), replace=False)
    is_test = np.zeros(len(per_user), dtype=bool)
    is_test[test_users] = True

    sel = pos & is_test[R.u]
    u, m, ts = R.u[sel], R.m[sel], R.ts[sel]
    order = np.lexsort((ts, u))
    u, m = u[order], m[order]
    sessions = []
    for seg in np.split(m, np.flatnonzero(np.diff(u)) + 1):
        hist = seg[-(EVAL_TARGETS + EVAL_HISTORY):-EVAL_TARGETS][::-1]   # most recent first
        sessions.append((hist.tolist(), set(seg[-EVAL_TARGETS:].tolist())))
    train_rows = ~is_test[R.u]
    return train_rows, sessions


def evaluate(name, recommend_fn, sessions, quality_lookup=None):
    recall, ndcg, seen, qual = [], [], set(), []
    disc = 1.0 / np.log2(np.arange(2, EVAL_K + 2))
    ideal = disc[:EVAL_TARGETS].sum()
    for hist, targets in sessions:
        recs = recommend_fn(hist)[:EVAL_K]
        hits = np.array([r in targets for r in recs], dtype=float)
        recall.append(hits.sum() / len(targets))
        ndcg.append((hits * disc[:len(hits)]).sum() / ideal)
        seen.update(recs)
        if quality_lookup is not None:
            qual.extend(quality_lookup.get(r, 0.0) for r in recs)
    extra = f"  avg rating of recs {np.mean(qual):.2f}" if qual else ""
    print(f"  {name:<34} Recall@{EVAL_K} {np.mean(recall):.4f}  NDCG@{EVAL_K} {np.mean(ndcg):.4f}"
          f"  coverage {len(seen):>5}{extra}", flush=True)


def run_eval(R, raw, cat):
    rng = np.random.default_rng(7)
    train_rows, sessions = split_eval_users(R, cat, rng)
    log(f"Eval: {len(sessions)} held-out users never seen in training")
    arrays = build_arrays(R, raw, cat, row_mask=train_rows)
    del train_rows
    eng = RecommendationEngine(arrays)
    bayes = dict(zip(cat['movieId'], cat['bayes']))

    pop = [r['movieId'] for r in eng.popular(top_n=EVAL_K + EVAL_HISTORY)]
    print(f"\nResults (hold out last {EVAL_TARGETS} loved titles, {EVAL_HISTORY}-title session):")
    evaluate("Popular & acclaimed (no history)", lambda h: [m for m in pop if m not in h], sessions, bayes)

    def variant(**over):
        saved = {k: getattr(RecommendationEngine, k) for k in over}
        def fn(h):
            for k, v in over.items():
                setattr(eng, k, v)
            out = [r['movieId'] for r in eng.recommend(h, top_n=EVAL_K)]
            for k, v in saved.items():
                setattr(eng, k, v)
            return out
        return fn

    evaluate("Item-to-item CF only", variant(W_KNN=1, W_EMB=0, W_CONTENT=0, MMR_LAMBDA=1.0), sessions, bayes)
    evaluate("Latent taste vector only", variant(W_KNN=0, W_EMB=1, W_CONTENT=0, MMR_LAMBDA=1.0), sessions, bayes)
    evaluate("Content only", variant(W_KNN=0, W_EMB=0, W_CONTENT=1, MMR_LAMBDA=1.0), sessions, bayes)
    evaluate("Hybrid, no diversity", variant(MMR_LAMBDA=1.0), sessions, bayes)
    evaluate("Hybrid + MMR (shipped)", variant(), sessions, bayes)
    for w in [(0.6, 0.3, 0.1), (0.4, 0.45, 0.15), (0.5, 0.35, 0.15)]:
        for floor in (0.5, 0.7, 0.85):
            evaluate(f"  knn/emb/cont={w} floor={floor}",
                     variant(W_KNN=w[0], W_EMB=w[1], W_CONTENT=w[2], QUALITY_FLOOR=floor), sessions, bayes)


# -------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--eval', action='store_true', help='offline evaluation on held-out users')
    args = ap.parse_args()

    raw = Config.RAW_DATA_DIR
    log("Loading ratings")
    R = Ratings(raw)
    log(f"  {len(R):,} ratings")
    movies, global_mean = build_catalog(raw, R)
    cat = movies[movies['count'] >= MIN_RATINGS].sort_values('movieId').reset_index(drop=True)
    log(f"Recommendable catalog: {len(cat)} titles (>= {MIN_RATINGS} ratings), global mean {global_mean:.2f}")

    if args.eval:
        run_eval(R, raw, cat)
        return

    arrays = build_arrays(R, raw, cat)
    del R
    os.makedirs(Config.MODEL_DIR, exist_ok=True)
    os.makedirs(Config.PROCESSED_DATA_DIR, exist_ok=True)
    top_tags = arrays.pop('_top_tags')
    np.savez_compressed(os.path.join(Config.MODEL_DIR, 'engine.npz'), **arrays)

    out = movies.rename(columns={'count': 'vote_count'})
    out['tags'] = out['movieId'].map(top_tags).fillna('')
    out['ml_rating'] = out['mean'].round(2)
    out = out[['movieId', 'display_title', 'title', 'year', 'genres', 'tmdbId', 'imdbId',
               'vote_count', 'ml_rating', 'bayes', 'recent', 'tags']]
    out['bayes'] = out['bayes'].round(3)
    out.to_csv(os.path.join(Config.PROCESSED_DATA_DIR, 'movies.csv.gz'), index=False, compression='gzip')
    log("Artifacts written: data/models/engine.npz, data/processed/movies.csv.gz")


if __name__ == '__main__':
    main()
