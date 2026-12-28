# Benchmarks, evaluations and tests

Every number in the README and DESIGN.md comes from a script in [bench/](../bench) and is saved as JSON in [bench/results/](../bench/results). Nothing here calls a paid API: the GenAI tests stub the LLM, and the E2E/load runs leave the GenAI service off on purpose.

![benchmark summary](images/benchmarks.png)

## Environment

| | |
|---|---|
| Machine | Apple Silicon laptop (arm64, 10 cores), CPU only |
| OS / Python | macOS (Darwin 27), Python 3.12 |
| Libraries | OpenCV 5.1, ONNX Runtime 1.32 (CPUExecutionProvider), FastAPI, SQLAlchemy 2 + asyncpg |
| Data stores | PostgreSQL 18, Redis 7, local, default config |
| Aggregation | Latency: median across 3 runs of each percentile. Accuracy: single deterministic pass |

Absolute timings are hardware-specific; the ratios and the pass/fail results carry over.

## Summary

| Area | Metric | Result | Script |
|---|---|---|---|
| Identity check | Face-verification accuracy, LFW 1,000 pairs @ deployed threshold 0.363 | **99.08%** (TAR 98.37%, FAR 0.20%, AUC 0.997, EER 0.92%) | [identity_eval.py](../bench/ml/identity_eval.py) |
| Face presence | Single-person frames seen as exactly one face | YuNet **99.2%**, Haar 94.35% | identity_eval.py |
| Inference | Head-pose CNN, ONNX Runtime, CPU, batch 1 | **2.55 ms** raw, **3.04 ms** with preprocessing | [latency_bench.py](../bench/ml/latency_bench.py) |
| Frame path | Whole `/analyze-frame` request (640×480 JPEG) | **p50 13.9 ms, p95 15.2 ms** | latency_bench.py |
| Frame path | Through the backend API (JWT, DB, Redis, ML) | **p50 15.4 ms, p95 18.5 ms** | [e2e_flow.py](../bench/api/e2e_flow.py) |
| Capacity | Frames/s sustained by 1 backend + 1 ML worker, 0 errors | **~70 frames/s ≈ 174 candidates** at 1 frame / 2.5 s | [load_test.py](../bench/api/load_test.py) |
| Read API | Peak throughput, 1 worker | **1,188 RPS** at p95 9.7 ms, 0 errors | load_test.py |
| Correctness | Live E2E scenario checks | **29 / 30 pass**; the 1 failure is a real race bug the suite found | e2e_flow.py |
| Tests | Offline tests (no network, no key) | **92**: backend 46, ML 30, GenAI 16 | `make test` |
| Coverage | Backend, unit + live E2E | **64%** (unit alone 29%) | see [Coverage](#coverage) |

---

## ML accuracy

### Identity verification (YuNet + SFace)
Dataset: LFW "pairs" test split, 1,000 pairs (500 same person, 500 different), 250×250 colour, downloaded by scikit-learn. Every pair goes through exactly the code `POST /verify-identity` runs.

| Protocol | Pairs scored | Accuracy | TAR | FAR | ROC AUC | EER | TAR @ FAR 1% | TAR @ FAR 0.1% |
|---|---|---|---|---|---|---|---|---|
| **Centre crop 170 px** | 979 | **99.08%** | 98.37% | 0.20% | 0.9972 | 0.92% | 98.78% | 98.16% |
| Full LFW photo | 772 | 99.09% | 98.13% | 0.00% | 0.9975 | 1.68% | 98.40% | 98.13% |

- Mean cosine score: same person 0.659, different people 0.077, a wide margin around the 0.363 threshold.
- The best threshold on this data is 0.36 (99.18%), so the deployed OpenCV-zoo threshold is near optimal.
- **Why two protocols:** many LFW photos contain bystanders. On full photos the one-face quality gate rejects 228 pairs ("More than one face found"), and I confirmed by eye that these are real second faces. The gate is right to reject them, but that hides the model's own accuracy, so the centre crop is the headline.

### Face presence (what drives `absent` / `multiple_face`)
2,000 single-person frames (centre-cropped LFW face on a 640×480 canvas):

| Detector | Exactly one face | Missed (false `absent`) | Extra faces (false `multiple_face`) |
|---|---|---|---|
| Haar cascade (live frames today) | 94.35% | 1.00% | **4.65%** |
| YuNet (check-in) | **99.20%** | 0.00% | 0.80% |

**Takeaway:** the per-frame detector is the weakest part of the proctor. Moving frames to YuNet removes ~83% of false multi-face readings for about +0.5 ms per frame.

### Head pose: a unit bug, found by a label-free check
No labelled pose set could be downloaded (AFLW2000-3D's host is offline; BIWI is a 5 GB depth dataset), so [pose_sanity.py](../bench/ml/pose_sanity.py) checks what can be checked without labels on 1,887 mostly-frontal LFW faces:

| | As deployed (raw output vs degree thresholds) | Outputs read as radians → degrees |
|---|---|---|
| median \|yaw\| | 0.18 | 10.1° |
| p95 \|yaw\| | 0.52 | 30.0° |
| max \|yaw\| | 0.99 | 56.7° |
| pose alerts on frontal faces | **0%** (none can ever fire) | **45.6%** (mild 28.4%, severe 4.9%, head-down 12.2%) |
| mirror check: yaw sign flips correctly | n/a | 77.8% |

The training notebook regresses AFLW2000 `Pose_Para`, which is stored in **radians**. The alert rules compare against **degrees** (15°, 30°, −20°), so head-turn alerts never fire. A unit conversion alone is not enough, because the model would then flag almost half of frontal faces. See DESIGN.md §12–13 for the fix plan.

---

## ML latency

640×480 JPEG at quality 82 as a base64 data URL (~20.7 KB), the same as the browser sends. 300 frames × 3 runs after 20 warm-up frames; median of each percentile across runs.

| Stage | p50 | p95 | p99 |
|---|---|---|---|
| base64 + JPEG decode | 0.39 ms | 0.42 ms | 0.44 ms |
| Haar face detection | 5.38 ms | 6.34 ms | 6.79 ms |
| Head-pose ONNX (with preprocessing) | 3.04 ms | 3.22 ms | 3.51 ms |
| Alert rules | < 0.01 ms | < 0.01 ms | < 0.01 ms |
| **`/analyze-frame`, whole request (in-process HTTP)** | **13.91 ms** | **15.20 ms** | **16.68 ms** |
| YuNet detection (check-in) | 5.90 ms | 6.75 ms | 7.51 ms |
| SFace embedding (check-in) | 4.16 ms | 5.10 ms | 5.63 ms |

| Raw head-pose model | p50 | per image |
|---|---|---|
| batch 1 | 2.55 ms | 2.55 ms |
| batch 8 | 24.03 ms | 3.00 ms |

Batching does not help on CPU (ONNX Runtime already uses all cores for one image); keep batch 1 unless a GPU provider is added.

Model sizes: head pose 9.2 MB, YuNet 0.2 MB, SFace 38.7 MB.

The frame path's p95 uses **0.61%** of the 2.5 s budget between frames.

---

## E2E scenarios (live stack)

[e2e_flow.py](../bench/api/e2e_flow.py) drives the running backend + ML service + Postgres + Redis through the public REST API only, the same calls the web app makes. The GenAI service is deliberately **off**.

| # | Scenario | Checks | Result |
|---|---|---|---|
| S1 | 5 honest candidates: register → enrol → Face-ID enrol → start → 12 frames → answer → submit → result | 17 | ✅ all; trust stays 100; written answers left `pending`, educator told to hand-mark |
| S2 | Cheating: two people in frame + tab switches | 4 | ✅ 100 → 90 → 80 → 70 → 60 → 50 → 45, flagged, educator notified, duplicate tab_switch ignored |
| S3 | Impostor at check-in | 2 | ✅ cosine −0.002 → `mismatch`, attempt starts flagged |
| S4 | Same person, new photo | 1 | ✅ cosine 0.615 → `verified` |
| S5 | 5 concurrent "Start" clicks × 10 trials | 1 | ⚠️ **known issue: 10/10 trials opened duplicate papers (36 extra attempts)** |
| S6 | Access control: no token, wrong role, other learner's attempt | 3 | ✅ 401 / 403 / 404 |
| S7 | Garbage frame | 1 | ✅ 200, score unchanged |
| S8 | Educator sees attempts with trust scores | 1 | ✅ |
| | **Total** | **30** | **29 pass, 1 known issue, 0 unexpected** |

Per-step API latency from the same run (single worker each):

| Step | p50 | p95 |
|---|---|---|
| register / login (bcrypt) | 186 / 173 ms | 192 / 192 ms |
| list courses / list exams | 1.9 / 1.9 ms | 4.8 / 3.7 ms |
| identity check (YuNet + SFace + token) | 15.5 ms | 38.5 ms |
| start attempt | 3.9 ms | 8.0 ms |
| **proctor frame** | **15.4 ms** | **18.5 ms** |
| save answer | 2.4 ms | 7.5 ms |
| submit (instant MCQ marking) | 4.7 ms | 6.7 ms |

bcrypt dominates register/login by design (a deliberately slow hash).

**N+1 query:** `GET /educator/exams/{id}/attempts` runs two `COUNT` queries and an expiry check *per attempt*, so it slows as attempts accumulate (observed ~7 ms with 10 attempts and ~22 ms with 63). The fix is to fold both counts into the main query with grouped subqueries.

---

## Load test

[load_test.py](../bench/api/load_test.py): a closed loop (each virtual user sends its next request as soon as the last returns), 15 s per run, 3 runs, median. The load generator runs on the same laptop.

### 1 worker each (backend, ML)

| Scenario | Concurrency | RPS | p50 | p95 | p99 | Errors |
|---|---|---|---|---|---|---|
| reads (`/learner/exams`, `/courses/`) | 1 | 636 | 1.6 ms | 1.8 ms | 1.9 ms | 0% |
| | **10** | **1,188** | 8.2 ms | **9.7 ms** | 14.2 ms | 0% |
| | 25 | 616 | 24.8 ms | 121.7 ms | 191.6 ms | 0% |
| | 50 | 481 | 62.2 ms | 344.0 ms | 580.4 ms | 0% |
| frames (backend → ML → Redis) | 1 | 52 | 18.8 ms | 23.1 ms | 25.0 ms | 0% |
| | **10** | **69.6** | 142.3 ms | 167.5 ms | 193.6 ms | 0% |
| | 25 | 58 | 382 ms | 604 ms | 718 ms | 0% |
| | 50 | 58 | 811 ms | 1,667 ms | 2,794 ms | 0% |

**Capacity:** a 69.6 frames/s peak × 2.5 s between frames ≈ **174 concurrent candidates per backend+ML worker pair**. Past saturation the queue grows, but nothing errors.

### 4 workers each: the "change one variable" run

| Scenario | Peak RPS (1 worker) | Peak RPS (4 workers) |
|---|---|---|
| reads | 1,188 | 986 |
| frames | 69.6 | 62.2 |

**More workers did not help on one machine.** OpenCV and ONNX Runtime already spread one request across all cores, so four processes oversubscribe the CPU, and the load generator competes for the same cores. The lesson for scaling: add ML capacity as **separate hosts or containers with intra-op threads pinned**, not as more processes on one box. It also confirms that multi-worker deployment needs the in-process state moved to Redis first (DESIGN.md §13).

---

## Tests

| Service | Tests | What they cover | Run |
|---|---|---|---|
| backend-main | **46** (41 existing + 5 new) | models, trust-score maths, flagging, GenAI grading/generation with mocks, storage, admin, notifications, WebRTC signalling; **new:** Redis outage mid-exam, Redis back-off, client-event dedup, forged-alert rejection, flag-notification-once | `make test-backend` |
| ml-service | **30** (13 existing + 17 new) | model loading, latency, face detection, pose; **new:** alert-rule decision table (thresholds, absence escalation, cooldown, per-candidate isolation, alert-storm bound) | `make test-ml` |
| genai-service | **16** (new, offline) | mark clamping, retry-then-succeed, give-up-after-3, missing key → 503, rubric forwarding, chunk budget split, partial chunk failure, PDF extraction, scanned PDF | `make test-genai` |
| live stack | **30 checks** | the 8 scenarios above | `make bench-api` |
| web (Next.js) | static checks | `tsc --noEmit`: 0 errors · `eslint`: 0 problems · `next build`: 27 routes compile | `pnpm exec tsc --noEmit && pnpm lint && pnpm build` |

The 4 original scripts in `genai-service/tests/*.py` call a running service and the real Gemini API, so they are not part of the free test run.

## Coverage

| Service | Before | After |
|---|---|---|
| backend-main (unit) | 28% (41 tests) | 29% (46 tests); `proctor_service.py` 73% → 86% |
| backend-main (unit + live E2E) | – | **64%** (E2E alone 57%) |
| ml-service | 63% (13 tests) | 65% (30 tests); `alert_classifier.py` 100% |
| genai-service (offline) | 0 offline tests | **89%** (16 tests) |

E2E coverage was measured by running the backend under `coverage run -m uvicorn` while `e2e_flow.py` drove it, then combining that data with the unit run.

---

## Reproduce

```bash
make venvs                       # one venv per service
make test                        # 92 offline tests + coverage
make bench-ml                    # identity_eval, latency_bench, pose_sanity (downloads LFW once, ~230 MB)

# live stack for the API benchmarks (Docker or local, see SETUP_GUIDE.md), then:
docker compose exec backend-main python scripts/seed_demo.py
make bench-api API_URL=http://localhost:8000
OUT=load_test_4workers make bench-api   # after restarting both services with --workers 4
```

Set `BENCH_DATA_HOME` to choose where LFW is cached. `RUNS`, `FRAMES`, `LEVELS` and `DURATION` tune the benchmarks.
