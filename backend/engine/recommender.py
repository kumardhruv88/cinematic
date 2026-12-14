"""
CINEMATIQ recommendation engine (runtime).

Pure numpy, so the serverless bundle stays small. All heavy lifting happens
offline in train_models.py, which writes the arrays this class loads.

Scoring for a session (list of movies the visitor opened / saved):

  1. Item-to-item CF  - Amazon-style precomputed neighbour lists
                        ("people who loved X also loved Y"), summed over the
                        history with a recency decay.
  2. Taste vector     - Netflix-style latent factors: the weighted mean of the
                        history's item embeddings, cosine-matched to every movie.
  3. Content profile  - genres + community tags + era, so thin-data titles and
                        niche tastes still get a signal (Spotify-style hybrid).
  4. Quality prior    - Bayesian-average rating: well-loved titles win ties,
                        titles with a handful of votes never surface.
  5. Re-ranking       - MMR diversification so a row is not six sequels.

Every result carries a `because` movieId + `reason` string, so the
recommendation is explainable.
"""
import numpy as np


class RecommendationEngine:
    # Blend weights (tuned offline, see train_models.py --eval)
    W_KNN = 0.40
    W_EMB = 0.45
    W_CONTENT = 0.15
    QUALITY_FLOOR = 0.70   # relevance * (FLOOR + (1-FLOOR) * quality)
    RECENCY_DECAY = 0.85   # weight of the n-th most recent history item = decay**n
    SAVED_BOOST = 1.5      # titles in "My List" count more than a page view
    MMR_LAMBDA = 0.80      # 1.0 = pure relevance, lower = more diverse
    CANDIDATES = 300

    def __init__(self, arrays):
        self.movie_ids = arrays['movie_ids'].astype(np.int64)
        self.index = {int(m): i for i, m in enumerate(self.movie_ids)}
        self.emb = arrays['emb'].astype(np.float32)
        self.content = arrays['content'].astype(np.float32)
        self.nbr_idx = arrays['nbr_idx'].astype(np.int64)
        self.nbr_sim = arrays['nbr_sim'].astype(np.float32)
        self.quality = arrays['quality'].astype(np.float32)
        self.popularity = arrays['popularity'].astype(np.float32)
        self.trend = arrays['trend'].astype(np.float32)
        self.genre_names = [str(g) for g in arrays['genre_names']]
        self.genre_matrix = arrays['genre_matrix'].astype(bool)
        self.n = len(self.movie_ids)

    @classmethod
    def load(cls, path):
        with np.load(path, allow_pickle=False) as z:
            return cls({k: z[k] for k in z.files})

    # ------------------------------------------------------------------ public
    SKIP_PENALTY = 0.35    # how hard to push away films close to ones you skipped

    STRETCH_POP = 0.6      # at stretch=1, the most-watched films lose this share of their score
    STRETCH_MMR = 0.35     # ...and the diversity trade-off loosens by this much

    def recommend(self, history, top_n=20, genre=None, saved=None, exclude=None, skipped=None, stretch=0.0):
        """
        history: movieIds, most recent first (what the visitor opened).
        saved:   movieIds liked / in the visitor's list (stronger positive signal).
        skipped: movieIds the visitor said "not for me" to (excluded, and their
                 closest look-alikes are pushed down).
        stretch: 0 = familiar, well-known picks; 1 = adventurous: less-watched
                 films and a wider spread.
        Returns [{'movieId', 'score', 'because', 'reason'}].
        """
        stretch = float(np.clip(stretch or 0.0, 0.0, 1.0))
        hist_idx, hist_w = self._session(history, saved)
        skip_idx = np.array([i for i in (self.index.get(self._as_int(m)) for m in skipped or []) if i is not None],
                            dtype=np.int64)
        mask = self._candidate_mask(genre, list(exclude or []) + list(skipped or []), hist_idx)

        if len(hist_idx) == 0:
            return self._cold_start(mask, top_n, genre)

        score, knn_from = self._relevance(hist_idx, hist_w)
        if stretch:
            score = score * (1.0 - self.STRETCH_POP * stretch * self.popularity)
        if len(skip_idx):
            near_skip = np.clip((self.emb @ self.emb[skip_idx].T).max(axis=1), 0.0, None)
            score = score * (1.0 - self.SKIP_PENALTY * near_skip ** 2)
        score[~mask] = -np.inf

        picks = self._rerank(score, top_n, lam=self.MMR_LAMBDA - self.STRETCH_MMR * stretch)
        results = []
        for i in picks:
            because = self._explain(i, hist_idx, hist_w, knn_from)
            results.append({
                'movieId': int(self.movie_ids[i]),
                'score': round(float(score[i]), 4),
                'because': int(self.movie_ids[because]) if because is not None else None,
                'reason': 'because_you_watched' if because is not None else 'matches_your_taste',
            })
        return results

    def taste_scores(self, history, saved=None):
        """One person's quality-weighted relevance for every film (None if no usable history)."""
        hist_idx, hist_w = self._session(history, saved)
        if len(hist_idx) == 0:
            return None, hist_idx
        score, _ = self._relevance(hist_idx, hist_w)
        return score, hist_idx

    def blend(self, people, top_n=24, exclude=None):
        """Watch party: films that suit everyone, not just the average.

        people: [[movieId, ...], ...] — each person's favourites.
        Each person's scores are scaled to their own best match, then combined
        as mean − 0.7·spread, so a film one person loves and another would hate
        loses to one everybody likes. Returns [{'movieId', 'fits': [0..1 per person]}].
        """
        rows, picked = [], []
        for favs in people:
            score, idx = self.taste_scores(favs)
            if score is None:
                continue
            others = np.delete(score, idx)           # scale to their best match, not their favourites
            top = float(others.max()) if len(others) and others.max() > 0 else 1.0
            rows.append(np.clip(score / top, 0.0, 1.0))
            picked.extend(idx.tolist())
        if not rows:
            return []
        m = np.vstack(rows)
        combined = (m.mean(axis=0) - 0.7 * m.std(axis=0)).astype(np.float32)
        mask = self._candidate_mask(None, list(exclude or []), np.array(sorted(set(picked)), dtype=np.int64))
        combined[~mask] = -np.inf
        picks = self._rerank(combined, top_n, lam=0.75)
        return [{'movieId': int(self.movie_ids[i]), 'fits': [round(float(r[i]), 3) for r in m]} for i in picks]

    def similar(self, movie_id, top_n=12):
        """'More like this' for a detail page: item-to-item neighbours + taste match."""
        return self.recommend([movie_id], top_n=top_n)

    def popular(self, top_n=20, genre=None):
        return self._cold_start(self._candidate_mask(genre, None, []), top_n, genre)

    # ---------------------------------------------------------------- internal
    def _session(self, history, saved):
        weights = {}
        for pos, mid in enumerate(history or []):
            i = self.index.get(self._as_int(mid))
            if i is not None and i not in weights:
                weights[i] = self.RECENCY_DECAY ** pos
        for mid in saved or []:
            i = self.index.get(self._as_int(mid))
            if i is not None:
                weights[i] = max(weights.get(i, 0.0), 1.0) * self.SAVED_BOOST
        idx = np.fromiter(weights.keys(), dtype=np.int64, count=len(weights))
        w = np.fromiter(weights.values(), dtype=np.float32, count=len(weights))
        return idx, w

    @staticmethod
    def _as_int(v):
        try:
            return int(v)
        except (TypeError, ValueError):
            return None

    def _candidate_mask(self, genre, exclude, hist_idx):
        mask = np.ones(self.n, dtype=bool)
        if genre:
            if genre in self.genre_names:
                mask &= self.genre_matrix[:, self.genre_names.index(genre)]
            else:
                mask[:] = False
        if len(hist_idx):
            mask[hist_idx] = False
        for mid in exclude or []:
            i = self.index.get(self._as_int(mid))
            if i is not None:
                mask[i] = False
        return mask

    def _knn_scores(self, hist_idx, hist_w):
        scores = np.zeros(self.n, dtype=np.float32)
        best = np.zeros(self.n, dtype=np.float32)
        source = np.full(self.n, -1, dtype=np.int64)
        for i, w in zip(hist_idx, hist_w):
            nb = self.nbr_idx[i]
            s = self.nbr_sim[i] * w
            scores[nb] += s
            better = s > best[nb]
            best[nb[better]] = s[better]
            source[nb[better]] = i
        top = scores.max()
        if top > 0:
            scores /= top
        return scores, source

    @staticmethod
    def _profile(matrix, idx, w):
        v = (matrix[idx] * w[:, None]).sum(axis=0)
        norm = np.linalg.norm(v)
        return v / norm if norm > 0 else v

    def _relevance(self, hist_idx, hist_w):
        """Blend item-kNN, taste embedding and content, damped for low-quality films."""
        knn, knn_from = self._knn_scores(hist_idx, hist_w)
        u = self._profile(self.emb, hist_idx, hist_w)
        emb_s = np.clip(self.emb @ u, 0.0, None)
        c = self._profile(self.content, hist_idx, hist_w)
        content_s = np.clip(self.content @ c, 0.0, None)
        rel = self.W_KNN * knn + self.W_EMB * emb_s + self.W_CONTENT * content_s
        return rel * (self.QUALITY_FLOOR + (1.0 - self.QUALITY_FLOOR) * self.quality), knn_from

    def _cold_start(self, mask, top_n, genre):
        # No history yet: well-loved, widely seen, currently watched titles,
        # diversified so the first row spans several tastes.
        score = 0.55 * self.quality + 0.30 * self.popularity + 0.15 * self.trend
        score = score.astype(np.float32)
        score[~mask] = -np.inf
        picks = self._rerank(score, top_n, lam=0.70)
        reason = 'top_in_genre' if genre else 'popular_and_acclaimed'
        return [{'movieId': int(self.movie_ids[i]), 'score': round(float(score[i]), 4),
                 'because': None, 'reason': reason} for i in picks]

    def _rerank(self, score, top_n, lam=None):
        """Maximal Marginal Relevance over the top candidates."""
        lam = self.MMR_LAMBDA if lam is None else lam
        valid = np.flatnonzero(np.isfinite(score))
        if len(valid) == 0:
            return []
        k = min(self.CANDIDATES, len(valid))
        cand = valid[np.argpartition(-score[valid], k - 1)[:k]]
        cand = cand[np.argsort(-score[cand])]
        rel = score[cand]
        spread = rel.max() - rel.min()
        rel = (rel - rel.min()) / spread if spread > 0 else np.ones_like(rel)

        vec = np.hstack([self.emb[cand], self.content[cand]]) / np.sqrt(2.0)
        sim = vec @ vec.T

        chosen = [0]
        max_sim = sim[0].copy()
        available = np.ones(len(cand), dtype=bool)
        available[0] = False
        while len(chosen) < min(top_n, len(cand)):
            mmr = lam * rel - (1.0 - lam) * max_sim
            mmr[~available] = -np.inf
            j = int(np.argmax(mmr))
            chosen.append(j)
            available[j] = False
            max_sim = np.maximum(max_sim, sim[j])
        return [int(cand[j]) for j in chosen]

    def _explain(self, i, hist_idx, hist_w, knn_from):
        if knn_from[i] >= 0:
            return int(knn_from[i])
        sims = (self.emb[hist_idx] @ self.emb[i]) * hist_w
        j = int(np.argmax(sims))
        return int(hist_idx[j]) if sims[j] > 0.2 else None
