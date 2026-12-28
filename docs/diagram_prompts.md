# Diagram prompts (for Gemini or any image model)

> **Status:** generated. The 8 main diagrams plus `data-model.png` are in `docs/images/` and embedded in README.md and DESIGN.md. Re-use these prompts if a number changes (for example after the pose fix).

**Make the 8 diagrams in "Main set".** Each one shows a different strength of AcademiQ. In order, they follow the story a reviewer reads in the README: the whole product → the proctoring pipeline → who is at the camera → how trust is scored → the exam lifecycle → the GenAI pipeline → what happens when things break → the measured numbers. The 5 "Extras" are optional.

**How to use a prompt**
1. Open <https://gemini.google.com> (the free chat: no API key, nothing to pay).
2. Copy the text inside one grey box, paste it in and send it.
3. **Check every label against the prompt.** If one is misspelled, reply "fix the label X to Y". A wrong threshold or metric in a diagram is worse than no diagram.
4. Download the image and save it with the file name shown in the heading (for example `system-architecture.png`).
5. When they are done, send me the file paths. I'll put them in `docs/images/` and add each one to its README section (listed below).

If the model keeps garbling text, ask it for "the diagram as Mermaid code" (or draw.io XML) instead. Paste that into <https://mermaid.live> or <https://app.diagrams.net> and export a PNG. Every fact in these prompts is exact, so the code version will be accurate too.

| # | File | Goes in | Why it impresses |
|---|---|---|---|
| 1 | `system-architecture.png` | README → **Architecture** | The whole product in one picture: 3 portals, 3 FastAPI services, Postgres, Redis, Gemini, WebSockets |
| 2 | `proctoring-pipeline.png` | README → **How live proctoring works** | One webcam frame end to end, with the measured latency of each stage |
| 3 | `identity-verification.png` | README → **Identity check** | Face-ID enrolment vs verification, the quality gate, the signed identity token, LFW accuracy |
| 4 | `trust-score.png` | README → **Trust score** and DESIGN.md §5 | The scoring model: deductions, cooldowns, the 60-point flag, Redis + memory mirror |
| 5 | `exam-lifecycle.png` | README → **Exam lifecycle** and DESIGN.md §6 | Start → autosave → submit → instant MCQ marks → background LLM grading → human override |
| 6 | `genai-pipeline.png` | README → **AI question generation & grading** | PDF → chunking → structured LLM output with retries → educator approval; rubric grading with citations |
| 7 | `failure-modes.png` | README → **Failure modes** and DESIGN.md §9 | Every dependency failing, and what the user sees: the system degrades and does not crash |
| 8 | `benchmarks.png` | README → **Results** | All the measured numbers on one infographic |

---

# Main set (8 diagrams)

## 1. System architecture → `system-architecture.png`

```
Create a component diagram, 16:9, white background, flat vector style, legible 14pt+ labels, thin dark-grey arrows with short labels.

Title: "AcademiQ: AI-proctored learning & exam platform".

Left column "Browser: Next.js 16 + React 19 + TypeScript (TanStack Query)", three stacked boxes:
 - "Learner portal: courses, lessons, live classes, proctored exams, results";
 - "Educator portal: course builder, question bank, AI question generator, exam builder, proctor review, grading overrides";
 - "Admin console: users, platform stats, audit log".
 A small badge on the column: "Webcam: 640x480 JPEG every 2.5 s during a proctored exam".

Middle column, one large box "backend-main (FastAPI, async SQLAlchemy) : port 8000" containing small boxes:
 "Auth: bcrypt + JWT access/refresh, roles learner/educator/admin",
 "Courses & enrolments", "Question bank", "Exams & attempts (row lock on start)",
 "Proctoring: trust score + alerts", "GenAI jobs (background tasks)",
 "Notifications", "Live classes: WebRTC signalling", "Storage: Cloudinary or local disk".
 Under it: "REST /api/v1 (70 routes, OpenAPI at /api/docs) + 2 WebSockets: /proctor/ws (live trust score), /live/ws (WebRTC signalling)".

Right-top box "ml-service (FastAPI, CPU only) : port 8001" with three rows:
 "Haar cascade face detector (per frame)", "Head-pose CNN, ONNX Runtime (per frame)", "YuNet + SFace face verification (exam check-in)".
Right-middle box "genai-service (FastAPI + LangChain) : port 8002" with rows:
 "PDF text extraction (PyPDF2 -> pdfplumber fallback)", "Question generation", "Rubric grading with citations".
 An arrow from it to a cloud shape at the far right: "Google Gemini 2.5 Flash (structured output)".

Bottom row, two cylinders: "PostgreSQL 16: users, courses, exams, attempts, responses, proctor alerts, generation jobs, notifications, audit log" and "Redis 7: live trust scores (24 h TTL)".

Arrows: browser -> backend "HTTPS + JWT"; backend -> ml-service "frame / photos (httpx, 5 s timeout)"; backend -> genai-service "grade / generate (httpx, 30 s timeout)"; backend -> PostgreSQL; backend -> Redis; backend -> browser dashed "WebSocket: live trust score + alerts (proctor), SDP/ICE (live classes)".
Footer note, small grey: "docker compose up: postgres, redis, backend-main, ml-service, genai-service".
```

## 2. The live proctoring pipeline, one frame → `proctoring-pipeline.png`

```
Create a left-to-right pipeline diagram, 16:9, white background, flat vector style, legible 14pt+ labels. Each stage is a rounded box with a small grey latency tag under it.

Title: "One webcam frame, end to end (measured on CPU)".

Stage 1 "Browser": "640x480 JPEG, quality 0.82, every 2.5 s, ~21 KB base64". Arrow label "POST /proctor/sessions/{id}/frame".
Stage 2 "backend-main": "JWT + attempt ownership check". Arrow label "httpx, 5 s timeout".
Then a dashed rounded container labelled "ml-service" holding four boxes:
  "Decode base64 + JPEG" tag "0.4 ms";
  "Haar cascade face detection: count faces, crop the face with 20% padding" tag "5.4 ms";
  "Head-pose CNN (ONNX Runtime, 224x224, ImageNet normalisation) -> yaw, pitch, roll" tag "3.0 ms";
  "Alert rules: 0 faces >1 s = absent, >3 s = absent_extended; 2+ faces = multiple_face; |yaw|>15 mild, >30 severe; pitch<-20 head_down; 3 s cooldown per type" tag "<0.01 ms".
  Under the container: "whole /analyze-frame request: p50 13.9 ms, p95 15.2 ms".
Stage 4 "backend-main: trust score": "deduct points, store in Redis (memory mirror), save alert + evidence snapshot in PostgreSQL".
Stage 5 "Flag?": a diamond "trust < 60". Yes branch -> "flag attempt + notify educator". 
Stage 6 "Response + WebSocket": "new trust score returned to the exam page; also broadcast on /proctor/ws/{attempt} for live viewers".

Bottom banner, light blue: "Full round trip through the API: p50 15.4 ms | one backend + one ML worker sustain ~70 frames/s = ~174 candidates at one frame per 2.5 s".
```

## 3. Identity verification at exam check-in → `identity-verification.png`

```
Create a flowchart, 16:9, white background, flat vector style, legible 14pt+ labels.

Title: "Who is at the camera? Face-ID check before a proctored exam".

Start: "Candidate takes a live photo" -> "POST /proctor/identity-check".
Decision diamond: "Face-ID photo on file?"
 - "No" branch (left): "POST /check-face" -> "YuNet detector" -> "Quality gate: exactly one face, face >= 12% of the image" -> pass: "Photo saved as Face ID (enrolled)"; fail: red box "422: 'More than one face found' / 'No face found' / 'Face is too small'".
 - "Yes" branch (right): "POST /verify-identity" -> "YuNet detect + align" -> "SFace embedding (128-d)" -> "cosine similarity vs reference" -> diamond "score >= 0.363?" -> yes: green "verified"; no: orange "mismatch".
Both branches end at: "Backend signs a 15-minute identity token (JWT: learner, exam, status, score, photo URL)".
Then: "POST /learner/exams/{id}/attempts with the token" -> "attempt starts; if status = mismatch it starts already flagged for the educator".

Side panel on the right, titled "Measured on LFW (1,000 standard test pairs, CPU)":
 "Accuracy at the deployed threshold: 99.1%";
 "True-accept rate 98.4% at 0.2% false-accept";
 "ROC AUC 0.997, equal error rate 0.9%";
 "YuNet + SFace: ~10 ms per photo".
Small grey note: "If ml-service is down: status 'unavailable', the photo is kept for the educator to review".
```

## 4. Trust-score model → `trust-score.png`

```
Create a two-part diagram, 16:9, white background, flat vector style, legible 14pt+ labels.

Title: "Trust score: start at 100, flag below 60".

Left half: a line chart of one example exam. X axis "time (s)", Y axis "trust score" from 0 to 100. A dashed red horizontal line at 60 labelled "flag threshold". The line steps down: 100 -> 90 "multiple_face (-10)" -> 80 -> 70 -> 60 -> 50 "flagged, educator notified" -> 45 "tab_switch (-5)". Mark the 50 point with a red flag icon. A small label at 0: "floor: never below 0".

Right half: a table titled "Deductions" with two groups:
 "From the camera (ml-service)": absent_extended -15, multiple_face -10, absent -8, head_turn_severe -5, head_turn_mild -2, head_down -2.
 "From the exam page (browser)": tab_switch -5, fullscreen_exit -4, copy_paste -3.
 "At check-in": an identity mismatch flags the attempt immediately.
Under the table, three small rule cards:
 "Cooldown: the same alert counts once per 3 s";
 "Browser can only report its 3 event types; camera alerts come only from the model";
 "Score lives in Redis (24 h TTL), mirrored in memory and saved on every alert; if Redis fails, back off 30 s and keep scoring from memory".
```

## 5. Exam lifecycle → `exam-lifecycle.png`

```
Create a UML sequence diagram, 16:9, white background, flat vector style, legible 14pt+ labels.

Title: "Exam lifecycle: from Start to graded result".
Lifelines: "Learner (browser)", "backend-main", "PostgreSQL", "genai-service", "Educator".

1. Learner -> backend: "POST /learner/exams/{id}/attempts + identity token".
2. backend -> PostgreSQL: "SELECT attempts FOR UPDATE; resume an in-progress paper or insert attempt #n (max_attempts enforced)".
3. backend -> Learner: "question paper (shuffle seeded by attempt id; correct answers never sent)".
4. Loop box "while time remains": Learner -> backend "POST /respond (autosave each answer)"; backend -> PostgreSQL "upsert response".
5. Learner -> backend: "POST /submit" (or timer expiry auto-submits).
6. backend: self-note "MCQ/MSQ marked instantly (negative marks supported)".
7. backend -> Learner: "result (or 'written answers pending')".
8. Async box "background task": backend -> genai-service "POST /grade (question, answer, reference, rubric, max marks)"; genai-service -> backend "marks, feedback, citation highlights"; backend -> PostgreSQL "clamp 0..max, save, recalculate total".
9. alt box: "[GenAI unavailable] responses stay 'pending'; Educator gets 'Written answers need your marking'" / "[graded] Learner gets 'Your answers have been graded'".
10. Educator -> backend: "override marks with a reason (reviewer + time recorded)".
```

## 6. GenAI: question generation and grading → `genai-pipeline.png`

```
Create a two-lane diagram, 16:9, white background, flat vector style, legible 14pt+ labels.

Title: "GenAI service: generate questions, grade written answers".

Top lane "Question generation (async job)":
 "Educator uploads PDF or pastes notes" -> "202 Accepted: generation job (pending)" -> "PDF text: PyPDF2, fall back to pdfplumber if empty or >20% non-ASCII; scanned PDF -> clear 422" -> "Chunk: 80,000 chars, 2,000 overlap; split the MCQ/MSQ/text budget across chunks" -> "Gemini 2.5 Flash, temperature 0.7, structured output into a Pydantic schema" -> "Retry 3x with exponential backoff (tenacity); a failed chunk is skipped and counted" -> "job completed / failed" -> "Educator reviews and approves each question into the question bank".

Bottom lane "Grading a written answer":
 "question + student answer + reference answer + optional rubric" -> "Gemini 2.5 Flash, temperature 0.1, structured output" -> "Rubric: 50% conceptual accuracy, 30% completeness, 20% clarity" -> "Citation highlights: exact phrases that earned or lost marks" -> "Safety clamp: 0 <= marks <= max; percentage recomputed" -> "Educator can override".

Right edge, a small card "Guardrails": "schema-validated output, no free-form JSON parsing", "MCQ exactly 4 options / 1 correct; MSQ 4-5 options / 2-3 correct", "bad API key -> 503 with a clear message", "16 offline tests with the LLM stubbed (89% coverage)".
```

## 7. Failure modes → `failure-modes.png`

```
Create a table-style infographic, 16:9, white background, flat vector style, legible 14pt+ labels. Three columns: "What fails", "What the system does", "Verified by". Use a green check icon for handled rows and an orange warning icon for the known issue.

Rows:
1. "ml-service down or slow" | "Frame request still returns 200 with the current score; no deduction; 5 s timeout" | "unit test + E2E"
2. "Redis down mid-exam" | "Score continues from the in-memory mirror; Redis skipped for 30 s instead of failing every frame" | "unit test"
3. "genai-service / Gemini down" | "Submit still succeeds; written answers stay pending; educator told to mark by hand" | "E2E (live stack)"
4. "Gemini transient error" | "3 attempts with exponential backoff, then a clean 500" | "offline test"
5. "Invalid Gemini API key" | "503 with 'check GEMINI_API_KEY'" | "offline test"
6. "Garbage / non-image frame" | "No 5xx, score unchanged" | "E2E"
7. "Burst of tab switches" | "Counted once per 3 s per event type" | "unit test + E2E"
8. "Learner forges a camera alert" | "Rejected: browser may only send tab_switch, fullscreen_exit, copy_paste" | "unit test"
9. "Impostor at check-in" | "Identity 'mismatch' -> attempt starts flagged" | "E2E"
10. (orange) "Double-click on Start (5 concurrent requests)" | "KNOWN ISSUE: FOR UPDATE locks no rows on a first attempt, so duplicates can be inserted. Fix: partial unique index on (exam_id, learner_id) WHERE status = 'in_progress'" | "E2E race test"
```

## 8. Results infographic → `benchmarks.png`

```
Create a clean metrics infographic, 16:9, white background, flat vector style, large bold numbers with small grey captions, 4 columns x 2 rows of cards.

Title: "AcademiQ: measured, not claimed".
Cards:
1. "99.1%" caption "face-verification accuracy, LFW 1,000 pairs (SFace, threshold 0.363)".
2. "0.997" caption "ROC AUC; 98.4% true accepts at 0.2% false accepts".
3. "3.0 ms" caption "head-pose CNN inference per frame, ONNX Runtime on CPU".
4. "15.2 ms" caption "p95 for the whole /analyze-frame request".
5. "~174" caption "candidates proctored per backend+ML worker pair at one frame per 2.5 s".
6. "1,188 RPS" caption "read API peak on 1 worker, p95 9.7 ms, 0 errors".
7. "29 / 30" caption "live end-to-end scenario checks passing (1 known race documented)".
8. "92 tests" caption "offline tests across 3 services: backend 46, ML 30, GenAI 16".
Footer, small grey: "Apple Silicon laptop, CPU only, 3-run medians. Reproduce: make bench-ml, make bench-api".
```

---

# Extras (optional)

## E1. Data model → `data-model.png`

```
Create an entity-relationship diagram, 16:9, white background, crow's-foot notation, legible labels.
Entities and key columns:
users (id, email, role learner|educator|admin, id_photo_url) ;
courses (id, educator_id -> users, title, slug unique, status) ; course_sections (course_id) ; course_contents (section_id, content_type) ; enrollments (learner_id, course_id) ;
questions (educator_id, question_type mcq|msq|text, marks, negative_marks) ; question_options (question_id, is_correct) ; reference_answers (question_id, grading_rubric) ;
exams (course_id, educator_id, duration_minutes, max_attempts, is_proctored, scheduled_start/end) ; exam_questions (exam_id, question_id, marks_override) ;
exam_attempts (exam_id, learner_id, status, attempt_number, final_trust_score, is_flagged, identity_status, identity_match_score) ;
attempt_responses (attempt_id, question_id, selected_option_ids uuid[], text_response, grade_status, llm_score, llm_citation_highlights jsonb, manual_override_marks) ;
proctor_sessions (attempt_id, final_trust_score, total_alerts_count, is_flagged) ; proctor_alerts (session_id, alert_type, severity, trust_deduction, snapshot_url) ;
generation_jobs (educator_id, status pending|processing|completed|failed) ; generated_questions (job_id) ;
live_sessions (room_id) ; notifications (user_id, type, action_url) ; audit_logs (user_id, action, details jsonb).
```

## E2. Head-pose model selection and export → `model-pipeline.png`

```
Create a left-to-right ML pipeline diagram, 16:9, white background, flat vector style.
Title: "Head-pose model: train three backbones, ship the best as ONNX".
Boxes: "AFLW2000-3D images + Pose_Para labels (yaw, pitch, roll)" -> "Augment: resize 224, colour jitter for webcam lighting" -> three parallel boxes "MobileNetV2", "ResNet-18", "EfficientNet-B0" (ImageNet-pretrained, 3-output regression head, MSE loss, Adam 1e-4) -> "pick lowest validation loss" -> "export ONNX (opset 12, dynamic batch)" -> "ONNX Runtime CPUExecutionProvider in ml-service: 2.6 ms per image".
Small orange note: "Known issue: labels are in radians, alert thresholds in degrees (see DESIGN.md)".
```

## E3. Live class signalling → `webrtc-signalling.png`

```
Create a UML sequence diagram, 16:9, white background.
Lifelines: "Educator browser", "backend-main /live/ws/{room_id}", "Learner browser".
Steps: both connect with "?token=<access JWT>" (closed with 4401 if invalid) -> backend sends "peer_joined" -> educator sends "SDP offer" -> backend forwards to the target peer -> learner replies "SDP answer" -> both exchange "ICE candidates" through the backend -> media flows peer-to-peer (dashed thick arrow, "WebRTC, not through the server") -> on disconnect backend sends "peer_left".
```

## E4. Role and feature map → `feature-map.png`

```
Create a three-column feature map, 16:9, white background, icon + label per feature.
"Learner": browse & enrol, lessons, live classes, Face-ID check-in, proctored exam with live trust score, results with AI feedback and citations.
"Educator": course builder, question bank (MCQ, MSQ, written), AI question generator from PDF, exam builder (schedule, shuffle, attempts, proctoring), live classes, attempt review with alert snapshots, grade overrides, flag review.
"Admin": user management (activate/suspend), platform stats, audit log.
```

## E5. Deployment → `deployment.png`

```
Create a deployment diagram, 16:9, white background.
One host box "docker compose (academiq-network bridge)" containing containers: "academiq-postgres (postgres:16-alpine, healthcheck pg_isready)", "academiq-redis (redis:7-alpine, healthcheck ping)", "academiq-backend :8000 (python:3.11-slim, waits for healthy DB + Redis)", "academiq-ml-service :8001 (OpenCV system libs, ONNX models baked in)", "academiq-genai-service :8002 (GEMINI_API_KEY from env)". Named volumes postgres_data, redis_data. Outside: "Next.js web app :3000" -> backend; genai-service -> "Gemini API".
```
