<div align="center">

<img src="https://img.shields.io/badge/CINEMATIQ-AI%20Movie%20Intelligence-0F0F0F?style=for-the-badge&logo=film&logoColor=22d3ee" alt="Cinematiq" height="40"/>

# CINEMATIQ

### Next-Generation AI-Powered Movie & Series Platform

*Discover what to watch next — with absolute intelligence.*

[![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev)
[![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)](https://python.org)
[![Flask](https://img.shields.io/badge/Flask-000000?style=flat-square&logo=flask&logoColor=white)](https://flask.palletsprojects.com)
[![Hugging Face](https://img.shields.io/badge/Hugging%20Face-FFD21E?style=flat-square&logo=huggingface&logoColor=000)](https://huggingface.co/)
[![TMDB](https://img.shields.io/badge/TMDB-01B4E4?style=flat-square&logo=themoviedatabase&logoColor=white)](https://themoviedb.org)

</div>

---

## 🎬 What is Cinematiq?

**Cinematiq** is a production-ready, full-stack cinematic intelligence platform. It moves beyond standard catalogs by integrating a **Hybrid Recommendation Engine** and a built-in **Conversational AI Expert (CineBot)**. The platform is designed with a premium, pixel-perfect dark-mode aesthetic aimed at delivering a highly immersive user experience.

---

## ✨ Features

- **Match stage** — click any film or series: its 24 closest titles fan out in a coverflow, each with a match % and the reasons it's there.
- **Discover** — describe a mood in plain words ("like Interstellar but more emotional", "heist, not too violent, under two hours").
- **Streaming** — what's new, airing and top-rated on Netflix, Prime Video, Apple TV+, HBO Max, Disney+/JioHotstar and more, by region and genre, with trailers. Pick *My services* to focus on what you pay for.
- **Series for you** — shows matched to the series you open or save (TMDB viewer recommendations blended with shared themes, creators and network).
- **Watch party** — 2–4 people add favourites; the engine ranks films by how well they suit *everyone* (mean − spread), not the average.
- **Import** — bring your Letterboxd or IMDb ratings CSV so recommendations start warm.
- **Familiar ↔ Adventurous** — one slider trades well-known picks for lesser-watched films and a wider spread.
- **Taste** — love / watchlist / not-for-me signals, stored only in your browser.

## 🏗️ System Architecture & Workflow

Cinematiq utilizes a decoupled client-server architecture, allowing seamless asynchronous data fetching and real-time AI inference.

```mermaid
graph TD
    %% Styling
    classDef frontend fill:#0f1535,stroke:#22d3ee,stroke-width:2px,color:#fff;
    classDef backend fill:#111827,stroke:#7c3aed,stroke-width:2px,color:#fff;
    classDef external fill:#1a1f3a,stroke:#4ade80,stroke-width:2px,color:#fff;

    %% Nodes
    User([User Interface]) --> |HTTP Requests / JSON| API(Flask API Gateway)
    
    subgraph Client [Frontend App]
        User
        UI[React + Vite UI]
        Chat[CineBot Widget]
        Grid[Movie Data Grid]
    end

    subgraph Server [Backend Architecture]
        API
        RecEngine[Hybrid Recommender: item-CF + taste vector + content]
        LLMController[AI Inference Controller]
        Thread[ThreadPoolExecutor]
    end

    subgraph External [External APIs & Models]
        TMDB[(TMDB Database)]
        HF[Hugging Face API]
        Qwen((Qwen 2.5 72B Instruct))
    end

    %% Connections
    UI --> User
    Chat --> LLMController
    Grid --> RecEngine
    
    API --> RecEngine
    API --> LLMController
    
    RecEngine --> |Parallel I/O| Thread
    Thread --> |Metadata & Images| TMDB
    
    LLMController --> |REST API| HF
    HF --> Qwen

    class Client frontend;
    class Server backend;
    class External external;
```

### 🔄 Data Workflow
1. **User Request**: The user interacts with the UI (searches for a movie or talks to CineBot).
2. **Parallel Fetching**: The Python backend receives the request and utilizes `ThreadPoolExecutor` to fetch massive amounts of metadata concurrently from the TMDB dataset, reducing page load times to under ~1.5s.
3. **AI Inference**: Chat requests are routed via the Hugging Face `InferenceClient`, applying strict system prompts to maintain character, and streamed back to the frontend.

---

## 🧠 AI Models & Datasets

### 1. Conversational AI Model (CineBot)
Cinematiq features a dedicated AI assistant powered by state-of-the-art open-source Large Language Models.

* **Model Used**: `Qwen/Qwen2.5-72B-Instruct`
* **Architecture**: 72 Billion Parameter Transformer
* **Provider**: Hugging Face Serverless Inference API
* **Configuration Parameters**:
  * `temperature`: **0.7** (Balances creativity with factual movie accuracy)
  * `max_tokens`: **250** (Ensures concise, readable, and snappy responses)
  * `system_prompt`: Enforces strict cinematic-only topic adherence and explicit year formatting `e.g. Inception (2010)`.

### 2. Recommendation Engine
Trained offline on **MovieLens 32M** (32M ratings, 200k users) and served as compact numpy arrays (~12 MB), so the Vercel function needs no ML libraries at runtime. Each request is scored in ~6 ms.

| Stage | Idea it borrows | What it does |
|---|---|---|
| Item-to-item CF | Amazon (Linden et al., 2003) | Precomputed top-50 "people who loved X also loved Y" neighbours per title (cosine on implicit preferences, support-shrunk) |
| Latent taste vector | Netflix (matrix factorisation) | 64-d SVD item embeddings; the session's weighted mean is matched against every title |
| Content profile | Spotify-style hybrid | Genres + community tags (TF-IDF → SVD) + era, so thin-data titles still get a signal |
| Session weighting | Spotify recency | Recently opened titles weigh more (decay 0.85); titles in *My List* count 1.5× |
| Quality prior | IMDb-style Bayesian average | Well-loved titles win ties; titles with < 20 ratings are never recommended |
| Diversity | Netflix page construction | MMR re-ranking so a row is not six sequels |
| Cold start | Popular & acclaimed | New visitors get acclaimed, widely-watched titles spread across tastes |

Every recommendation returns a `because` title and `reason`, so it is explainable.

**Offline evaluation** (`python train_models.py --eval`): 3,000 users held out from training; given their 15 most recent loved titles, how many of the next 5 loved titles appear in the top 12.

| Model | Recall@12 | NDCG@12 | Avg rating of recs |
|---|---|---|---|
| Popular & acclaimed only | 0.032 | 0.023 | 4.17 / 5 |
| Previous SVD + title TF-IDF model *(had seen the test users)* | 0.051 | 0.044 | 3.40 / 5 |
| **Current hybrid engine** | **0.102** | **0.079** | 3.89 / 5 |

Retrain: put the ml-32m CSVs in `backend/data/raw/`, then `pip install -r requirements-train.txt && python train_models.py`.

### 3. Metadata
* **Posters, overviews, ratings, cast, trailers, where-to-watch**: The Movie Database (TMDB) API, fetched in parallel and cached.
* **Series**: TMDB popular / search / recommendations.

---

## 🛠️ Technology Stack

| Category | Technologies Used |
|---|---|
| **Frontend UI** | ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white) ![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwind-css&logoColor=white) ![Framer Motion](https://img.shields.io/badge/Framer_Motion-0055FF?style=flat-square&logo=framer&logoColor=white) |
| **Backend API** | ![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white) ![Flask](https://img.shields.io/badge/Flask-000000?style=flat-square&logo=flask&logoColor=white) |
| **AI Integration**| ![Hugging Face](https://img.shields.io/badge/Hugging%20Face-FFD21E?style=flat-square&logo=huggingface&logoColor=000) `huggingface_hub` |
| **Deployment** | ![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white) |

---

## 💻 Local Installation & Setup

### 1. Clone the Repository
```bash
git clone https://github.com/kumardhruv88/cinematic.git
cd cinematic
```

### 2. Configure Environment Variables
Create a `.env` file inside the `backend/` directory:
```env
TMDB_API_KEY=your_tmdb_api_key
TMDB_ACCESS_TOKEN=your_tmdb_read_access_token
HF_TOKEN=your_hugging_face_token
```

### 3. Start the Backend (Python/Flask)
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate | Mac/Linux: source venv/bin/activate
pip install -r requirements.txt
python app.py
```

### 4. Start the Frontend (React/Vite)
```bash
cd frontend
npm install
npm run dev
```

The application will now be running live at `http://localhost:5173`.

---

## 🔒 License
This project is proprietary or licensed under the [MIT License](LICENSE).

<div align="center">
  <br>
  <i>Designed for cinephiles. Powered by AI.</i>
</div>
