from flask import Blueprint, jsonify, request
from .utils import APIService
import os

api_bp = Blueprint('api', __name__)

def _int_list(values, cap=100):
    out = []
    for v in (values or [])[:cap]:
        try:
            out.append(int(v))
        except (TypeError, ValueError):
            continue
    return out


def _clamp(value, default, lo, hi):
    try:
        return max(lo, min(hi, int(value)))
    except (TypeError, ValueError):
        return default


def _clamp_float(value, lo, hi):
    """A float in [lo, hi], or None when absent or unparseable."""
    try:
        return max(lo, min(hi, float(value)))
    except (TypeError, ValueError):
        return None


@api_bp.route('/recommendations', methods=['POST'])
def get_recommendations():
    """
    Body: {watched: [movieId, ...] most recent first, saved: [movieId, ...] (likes / watchlist),
           skipped: [movieId, ...], exclude: [movieId, ...], genre: str|null, limit: int}
    """
    data = request.get_json(silent=True) or {}
    service = APIService.get_instance()
    try:
        recs = service.get_recommendations(
            _int_list(data.get('watched')),
            top_n=_clamp(data.get('limit'), 20, 1, 60),
            genre=data.get('genre') or None,
            saved_ids=_int_list(data.get('saved')),
            exclude_ids=_int_list(data.get('exclude')),
            skipped_ids=_int_list(data.get('skipped')),
            stretch=_clamp_float(data.get('stretch'), 0, 1) or 0.0,
        )
        return jsonify({'status': 'success', 'data': recs})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@api_bp.route('/movies', methods=['GET'])
def get_movies():
    try:
        rating = float(request.args.get('rating', 0) or 0)
    except ValueError:
        rating = 0
    result = APIService.get_instance().get_movies(
        page=_clamp(request.args.get('page'), 1, 1, 10000),
        limit=_clamp(request.args.get('limit'), 20, 1, 100),
        genre=request.args.get('genre') or None,
        year=request.args.get('year') or None,
        min_rating=rating,
        sort_by=request.args.get('sortBy', 'popularity'),
        max_duration=request.args.get('duration') or None,
    )
    return jsonify({'status': 'success', **result})


@api_bp.route('/genres', methods=['GET'])
def get_genres():
    return jsonify({'status': 'success', 'data': APIService.get_instance().get_genres()})


@api_bp.route('/home', methods=['GET'])
def get_home():
    """Everything the home page shows, in one response (cached after the first call)."""
    return jsonify({'status': 'success', 'data': APIService.get_instance().get_home()})


@api_bp.route('/search', methods=['GET'])
def search_movies():
    """
    Natural-language search: "korean thrillers", "90s horror", "christopher nolan".
    Optional explicit filters (override what the text implied):
      genres=Drama,Crime  year_min=1990  year_max=1999  lang=ko  sort=relevance|rating|newest|oldest|title
    titles=1 keeps the old behaviour: plain title matches only.
    """
    query = request.args.get('q', '')
    service = APIService.get_instance()
    limit = _clamp(request.args.get('limit'), 24, 1, 120)
    if request.args.get('titles') == '1':
        return jsonify({'status': 'success', 'data': service.search_movies(query, limit=limit)})
    genres = [g for g in (request.args.get('genres') or '').split(',') if g]
    result = service.run_search(
        query,
        genres=genres or None,
        year_min=_clamp(request.args.get('year_min'), None, 1870, 2100) if request.args.get('year_min') else None,
        year_max=_clamp(request.args.get('year_max'), None, 1870, 2100) if request.args.get('year_max') else None,
        lang=request.args.get('lang') or None,
        sort=request.args.get('sort', 'relevance'),
        limit=limit,
        facets=request.args.get('facets', '1') != '0',
        runtime_max=_clamp(request.args.get('runtime_max'), None, 30, 600) if request.args.get('runtime_max') else None,
        min_rating=_clamp_float(request.args.get('min_rating'), 1, 10),
    )
    return jsonify({'status': 'success', **result})


@api_bp.route('/suggest', methods=['GET'])
def suggest():
    q = request.args.get('q', '')
    return jsonify({'status': 'success', **APIService.get_instance().suggest(q)})


@api_bp.route('/discover', methods=['POST'])
def discover():
    """Describe a mood: "something uplifting under two hours", "like Interstellar but more emotional"."""
    data = request.get_json(silent=True) or {}
    q = (data.get('q') or '').strip()[:300]
    if not q:
        return jsonify({'status': 'success', 'data': [], 'chips': [], 'relaxed': [], 'total': 0})
    return jsonify({'status': 'success', **APIService.get_instance().discover(q, limit=_clamp(data.get('limit'), 24, 1, 60))})


@api_bp.route('/categories', methods=['GET'])
def categories():
    return jsonify({'status': 'success', 'data': APIService.get_instance().categories()})


@api_bp.route('/similar/<int:movie_id>', methods=['GET'])
def similar(movie_id):
    result = APIService.get_instance().get_similar(movie_id, limit=_clamp(request.args.get('limit'), 24, 1, 48))
    if result is None:
        return jsonify({'status': 'error', 'message': 'No matches for this film'}), 404
    return jsonify({'status': 'success', **result})


@api_bp.route('/movie/<int:movie_id>', methods=['GET'])
def get_movie_detail(movie_id):
    movie = APIService.get_instance().get_movie_details(movie_id)
    if movie:
        return jsonify({'status': 'success', 'data': movie})
    return jsonify({'status': 'error', 'message': 'Movie not found'}), 404


@api_bp.route('/trending', methods=['GET'])
def get_trending():
    limit = _clamp(request.args.get('limit'), 20, 1, 60)
    return jsonify({'status': 'success', 'data': APIService.get_instance().get_trending(limit=limit)})


@api_bp.route('/series', methods=['GET'])
def get_popular_series():
    page = int(request.args.get('page', 1))
    service = APIService.get_instance()
    series = service.get_popular_series(page)
    return jsonify({'status': 'success', 'data': series})

@api_bp.route('/series/search', methods=['GET'])
def search_series():
    query = request.args.get('q', '')
    if not query:
        return jsonify({'data': []})
        
    service = APIService.get_instance()
    results = service.search_series(query)
    return jsonify({'status': 'success', 'data': results})

@api_bp.route('/series/<int:tv_id>', methods=['GET'])
def get_series_detail(tv_id):
    service = APIService.get_instance()
    data = service.get_series_details(tv_id)
    if data:
        return jsonify({'status': 'success', 'data': data})
    return jsonify({'status': 'error', 'message': 'Series not found'}), 404

# ──────────────────────────────────────────────
# STREAMING  — what's new and big on each service
# ──────────────────────────────────────────────
@api_bp.route('/streaming/providers', methods=['GET'])
def streaming_providers():
    from .streaming import REGIONS, genre_list
    service = APIService.get_instance()
    region = request.args.get('region', 'IN')
    return jsonify({'status': 'success', 'data': service.streaming.providers(region),
                    'regions': [{'code': k, 'name': v} for k, v in REGIONS.items()], 'genres': genre_list()})


@api_bp.route('/streaming/overview', methods=['GET'])
def streaming_overview():
    service = APIService.get_instance()
    return jsonify({'status': 'success', **service.streaming.overview(request.args.get('provider', ''),
                                                                      request.args.get('region', 'IN'))})


@api_bp.route('/streaming/titles', methods=['GET'])
def streaming_titles():
    service = APIService.get_instance()
    out = service.streaming.titles(
        request.args.get('provider', ''),
        region=request.args.get('region', 'IN'),
        kind=request.args.get('kind', 'tv'),
        sort=request.args.get('sort', 'popular'),
        genre=request.args.get('genre') or None,
        page=_clamp(request.args.get('page'), 1, 1, 20),
    )
    return jsonify({'status': 'success', **out})


@api_bp.route('/series/for-you', methods=['POST'])
def series_for_you():
    """Body: {seeds: [tmdb tv id, ...] most recent first, exclude: [...]}"""
    data = request.get_json(silent=True) or {}
    service = APIService.get_instance()
    return jsonify({'status': 'success', 'data': service.streaming.series_for_you(
        _int_list(data.get('seeds')), exclude=_int_list(data.get('exclude')), limit=_clamp(data.get('limit'), 24, 1, 40))})


@api_bp.route('/tmdb/<kind>/<int:tmdb_id>/similar', methods=['GET'])
def tmdb_similar(kind, tmdb_id):
    """Match stage for a TMDB series or a film too new for MovieLens."""
    if kind not in ('tv', 'movie'):
        return jsonify({'status': 'error', 'message': 'kind must be tv or movie'}), 400
    service = APIService.get_instance()
    data = service.get_tmdb_similar(kind, tmdb_id, _clamp(request.args.get('limit'), 24, 1, 40))
    if data is None:
        return jsonify({'status': 'error', 'message': 'Title not found'}), 404
    return jsonify({'status': 'success', **data})


@api_bp.route('/tmdb/<kind>/<int:tmdb_id>/videos', methods=['GET'])
def tmdb_videos(kind, tmdb_id):
    if kind not in ('tv', 'movie'):
        return jsonify({'status': 'error', 'message': 'kind must be tv or movie'}), 400
    return jsonify({'status': 'success', 'data': APIService.get_instance().tmdb_videos(kind, tmdb_id)})


# ──────────────────────────────────────────────
# WATCH PARTY and RATINGS IMPORT
# ──────────────────────────────────────────────
@api_bp.route('/party', methods=['POST'])
def watch_party():
    """Body: {people: [{name, ids: [movieId, ...]}, ...], limit}"""
    data = request.get_json(silent=True) or {}
    people = [{'name': str(p.get('name') or ''), 'ids': _int_list(p.get('ids'))}
              for p in (data.get('people') or []) if isinstance(p, dict)]
    service = APIService.get_instance()
    return jsonify({'status': 'success', **service.get_party(people, _clamp(data.get('limit'), 24, 1, 40))})


@api_bp.route('/import', methods=['POST'])
def import_ratings():
    """Body: {items: [{title, year, imdb, rating (0-10)}]} from a Letterboxd or IMDb export."""
    data = request.get_json(silent=True) or {}
    items = [i for i in (data.get('items') or []) if isinstance(i, dict)]
    return jsonify({'status': 'success', **APIService.get_instance().import_ratings(items)})


@api_bp.route('/series/<int:tv_id>/similar', methods=['GET'])
def get_series_similar(tv_id):
    """Shows like this one, with match % and reasons — the series match stage."""
    service = APIService.get_instance()
    data = service.get_series_similar(tv_id, _clamp(request.args.get('limit'), 24, 1, 40))
    if data is None:
        return jsonify({'status': 'error', 'message': 'Series not found'}), 404
    return jsonify({'status': 'success', **data})


@api_bp.route('/series/<int:tv_id>/season/<int:season_num>', methods=['GET'])
def get_season_details(tv_id, season_num):
    service = APIService.get_instance()
    episodes = service.get_series_season(tv_id, season_num)
    return jsonify({'status': 'success', 'data': episodes})

# ──────────────────────────────────────────────
# TRAILER  — fetch YouTube videos from TMDB
# ──────────────────────────────────────────────
@api_bp.route('/movie/<int:movie_id>/videos', methods=['GET'])
def get_movie_videos(movie_id):
    service = APIService.get_instance()
    try:
        tmdb_id = service.tmdb_id_for(movie_id)
        if not tmdb_id:
            raise LookupError(f"no TMDB id for movie {movie_id}")
        url = f"{service.tmdb_base_url}/movie/{tmdb_id}/videos"
        response = service.http.get(url, timeout=3)
        if response.status_code == 200:
            results = response.json().get('results', [])
            # Prefer official trailers on YouTube
            trailers = [v for v in results if v.get('site') == 'YouTube' and v.get('type') == 'Trailer']
            teasers  = [v for v in results if v.get('site') == 'YouTube' and v.get('type') == 'Teaser']
            videos   = trailers or teasers or [v for v in results if v.get('site') == 'YouTube']
            return jsonify({'status': 'success', 'data': videos[:3]})
    except Exception as e:
        print(f"Error fetching videos: {e}")
    return jsonify({'status': 'success', 'data': []})

# ──────────────────────────────────────────────
# WHERE TO WATCH  — streaming providers from TMDB
# ──────────────────────────────────────────────
@api_bp.route('/movie/<int:movie_id>/providers', methods=['GET'])
def get_watch_providers(movie_id):
    service = APIService.get_instance()
    try:
        tmdb_id = service.tmdb_id_for(movie_id)
        if not tmdb_id:
            raise LookupError(f"no TMDB id for movie {movie_id}")
        url = f"{service.tmdb_base_url}/movie/{tmdb_id}/watch/providers"
        response = service.http.get(url, timeout=3)
        if response.status_code == 200:
            results = response.json().get('results', {})
            # Try IN (India) first, then US
            region_data = results.get('IN') or results.get('US') or {}
            providers = {
                'flatrate': region_data.get('flatrate', []),   # Subscription (Netflix, Prime)
                'rent':     region_data.get('rent', []),
                'buy':      region_data.get('buy', []),
                'link':     region_data.get('link', '')        # TMDB JustWatch deep link
            }
            return jsonify({'status': 'success', 'data': providers})
    except Exception as e:
        print(f"Error fetching providers: {e}")
    return jsonify({'status': 'success', 'data': {}})

# ──────────────────────────────────────────────
# AI CHATBOT  — powered by Hugging Face
# ──────────────────────────────────────────────
@api_bp.route('/chat', methods=['POST'])
def chat():
    data = request.json or {}
    user_message = data.get('message', '').strip()
    if not user_message:
        return jsonify({'status': 'success', 'reply': 'Please type a movie question! 🎬'})

    from dotenv import load_dotenv
    load_dotenv(override=True)
    hf_token = os.environ.get('HF_TOKEN', '')

    # Check for missing or placeholder key
    if not hf_token or 'your_' in hf_token or len(hf_token) < 10:
        return jsonify({
            'status': 'success',
            'reply': "🎬 I'm CineBot! To enable AI responses, add a free Hugging Face token to backend/.env:\n\nHF_TOKEN=hf_your_token_here\n\nGet one instantly at: huggingface.co/settings/tokens"
        })

    try:
        from huggingface_hub import InferenceClient
        client = InferenceClient(api_key=hf_token)
        
        system_prompt = (
            "You are CineBot, an expert AI movie and TV assistant for CINEMATIQ. "
            "Answer ONLY questions about movies, TV shows, directors, actors, genres, and recommendations. "
            "Be concise (max 3-4 sentences), friendly, and enthusiastic about cinema. "
            "If asked about anything unrelated to movies/TV, politely redirect to cinema topics. "
            "When recommending movies, always include the year in brackets e.g. The Godfather (1972)."
        )

        # Qwen 2.5 72B is incredibly smart, natively supports chat_completion, and doesn't hallucinate
        response = client.chat_completion(
            model="Qwen/Qwen2.5-72B-Instruct",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}
            ],
            max_tokens=250,
            temperature=0.7
        )
        
        reply = response.choices[0].message.content.strip()
        return jsonify({'status': 'success', 'reply': reply})

    except Exception as e:
        err_msg = str(e).lower()
        print(f"[CineBot] HF Error: {e}")
        
        if "unauthorized" in err_msg or "invalid token" in err_msg:
            return jsonify({'status': 'success', 'reply': "⚠️ Your Hugging Face token seems invalid. Please check backend/.env 🎬"})
        elif "loading" in err_msg or "starting" in err_msg:
            return jsonify({'status': 'success', 'reply': "⏳ The AI model is waking up! Please try asking again in 20 seconds. 🍿"})
        else:
            return jsonify({'status': 'success', 'reply': "Connection error — make sure you are connected to the internet! 🎬"})

