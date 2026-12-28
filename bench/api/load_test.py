"""
Closed-loop load test against a RUNNING stack (asyncio + httpx; no LLM calls).

Each virtual user sends its next request as soon as the previous one returns,
so the numbers show the saturation throughput and latency of one backend
worker (and one ML worker), not a browser's 2.5 s pacing.

Scenarios
  reads   GET /learner/exams + GET /courses/ (auth, DB joins, JSON)
  frames  POST /proctor/sessions/{id}/frame with a real 640x480 JPEG:
          backend -> ML service (decode, face detect, ONNX head pose,
          alert rules) -> trust score in Redis -> response

For each concurrency level: RUNS runs of DURATION seconds; reported values
are the median across runs.

    API_URL=http://localhost:8000 python bench/api/load_test.py
    LEVELS=10,50 RUNS=3 DURATION=15 python bench/api/load_test.py
    OUT=load_test_4workers WORKERS_NOTE="4 workers each" python bench/api/load_test.py
"""
import asyncio
import os
import statistics
import sys
import time
import uuid
from pathlib import Path

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ml"))
from _common import FRAME_INTERVAL_S, load_lfw_pairs, to_b64_jpeg, webcam_frame, write_result  # noqa: E402

API = os.getenv("API_URL", "http://localhost:8000").rstrip("/") + "/api/v1"
LEVELS = [int(x) for x in os.getenv("LEVELS", "1,10,25,50").split(",")]
RUNS = int(os.getenv("RUNS", 3))
DURATION = float(os.getenv("DURATION", 15))
PASSWORD = "Bench@12345"
SCENARIOS = os.getenv("SCENARIOS", "reads,frames").split(",")
OUT = os.getenv("OUT", "load_test")          # result file name, e.g. load_test_4workers
WORKERS_NOTE = os.getenv("WORKERS_NOTE", "1 uvicorn worker each for backend and ML service")


async def make_candidate(c, photo_b64):
    email = f"load_{uuid.uuid4().hex[:10]}@academiq.dev"
    await c.post(f"{API}/auth/register", json={"email": email, "password": PASSWORD,
                                                "first_name": "Load", "last_name": "User", "role": "learner"})
    tok = (await c.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})).json()["tokens"]["access_token"]
    h = {"Authorization": f"Bearer {tok}"}
    courses = (await c.get(f"{API}/courses/", headers=h)).json()
    course = next(x for x in courses if x["title"] == "Data Structures Essentials")
    await c.post(f"{API}/courses/{course['id']}/enroll", headers=h)
    exam = next(e for e in (await c.get(f"{API}/learner/exams", headers=h)).json() if e["is_proctored"])
    idt = (await c.post(f"{API}/proctor/identity-check", headers=h,
                        json={"exam_id": exam["id"], "image_base64": photo_b64})).json()["identity_token"]
    att = (await c.post(f"{API}/learner/exams/{exam['id']}/attempts", headers=h, json={"identity_token": idt})).json()
    await c.post(f"{API}/proctor/sessions/{att['attempt_id']}/start", headers=h)
    return h, att["attempt_id"]


async def run_level(c, scenario, users, frames):
    lat, errors, stop = [], 0, time.perf_counter() + DURATION

    async def vu(i):
        nonlocal errors
        h, aid = users[i]
        n = 0
        while time.perf_counter() < stop:
            t0 = time.perf_counter()
            try:
                if scenario == "reads":
                    r = await c.get(f"{API}/learner/exams" if n % 2 == 0 else f"{API}/courses/", headers=h)
                else:
                    r = await c.post(f"{API}/proctor/sessions/{aid}/frame", headers=h,
                                     json={"frame_base64": frames[(i + n) % len(frames)], "timestamp": time.time()})
                ok = r.status_code == 200
            except Exception:
                ok = False
            lat.append(time.perf_counter() - t0)
            errors += 0 if ok else 1
            n += 1

    t0 = time.perf_counter()
    await asyncio.gather(*(vu(i) for i in range(len(users))))
    elapsed = time.perf_counter() - t0
    ms = np.array(lat) * 1000
    return {"requests": len(lat), "rps": len(lat) / elapsed, "error_pct": 100 * errors / max(1, len(lat)),
            "p50_ms": float(np.percentile(ms, 50)), "p95_ms": float(np.percentile(ms, 95)),
            "p99_ms": float(np.percentile(ms, 99))}


async def main():
    pairs, _ = load_lfw_pairs()
    rng = np.random.default_rng(5)
    faces = [np.ascontiguousarray(p[0][40:210, 40:210]) for p in pairs[:200]]
    frames = [to_b64_jpeg(webcam_frame(f, rng)) for f in faces]

    limits = httpx.Limits(max_connections=max(LEVELS) + 10, max_keepalive_connections=max(LEVELS) + 10)
    async with httpx.AsyncClient(timeout=60, limits=limits) as c:
        print(f"creating {max(LEVELS)} candidates with live proctored attempts ...")
        users = []
        for i in range(max(LEVELS)):
            users.append(await make_candidate(c, frames[i]))

        out = {}
        for scenario in SCENARIOS:
            out[scenario] = {}
            for level in LEVELS:
                runs = [await run_level(c, scenario, users[:level], frames) for _ in range(RUNS)]
                med = {k: round(statistics.median(r[k] for r in runs), 2) for k in runs[0]}
                out[scenario][str(level)] = med
                print(f"{scenario:6s} c={level:3d}  rps={med['rps']:7.1f}  p50={med['p50_ms']:7.1f}  "
                      f"p95={med['p95_ms']:7.1f}  p99={med['p99_ms']:7.1f}  err={med['error_pct']:.2f}%")

    capacity = {}
    if "frames" in out:
        best_frames = max(v["rps"] for v in out["frames"].values())
        capacity = {"peak_frames_per_second": round(best_frames, 1),
                    "candidates_supported_at_2_5s_cadence": int(best_frames * FRAME_INTERVAL_S)}
        print("capacity:", capacity)
    write_result(OUT, {
        "setup": {"api": API, "levels": LEVELS, "runs": RUNS, "duration_s": DURATION,
                  "model": "closed loop, each virtual user sends back-to-back",
                  "workers": WORKERS_NOTE + "; Postgres 18 + Redis 7 local"},
        "results": out, "capacity_estimate": capacity,
    })


if __name__ == "__main__":
    asyncio.run(main())
