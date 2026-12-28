"""
End-to-end scenarios against a RUNNING stack (backend + ML service + Postgres
+ Redis), through the public REST API only, exactly as the web app calls it.

It needs the demo data from backend-main/scripts/seed_demo.py. The GenAI
service is NOT needed (and no LLM is ever called): written answers are
expected to stay "pending" and the educator gets a "mark by hand" notice,
which is itself one of the checks (graceful degradation).

Scenarios
  S1 honest candidate:  register -> enrol -> identity check (enrol Face ID) ->
                        start -> proctor session -> frames -> answer -> submit -> result
  S2 cheating candidate: two people in frame + tab switches -> trust score
                        falls below 60 -> attempt flagged -> educator notified
  S3 impostor:          Face ID enrolled with person A, check-in photo of person B
                        -> identity "mismatch" -> attempt starts already flagged
  S4 returning user:    second photo of the same person -> identity "verified"
  S5 double click:      two concurrent "start attempt" calls -> one attempt (row lock)
  S6 access control:    no token -> 401, learner on educator route -> 403,
                        learner on someone else's attempt -> 403/404
  S7 bad input:         a garbage frame does not 500 and does not move the score
  S8 educator view:     educator sees the attempts with trust scores and flags

    API_URL=http://localhost:8000 python bench/api/e2e_flow.py
"""
import concurrent.futures as cf
import os
import sys
import time
import uuid
from pathlib import Path

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ml"))
from _common import load_lfw_pairs, to_b64_jpeg, webcam_frame, write_result  # noqa: E402

API = os.getenv("API_URL", "http://localhost:8000").rstrip("/") + "/api/v1"
EDUCATOR = ("educator@academiq.dev", "Demo@1234")
PASSWORD = "Bench@12345"

timings: dict[str, list[float]] = {}
checks: list[tuple[str, bool, str]] = []


def call(client, method, path, step=None, **kw):
    t0 = time.perf_counter()
    r = client.request(method, API + path, **kw)
    if step:
        timings.setdefault(step, []).append(time.perf_counter() - t0)
    return r


known_issues: set[str] = set()


def check(name, ok, detail="", known_issue=False):
    checks.append((name, bool(ok), detail))
    if known_issue and not ok:
        known_issues.add(name)
    tag = "PASS" if ok else ("KNOWN-ISSUE" if known_issue else "FAIL")
    print(f"  [{tag}] {name}" + (f"  ({detail})" if detail else ""))


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def register_learner(c):
    email = f"bench_{uuid.uuid4().hex[:10]}@academiq.dev"
    r = call(c, "POST", "/auth/register", "register", json={
        "email": email, "password": PASSWORD, "first_name": "Bench", "last_name": "Learner", "role": "learner"})
    assert r.status_code == 201, r.text
    r = call(c, "POST", "/auth/login", "login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["tokens"]["access_token"]


def enrol_and_find_exam(c, tok):
    courses = call(c, "GET", "/courses/", "list_courses", headers=auth(tok)).json()
    course = next(x for x in courses if x["title"] == "Data Structures Essentials")
    r = call(c, "POST", f"/courses/{course['id']}/enroll", "enrol", headers=auth(tok))
    assert r.status_code in (200, 201), r.text
    exams = call(c, "GET", "/learner/exams", "list_exams", headers=auth(tok)).json()
    return next(e for e in exams if e["is_proctored"])


def identity(c, tok, exam_id, photo_b64):
    r = call(c, "POST", "/proctor/identity-check", "identity_check", headers=auth(tok),
             json={"exam_id": exam_id, "image_base64": photo_b64})
    return r


def start(c, tok, exam_id, identity_token):
    return call(c, "POST", f"/learner/exams/{exam_id}/attempts", "start_attempt", headers=auth(tok),
                json={"identity_token": identity_token})


def answer_all(c, tok, attempt):
    for q in attempt["questions"]:
        body = {"question_id": q["id"], "time_spent_seconds": 5}
        if q["options"]:
            body["selected_option_ids"] = [q["options"][0]["id"]]
        else:
            body["text_response"] = "Collisions happen because many keys map to few buckets; chaining fixes it."
        r = call(c, "POST", f"/learner/attempts/{attempt['attempt_id']}/respond", "save_answer",
                 headers=auth(tok), json=body)
        assert r.status_code == 200, r.text


def main():
    pairs, same = load_lfw_pairs()
    crop = lambda im: np.ascontiguousarray(im[40:210, 40:210])
    same_idx = [i for i, s in enumerate(same) if s]
    diff_idx = [i for i, s in enumerate(same) if not s]
    rng = np.random.default_rng(11)
    photo = lambda im: to_b64_jpeg(webcam_frame(crop(im), rng))

    def two_people_frame(a, b):
        import cv2
        canvas = np.full((480, 640, 3), 90, np.uint8)
        canvas[90:390, 10:310] = cv2.resize(crop(a), (300, 300))
        canvas[90:390, 330:630] = cv2.resize(crop(b), (300, 300))
        return to_b64_jpeg(canvas)

    results = {}
    with httpx.Client(timeout=30) as c:
        r = call(c, "POST", "/auth/login", json={"email": EDUCATOR[0], "password": EDUCATOR[1]})
        assert r.status_code == 200, "seed the demo data first: backend-main/scripts/seed_demo.py"
        edu = r.json()["tokens"]["access_token"]

        # ---------- S1 honest candidate ----------
        print("\nS1 honest candidate")
        honest_scores = []
        for k in range(int(os.getenv("HONEST_RUNS", 5))):
            tok = register_learner(c)
            exam = enrol_and_find_exam(c, tok)
            face = pairs[same_idx[k]][0]
            idr = identity(c, tok, exam["id"], photo(face))
            check(f"S1.{k} identity check enrols Face ID", idr.status_code == 200 and idr.json()["status"] == "enrolled",
                  idr.json().get("status") if idr.status_code == 200 else idr.text)
            r = start(c, tok, exam["id"], idr.json()["identity_token"])
            attempt = r.json()
            aid = attempt["attempt_id"]
            call(c, "POST", f"/proctor/sessions/{aid}/start", "proctor_start", headers=auth(tok))
            last = None
            for f in range(int(os.getenv("FRAMES", 12))):
                fr = call(c, "POST", f"/proctor/sessions/{aid}/frame", "proctor_frame", headers=auth(tok),
                          json={"frame_base64": photo(face), "timestamp": time.time() + f * 2.5})
                last = fr.json()
            honest_scores.append(last["current_trust_score"])
            answer_all(c, tok, attempt)
            sub = call(c, "POST", f"/learner/attempts/{aid}/submit", "submit", headers=auth(tok))
            check(f"S1.{k} submit succeeds with GenAI offline", sub.status_code == 200, f"status={sub.json().get('status')}")
            call(c, "POST", f"/proctor/sessions/{aid}/end", "proctor_end", headers=auth(tok))
            res = call(c, "GET", f"/learner/attempts/{aid}/result", "get_result", headers=auth(tok))
            check(f"S1.{k} result readable", res.status_code == 200)
        notes = call(c, "GET", "/notifications", headers=auth(edu)).json()
        items = notes.get("notifications", notes.get("items", [])) if isinstance(notes, dict) else notes
        check("S1 GenAI offline -> written answers left for hand-marking, educator told",
              any("need your marking" in (n.get("title") or "") for n in items))
        check("S1 honest candidates stay above flag threshold (60)", min(honest_scores) >= 60, f"trust={honest_scores}")
        results["honest_final_trust_scores"] = honest_scores

        # ---------- S2 cheating candidate ----------
        print("\nS2 cheating candidate")
        tok = register_learner(c)
        exam = enrol_and_find_exam(c, tok)
        a, b = pairs[diff_idx[0]]
        idr = identity(c, tok, exam["id"], photo(a))
        attempt = start(c, tok, exam["id"], idr.json()["identity_token"]).json()
        aid = attempt["attempt_id"]
        call(c, "POST", f"/proctor/sessions/{aid}/start", headers=auth(tok))
        t0 = time.time()
        trail = []
        for f in range(5):  # ML cooldown is 3 s per alert type, keyed on the frame timestamp
            fr = call(c, "POST", f"/proctor/sessions/{aid}/frame", "proctor_frame", headers=auth(tok),
                      json={"frame_base64": two_people_frame(a, b), "timestamp": t0 + f * 3.1}).json()
            trail.append((fr["alert_type"], fr["current_trust_score"]))
        ev = call(c, "POST", f"/proctor/sessions/{aid}/event", "proctor_event", headers=auth(tok),
                  json={"event_type": "tab_switch"}).json()
        dup = call(c, "POST", f"/proctor/sessions/{aid}/event", "proctor_event", headers=auth(tok),
                   json={"event_type": "tab_switch"}).json()
        check("S2 two faces raise multiple_face alerts", sum(t[0] == "multiple_face" for t in trail) >= 4, str(trail))
        check("S2 repeated tab_switch within 3 s is deduplicated", dup["current_trust_score"] == ev["current_trust_score"],
              f"{ev['current_trust_score']} -> {dup['current_trust_score']}")
        check("S2 attempt flagged once trust < 60", ev["is_flagged"] is True, f"trust={ev['current_trust_score']}")
        call(c, "POST", f"/proctor/sessions/{aid}/end", headers=auth(tok))
        notes = call(c, "GET", "/notifications", headers=auth(edu)).json()
        items = notes.get("notifications", notes.get("items", [])) if isinstance(notes, dict) else notes
        check("S2 educator notified of flagged attempt",
              any(n.get("notification_type") == "attempt_flagged" and aid in (n.get("action_url") or "") for n in items))
        results["cheating_trust_trail"] = trail + [("tab_switch", ev["current_trust_score"])]

        # ---------- S3 impostor / S4 returning user ----------
        print("\nS3 impostor, S4 returning user")
        tok = register_learner(c)
        exam = enrol_and_find_exam(c, tok)
        p_same = pairs[same_idx[20]]
        enrol = identity(c, tok, exam["id"], photo(p_same[0])).json()
        again = identity(c, tok, exam["id"], photo(p_same[1])).json()
        check("S4 same person, different photo -> verified", again["status"] == "verified", f"score={again.get('score')}")
        other = pairs[diff_idx[5]][1]
        imp = identity(c, tok, exam["id"], photo(other)).json()
        check("S3 different person -> mismatch", imp["status"] == "mismatch", f"score={imp.get('score')}")
        st = start(c, tok, exam["id"], imp["identity_token"]).json()
        att = call(c, "GET", f"/educator/attempts/{st['attempt_id']}", headers=auth(edu)).json()
        check("S3 impostor attempt starts flagged", st.get("identity_status") == "mismatch" and att.get("is_flagged") is True,
              f"identity_status={st.get('identity_status')}")
        results["identity_scores"] = {"enrol": enrol["status"], "same_person": again.get("score"), "impostor": imp.get("score")}

        # ---------- S5 double click ----------
        # Known issue: start_attempt() locks existing rows with SELECT ... FOR UPDATE, but on a
        # first attempt there are no rows to lock (phantom), so concurrent starts each insert.
        # Fix: a partial unique index on exam_attempts(exam_id, learner_id) WHERE status='in_progress'.
        print("\nS5 double click on Start (5 concurrent requests per trial)")
        trials, dup_trials, extra_rows = int(os.getenv("RACE_TRIALS", 10)), 0, 0
        for t in range(trials):
            tok = register_learner(c)
            exam = enrol_and_find_exam(c, tok)
            idt = identity(c, tok, exam["id"], photo(pairs[same_idx[30 + t]][0])).json()["identity_token"]
            barrier = __import__("threading").Barrier(5)

            def fire(_):
                barrier.wait()
                return httpx.post(f"{API}/learner/exams/{exam['id']}/attempts", headers=auth(tok),
                                  json={"identity_token": idt}, timeout=30)
            with cf.ThreadPoolExecutor(5) as pool:
                starts = list(pool.map(fire, range(5)))
            ids = {s.json().get("attempt_id") for s in starts if s.status_code == 201}
            if len(ids) > 1:
                dup_trials += 1
                extra_rows += len(ids) - 1
        check("S5 concurrent starts never open two papers", dup_trials == 0,
              f"{dup_trials}/{trials} trials opened duplicates, {extra_rows} extra attempts", known_issue=True)
        results["double_start_race"] = {"trials": trials, "concurrency": 5,
                                        "trials_with_duplicates": dup_trials, "extra_attempts": extra_rows}

        # ---------- S6 access control ----------
        print("\nS6 access control")
        check("S6 no token -> 401", call(c, "GET", "/learner/exams").status_code == 401)
        check("S6 learner on educator route -> 403", call(c, "GET", "/educator/exams", headers=auth(tok)).status_code == 403)
        stranger = register_learner(c)
        code = call(c, "POST", f"/proctor/sessions/{aid}/frame", headers=auth(stranger),
                    json={"frame_base64": "x"}).status_code
        check("S6 learner on another learner's attempt -> 403/404", code in (403, 404), str(code))

        # ---------- S7 bad input ----------
        print("\nS7 bad input")
        sid = next(iter(ids))  # an attempt of the last S5 learner
        call(c, "POST", f"/proctor/sessions/{sid}/start", headers=auth(tok))
        before = call(c, "GET", f"/proctor/sessions/{sid}/trust-score", headers=auth(tok)).json()
        g = call(c, "POST", f"/proctor/sessions/{sid}/frame", headers=auth(tok), json={"frame_base64": "bm90IGFuIGltYWdl"})
        after = call(c, "GET", f"/proctor/sessions/{sid}/trust-score", headers=auth(tok)).json()
        score_key = next(k for k in after if "score" in k)
        check("S7 garbage frame -> no 5xx, score unchanged", g.status_code < 500 and before[score_key] == after[score_key],
              f"status={g.status_code}")

        # ---------- S8 educator view ----------
        print("\nS8 educator review")
        rows = call(c, "GET", f"/educator/exams/{exam['id']}/attempts", "educator_attempts", headers=auth(edu)).json()
        rows = rows.get("attempts", rows) if isinstance(rows, dict) else rows
        check("S8 educator sees attempts with trust scores", len(rows) > 0 and any(
            r.get("final_trust_score") is not None for r in rows), f"{len(rows)} attempts")

    passed = sum(ok for _, ok, _ in checks)
    unexpected = [n for n, ok, _ in checks if not ok and n not in known_issues]
    print(f"\n{passed}/{len(checks)} checks passed; known issues: {len(known_issues)}; unexpected failures: {len(unexpected)}")
    step_ms = {k: {"n": len(v), "p50_ms": round(float(np.percentile(v, 50)) * 1000, 1),
                   "p95_ms": round(float(np.percentile(v, 95)) * 1000, 1)} for k, v in timings.items()}
    print(f"{'step':18s} {'n':>4s} {'p50 ms':>8s} {'p95 ms':>8s}")
    for k, v in step_ms.items():
        print(f"{k:18s} {v['n']:4d} {v['p50_ms']:8.1f} {v['p95_ms']:8.1f}")
    write_result("e2e_flow", {
        "api": API, "checks_passed": passed, "checks_total": len(checks),
        "unexpected_failures": len(unexpected),
        "checks": [{"name": n, "passed": ok, "known_issue": n in known_issues, "detail": d} for n, ok, d in checks],
        "step_latency_ms": step_ms, "scenario_data": results,
    })
    return 0 if not unexpected else 1


if __name__ == "__main__":
    sys.exit(main())
