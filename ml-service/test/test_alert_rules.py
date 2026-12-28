"""
Decision-table tests for the per-frame alert rules (app/services/alert_classifier.py):
threshold boundaries, absence escalation over time, the 3 s cooldown, and
isolation between candidates. Pure logic, no models.
"""
import os
import sys
import uuid

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.services.alert_classifier import COOLDOWN_SECONDS, get_alert_for_frame  # noqa: E402


def fresh():
    return f"rules-{uuid.uuid4()}"


@pytest.mark.parametrize("yaw, pitch, expected", [
    (0, 0, None),
    (15, 0, None),               # boundary: strictly greater than 15 is needed
    (15.1, 0, "head_turn_mild"),
    (-15.1, 0, "head_turn_mild"),
    (30, 0, "head_turn_mild"),   # boundary: strictly greater than 30 for severe
    (30.1, 0, "head_turn_severe"),
    (-45, 0, "head_turn_severe"),
    (0, -20, None),
    (0, -20.1, "head_down"),
    (0, 25, None),               # looking up is not flagged
    (20, -40, "head_turn_mild"), # yaw rules take precedence over pitch
])
def test_pose_thresholds(yaw, pitch, expected):
    assert get_alert_for_frame(fresh(), 1, yaw, pitch, 1000.0)[0] == expected


def test_two_or_more_faces_is_critical():
    assert get_alert_for_frame(fresh(), 2, None, None, 1000.0) == ("multiple_face", "critical")
    assert get_alert_for_frame(fresh(), 5, 0, 0, 1000.0) == ("multiple_face", "critical")


def test_absence_escalates_with_time():
    a = fresh()
    assert get_alert_for_frame(a, 0, None, None, 100.0) == (None, None)        # just left
    assert get_alert_for_frame(a, 0, None, None, 101.5) == ("absent", "high")  # > 1 s
    assert get_alert_for_frame(a, 0, None, None, 103.5) == ("absent_extended", "critical")  # > 3 s


def test_returning_face_resets_the_absence_clock():
    a = fresh()
    get_alert_for_frame(a, 0, None, None, 100.0)
    get_alert_for_frame(a, 1, 0, 0, 102.0)                                    # back in frame
    assert get_alert_for_frame(a, 0, None, None, 102.5) == (None, None)       # clock restarted


def test_cooldown_suppresses_repeats_per_type():
    a = fresh()
    assert get_alert_for_frame(a, 2, None, None, 10.0)[0] == "multiple_face"
    assert get_alert_for_frame(a, 2, None, None, 10.0 + COOLDOWN_SECONDS - 0.01)[0] is None
    assert get_alert_for_frame(a, 1, 40, 0, 11.0)[0] == "head_turn_severe"    # other type not blocked
    assert get_alert_for_frame(a, 2, None, None, 10.0 + COOLDOWN_SECONDS)[0] == "multiple_face"


def test_candidates_do_not_share_cooldowns():
    a, b = fresh(), fresh()
    assert get_alert_for_frame(a, 2, None, None, 5.0)[0] == "multiple_face"
    assert get_alert_for_frame(b, 2, None, None, 5.0)[0] == "multiple_face"


def test_alert_storm_is_bounded():
    """Two people in frame for 60 s at 10 fps: 600 frames, at most 60 / 3 = 20 alerts."""
    a = fresh()
    fired = sum(get_alert_for_frame(a, 2, None, None, 1000 + i * 0.1)[0] is not None for i in range(600))
    assert fired <= 60 / COOLDOWN_SECONDS
