# AcademiQ

**An AI-proctored learning and exam platform. Educators build courses, generate questions from a PDF with an LLM, and run webcam-proctored exams. A CPU-only computer-vision service verifies who is at the camera and scores every frame in ~15 ms.**

![tests](https://img.shields.io/badge/offline%20tests-92%20passing-brightgreen)
![e2e](https://img.shields.io/badge/live%20E2E%20checks-29%2F30-yellowgreen)
![face-verification](https://img.shields.io/badge/face%20verification-99.1%25%20on%20LFW-blue)
![latency](https://img.shields.io/badge/frame%20p95-15.2%20ms%20CPU-blue)
![python](https://img.shields.io/badge/Python-FastAPI%20·%20ONNX%20Runtime%20·%20OpenCV-3776ab)
![next](https://img.shields.io/badge/Next.js%2016-React%2019%20·%20TypeScript-black)
![postgres](https://img.shields.io/badge/PostgreSQL-Redis-336791)

> **The idea:** online exams need a proctor that is cheap enough to run on a CPU, explains every flag it raises, and never fails a student on its own. AcademiQ's proctor *advises*: each alert carries a snapshot and a fixed, published deduction, and the educator makes the final call.

[Quick start](#quick-start) · [Architecture](#architecture) · [Results](#results) · [How proctoring works](#how-live-proctoring-works) · [Failure modes](#failure-modes) · [Design doc](DESIGN.md) · [Benchmarks](docs/BENCHMARKS.md)

<!-- Screenshot of the exam page with the live trust score: docs/images/app-exam.png -->

---

## Highlights

- **Face-ID check-in at 99.1% accuracy.** YuNet + SFace verification, measured on the 1,000 standard LFW test pairs: 98.4% true accepts at 0.2% false accepts, ROC AUC 0.997. A mismatch starts the attempt already flagged; the student is not locked out.
- **Real-time proctoring on a CPU.** Face detection, a head-pose CNN in ONNX Runtime (3.0 ms) and alert rules run in **13.9 ms p50 / 15.2 ms p95** per 640×480 frame. One backend + ML worker pair sustains ~70 frames/s, about **174 concurrent candidates** at one frame per 2.5 s.
- **An explainable trust score.** It starts at 100, applies fixed deductions per alert (3 s cooldown per type) and flags the attempt below 60 with one educator notification. The browser can only report its own events (tab switch, fullscreen exit, copy/paste); it cannot forge camera alerts.
- **LLM grading a human can audit.** Gemini 2.5 Flash with schema-validated structured output, a 50/30/20 rubric, citations that quote the student's own words, server-side mark clamping, retries with backoff, and an educator override that keeps both scores.
- **Async question generation from a PDF.** A 202 job with PDF extraction fallback (PyPDF2 → pdfplumber), chunking with an exact question-budget split, partial-failure accounting, and an approval step before anything enters the question bank.
- **Degrades instead of crashing.** The exam continues if the ML service, Redis or the LLM goes down. Proven by fault tests and by a live E2E run with the GenAI service switched off.
- **Measured, including what's broken.** The new evaluation suite found three real defects (a radians/degrees unit bug in head pose, a double-start race, an N+1 query). They are documented with numbers and fixes, not hidden. See [Known limitations](#known-limitations).

## Results

Apple Silicon laptop, CPU only, 3-run medians. Every number is reproducible with one command ([docs/BENCHMARKS.md](docs/BENCHMARKS.md)).

![benchmark results](docs/images/benchmarks.png)

| Area | Metric | Result |
|---|---|---|
| Identity check | Face-verification accuracy, LFW 1,000 pairs, deployed threshold 0.363 | **99.08%** (TAR 98.37% · FAR 0.20% · AUC 0.997 · EER 0.92%) |
| Face presence | Single-person frames seen as exactly one face | YuNet **99.2%** · Haar 94.4% |
| Inference | Head-pose CNN, ONNX Runtime, batch 1 | **2.55 ms** raw · 3.04 ms with preprocessing |
| Frame pipeline | Whole `/analyze-frame` request, 640×480 JPEG | **p50 13.9 ms · p95 15.2 ms** (0.6% of the 2.5 s frame budget) |
| Through the API | Frame via backend (JWT + DB + Redis + ML) | **p50 15.4 ms · p95 18.5 ms** |
| Capacity | 1 backend + 1 ML worker, closed loop, 0 errors | **~70 frames/s ≈ 174 candidates** |
| Read API | 1 worker, 10 concurrent users | **1,188 RPS**, p95 9.7 ms, 0 errors |
| Correctness | Live end-to-end scenario checks | **29 / 30** (the 1 failure is a real race the suite found) |
| Tests | Offline: no network, no API key | **92** (backend 46 · ML 30 · GenAI 16) |
| Coverage | Backend unit + live E2E · GenAI offline · ML alert rules | **64%** · **89%** · **100%** |

## Architecture

![system architecture](docs/images/system-architecture.png)

| Service | Stack | Role |
|---|---|---|
| [web/](web) | Next.js 16, React 19, TypeScript, TanStack Query | Learner, educator and admin portals (26 pages); webcam capture; live trust score |
| [backend-main/](backend-main) | FastAPI, async SQLAlchemy + asyncpg, PostgreSQL, Redis | 70 REST paths under `/api/v1` + 2 WebSockets: auth, courses, question bank, exams, proctoring, GenAI jobs, notifications, WebRTC signalling |
| [ml-service/](ml-service) | FastAPI, OpenCV, ONNX Runtime | Per-frame face count + head pose + alert rules; Face-ID enrolment and verification |
| [genai-service/](genai-service) | FastAPI, LangChain, Gemini 2.5 Flash | PDF extraction, question generation, rubric grading |

**Why separate ML and GenAI services?** Inference is CPU-heavy (48 MB of models), and LLM calls are slow and depend on an outside API. Isolating them means a slow LLM never blocks a webcam frame. The extra network hop costs ~1.5 ms per frame (measured). More in [DESIGN.md §2](DESIGN.md#2-components).

## How live proctoring works

![proctoring pipeline](docs/images/proctoring-pipeline.png)

1. During a proctored exam the browser sends a **640×480 JPEG every 2.5 s**.
2. The backend checks that the attempt belongs to the caller and forwards the frame to the ML service (5 s timeout).
3. The ML service counts faces, crops the face, runs the **head-pose CNN (ONNX)** and applies the rules: absent > 1 s / > 3 s, two or more faces, |yaw| > 15° / 30°, pitch < −20°, each with a 3 s cooldown.
4. The backend deducts points, keeps the score in **Redis** (with an in-memory mirror and a copy in Postgres on every alert), saves the alert with a snapshot as evidence, and returns the new score to the exam page.

| Stage | p50 | p95 |
|---|---|---|
| decode | 0.4 ms | 0.4 ms |
| face detection (Haar) | 5.4 ms | 6.3 ms |
| head pose (ONNX) | 3.0 ms | 3.2 ms |
| alert rules | < 0.01 ms | < 0.01 ms |
| **whole request** | **13.9 ms** | **15.2 ms** |

## Identity check

![identity verification](docs/images/identity-verification.png)

Before a proctored exam the candidate takes a photo. The first time, a quality gate (exactly one face, large enough) accepts it as their **Face ID**. After that, every check-in is matched against it with **SFace embeddings** and cosine similarity (threshold 0.363). The backend signs a **15-minute identity token** that the start-exam call must present, so the check cannot be skipped through the API.

| LFW test pairs | Accuracy | TAR | FAR | ROC AUC | EER |
|---|---|---|---|---|---|
| 979 scored (centre crop) | **99.08%** | 98.37% | 0.20% | 0.997 | 0.92% |

## Trust score

![trust score](docs/images/trust-score.png)

| Alert | Deduction | | Alert | Deduction |
|---|---|---|---|---|
| absent > 3 s | −15 | | tab switch | −5 |
| multiple faces | −10 | | leave fullscreen | −4 |
| absent > 1 s | −8 | | copy / paste | −3 |
| head turned > 30° | −5 | | head turned > 15°, head down | −2 |

The score starts at 100, never drops below 0, and **flags the attempt below 60** (one notification to the educator). The same alert counts at most once per 3 s. In the live E2E run, a candidate with two people in frame went 100 → 90 → 80 → 70 → 60 → 50 (flagged) → 45, and a repeated tab switch within 3 s was ignored.

## Exam lifecycle

![exam lifecycle](docs/images/exam-lifecycle.png)

Start (identity token, attempt limit, resume an in-progress paper) → shuffles seeded by attempt id → autosave every answer → server-side timer with auto-submit → **instant MCQ/MSQ marking** (negative marks supported) → written answers graded in the background by the LLM → if grading fails, answers stay *pending* and the educator is asked to mark by hand → the educator can override any mark with a reason.

## AI question generation & grading

![genai pipeline](docs/images/genai-pipeline.png)

- **Generate:** upload a PDF or paste notes → `202` job → text extraction (scanned PDFs get a clear error) → 80k-character chunks with overlap → Gemini structured output into a Pydantic schema (MCQ: 4 options, 1 correct; MSQ: 4–5 options, 2–3 correct) → 3 retries with backoff → the educator approves each question into the bank.
- **Grade:** question, answer, reference and optional rubric → 50% concepts / 30% completeness / 20% clarity → citations quoting the student's exact phrases → marks clamped to `[0, max]` → stored next to any human override.
- **Tested without spending tokens:** 16 offline tests replace the LLM with a stub and cover clamping, retries, give-up, missing key, chunk budgets, partial failures and PDF parsing (89% coverage).

## Failure modes

![failure modes](docs/images/failure-modes.png)

| What fails | What happens | Verified by |
|---|---|---|
| ML service down / slow | Frame call still returns 200 with the current score; no deduction | unit test |
| Redis down mid-exam | Score continues from memory; Redis skipped for 30 s instead of failing every frame | unit tests |
| GenAI / Gemini down | Submit succeeds; written answers stay pending; educator notified | live E2E (GenAI off) |
| Gemini transient error | 3 attempts with exponential backoff, then a clean error | offline test |
| Garbage frame | No 5xx, score unchanged | live E2E |
| Burst of tab switches | Counted once per 3 s per type | unit + E2E |
| Forged camera alert from the browser | Rejected (400) | unit test |
| Impostor at check-in | `mismatch` → attempt starts flagged | live E2E |
| Double-click on Start | ⚠️ known issue, see below | live E2E race test |

## Known limitations

My evaluation suite found these issues. I left them unfixed in this pass so the numbers above describe the code as it is, and each one has a measured impact and a planned fix in [DESIGN.md §13](DESIGN.md#13-known-limitations).

1. **Head-pose units.** The model was trained on AFLW2000 labels, which are in radians, but the alert rules compare against degrees, so head-turn alerts never fire. Converting units alone would flag 46% of frontal faces, so the model needs retraining first. This was found by a label-free check on 1,887 faces; the old tests only fed random noise.
2. **Double-start race.** `SELECT … FOR UPDATE` locks nothing on a first attempt, so 5 simultaneous "Start" clicks opened duplicate papers in 10/10 trials. Fix: a partial unique index on `(exam_id, learner_id) WHERE status = 'in_progress'`.
3. **Haar false multi-face.** 4.65% of single-person frames, against 0.8% with YuNet. Fix: use YuNet for frames (+0.5 ms).
4. **N+1 query** in the educator's attempt list; **in-process state** (WebSocket fan-out, cooldowns) that must move to Redis before running multiple workers; LLM jobs on `BackgroundTasks` rather than a durable queue.

## Quick start

```bash
docker compose up --build                                     # postgres, redis, backend :8000, ml :8001, genai :8002
docker compose exec backend-main python scripts/seed_demo.py  # demo accounts + a proctored exam
cd web && pnpm install && pnpm dev                            # http://localhost:3000
```

Demo logins (password `Demo@1234`): `learner@academiq.dev`, `educator@academiq.dev`, `admin@academiq.dev`. AI generation and grading need `GEMINI_API_KEY`; everything else works without it. Full instructions: [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md). API docs: `http://localhost:8000/api/docs` ([exported specs](docs/api/)).

## Tests and benchmarks

```bash
make venvs       # one virtualenv per service
make test        # 92 offline tests with coverage (no network, no API key)
make bench-ml    # face-verification accuracy, frame latency, head-pose checks (downloads LFW once)
make bench-api   # 8 live E2E scenarios (30 checks) + load test, against a running stack
```

## Tech stack

**Backend:** Python, FastAPI, SQLAlchemy 2 (async) + asyncpg, PostgreSQL, Redis, JWT (python-jose), bcrypt, httpx, WebSockets, Cloudinary · **ML/CV:** PyTorch (training), ONNX Runtime, OpenCV (Haar, YuNet, SFace), NumPy · **GenAI:** LangChain, Gemini 2.5 Flash, Pydantic structured output, tenacity, PyPDF2/pdfplumber · **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, TanStack Query, WebRTC · **Infra/testing:** Docker Compose, pytest, coverage, httpx load generator, scikit-learn (evaluation)

## Repository layout

```
AcademiQ/
├── backend-main/        FastAPI core API (routers → services → models), tests/, scripts/seed_demo.py
├── ml-service/          proctoring CV service: app/ (detectors, ONNX pose, alert rules), test/, training/ notebook
├── genai-service/       LLM service: generation, grading, PDF extraction; tests/offline (no API key)
├── web/                 Next.js app: learner / educator / admin portals
├── frontend/            legacy static HTML/JS UI (superseded by web/, kept for reference)
├── bench/               ml/ accuracy + latency, api/ E2E + load test, results/*.json
├── docs/                BENCHMARKS, SETUP_GUIDE, AUDIT_REPORT, diagram_prompts, api/ (OpenAPI), images/, guides/
├── DESIGN.md            goals, decisions, trade-offs, failure modes, limitations, scaling plan
├── Makefile             venvs · test · bench-ml · bench-api · openapi
└── docker-compose.yml
```
