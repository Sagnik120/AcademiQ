# AcademiQ: Design

> Companion to the [README](README.md). This document explains *why* AcademiQ is built the way it is, which alternatives were rejected, what was measured, and where it breaks. Numbers come from [docs/BENCHMARKS.md](docs/BENCHMARKS.md), and every one of them can be reproduced with one command.

## Contents
1. [Goals and non-goals](#1-goals-and-non-goals)
2. [Components](#2-components)
3. [Data model](#3-data-model)
4. [Live proctoring pipeline](#4-live-proctoring-pipeline)
5. [Trust score](#5-trust-score)
6. [Identity verification](#6-identity-verification)
7. [Exam lifecycle and grading](#7-exam-lifecycle-and-grading)
8. [GenAI service](#8-genai-service)
9. [Failure modes](#9-failure-modes)
10. [Security model](#10-security-model)
11. [Key decisions and rejected alternatives](#11-key-decisions-and-rejected-alternatives)
12. [Things I only learned by measuring](#12-things-i-only-learned-by-measuring)
13. [Known limitations](#13-known-limitations)
14. [Scaling plan](#14-scaling-plan)

---

## 1. Goals and non-goals

**Goals**
- One platform for the whole loop: an educator builds a course, writes or generates questions, schedules a proctored exam, and reviews flagged attempts. A learner studies, joins live classes, takes the exam and gets feedback.
- **Proctoring that runs on a CPU** in well under the 2.5 s gap between webcam frames, so it needs no GPU and fits a free hosting tier.
- **The proctor advises; it does not decide.** Every alert carries a snapshot and a severity. An attempt is *flagged for review*, never auto-failed.
- **LLM grading that a human can audit:** a rubric, citations quoting the student's own words, a clamped score, and a manual override.
- **Degrade, don't crash.** An exam must survive the ML service, Redis or the LLM going away mid-attempt.

**Non-goals**
- Gaze tracking, audio analysis or phone detection (the original guide lists gaze as "Phase 2").
- Lockdown-browser enforcement. The browser reports tab switches, leaving fullscreen and copy/paste; it cannot prevent them.
- Payments (the `is_paid`/`price` columns exist but there is no checkout) and SSO.
- Multi-region deployment.

## 2. Components

![system architecture](docs/images/system-architecture.png)

| Component | Responsibility | Source |
|---|---|---|
| **web** (Next.js 16, React 19, TS) | Learner, educator and admin portals; webcam capture; live trust-score widget | [web/src](web/src) |
| **backend-main** (FastAPI, async SQLAlchemy, asyncpg) | Auth, courses, question bank, exams, attempts, proctoring orchestration, notifications, WebRTC signalling, storage | [backend-main/app](backend-main/app) |
| **ml-service** (FastAPI, OpenCV, ONNX Runtime) | Per-frame face count + head pose + alert rules; Face-ID check and verification | [ml-service/app](ml-service/app) |
| **genai-service** (FastAPI, LangChain, Gemini 2.5 Flash) | PDF text extraction, question generation, rubric grading | [genai-service/app](genai-service/app) |
| PostgreSQL 16 | System of record | [backend-main/app/models](backend-main/app/models) |
| Redis 7 | Live trust score per attempt (24 h TTL) | [proctor_service.py](backend-main/app/services/proctor_service.py) |
| Storage | Cloudinary, with a local-disk fallback when no keys are set | [storage_service.py](backend-main/app/services/storage_service.py) |
| frontend/ (legacy) | The first static HTML/JS UI, replaced by `web/`. Kept for reference | [frontend](frontend) |

**Why three services, not one?** ML inference is CPU-heavy and loads ~48 MB of models. LLM calls are slow (seconds) and depend on an outside API. Isolating each means a slow LLM cannot block a frame, a model reload cannot restart the API, and each service can be scaled or swapped on its own (the ML guide's original reasoning, and it held up). The cost is two more network hops; the measured hop overhead is ~1.5 ms per frame (p50 15.4 ms through the API vs 13.9 ms calling the ML service directly).

## 3. Data model

![data model](docs/images/data-model.png)

*Simplified ER diagram: key columns only, 19 of the 20 tables shown.*

20 tables. The ones that carry the design:

| Table | Notes |
|---|---|
| `exam_attempts` | `status`, `attempt_number`, `final_trust_score`, `is_flagged`, `identity_status`, `identity_match_score`, `identity_photo_url`. The proctoring outcome lives on the attempt, so the educator's list needs no join. |
| `attempt_responses` | `selected_option_ids uuid[]` for MCQ/MSQ, `text_response`, `grade_status` (pending/graded), `llm_score`, `llm_feedback`, `llm_citation_highlights jsonb`, and `manual_override_*` with who/when/why. AI and human marks are kept side by side, never overwritten. |
| `proctor_sessions` / `proctor_alerts` | One session per attempt. Every alert stores type, severity, model confidence, the deduction and a `snapshot_url` (the frame that caused it) as evidence. |
| `generation_jobs` / `generated_questions` | An async job with `pending → processing → completed / failed`. Generated questions are *candidates* until an educator approves them into `questions`. |
| `audit_logs` | Admin actions (suspend/activate users) with a JSONB `details` column. |

**Schema management.** The models grew over several milestones without migrations. [db_bootstrap.py](backend-main/app/db_bootstrap.py) brings an existing database up to date at startup, and it only *adds*: enum types, tables, columns, and the widening of a column type. It never drops anything. The trade-off is listed in §13.

## 4. Live proctoring pipeline

![proctoring pipeline](docs/images/proctoring-pipeline.png)

1. The exam page captures a **640×480 JPEG (quality 0.82) every 2.5 s** ([use-proctor.ts](web/src/components/exam/use-proctor.ts), [camera.tsx](web/src/components/camera.tsx)) and posts it to `/proctor/sessions/{attempt}/frame`.
2. The backend checks the JWT and that the attempt belongs to the caller, then forwards the frame to `ml-service /analyze-frame` with a **5 s timeout**.
3. The ML service decodes it, counts faces with a **Haar cascade**, crops the face with 20% padding, runs the **head-pose CNN in ONNX Runtime** on a 224×224 ImageNet-normalised crop, and applies the alert rules.
4. The backend applies the deduction, stores the score and saves the alert (plus a snapshot). It returns the new score in the frame response, which the exam page displays, and broadcasts it on the attempt's **WebSocket** (`/proctor/ws/{attempt}`) for any subscriber, such as an educator's live view. The current web client uses the response and does not subscribe yet.

**Alert rules** ([alert_classifier.py](ml-service/app/services/alert_classifier.py), 100% branch coverage in [test_alert_rules.py](ml-service/test/test_alert_rules.py)):

| Condition | Alert | Severity |
|---|---|---|
| 0 faces for > 1 s | `absent` | high |
| 0 faces for > 3 s | `absent_extended` | critical |
| ≥ 2 faces | `multiple_face` | critical |
| \|yaw\| > 30° | `head_turn_severe` | high |
| \|yaw\| > 15° | `head_turn_mild` | medium |
| pitch < −20° | `head_down` | medium |

Each type has a **3 s cooldown per attempt**, so two people in frame for 60 s at 10 fps raise at most 20 alerts, not 600. The absence clock resets as soon as a face returns.

**Measured** (Apple Silicon CPU, single process, 3-run median, real 640×480 JPEGs; see [BENCHMARKS](docs/BENCHMARKS.md#ml-latency)):

| Stage | p50 | p95 |
|---|---|---|
| decode | 0.4 ms | 0.4 ms |
| Haar face detection | 5.4 ms | 6.3 ms |
| head-pose ONNX | 3.0 ms | 3.2 ms |
| alert rules | < 0.01 ms | < 0.01 ms |
| **`/analyze-frame` request** | **13.9 ms** | **15.2 ms** |
| full round trip through the backend API | 15.4 ms | 18.5 ms |

The p95 uses **0.6% of the 2.5 s frame budget**. One backend worker plus one ML worker sustain **~70 frames/s** under closed-loop load, which is **~174 concurrent candidates** at the browser's cadence.

**Why Haar for frames and YuNet for check-in?** Haar is the cheapest detector and was the original choice for the per-frame path. YuNet is more accurate (§12) but was added later for identity checks. Moving the frame path to YuNet costs about +0.5 ms per frame (YuNet detect p50 5.9 ms vs Haar 5.4 ms) and is the first item in the scaling plan.

## 5. Trust score

![trust score](docs/images/trust-score.png)

Every attempt starts at **100**. Each alert subtracts a fixed amount, the score never goes below 0, and the attempt is **flagged once it drops below 60**, at which point the educator gets one notification.

| Source | Alert | Deduction |
|---|---|---|
| (reserved) | identity_mismatch | −25 (defined, not applied: a check-in mismatch flags the attempt directly, §6) |
| camera | absent_extended | −15 |
| camera | multiple_face | −10 |
| camera | absent | −8 |
| camera | head_turn_severe | −5 |
| camera | head_turn_mild, head_down | −2 |
| browser | tab_switch | −5 |
| browser | fullscreen_exit | −4 |
| browser | copy_paste | −3 |

Design points:
- **A fixed, explainable table** instead of a learned score: an educator can see exactly why an attempt was flagged, and every deduction has a snapshot behind it.
- **The browser can only report its own three event types.** Camera alerts come only from the model, so a learner cannot post a fake `head_turn` to the event endpoint (tested: it returns 400).
- **Storage:** Redis key `proctor:trust:{attempt}` with a 24 h TTL, an in-memory mirror updated on every write, and `final_trust_score` saved to Postgres on every alert. A restarted worker or a resumed exam continues from the last score; it does not reset to 100.
- **Redis back-off:** after a failed Redis call, the service skips Redis for 30 s and scores from memory. It does not pay a connection timeout on every frame. Tested in [test_resilience_extra.py](backend-main/tests/test_resilience_extra.py).

## 6. Identity verification

![identity verification](docs/images/identity-verification.png)

Before a proctored exam the candidate takes a live photo:
- **No Face ID on file:** `/check-face` runs **YuNet** and a quality gate (exactly one face, at least 12% of the image wide and tall). The photo becomes the Face ID.
- **Face ID on file:** `/verify-identity` aligns both faces, computes **SFace** 128-d embeddings and compares them by cosine similarity against **0.363** (the OpenCV model-zoo threshold).

The backend then signs a **15-minute identity JWT** (`type=identity`, learner, exam, status, score, photo URL). The start-attempt call must present it, so a learner cannot skip the check by calling the API directly. A `mismatch` still lets the exam start, but **already flagged**: a false reject should not lock a real student out of an exam, and the educator can compare the two photos.

**Measured on LFW** (1,000 standard test pairs, CPU; [identity_eval.py](bench/ml/identity_eval.py)):

| Protocol | Pairs scored | Accuracy @ 0.363 | TAR | FAR | ROC AUC | EER |
|---|---|---|---|---|---|---|
| 170 px centre crop | 979 / 1000 | **99.08%** | 98.37% | 0.20% | 0.997 | 0.92% |
| full photo | 772 / 1000 | 99.09% | 98.13% | 0.00% | 0.998 | 1.68% |

On full LFW photos, 228 pairs are rejected by the one-face gate because the photos contain bystanders (checked by eye). The gate is doing its job, so the centre crop is the number to quote for the model. The best threshold on this data is 0.36, which validates the deployed 0.363.

## 7. Exam lifecycle and grading

![exam lifecycle](docs/images/exam-lifecycle.png)

- **Start:** checks the exam is active, in its window, and the learner is enrolled. It then reads the learner's attempts `FOR UPDATE`, resumes an in-progress paper if there is one, and enforces `max_attempts`. Question and option shuffles are **seeded by the attempt id**, so a refreshed or resumed paper keeps its order. `is_correct` is never sent to the browser.
- **Answer:** every answer is autosaved (`/respond`). The deadline is computed on the server (`started_at + duration`), and an expired attempt is auto-submitted the next time it is touched.
- **Submit:** MCQ/MSQ are marked instantly, with negative marking supported. Written answers go to a **background task** that calls the GenAI grader.
- **Grading:** the grader returns marks, feedback and citation highlights. The backend clamps marks to `[0, max]` (again; the GenAI service also clamps), recalculates the total and notifies the learner. If grading fails, the response **stays `pending`** and the educator is told to mark it by hand. An educator override keeps the AI score alongside it with a reason, who made the change and when.

## 8. GenAI service

![genai pipeline](docs/images/genai-pipeline.png)

**Question generation** is an async job: `POST` returns **202** with a job id, and the work happens in a background task.
1. **PDF text:** PyPDF2 first, then pdfplumber if the result is empty or more than 20% non-ASCII (a garbled extraction). A PDF with no extractable text gets a clear "this looks like a scanned PDF" 422.
2. **Chunking:** 80,000 characters with a 2,000 overlap. The requested MCQ/MSQ/text counts are split across chunks so the total is exactly what was asked for (tested).
3. **Gemini 2.5 Flash** (temperature 0.7) with **structured output into a Pydantic schema**, so there is no free-form JSON parsing. The system prompt pins the format: MCQ exactly 4 options with 1 correct, MSQ 4–5 options with 2–3 correct.
4. **Retries:** 3 attempts with exponential backoff (tenacity). A failed chunk is skipped and counted; if every chunk fails, the job fails with the error instead of looking like an empty success.
5. Generated questions are **candidates**. The educator approves each one into the question bank.

**Grading** uses temperature 0.1 and a fixed rubric split (**50% conceptual accuracy, 30% completeness, 20% clarity**). Citations must quote exact phrases from the student's answer, and marks are clamped server-side.

**Testing without paying for tokens:** [tests/offline](genai-service/tests/offline/test_offline_contracts.py) replaces the LLM chain with a stub and covers clamping, retry-then-succeed, give-up-after-3, the missing-key error, rubric forwarding, budget splitting, partial chunk failure and PDF extraction. That is **16 tests and 89% line coverage, with no API key**.

## 9. Failure modes

![failure modes](docs/images/failure-modes.png)

| What fails | Behaviour | Verified by |
|---|---|---|
| ml-service down / slow | Frame call returns 200 with the current score and no deduction (5 s timeout) | `test_resilience_when_ml_service_offline` |
| ml-service down at check-in | Identity status `unavailable`; photo kept for the educator | code path in `identity_check` |
| Redis down mid-exam | Score continues from memory; Redis skipped for 30 s | `test_redis_outage_mid_exam_keeps_score_continuous`, `test_failed_redis_is_not_retried_on_every_frame` |
| GenAI / Gemini down | Submit succeeds; written answers stay `pending`; educator notified to hand-mark | E2E S1 (live stack, GenAI deliberately offline) |
| Gemini transient error | 3 attempts with backoff, then a clean 500 | offline GenAI tests |
| Invalid / missing API key | 503 "check GEMINI_API_KEY" | offline GenAI tests |
| Garbage frame | No 5xx, score unchanged | E2E S7 |
| Burst of client events | One deduction per type per 3 s | unit test + E2E S2 |
| DB error | JSON 500 with CORS headers (so the browser shows a message, not a "network error") | `database_error_handler` in `main.py` |
| **Concurrent "Start" clicks** | **Known issue:** duplicates possible (§13) | E2E S5 race test |

## 10. Security model

- **Passwords:** bcrypt. **Tokens:** HS256 JWT access (30 min) + refresh (7 days), each with a `type` claim, so a refresh token or an identity token is rejected where an access token is expected.
- **Roles:** `require_learner` / `require_educator` / admin dependencies on every route. Learners can only reach their own attempts (another learner's attempt returns 404, so its existence is not leaked). Tested in E2E S6.
- **WebSockets:** browsers cannot set headers, so the access token travels as a query parameter. The proctor socket also checks attempt ownership (or an educator/admin role); a bad token closes with 4401.
- **Exam integrity:** correct answers never leave the server; the identity token binds learner and exam; camera alerts cannot be forged from the browser.
- **Uploads:** proctor snapshots are only stored if the bytes start with a JPEG or PNG signature.

## 11. Key decisions and rejected alternatives

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Model format | ONNX Runtime, CPU | PyTorch in the service; TensorFlow Lite | No torch dependency in the image, 3 ms per frame on CPU, framework-neutral export from the training notebook |
| Head-pose backbone | Best of MobileNetV2 / ResNet-18 / EfficientNet-B0 by validation loss | Landmark geometry (solvePnP) | A learned model was the course objective; §13 explains why I would now reconsider |
| Face verification | YuNet + SFace (OpenCV zoo) | DeepFace / dlib | ~10 ms per photo, 39 MB, no extra runtime, 99.1% on LFW |
| Trust score | Fixed deduction table | Learned risk score | Explainable to an educator; every point has evidence |
| Trust store | Redis + memory mirror + Postgres snapshot | Postgres only | A write per frame per candidate does not belong in the system of record; Redis failures must not end exams |
| LLM output | Structured output into Pydantic | Prompted JSON + parsing | No parse errors; schema enforced by the SDK |
| Long LLM work | FastAPI `BackgroundTasks` + job table | Celery/ARQ queue | No extra infrastructure for a course-scale app; the trade-off is in §13 |
| Grading authority | AI suggests, human overrides | AI final | Wrong marks are costly; AI and human marks are both stored |

## 12. Things I only learned by measuring

1. **The head-pose model's outputs are in radians, but the alert thresholds are in degrees.** The training notebook regresses AFLW2000's `Pose_Para`, which is stored in radians, while `alert_classifier.py` compares yaw against 15°/30° and pitch against −20°. On 1,887 faces the raw yaw never exceeded 0.99, so **head-turn and head-down alerts cannot fire in the deployed app.** Converting the outputs to degrees is a one-line fix, but it would not be enough: read as radians, the model puts the median frontal face at 10° yaw and would raise a pose alert on 46% of near-frontal LFW faces. The model needs retraining before the fix ([pose_sanity.py](bench/ml/pose_sanity.py)). The existing tests missed this because they fed random noise and only checked that a number came back.
2. **Haar raises a false "multiple faces" on 4.65% of single-person frames; YuNet on 0.8%.** This was measured on 2,000 single-person frames. Haar's double-detections would cost an honest candidate 10 points each (outside the 3 s cooldown). Moving the frame path to YuNet is cheap (+0.5 ms) and the top fix in §14.
3. **`SELECT … FOR UPDATE` does not stop a double-click on a first attempt.** With zero existing rows there is nothing to lock (the phantom problem), so 5 concurrent "Start" requests opened duplicate papers in **10 out of 10 trials**, bypassing `max_attempts = 1`. The fix is a partial unique index (§13).
4. **The gateway hop is cheap.** Backend → ML adds ~1.5 ms per frame (p50 15.4 ms vs 13.9 ms), which settles the "do we need a separate service?" question for this workload.
5. **One worker hits its knee at ~10 concurrent requests.** Reads peak at **1,188 RPS** at 10 concurrent users (p95 9.7 ms). At 50, p95 grows to 344 ms with 0 errors, so the pool queues rather than fails.
6. **More workers on one box made it slower, not faster.** With 4 workers each, peak reads fell to 986 RPS and frames to 62/s. OpenCV and ONNX Runtime already use every core for a single request, so extra processes oversubscribe the CPU. ML capacity has to scale out as separate containers with pinned intra-op threads ([BENCHMARKS](docs/BENCHMARKS.md#load-test)).
7. **The educator's attempt list is an N+1.** It runs two `COUNT` queries and an expiry check per attempt, so it slows as attempts grow (~7 ms at 10 attempts, ~22 ms at 63). Grouped subqueries would make it a single query.

## 13. Known limitations

| Limitation | Impact | Fix |
|---|---|---|
| **Pose units + model accuracy** (§12.1) | Head-turn/head-down alerts never fire | Retrain on 300W-LP (with a held-out AFLW2000 test set) and output degrees; or replace with solvePnP on YuNet's 5 landmarks; add a labelled pose eval to CI |
| **Double-start race** (§12.3) | A learner can open several papers at once | `CREATE UNIQUE INDEX … ON exam_attempts(exam_id, learner_id) WHERE status = 'in_progress'`, then catch the unique violation and resume the existing attempt |
| Haar false multi-face (§12.2) | Honest candidates can lose points | Use YuNet for frames |
| In-process state | WebSocket fan-out, ML cooldowns and client-event cooldowns live in one process. With N workers a socket only sees alerts from its own worker, and cooldowns can double-count | Redis pub/sub for WebSockets; key cooldowns in Redis (`SET NX EX 3`); or sticky routing by attempt id |
| BackgroundTasks for LLM work | A worker restart loses an in-flight grading/generation job (responses stay `pending`, so nothing is wrong, just late) | ARQ/Celery on the existing Redis with retry and a dead-letter list; a "regrade" endpoint already exists for manual recovery |
| No migrations | Additive schema sync cannot rename or drop | Alembic is already in requirements: baseline the current schema and switch |
| N+1 in `GET /educator/exams/{id}/attempts` (§12.7) | Slows linearly with attempts per exam | Fold the alert and pending counts into one grouped query; move expiry out of the GET path |
| No indexes beyond PKs and uniques | Fine at course scale; `exam_attempts(exam_id, learner_id)` and `proctor_alerts(attempt_id)` will be scanned as data grows | Add composite indexes chosen with `EXPLAIN ANALYZE` |
| Access tokens are stateless | Logout cannot revoke an access token before it expires (30 min) | Short-lived access + rotating refresh with a Redis deny-list |
| Any educator can open any attempt's proctor socket | Read-only exposure of a trust-score stream | Check `exam.educator_id` as the REST review endpoints do |

## 14. Scaling plan

1. **Fix correctness first:** the unique index for double-start, pose units + retrain, YuNet on the frame path.
2. **Scale the frame path horizontally:** ML workers are stateless apart from cooldowns. Move cooldowns to Redis, then add workers. Each pair handles ~174 candidates, so a 1,000-candidate exam needs about 6.
3. **Batch inference:** ONNX batch 8 costs 3.0 ms per image vs 2.6 ms at batch 1 on this CPU (no win on CPU), so batching only pays off with a GPU provider. Keep batch 1 on CPU.
4. **Move WebSockets to Redis pub/sub** so any backend worker can push to any socket.
5. **Move LLM jobs to a real queue** with retries and a DLQ; rate-limit Gemini calls per educator.
6. **Lower per-frame cost when needed:** send frames every 5 s when the last N were clean, 2.5 s otherwise (adaptive sampling); downscale to 320×240 before detection.
