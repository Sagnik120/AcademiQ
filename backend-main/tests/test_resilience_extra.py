"""
Failure-mode tests for the proctoring trust-score path.

Covers what test_proctoring_deep.py does not: Redis failing in the middle
of an exam, the 30 s Redis back-off window, client-event de-duplication,
unknown events, and the flag notification firing exactly once.
"""
import asyncio
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from app.models.proctor import ProctorSession
from app.services import proctor_service as ps
from tests.test_proctoring_deep import MockAsyncSession, db_session, sample_attempt  # noqa: F401  (fixtures)


class FlakyRedis:
    """Works until `fail` is set, then raises on every call. Counts calls."""
    def __init__(self):
        self.store, self.fail, self.calls = {}, False, 0

    async def set(self, key, value, ex=None):
        self.calls += 1
        if self.fail:
            raise ConnectionError("redis down")
        self.store[key] = value

    async def get(self, key):
        self.calls += 1
        if self.fail:
            raise ConnectionError("redis down")
        return self.store.get(key)


@pytest.fixture(autouse=True)
def reset_module_state():
    ps._redis_retry_at = 0.0
    ps._client_event_last.clear()
    yield
    ps._redis_retry_at = 0.0


def ml_returns(alert_type, severity="high"):
    return patch("httpx.AsyncClient.post", return_value=AsyncMock(
        status_code=200, json=lambda: {"alert_type": alert_type, "severity": severity, "confidence": 0.9}))


def _session(db_session, attempt, **kw):
    s = ProctorSession(attempt_id=attempt.id, initial_trust_score=100.0, **kw)
    db_session.add(s)
    db_session.commit()
    return s


def test_redis_outage_mid_exam_keeps_score_continuous(db_session, sample_attempt):
    async def run():
        aid = str(sample_attempt.id)
        _session(db_session, sample_attempt)
        db, redis = MockAsyncSession(db_session), FlakyRedis()
        await ps._store_trust_score(aid, 100.0, redis)

        with ml_returns("head_turn_severe"):
            r1 = await ps.process_proctor_frame(aid, "f", 1.0, db, redis)
        assert r1["current_trust_score"] == 95.0 and redis.store[f"proctor:trust:{aid}"] == 95.0

        redis.fail = True  # Redis dies mid-exam
        with ml_returns("absent"):
            r2 = await ps.process_proctor_frame(aid, "f", 2.0, db, redis)
        with ml_returns("multiple_face", "critical"):
            r3 = await ps.process_proctor_frame(aid, "f", 3.0, db, redis)
        # The score neither resets to 100 nor loses a deduction
        assert (r2["current_trust_score"], r3["current_trust_score"]) == (87.0, 77.0)
    asyncio.run(run())


def test_failed_redis_is_not_retried_on_every_frame(db_session, sample_attempt):
    async def run():
        aid = str(sample_attempt.id)
        _session(db_session, sample_attempt)
        db, redis = MockAsyncSession(db_session), FlakyRedis()
        redis.fail = True
        await ps.get_trust_score(aid, redis)
        calls_after_first_failure = redis.calls
        for _ in range(20):
            await ps.get_trust_score(aid, redis)
        assert redis.calls == calls_after_first_failure  # back-off window: no further Redis calls
        assert ps._redis_retry_at > 0
    asyncio.run(run())


def test_client_event_burst_is_deduplicated(db_session, sample_attempt):
    async def run():
        aid = str(sample_attempt.id)
        _session(db_session, sample_attempt)
        ps._in_memory_trust[aid] = 100.0
        db = MockAsyncSession(db_session)
        results = [await ps.record_client_event(aid, "tab_switch", db) for _ in range(10)]
        assert results[-1]["current_trust_score"] == 95.0  # 10 events in < 3 s -> one deduction
        other = await ps.record_client_event(aid, "copy_paste", db)
        assert other["current_trust_score"] == 92.0  # cooldown is per event type
    asyncio.run(run())


def test_unknown_client_event_is_rejected(db_session, sample_attempt):
    async def run():
        with pytest.raises(HTTPException) as e:
            await ps.record_client_event(str(sample_attempt.id), "head_turn_severe", MockAsyncSession(db_session))
        assert e.value.status_code == 400  # the browser cannot forge model-only alerts
    asyncio.run(run())


def test_flag_notification_fires_exactly_once(db_session, sample_attempt):
    async def run():
        aid = str(sample_attempt.id)
        sess = _session(db_session, sample_attempt)
        ps._in_memory_trust[aid] = 70.0
        db = MockAsyncSession(db_session)
        with patch.object(ps, "_notify_flagged", new=AsyncMock()) as notify:
            for t in range(4):  # 70 -> 60 -> 50 -> 40 -> 30
                with ml_returns("multiple_face", "critical"):
                    await ps.process_proctor_frame(aid, "f", float(t), db)
        assert sess.is_flagged is True
        assert notify.await_count == 1
        assert sess.total_alerts_count == 4
    asyncio.run(run())
