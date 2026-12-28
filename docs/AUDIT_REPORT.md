# Repository audit: AcademiQ (Dec 2026)

Scope: all four apps (backend-main, ml-service, genai-service, web), the legacy `frontend/`, Docker setup, tests and docs, checked against `Reference Details/sde_playbook.md` (reviewer rubric and GitHub proof checklist) and `Resume Details/resume_guidelines.md`. **No application logic was changed.** Only tests, benchmarks, docs and config/docs housekeeping were added.

## 1. Defects found by the new evaluation suite

| # | Severity | Finding | Evidence | Fix (not applied) |
|---|---|---|---|---|
| 1 | **High** | Head-pose outputs are radians, alert thresholds are degrees. Head-turn/head-down alerts can never fire. | `bench/ml/pose_sanity.py`: raw \|yaw\| max 0.99 over 1,887 faces; notebook trains on AFLW2000 `Pose_Para` (radians) | Retrain on 300W-LP with a held-out AFLW2000 test set and output degrees, *then* convert. A unit fix alone would flag 45.6% of frontal faces |
| 2 | **High** | Double-start race: `FOR UPDATE` locks no rows on a first attempt, so concurrent starts insert duplicate attempts and bypass `max_attempts` | `bench/api/e2e_flow.py` S5: 10/10 trials, 36 extra attempts; DB showed 3 attempts all numbered 1 | Partial unique index `exam_attempts(exam_id, learner_id) WHERE status='in_progress'`; on unique violation, return the existing attempt |
| 3 | Medium | Haar detector reports 2+ faces on 4.65% of single-person frames (each costs −10 points) | `identity_eval.py`: YuNet 0.8% on the same frames | Use YuNet in `/analyze-frame` (+0.5 ms) |
| 4 | Medium | N+1 in `GET /educator/exams/{id}/attempts`: 2 COUNTs + an expiry check per attempt | `exam_service.get_exam_attempts`; ~7 ms → ~22 ms as attempts grew 10 → 63 | Grouped subqueries; move expiry out of the GET |
| 5 | Medium | In-process state (WebSocket fan-out, ML + client-event cooldowns) breaks with >1 worker | Code review; 4-worker run | Redis pub/sub + Redis-keyed cooldowns |
| 6 | Low | `identity_mismatch` (−25) deduction defined but never applied | grep | Either apply it at check-in or remove it from the table |
| 7 | Low | Any educator can subscribe to any attempt's proctor WebSocket | `routers/proctoring.py` | Check `exam.educator_id` |
| 8 | Low | Cooldown default `last_fired = 0.0` suppresses an alert whose timestamp is < 3 | `test_alert_rules.py` (found while writing tests) | Default to `-inf`; harmless with real epoch timestamps |
| 9 | Low | No DB indexes beyond PKs/uniques; no migrations (additive sync only) | `models/`, `db_bootstrap.py` | Alembic baseline + composite indexes from `EXPLAIN ANALYZE` |

## 2. Playbook checklist (§4 GitHub proof): before → after

| Item | Before | After |
|---|---|---|
| One-line problem statement | ❌ root README empty | ✅ |
| Architecture diagram | ❌ | ✅ 9 diagrams in `docs/images/` (8 main + ER diagram), embedded in README and DESIGN; every label checked against measured results |
| DESIGN.md (goals, data model, decisions, alternatives, limits, scaling) | ❌ | ✅ |
| Benchmark table with setup + reproduce command | ❌ | ✅ `docs/BENCHMARKS.md`, `make bench-*` |
| Failure-mode section | ❌ | ✅ README + DESIGN §9, each row tied to a test |
| Eval table for AI/ML | ❌ (notebook had no saved metrics) | ✅ LFW verification, detection rates, pose sanity |
| Test count + coverage | partial (54 tests, no GenAI offline tests) | ✅ 92 offline tests + 30 live E2E checks; coverage table |
| `docker compose up` quickstart | compose existed, undocumented | ✅ |
| API docs + `.env.example` | Swagger only; `.env.example` empty and git-ignored | ✅ exported OpenAPI in `docs/api/`; filled examples, un-ignored |
| Live demo link / GIF | ❌ | ❌ still needed: deploy, or record a 2-minute GIF |
| CI badge | ❌ | ❌ suggested next step: a GitHub Actions workflow running `make test` |

## 3. What was added or changed

**New tests (no logic touched)**
- `backend-main/tests/test_resilience_extra.py`: 5 failure-mode tests
- `ml-service/test/test_alert_rules.py`: 17 decision-table tests
- `genai-service/tests/offline/test_offline_contracts.py`: 16 tests, LLM stubbed

**New benchmarks** (`bench/`): `ml/identity_eval.py`, `ml/latency_bench.py`, `ml/pose_sanity.py`, `api/e2e_flow.py`, `api/load_test.py`, results in `bench/results/*.json`

**Docs:** `README.md`, `DESIGN.md`, `docs/BENCHMARKS.md`, `docs/SETUP_GUIDE.md`, `docs/diagram_prompts.md`, `docs/AUDIT_REPORT.md`, `docs/api/*.json`, `backend-main/README.md`, `web/README.md`, `bench/README.md`

**Housekeeping**
- `PrepEz_*_Guide.docx` → `docs/guides/`; `structure.txt` (stale) → `docs/archive/structure_old.txt`
- `.gitignore`: stopped ignoring `docs/` (it was excluding all documentation); un-ignored `.env.example`; ignored test caches and `.venv-*`
- `backend-main/.env.example` (was empty) and `genai-service/.env.example` (new): placeholders only, no secrets
- `Makefile`: `venvs`, `test`, `bench-ml`, `bench-api`, `openapi`

**Left as is (worth deciding):** `frontend/` (legacy static UI, superseded by `web/`) could move to `legacy/frontend/` or be deleted; `docker-compose.yml` has no `web` service; `FRONTEND_URL` defaults to the legacy port 5500.

## 4. Suggested resume bullets

Pick 2–3. Every number is backed by `bench/results/`.

- Built an AI-proctored exam platform (FastAPI microservices, Next.js, PostgreSQL, Redis) with **Face-ID check-in at 99.1% accuracy on LFW** (YuNet + SFace; 98.4% TAR at 0.2% FAR) and real-time CPU proctoring at **15 ms p95 per frame** (OpenCV + ONNX Runtime head-pose CNN), sustaining **~174 concurrent candidates per worker pair**.
- Designed an explainable trust-score engine (Redis with an in-memory fallback and per-alert cooldowns) and an LLM grading/generation service (Gemini structured output, rubric + citations, retries with backoff). The exam path survives ML, Redis or LLM outages, verified by **92 offline tests and a 30-check live E2E suite**.
- Wrote an evaluation and load-test harness that **found 3 production defects**: a radians/degrees bug that silenced head-turn alerts, a `FOR UPDATE` phantom race that opened duplicate exam attempts in 10/10 trials, and an N+1 query. Documented each with measured impact and a fix.

For the AI/CV resume, keep the existing transfer-learning bullet but **do not claim head-pose accuracy** until the model is retrained and evaluated.

## 5. Recommended next steps (in order)
1. Approve and apply the two high-severity fixes (unique index; pose retrain or landmark-based pose), then re-run `make bench-ml bench-api`. The S5 check should pass and the pose alert rate becomes a real metric.
2. ~~Generate the diagrams~~ Done. Optional: compress `docs/images/*.png` (~36 MB total, 3–5 MB each) so the README loads fast, and add a real app screenshot (`docs/images/app-exam.png`).
3. Add GitHub Actions (`make test`) for a CI badge.
4. Deploy (Render/Railway for the APIs, Vercel for `web/`) or record a 2-minute demo GIF.
5. Skipped for now (needs a Gemini API key): a grading-agreement eval (LLM marks vs hand marks on ~30 answers). LLM paths are covered by 16 offline stubbed tests instead.
