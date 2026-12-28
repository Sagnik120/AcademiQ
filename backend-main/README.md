# backend-main

The core AcademiQ API: FastAPI + async SQLAlchemy (asyncpg) on PostgreSQL, with Redis for live trust scores. 70 REST paths under `/api/v1` and two WebSockets. See the [root README](../README.md) and [DESIGN.md](../DESIGN.md).

```
app/
├── main.py            app factory, CORS, DB error handler, router mounting, startup schema sync
├── config.py          settings from env / .env (see .env.example)
├── db_bootstrap.py    additive schema sync at startup (creates missing enums, tables, columns)
├── dependencies.py    current user + role guards (learner / educator / admin)
├── routers/           HTTP + WebSocket endpoints, one module per area
├── services/          business logic: exams, proctoring + trust score, grading, generation jobs, storage …
├── models/            SQLAlchemy models (20 tables)
├── schemas/           Pydantic request/response models
└── utils/             JWT, bcrypt, helpers
scripts/seed_demo.py   demo accounts + a proctored exam (idempotent)
tests/                 46 offline tests (SQLite + mocks), incl. resilience tests
```

```bash
cp .env.example .env
uvicorn app.main:app --reload --port 8000      # Swagger UI at /api/docs
PYTHONPATH=. python scripts/seed_demo.py
PYTHONPATH=. pytest tests -q --cov=app
```
