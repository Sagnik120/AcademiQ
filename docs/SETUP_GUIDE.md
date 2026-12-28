# Setup guide

Two ways to run AcademiQ: **Docker Compose** (one command) or **local processes** (best for development). Either way, the web app runs separately with `pnpm`.

## Prerequisites
- Docker Desktop, **or** Python 3.11/3.12 + PostgreSQL 16+ + Redis 7
- Node 20 + pnpm (for `web/`)
- Optional: a Google Gemini API key for AI question generation and grading. Everything else works without it; written answers are then left for the educator to mark.

## Option A: Docker Compose

```bash
# optional: AI features
export GEMINI_API_KEY=your_key

docker compose up --build        # postgres, redis, backend-main :8000, ml-service :8001, genai-service :8002
docker compose exec backend-main python scripts/seed_demo.py   # demo accounts + a proctored exam

cd web && pnpm install && pnpm dev   # http://localhost:3000
```

Set `NEXT_PUBLIC_API_URL` in `web/.env.local` if the backend is not on `http://localhost:8000`.

## Option B: local processes

```bash
# 1. Postgres + Redis
createuser prepez_user -P            # password: your_password (or change DATABASE_URL)
createdb prepez_db -O prepez_user
redis-server --daemonize yes

# 2. Python environments (one per service)
make venvs

# 3. Backend (tables are created on first start by app/db_bootstrap.py)
cp backend-main/.env.example backend-main/.env     # edit DATABASE_URL / SECRET_KEY if needed
cd backend-main && ../.venv-backend/bin/uvicorn app.main:app --port 8000 --reload
PYTHONPATH=. ../.venv-backend/bin/python scripts/seed_demo.py

# 4. ML service (models are already in ml-service/app/model)
cd ml-service && ../.venv-ml/bin/uvicorn app.main:app --port 8001

# 5. GenAI service (optional)
echo "GEMINI_API_KEY=your_key" > genai-service/.env
cd genai-service && ../.venv-genai/bin/uvicorn app.main:app --port 8002

# 6. Web app
cd web && pnpm install && pnpm dev
```

## Demo accounts (from `seed_demo.py`)

| Role | Email | Password |
|---|---|---|
| Admin | admin@academiq.dev | Demo@1234 |
| Educator | educator@academiq.dev | Demo@1234 |
| Learner | learner@academiq.dev | Demo@1234 |

The seed creates the course "Data Structures Essentials" with a proctored exam (3 MCQ, 1 MSQ, 1 written question).

## Environment variables

| Variable | Service | Default | Notes |
|---|---|---|---|
| `DATABASE_URL` | backend | `postgresql+asyncpg://prepez_user:your_password@localhost:5432/prepez_db` | |
| `REDIS_URL` | backend | `redis://localhost:6379` | If Redis is down, trust scores fall back to memory |
| `SECRET_KEY` | backend | dev value | **Change in production** |
| `ML_SERVICE_URL` | backend | `http://localhost:8001` | |
| `GENAI_SERVICE_URL` | backend | `http://localhost:8002` | |
| `FRONTEND_URL` | backend | `http://127.0.0.1:5500` | Added to CORS; any local port is allowed in development |
| `CLOUDINARY_*` | backend | empty | Empty: files go to `backend-main/uploads/` |
| `GEMINI_API_KEY` | genai | empty | Without it, `/grade` and `/generate-questions` return 503 |

## API docs
- Backend Swagger UI: http://localhost:8000/api/docs (exported spec: [api/backend-openapi.json](api/backend-openapi.json))
- ML service: http://localhost:8001/docs ([api/ml-service-openapi.json](api/ml-service-openapi.json))
- GenAI service: http://localhost:8002/docs ([api/genai-service-openapi.json](api/genai-service-openapi.json))

## Tests and benchmarks
See [BENCHMARKS.md](BENCHMARKS.md). In short:

```bash
make test        # 92 offline tests, no API key, no network
make bench-ml    # accuracy + latency of the proctoring models (downloads LFW once)
make bench-api   # E2E scenarios + load test against the running stack
```
