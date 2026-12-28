"""
Offline contract tests for the GenAI service. The LLM is replaced by a stub,
so these run with no API key, no network and no cost.

The sibling tests in tests/ call a running service and the real Gemini API;
run only this folder for a free check:

    cd genai-service && PYTHONPATH=. pytest tests/offline -q
"""
import base64
import os

import pytest
from fastapi.testclient import TestClient

os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

from app.main import app  # noqa: E402
from app.schemas import (CitationHighlights, GenerateRequest, GeneratedQuestion, GradeRequest,  # noqa: E402
                         GradeResponse, QuestionOption, RubricBreakdown, RubricScore)
from app.services import generator, grader, pdf_parser  # noqa: E402
from tenacity import wait_none  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def no_backoff():
    """Keep tenacity's retry count but skip the 2-30 s exponential sleeps."""
    for fn in (grader._call_chain, generator._call_chain):
        fn.retry.wait = wait_none()
    yield


class StubChain:
    """Stands in for `prompt | llm.with_structured_output(...)`."""
    def __init__(self, outputs):
        self.outputs = list(outputs)
        self.calls = []

    async def ainvoke(self, payload):
        self.calls.append(payload)
        out = self.outputs.pop(0) if len(self.outputs) > 1 else self.outputs[0]
        if isinstance(out, Exception):
            raise out
        return out


def grade_response(marks):
    rs = RubricScore(score=1, comment="ok")
    return GradeResponse(marks_awarded=marks, percentage=0, overall_feedback="fine",
                         citation_highlights=CitationHighlights(),
                         rubric_breakdown=RubricBreakdown(conceptual_accuracy=rs, completeness=rs, clarity=rs))


def mcq(i):
    return GeneratedQuestion(type="mcq", question_text=f"Q{i}", marks=1, difficulty_level=2,
                             options=[QuestionOption(option_text=str(k), is_correct=k == 0) for k in range(4)])


# ── Grading ──────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("llm_marks, expected", [(15.0, 10.0), (-3.0, 0.0), (7.5, 7.5)])
def test_grader_clamps_marks_and_recomputes_percentage(monkeypatch, llm_marks, expected):
    stub = StubChain([grade_response(llm_marks)])
    monkeypatch.setattr(grader, "_get_chain", lambda: stub)
    r = client.post("/grade", json={"question": "q", "student_answer": "a", "reference_answer": "r", "max_marks": 10})
    assert r.status_code == 200
    assert r.json()["marks_awarded"] == expected
    assert r.json()["percentage"] == expected * 10


def test_grader_retries_transient_errors_then_succeeds(monkeypatch):
    stub = StubChain([RuntimeError("503 overloaded"), RuntimeError("timeout"), grade_response(4)])
    monkeypatch.setattr(grader, "_get_chain", lambda: stub)
    r = client.post("/grade", json={"question": "q", "student_answer": "a", "reference_answer": "r", "max_marks": 5})
    assert r.status_code == 200 and r.json()["marks_awarded"] == 4
    assert len(stub.calls) == 3


def test_grader_gives_up_after_3_attempts_with_clean_500(monkeypatch):
    stub = StubChain([RuntimeError("still down")])
    monkeypatch.setattr(grader, "_get_chain", lambda: stub)
    r = client.post("/grade", json={"question": "q", "student_answer": "a", "reference_answer": "r", "max_marks": 5})
    assert r.status_code == 500 and "after retries" in r.json()["detail"]
    assert len(stub.calls) == 3


def test_missing_api_key_is_a_clear_error_not_a_crash():
    r = client.post("/grade", json={"question": "q", "student_answer": "a", "reference_answer": "r", "max_marks": 5})
    assert r.status_code in (422, 503)
    assert "API key" in r.json()["detail"] or "GEMINI_API_KEY" in r.json()["detail"]


def test_rubric_is_forwarded_to_the_model(monkeypatch):
    stub = StubChain([grade_response(1)])
    monkeypatch.setattr(grader, "_get_chain", lambda: stub)
    client.post("/grade", json={"question": "q", "student_answer": "a", "reference_answer": "r",
                                "max_marks": 5, "grading_rubric": "must mention chaining"})
    assert "must mention chaining" in stub.calls[0]["rubric_section"]


# ── Generation ───────────────────────────────────────────────────────────────

def test_chunking_covers_text_with_overlap():
    text = "x" * (generator.CHUNK_SIZE * 2 + 10)
    chunks = generator._chunk_content(text)
    assert len(chunks) == 3
    assert all(len(c) <= generator.CHUNK_SIZE for c in chunks)
    assert sum(len(c) for c in chunks) - generator.CHUNK_OVERLAP * (len(chunks) - 1) >= len(text)


@pytest.mark.asyncio
async def test_question_budget_is_split_across_chunks_without_loss(monkeypatch):
    stub = StubChain([generator.QuestionsOutput(questions=[mcq(0)])])
    monkeypatch.setattr(generator, "_get_chain", lambda: stub)
    req = GenerateRequest(content="y" * (generator.CHUNK_SIZE * 2 + 10), mcq_count=7, msq_count=2, text_count=1)
    await generator.generate_questions(req)
    import re
    asked = [tuple(int(n) for n in re.search(r"EXACTLY (\d+) MCQ, (\d+) MSQ, and (\d+) text", c["prompt_body"]).groups())
             for c in stub.calls]
    assert tuple(map(sum, zip(*asked))) == (7, 2, 1)


@pytest.mark.asyncio
async def test_one_failed_chunk_is_skipped_not_fatal(monkeypatch):
    ok = generator.QuestionsOutput(questions=[mcq(1), mcq(2)])
    stub = StubChain([ok, RuntimeError("x"), RuntimeError("x"), RuntimeError("x"), ok])
    monkeypatch.setattr(generator, "_get_chain", lambda: stub)
    req = GenerateRequest(content="z" * (generator.CHUNK_SIZE * 2 + 10), mcq_count=6, msq_count=0, text_count=0)
    res = await generator.generate_questions(req)
    assert res.skipped_count == 1 and res.generated_count == 4


def test_all_chunks_failing_is_reported_as_an_error(monkeypatch):
    monkeypatch.setattr(generator, "_get_chain", lambda: StubChain([RuntimeError("down")]))
    r = client.post("/generate-questions", json={"content": "some notes", "mcq_count": 2, "msq_count": 0, "text_count": 0})
    assert r.status_code == 500


def test_empty_content_rejected_before_any_llm_call(monkeypatch):
    called = []
    monkeypatch.setattr(generator, "_get_chain", lambda: called.append(1))
    r = client.post("/generate-questions", json={"content": "   "})
    assert r.status_code == 422 and not called


def test_counts_are_bounded_by_schema():
    r = client.post("/generate-questions", json={"content": "notes", "mcq_count": 500})
    assert r.status_code == 422


# ── PDF extraction ───────────────────────────────────────────────────────────

def _tiny_pdf(text: str) -> bytes:
    """A valid one-page PDF with one line of text, built by hand (no extra dependency)."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
            b"/Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    out += b"".join(b"%010d 00000 n \n" % off for off in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, xref)
    return bytes(out)


def test_pdf_text_is_extracted():
    b64 = base64.b64encode(_tiny_pdf("Hash tables resolve collisions by chaining")).decode()
    r = client.post("/extract-pdf", json={"file_bytes": b64})
    assert r.status_code == 200
    body = r.json()
    assert "chaining" in body["text"] and body["page_count"] == 1


def test_image_only_pdf_gets_a_helpful_422():
    b64 = base64.b64encode(_tiny_pdf("")).decode()
    r = client.post("/extract-pdf", json={"file_bytes": b64})
    assert r.status_code == 422 and "scanned" in r.json()["detail"]


def test_garbled_text_heuristic_and_cleanup():
    assert pdf_parser._is_garbled("\u00e9\u00e8\u00ea" * 10 + "ab")
    assert not pdf_parser._is_garbled("plain english text")
    assert pdf_parser._clean_text("a\n\n\n\n12\nb   c") == "a\n\nb c"  # lone page number dropped
