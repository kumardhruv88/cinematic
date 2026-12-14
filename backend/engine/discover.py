"""
Natural-language search over the catalogue.

A query is read into
  * constraints - genres, decades / years, language, runtime, people,
                  exclusions ("nothing scary", "not too violent")
  * meaning     - anchor films ("feels like Interstellar") and a mood
                  ("uplifting", "unreliable narrator", "twist ending")

Constraints filter; meaning ranks. The mood is matched against each film's
community tags, TMDB keywords and genres through a small IDF-weighted
inverted index built at start-up (pure numpy). Anchors go through the
recommendation engine, so "like Interstellar" means what Interstellar's
audience also loved. A Bayesian quality prior breaks ties.

Every result says why it is there, and the response says how the query was
understood - including any filter that had to be relaxed.
"""
import math
import re
from dataclasses import dataclass, field

import numpy as np

GENRE_ALIASES = {
    'action': 'Action', 'adventure': 'Adventure', 'animation': 'Animation', 'animated': 'Animation',
    'cartoon': 'Animation', 'anime': 'Animation', 'kids': 'Children', 'children': 'Children',
    'family': 'Children', 'comedy': 'Comedy', 'comedies': 'Comedy', 'funny': 'Comedy',
    'crime': 'Crime', 'gangster': 'Crime', 'documentary': 'Documentary', 'documentaries': 'Documentary',
    'doc': 'Documentary', 'docs': 'Documentary', 'drama': 'Drama', 'fantasy': 'Fantasy',
    'noir': 'Film-Noir', 'horror': 'Horror', 'horrors': 'Horror', 'scary': 'Horror',
    'imax': 'IMAX', 'musical': 'Musical', 'musicals': 'Musical', 'mystery': 'Mystery',
    'mysteries': 'Mystery', 'romance': 'Romance', 'romantic': 'Romance', 'romcom': 'Romance',
    'scifi': 'Sci-Fi', 'sci-fi': 'Sci-Fi', 'science fiction': 'Sci-Fi', 'sci fi': 'Sci-Fi',
    'thriller': 'Thriller', 'thrillers': 'Thriller', 'war': 'War', 'western': 'Western', 'westerns': 'Western',
    'film noir': 'Film-Noir', 'film-noir': 'Film-Noir',
}

LANGUAGES = {
    'english': 'en', 'korean': 'ko', 'japanese': 'ja', 'french': 'fr', 'hindi': 'hi', 'bollywood': 'hi',
    'spanish': 'es', 'italian': 'it', 'german': 'de', 'chinese': 'zh', 'mandarin': 'zh', 'cantonese': 'cn',
    'hong kong': 'cn', 'swedish': 'sv', 'danish': 'da', 'norwegian': 'no', 'russian': 'ru', 'tamil': 'ta',
    'telugu': 'te', 'malayalam': 'ml', 'persian': 'fa', 'iranian': 'fa', 'turkish': 'tr',
    'portuguese': 'pt', 'brazilian': 'pt', 'thai': 'th', 'polish': 'pl', 'dutch': 'nl', 'greek': 'el',
    'mexican': 'es', 'argentinian': 'es', 'finnish': 'fi', 'hungarian': 'hu', 'czech': 'cs',
}
LANG_NAMES = {v: k.title() for k, v in LANGUAGES.items() if k not in ('bollywood', 'mexican', 'argentinian',
                                                                      'brazilian', 'iranian', 'mandarin', 'hong kong')}
LANG_NAMES.update({'cn': 'Cantonese', 'zh': 'Chinese'})

# Mood words -> tags / keywords they stand for (matched against the index)
MOODS = {
    'uplifting': ['feel-good', 'inspirational', 'heartwarming', 'uplifting', 'hope', 'life affirming'],
    'feel good': ['feel-good', 'heartwarming', 'funny', 'happy ending', 'uplifting'],
    'feelgood': ['feel-good', 'heartwarming', 'happy ending'],
    'happy': ['feel-good', 'happy ending', 'heartwarming'],
    'cozy': ['feel-good', 'heartwarming', 'cute', 'sweet'],
    'comforting': ['feel-good', 'heartwarming', 'cute'],
    'wholesome': ['feel-good', 'heartwarming', 'family'],
    'inspiring': ['inspirational', 'inspiring', 'true story', 'underdog'],
    'emotional': ['emotional', 'tearjerker', 'moving', 'touching', 'sad', 'bittersweet'],
    'sad': ['sad', 'tearjerker', 'depressing', 'melancholic', 'bittersweet'],
    'cry': ['tearjerker', 'sad', 'emotional', 'moving'],
    'tearjerker': ['tearjerker', 'emotional', 'sad'],
    'dark': ['dark', 'bleak', 'disturbing', 'dark comedy', 'gritty'],
    'gritty': ['gritty', 'realistic', 'violent', 'dark'],
    'disturbing': ['disturbing', 'dark', 'psychological', 'violent'],
    'mind bending': ['mindfuck', 'twist ending', 'surreal', 'thought-provoking', 'complicated', 'nonlinear'],
    'mind-bending': ['mindfuck', 'twist ending', 'surreal', 'thought-provoking', 'complicated', 'nonlinear'],
    'mindbending': ['mindfuck', 'twist ending', 'surreal', 'complicated'],
    'trippy': ['surreal', 'trippy', 'psychedelic', 'mindfuck'],
    'thought provoking': ['thought-provoking', 'philosophical', 'intellectual', 'social commentary'],
    'smart': ['intelligent', 'clever', 'thought-provoking', 'witty'],
    'clever': ['clever', 'witty', 'intelligent', 'twist ending'],
    'twist': ['twist ending', 'plot twist', 'surprise ending'],
    'twisty': ['twist ending', 'plot twist', 'complicated'],
    'shocking ending': ['twist ending', 'plot twist', 'surprise ending', 'shocking'],
    'unreliable narrator': ['unreliable narrator', 'twist ending', 'psychological', 'mental illness'],
    'psychological': ['psychological', 'psychology', 'mental illness', 'mindfuck'],
    'hilarious': ['hilarious', 'funny', 'very funny', 'comedy'],
    'funny': ['funny', 'hilarious', 'witty', 'comedy'],
    'romantic': ['romance', 'romantic', 'love story', 'love'],
    'love story': ['love story', 'romance', 'romantic'],
    'scary': ['scary', 'creepy', 'horror', 'suspense', 'tense'],
    'creepy': ['creepy', 'atmospheric', 'scary', 'eerie'],
    'tense': ['tense', 'suspense', 'suspenseful', 'gripping'],
    'suspenseful': ['suspense', 'tense', 'gripping'],
    'gripping': ['gripping', 'suspense', 'tense', 'intense'],
    'intense': ['intense', 'tense', 'gripping', 'violent'],
    'atmospheric': ['atmospheric', 'visually appealing', 'moody', 'slow'],
    'beautiful': ['visually appealing', 'beautiful', 'cinematography', 'stunning visuals'],
    'visually stunning': ['visually appealing', 'cinematography', 'beautiful', 'visually stunning'],
    'epic': ['epic', 'visually appealing', 'great soundtrack', 'war'],
    'heist': ['heist', 'robbery', 'bank robbery', 'caper', 'con artist'],
    'space': ['space', 'space travel', 'astronaut', 'outer space', 'aliens'],
    'time travel': ['time travel', 'time loop'],
    'dystopian': ['dystopia', 'dystopian', 'post-apocalyptic', 'totalitarianism'],
    'zombie': ['zombies', 'zombie'],
    'superhero': ['superhero', 'super hero', 'comic book', 'marvel', 'dc comics'],
    'revenge': ['revenge', 'vengeance'],
    'true story': ['true story', 'based on a true story', 'biography', 'biopic'],
    'coming of age': ['coming of age', 'teenager', 'high school'],
    'quirky': ['quirky', 'offbeat', 'whimsical', 'eccentric'],
    'slow burn': ['slow', 'atmospheric', 'slow burn', 'meditative'],
    'cult': ['cult film', 'cult classic'],
    'violent': ['violence', 'violent', 'gore', 'bloody'],
    'gore': ['gore', 'gory', 'bloody', 'splatter'],
    'animated': ['animation', 'pixar', 'studio ghibli'],
    'courtroom': ['courtroom', 'lawyer', 'trial'],
    'spy': ['espionage', 'spy', 'cia'],
    'detective': ['detective', 'investigation', 'murder mystery'],
    'survival': ['survival', 'wilderness'],
    'road trip': ['road trip', 'road movie'],
    'musical': ['music', 'musical', 'great soundtrack'],
}

# Words in a query that carry no meaning for ranking
FILLER = set('''a an the and or of to for in on with me i im i'm want wanna would like some something
anything movie movies film films show shows watch watching give find recommend recommendation
recommendations good great best top please that which who is are be it this tonight today night
kind sort type ones one more less very really bit lot also but plus maybe about around
need looking look feel feels mood vibe vibes cinema cinemas flick flicks picture pictures
too isnt arent tv'''.split())

ANCHOR_RE = re.compile(
    r"\b(?:feels?\s+like|similar\s+to|in\s+the\s+vein\s+of|reminds?\s+(?:me\s+)?of|like|such\s+as|vibes?\s+of)\s+"
    r"(.+?)(?=\s+(?:but|and|with|without|that|which|under|over|from|in|set|not|no)\b|[,.;]|$)")
MEETS_RE = re.compile(r"^(.+?)\s+meets\s+(.+)$")
DECADE_RE = re.compile(r"\b(?:the\s+)?(?:(19|20)?(\d)0)['’]?s\b")
WORD_DECADES = {'twenties': 1920, 'thirties': 1930, 'forties': 1940, 'fifties': 1950, 'sixties': 1960,
                'seventies': 1970, 'eighties': 1980, 'nineties': 1990}
YEAR_RANGE_RE = re.compile(r"\b(after|since|post|before|pre|from|in)\s+((?:19|20)\d{2})\b")
NUM_WORDS = {'a': 1, 'an': 1, 'one': 1, 'two': 2, 'three': 3, 'ninety': 90, 'hundred': 100}
DURATION_RE = re.compile(
    r"\b(under|less than|shorter than|no more than|at most|below|within|up to|over|more than|longer than|at least|above)\s+"
    r"(\d+(?:\.\d+)?|an?|one|two|three|ninety|hundred)\s*(and a half\s*)?(hours?|hrs?|h|minutes?|mins?|m)\b")
EXCLUDE_RE = re.compile(
    r"\b(?:not\s+(?:too|very|overly|that|so)?\s*|no\s+|nothing\s+|without\s+(?:too\s+much\s+)?|non-?|avoid\s+|except\s+)"
    r"([a-z-]+(?:\s+[a-z-]+)?)")
RECENT_RE = re.compile(r"\b(recent|newer|modern|latest|new releases?|new (?:films?|movies?))\b")
CLASSIC_RE = re.compile(r"\b(classics?|older|vintage|golden age|old school|old (?:films?|movies?))\b")
FOREIGN_RE = re.compile(r"\b(foreign|subtitled|non-english|world cinema|international)\b")
SHORT_RE = re.compile(r"\b(short|quick)\b(?!\s+films?)")
NOT_LONG_RE = re.compile(r"\bnot\s+(?:too|very|that)\s+long\b")
LONG_RE = re.compile(r"\b(long|lengthy|sprawling)\b")

EXCLUDE_TAGS = {
    'violent': ['violence', 'violent', 'gore', 'bloody', 'brutal'], 'violence': ['violence', 'violent', 'gore', 'brutal'],
    'gory': ['gore', 'gory', 'bloody'], 'gore': ['gore', 'gory', 'bloody'],
    'scary': ['scary', 'horror', 'creepy'], 'sad': ['sad', 'depressing', 'tearjerker'],
    'depressing': ['depressing', 'sad', 'bleak'], 'dark': ['dark', 'bleak', 'disturbing'],
    'long': [], 'slow': ['slow', 'boring'], 'sexual': ['sex', 'sexuality', 'nudity'], 'romantic': ['romance'],
}


def singular(w):
    if len(w) > 4 and w.endswith('ies'):
        return w[:-3] + 'y'
    if len(w) > 3 and w.endswith('s') and not w.endswith('ss') and not w.endswith('us'):
        return w[:-1]
    return w


def norm(text):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9'\- ]", " ", text.lower())).strip()


def term_key(text):
    return ' '.join(singular(w) for w in norm(text).split())


@dataclass
class Reading:
    text: str
    genres: list = field(default_factory=list)
    exclude_genres: list = field(default_factory=list)
    year_min: int = None
    year_max: int = None
    lang: str = None
    not_lang: str = None
    runtime_max: int = None
    runtime_min: int = None
    min_rating: float = None                         # out of 10
    people: list = field(default_factory=list)      # (name, index array)
    anchors: list = field(default_factory=list)     # catalogue row indices
    mood_terms: list = field(default_factory=list)  # (term, weight)
    avoid_terms: list = field(default_factory=list)
    chips: list = field(default_factory=list)
    relaxed: list = field(default_factory=list)

    def chip(self, kind, label):
        if {'kind': kind, 'label': label} not in self.chips:
            self.chips.append({'kind': kind, 'label': label})

    def filters(self):
        return {'genres': self.genres, 'year_min': self.year_min, 'year_max': self.year_max, 'lang': self.lang,
                'runtime_max': self.runtime_max, 'min_rating': self.min_rating}


class CatalogSearch:
    def __init__(self, df, engine=None):
        """df: catalogue frame in row order, with columns display_title, year, genres (list),
        tags, keywords, directors, cast (pipe strings), lang, runtime, bayes, vote_count, movieId."""
        self.df = df
        self.engine = engine
        self.n = len(df)
        self.ids = df['movieId'].to_numpy()
        self.row_of = {int(m): i for i, m in enumerate(self.ids)}
        self.year = df['year'].to_numpy()
        self.runtime = df['runtime'].to_numpy()
        self.lang = df['lang'].to_numpy()
        self.bayes = df['bayes'].to_numpy(dtype=np.float32)
        votes = np.log1p(df['vote_count'].to_numpy(dtype=np.float32))
        self.pop = votes / max(votes.max(), 1)
        q = (self.bayes - np.quantile(self.bayes, 0.05)) / max(np.quantile(self.bayes, 0.995) - np.quantile(self.bayes, 0.05), 1e-6)
        self.quality = np.clip(q, 0, 1).astype(np.float32)
        self.genre_names = sorted({g for gs in df['genres'] for g in gs})
        self.genre_mask = {g: df['genres'].map(lambda gs, g=g: g in gs).to_numpy() for g in self.genre_names}
        self.titles = df['display_title'].str.lower().to_numpy()
        self._build_index()
        self._build_people()
        self._build_titles()

    # ------------------------------------------------------------ indexes
    def _build_index(self):
        """Inverted index: term -> (rows, weights), IDF-weighted, tags > keywords > genres."""
        postings = {}

        def add(term, row, w):
            if not term:
                return
            d = postings.setdefault(term, {})
            d[row] = max(d.get(row, 0.0), w)

        for row, (tags, kws, genres) in enumerate(zip(self.df['tags'], self.df['keywords'], self.df['genres'])):
            for rank, t in enumerate(x for x in tags.split('|') if x):
                w = 1.0 / (1 + 0.08 * rank)
                k = term_key(t)
                add(k, row, w)
                for word in k.split():
                    if word not in FILLER and len(word) > 2:
                        add(word, row, 0.35 * w)
            for t in (x for x in kws.split('|') if x):
                k = term_key(t)
                add(k, row, 0.7)
                for word in k.split():
                    if word not in FILLER and len(word) > 2:
                        add(word, row, 0.25)
            for g in genres:
                add(term_key(g), row, 0.5)

        self.vocab = {}
        self.post_rows, self.post_w = [], []
        for i, (term, d) in enumerate(postings.items()):
            rows = np.fromiter(d.keys(), dtype=np.int32, count=len(d))
            w = np.fromiter(d.values(), dtype=np.float32, count=len(d))
            idf = math.log(1 + self.n / len(d))
            self.vocab[term] = i
            self.post_rows.append(rows)
            self.post_w.append(w * idf)

    def _build_people(self):
        people = {}
        for row, (dirs, cast) in enumerate(zip(self.df['directors'], self.df['cast'])):
            for name in (x for x in dirs.split('|') if x):
                people.setdefault(name.lower(), ([], name, 'director'))[0].append(row)
            for name in (x for x in cast.split('|')[:3] if x):
                people.setdefault(name.lower(), ([], name, 'actor'))[0].append(row)
        # Only names that are unambiguous enough to be meant (2+ words)
        self.people = {k: (np.array(v[0]), v[1], v[2]) for k, v in people.items() if ' ' in k}
        self.surnames = {}
        for k, v in self.people.items():
            if v[2] == 'director' and len(v[0]) >= 4:
                last = k.split()[-1]
                if len(last) > 4:
                    self.surnames.setdefault(last, []).append(k)

    def people_matching(self, prefix, limit=3):
        """Directors / actors whose first or last name starts with prefix, busiest first."""
        p = prefix.lower().strip()
        if len(p) < 3:
            return []
        hits = [(len(rows), name, role) for k, (rows, name, role) in self.people.items()
                if any(w.startswith(p) for w in k.split()) or k.startswith(p)]
        hits.sort(key=lambda h: (-h[0], h[1]))
        return [{'kind': 'person', 'label': name, 'sublabel': role, 'count': n} for n, name, role in hits[:limit] if n >= 3]

    def _build_titles(self):
        self.title_rows = {}
        for i, t in enumerate(self.titles):
            self.title_rows.setdefault(norm(t), []).append(i)

    # ------------------------------------------------------------ reading
    def read(self, query):
        q = norm(query)
        q = re.sub(r"\b(?:isn'?t|aren'?t|wasn'?t|don'?t want|doesn'?t have|without any)\b", 'not', q)
        r = Reading(text=query)
        rest = ' ' + q + ' '

        def take(span):
            nonlocal rest
            rest = rest.replace(' ' + span + ' ', ' ', 1) if (' ' + span + ' ') in rest else rest.replace(span, ' ', 1)

        # Anchors: "like Interstellar", "Heat meets Drive"
        meets = MEETS_RE.match(q)
        spans = [meets.group(1), meets.group(2)] if meets else [m.group(1) for m in ANCHOR_RE.finditer(q)]
        for span in spans:
            row = self.find_title(span)
            if row is not None:
                r.anchors.append(row)
                r.chip('like', f"Like {self.df['display_title'].iat[row]}")
                take(span)
                for w in ('feels like', 'feel like', 'similar to', 'like', 'meets', 'in the vein of'):
                    take(w)

        # Runtime
        for m in DURATION_RE.finditer(q):
            n = NUM_WORDS.get(m.group(2)) or float(m.group(2))
            if m.group(3):
                n += 0.5
            mins = int(round(n * 60)) if m.group(4).startswith('h') else int(n)
            if m.group(1) in ('over', 'more than', 'longer than', 'at least', 'above'):
                r.runtime_min = mins
                r.chip('runtime', f"Over {fmt_runtime(mins)}")
            else:
                r.runtime_max = mins
                r.chip('runtime', f"Under {fmt_runtime(mins)}")
            take(m.group(0))
        if NOT_LONG_RE.search(q):
            r.runtime_max = r.runtime_max or 120
            r.chip('runtime', 'Under 2h')
            take(NOT_LONG_RE.search(q).group(0))
        elif SHORT_RE.search(rest):
            r.runtime_max = r.runtime_max or 100
            r.chip('runtime', 'Under 1h 40m')
            take(SHORT_RE.search(rest).group(0))
        elif LONG_RE.search(rest) and not r.runtime_max:
            r.runtime_min = 140
            r.chip('runtime', 'Over 2h 20m')
            take(LONG_RE.search(rest).group(0))

        # Era
        for m in DECADE_RE.finditer(q):
            century = m.group(1) or ('20' if m.group(2) in '012' else '19')
            start = int(century + m.group(2) + '0')
            r.year_min, r.year_max = start, start + 9
            r.chip('era', f"{start}s")
            take(m.group(0).strip())
        for word, start in WORD_DECADES.items():
            if re.search(rf"\b{word}\b", q):
                r.year_min, r.year_max = start, start + 9
                r.chip('era', f"{start}s")
                take(word)
        for m in YEAR_RANGE_RE.finditer(q):
            y = int(m.group(2))
            if m.group(1) in ('after', 'since', 'post', 'from'):
                r.year_min = y
                r.chip('era', f"{y} onwards")
            elif m.group(1) in ('before', 'pre'):
                r.year_max = y - 1
                r.chip('era', f"Before {y}")
            else:
                r.year_min = r.year_max = y
                r.chip('era', str(y))
            take(m.group(0))
        if RECENT_RE.search(rest):
            r.year_min = r.year_min or 2012
            r.chip('era', 'Recent')
            take(RECENT_RE.search(rest).group(0))
        if CLASSIC_RE.search(rest):
            r.year_max = r.year_max or 1980
            r.chip('era', 'Classic')
            take(CLASSIC_RE.search(rest).group(0))

        # Exclusions ("nothing scary", "not too violent", "no horror")
        for m in EXCLUDE_RE.finditer(rest):
            what = m.group(1).strip()
            first = what.split()[0]
            # Consume only what the exclusion is about: "nothing scary funny" keeps "funny"
            whole = what if (what in GENRE_ALIASES or what in EXCLUDE_TAGS) else first
            span = m.group(0)[:m.start(1) - m.start(0)] + whole
            g = GENRE_ALIASES.get(whole)
            if g:
                r.exclude_genres.append(g)
                r.chip('without', f"No {g.lower()}")
                take(span.strip())
            elif first in EXCLUDE_TAGS or singular(first) in EXCLUDE_TAGS:
                key = first if first in EXCLUDE_TAGS else singular(first)
                if key == 'long':
                    r.runtime_max = r.runtime_max or 120
                    r.chip('runtime', 'Under 2h')
                else:
                    r.avoid_terms += [term_key(t) for t in EXCLUDE_TAGS[key]]
                    r.chip('without', f"Not {key}")
                take(span.strip())

        # Language
        if FOREIGN_RE.search(rest):
            r.not_lang = 'en'
            r.chip('language', 'Not in English')
            take(FOREIGN_RE.search(rest).group(0))
        for name in sorted(LANGUAGES, key=len, reverse=True):
            if re.search(rf"\b{re.escape(name)}\b", rest):
                r.lang = LANGUAGES[name]
                r.chip('language', LANG_NAMES.get(r.lang, name.title()))
                take(name)
                if name == 'anime':
                    pass
                break
        if re.search(r"\banime\b", q):
            r.lang = r.lang or 'ja'
            r.chip('language', 'Japanese')

        # People (full names, or a well-known director's surname: "nolan")
        for k in sorted(self.people, key=len, reverse=True):
            if len(k) > 5 and (' ' + k + ' ') in rest:
                rows, name, role = self.people[k]
                r.people.append((name, rows))
                r.chip('person', name)
                take(k)
        if not r.people:
            for w in rest.split():
                if w in self.surnames and len(self.surnames[w]) == 1:
                    k = self.surnames[w][0]
                    rows, name, role = self.people[k]
                    r.people.append((name, rows))
                    r.chip('person', name)
                    take(w)

        # Genres (two-word aliases first)
        for alias in sorted(GENRE_ALIASES, key=len, reverse=True):
            if re.search(rf"\b{re.escape(alias)}\b", rest):
                g = GENRE_ALIASES[alias]
                if g not in r.genres and g not in r.exclude_genres:
                    r.genres.append(g)
                    r.chip('genre', g)
                take(alias)

        # Mood: whatever is left, expanded through the mood lexicon and matched to the index
        used = set()
        for phrase in sorted(MOODS, key=len, reverse=True):
            if re.search(rf"\b{re.escape(phrase)}\b", rest):
                for t in MOODS[phrase]:
                    r.mood_terms.append((term_key(t), 1.0))
                r.chip('mood', phrase)
                take(phrase)
        words = [w for w in rest.split() if w not in FILLER and len(w) > 1]
        # Direct n-gram matches against tags/keywords ("unreliable narrator", "heist")
        toks = [singular(w) for w in words]
        for n in (3, 2, 1):
            for i in range(len(toks) - n + 1):
                gram = ' '.join(toks[i:i + n])
                if gram in self.vocab and not all(t in used for t in toks[i:i + n]):
                    r.mood_terms.append((gram, 1.2 if n > 1 else 0.8))
                    if n > 1 or words[i] not in used:
                        r.chip('mood', ' '.join(words[i:i + n]))
                    used.update(toks[i:i + n])
        return r

    def find_title(self, span):
        """The best catalogue row for a title typed in free text."""
        key = norm(span)
        for k in (key, re.sub(r'^the ', '', key)):
            rows = self.title_rows.get(k) or self.title_rows.get('the ' + k)
            if rows:
                return max(rows, key=lambda i: self.pop[i])
        words = key.split()
        for n in range(len(words), 0, -1):    # longest prefix that is a title
            rows = self.title_rows.get(' '.join(words[:n]))
            if rows and n >= min(2, len(words)):
                return max(rows, key=lambda i: self.pop[i])
        return None

    # ------------------------------------------------------------ scoring
    def mask(self, r, with_genres=True):
        m = np.ones(self.n, dtype=bool)
        if with_genres:
            for g in r.genres:
                m &= self.genre_mask.get(g, np.zeros(self.n, bool))
        for g in r.exclude_genres:
            m &= ~self.genre_mask.get(g, np.zeros(self.n, bool))
        if r.year_min:
            m &= self.year >= r.year_min
        if r.year_max:
            m &= self.year <= r.year_max
        if r.lang:
            m &= self.lang == r.lang
        if r.not_lang:
            m &= (self.lang != r.not_lang) & (self.lang != '')
        if r.runtime_max:
            m &= (self.runtime > 0) & (self.runtime <= r.runtime_max)
        if r.runtime_min:
            m &= self.runtime >= r.runtime_min
        if r.min_rating:
            m &= self.bayes * 2 >= r.min_rating
        if r.people:
            pm = np.zeros(self.n, bool)
            for _, rows in r.people:
                pm[rows] = True
            m &= pm
        if r.anchors:
            m[r.anchors] = False
        return m

    def term_scores(self, terms):
        s = np.zeros(self.n, dtype=np.float32)
        for term, w in terms:
            i = self.vocab.get(term)
            if i is not None:
                np.add.at(s, self.post_rows[i], self.post_w[i] * w)
        return s

    def score(self, r):
        mood = self.term_scores(r.mood_terms) if r.mood_terms else None
        anchor = None
        if r.anchors and self.engine is not None:
            anchor = np.zeros(self.n, dtype=np.float32)
            recs = self.engine.recommend([int(self.ids[i]) for i in r.anchors], top_n=300)
            for rank, rec in enumerate(recs):
                row = self.row_of.get(rec['movieId'])
                if row is not None:
                    anchor[row] = 1.0 - rank / 300
        avoid = self.term_scores([(t, 1.0) for t in r.avoid_terms]) if r.avoid_terms else None

        total = 0.35 * self.quality + 0.15 * self.pop
        if mood is not None and mood.max() > 0:
            total = total + 1.6 * (mood / mood.max())
        if anchor is not None:
            total = total + 1.8 * anchor
        if avoid is not None and avoid.max() > 0:
            total = total - 1.2 * (avoid / avoid.max())
        return total.astype(np.float32), mood, anchor

    def search(self, query, limit=24, sort='relevance', overrides=None):
        r = self.read(query or '')
        if overrides:
            for k, v in overrides.items():
                if v not in (None, '', []):
                    setattr(r, k, v)
        score, mood, anchor = self.score(r)
        m = self.mask(r)

        # Nothing fits every constraint: relax the softest ones, say so
        if not m.any() and (r.runtime_max or r.runtime_min):
            r.relaxed.append('runtime')
            r.runtime_max = r.runtime_min = None
            m = self.mask(r)
        if not m.any() and (r.year_min or r.year_max):
            r.relaxed.append('era')
            r.year_min = r.year_max = None
            m = self.mask(r)
        if not m.any() and len(r.genres) > 1:
            r.relaxed.append('genres')
            r.genres = r.genres[:1]
            m = self.mask(r)

        # A bare mood query should rank by how well films match it
        if r.mood_terms and mood is not None and not r.anchors:
            m &= mood > 0 if (mood[m] > 0).sum() >= limit else m

        rows = np.flatnonzero(m)
        if sort == 'rating':
            order = rows[np.argsort(-self.bayes[rows])]
        elif sort == 'newest':
            order = rows[np.lexsort((-self.pop[rows], -self.year[rows]))]
        elif sort == 'oldest':
            order = rows[np.lexsort((-self.pop[rows], self.year[rows]))]
        elif sort == 'title':
            order = rows[np.argsort(self.titles[rows])]
        else:
            order = rows[np.argsort(-score[rows])]
        top = order[:limit]
        return {
            'rows': top,
            'total': int(len(rows)),
            'reading': r,
            'why': {int(i): self.why(int(i), r, mood) for i in top},
            'facet_rows': rows,
        }

    def why(self, i, r, mood):
        reasons = []
        if r.anchors:
            reasons.append(f"Loved by fans of {self.df['display_title'].iat[r.anchors[0]]}")
        if mood is not None and mood[i] > 0:
            film_terms = {term_key(t) for t in self.df['tags'].iat[i].split('|') + self.df['keywords'].iat[i].split('|') if t}
            hits = [t for t, _ in r.mood_terms if t in film_terms]
            if hits:
                reasons.append('Tagged ' + ', '.join(dict.fromkeys(hits[:3])))
        for name, rows in r.people:
            reasons.append(name)
        if r.runtime_max and self.runtime[i]:
            reasons.append(fmt_runtime(int(self.runtime[i])))
        return reasons[:3]

    def facets(self, rows):
        out = {'genres': [], 'decades': [], 'languages': []}
        if len(rows) == 0:
            return out
        for g in self.genre_names:
            c = int(self.genre_mask[g][rows].sum())
            if c:
                out['genres'].append({'value': g, 'count': c})
        out['genres'].sort(key=lambda x: -x['count'])
        dec = (self.year[rows] // 10) * 10
        vals, counts = np.unique(dec[dec >= 1900], return_counts=True)
        out['decades'] = [{'value': int(v), 'label': f"{int(v)}s", 'count': int(c)} for v, c in zip(vals, counts)][::-1]
        langs, counts = np.unique(self.lang[rows], return_counts=True)
        out['languages'] = sorted(
            [{'value': l, 'label': LANG_NAMES.get(l, l.upper()), 'count': int(c)} for l, c in zip(langs, counts) if l],
            key=lambda x: -x['count'])[:16]
        return out


def fmt_runtime(mins):
    h, m = divmod(int(mins), 60)
    return f"{h}h {m}m" if h and m else (f"{h}h" if h else f"{m}m")
