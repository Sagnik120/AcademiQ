from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func
from fastapi import HTTPException
from app.models.exam import Exam, ExamQuestion, ExamAttempt, AttemptResponse, ExamType, ExamStatus, AttemptStatus, GradeStatus
from app.models.question import Question, QuestionOption, ReferenceAnswer
from app.models.course import Course, Enrollment
from app.models.proctor import ProctorSession, ProctorAlert
from app.models.user import User
from app.schemas.exam import ExamCreateRequest, ExamUpdateRequest, AddQuestionRequest, SubmitResponseRequest
from app.utils.common import to_uuid, enum_value, num
from app.utils.jwt import decode_token
import asyncio
import logging
import uuid
import random
from datetime import datetime, timezone, timedelta

logger = logging.getLogger(__name__)

# Late answers within this window are still accepted, to absorb network latency at the deadline
GRACE_SECONDS = 20
FINISHED = (AttemptStatus.submitted, AttemptStatus.timed_out)


def _now() -> datetime:
    return datetime.now(timezone.utc)

def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

def _deadline(attempt: ExamAttempt, exam: Exam) -> datetime:
    return _aware(attempt.started_at) + timedelta(minutes=exam.duration_minutes)

def remaining_seconds(attempt: ExamAttempt, exam: Exam) -> int:
    return max(0, int((_deadline(attempt, exam) - _now()).total_seconds()))

def _is_expired(attempt: ExamAttempt, exam: Exam) -> bool:
    return _now() > _deadline(attempt, exam) + timedelta(seconds=GRACE_SECONDS)

# ── Educator: Exam CRUD ───────────────────────────

async def _owned_course(course_id, educator: User, db: AsyncSession) -> Course:
    result = await db.execute(
        select(Course).where(and_(Course.id == to_uuid(course_id, "Course"), Course.is_deleted == False))
    )
    course = result.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    if course.educator_id != educator.id and enum_value(educator.role) != "admin":
        raise HTTPException(status_code=403, detail="Not your course")
    return course

async def create_exam(data: ExamCreateRequest, educator: User, db: AsyncSession):
    course = await _owned_course(data.course_id, educator, db)
    exam = Exam(
        course_id=course.id,
        educator_id=educator.id,
        title=data.title,
        description=data.description,
        exam_type=data.exam_type.value,
        instructions=data.instructions,
        duration_minutes=data.duration_minutes,
        passing_marks=data.passing_marks,
        max_attempts=data.max_attempts,
        shuffle_questions=data.shuffle_questions,
        shuffle_options=data.shuffle_options,
        show_result_immediately=data.show_result_immediately,
        is_proctored=data.is_proctored,
        scheduled_start=data.scheduled_start,
        scheduled_end=data.scheduled_end
    )
    db.add(exam)
    await db.commit()
    await db.refresh(exam)
    return exam

async def get_exam_by_id(exam_id: str, db: AsyncSession):
    result = await db.execute(
        select(Exam).where(and_(Exam.id == to_uuid(exam_id, "Exam"), Exam.is_deleted == False))
    )
    exam = result.scalar_one_or_none()
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")
    return exam

async def get_owned_exam(exam_id: str, educator: User, db: AsyncSession):
    exam = await get_exam_by_id(exam_id, db)
    if exam.educator_id != educator.id and enum_value(educator.role) != "admin":
        raise HTTPException(status_code=403, detail="Not your exam")
    return exam

async def get_educator_exams(educator: User, db: AsyncSession):
    result = await db.execute(
        select(Exam).where(
            and_(Exam.educator_id == educator.id, Exam.is_deleted == False)
        ).order_by(Exam.created_at.desc())
    )
    return result.scalars().all()

async def exam_extras(exams, db: AsyncSession) -> dict:
    """Course title, question count and attempt count for a batch of exams."""
    if not exams:
        return {}
    ids = [e.id for e in exams]
    q_counts = dict((await db.execute(
        select(ExamQuestion.exam_id, func.count(ExamQuestion.id)).where(ExamQuestion.exam_id.in_(ids)).group_by(ExamQuestion.exam_id)
    )).all())
    a_counts = dict((await db.execute(
        select(ExamAttempt.exam_id, func.count(ExamAttempt.id)).where(ExamAttempt.exam_id.in_(ids)).group_by(ExamAttempt.exam_id)
    )).all())
    titles = dict((await db.execute(
        select(Course.id, Course.title).where(Course.id.in_([e.course_id for e in exams]))
    )).all())
    return {
        e.id: {
            "course_title": titles.get(e.course_id),
            "question_count": q_counts.get(e.id, 0),
            "attempt_count": a_counts.get(e.id, 0),
        } for e in exams
    }

async def update_exam(exam_id: str, data: ExamUpdateRequest, educator: User, db: AsyncSession):
    exam = await get_owned_exam(exam_id, educator, db)
    for field, value in data.model_dump(exclude_unset=True).items():
        # Schedule fields may be cleared; everything else ignores an explicit null
        if value is None and field not in ("scheduled_start", "scheduled_end", "description", "instructions", "passing_marks"):
            continue
        setattr(exam, field, value)
    await db.commit()
    await db.refresh(exam)
    return exam

async def _exam_total_marks(exam_id, db: AsyncSession):
    rows = (await db.execute(
        select(ExamQuestion.marks_override, Question.marks)
        .join(Question, Question.id == ExamQuestion.question_id)
        .where(ExamQuestion.exam_id == exam_id)
    )).all()
    return len(rows), sum(float(o) if o else float(m) for o, m in rows)

async def publish_exam(exam_id: str, educator: User, db: AsyncSession):
    exam = await get_owned_exam(exam_id, educator, db)
    count, total = await _exam_total_marks(exam.id, db)
    if count == 0:
        raise HTTPException(status_code=400, detail="Cannot publish exam with no questions")
    if exam.passing_marks is not None and float(exam.passing_marks) > total:
        raise HTTPException(status_code=400, detail=f"Passing marks ({float(exam.passing_marks):g}) exceed the exam total ({total:g})")
    exam.total_marks = total
    exam.status = ExamStatus.active
    await db.commit()
    await db.refresh(exam)
    return exam

async def close_exam(exam_id: str, educator: User, db: AsyncSession):
    exam = await get_owned_exam(exam_id, educator, db)
    exam.status = ExamStatus.completed
    await db.commit()
    await db.refresh(exam)
    return exam

async def delete_exam(exam_id: str, educator: User, db: AsyncSession):
    exam = await get_owned_exam(exam_id, educator, db)
    exam.is_deleted = True
    exam.deleted_at = func.now()
    await db.commit()

# ── Exam Questions ────────────────────────────────

async def _has_attempts(exam_id, db: AsyncSession) -> bool:
    res = await db.execute(select(ExamAttempt.id).where(ExamAttempt.exam_id == exam_id).limit(1))
    return res.scalar_one_or_none() is not None

async def add_question_to_exam(exam_id: str, data: AddQuestionRequest, educator: User, db: AsyncSession):
    exam = await get_owned_exam(exam_id, educator, db)
    if await _has_attempts(exam.id, db):
        raise HTTPException(status_code=400, detail="Learners have already attempted this exam, so its questions are locked")
    question_id = to_uuid(data.question_id, "Question")
    q_res = await db.execute(select(Question).where(and_(Question.id == question_id, Question.is_deleted == False)))
    question = q_res.scalar_one_or_none()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    if question.educator_id != educator.id and enum_value(educator.role) != "admin":
        raise HTTPException(status_code=403, detail="Not your question")
    existing = await db.execute(
        select(ExamQuestion).where(
            and_(ExamQuestion.exam_id == exam.id, ExamQuestion.question_id == question_id)
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Question already in exam")
    eq = ExamQuestion(
        exam_id=exam.id,
        question_id=question_id,
        order_index=data.order_index,
        marks_override=data.marks_override
    )
    db.add(eq)
    await db.flush()
    if exam.status == ExamStatus.active:
        _, exam.total_marks = await _exam_total_marks(exam.id, db)
    await db.commit()
    await db.refresh(eq)
    return eq

async def remove_question_from_exam(exam_id: str, question_id: str, educator: User, db: AsyncSession):
    exam = await get_owned_exam(exam_id, educator, db)
    if await _has_attempts(exam.id, db):
        raise HTTPException(status_code=400, detail="Learners have already attempted this exam, so its questions are locked")
    result = await db.execute(
        select(ExamQuestion).where(
            and_(ExamQuestion.exam_id == exam.id, ExamQuestion.question_id == to_uuid(question_id, "Question"))
        )
    )
    eq = result.scalar_one_or_none()
    if not eq:
        raise HTTPException(status_code=404, detail="Question not in exam")
    await db.delete(eq)
    await db.flush()
    if exam.status == ExamStatus.active:
        _, exam.total_marks = await _exam_total_marks(exam.id, db)
    await db.commit()

async def get_exam_questions(exam_id: str, db: AsyncSession):
    result = await db.execute(
        select(ExamQuestion, Question)
        .join(Question, Question.id == ExamQuestion.question_id)
        .where(ExamQuestion.exam_id == to_uuid(exam_id, "Exam"))
        .order_by(ExamQuestion.order_index)
    )
    return result.all()

# ── Grading ───────────────────────────────────────

async def _questions_for_exam(exam: Exam, db: AsyncSession):
    """Returns [(ExamQuestion, Question, [QuestionOption])] in exam order."""
    rows = (await db.execute(
        select(ExamQuestion, Question)
        .join(Question, Question.id == ExamQuestion.question_id)
        .where(ExamQuestion.exam_id == exam.id)
        .order_by(ExamQuestion.order_index)
    )).all()
    if not rows:
        return []
    opt_rows = (await db.execute(
        select(QuestionOption)
        .where(QuestionOption.question_id.in_([q.id for _, q in rows]))
        .order_by(QuestionOption.order_index)
    )).scalars().all()
    by_q: dict = {}
    for o in opt_rows:
        by_q.setdefault(o.question_id, []).append(o)
    return [(eq, q, by_q.get(q.id, [])) for eq, q in rows]

def _max_marks(eq: ExamQuestion, q: Question) -> float:
    return float(eq.marks_override) if eq.marks_override else float(q.marks)

async def recalculate_attempt(attempt: ExamAttempt, exam: Exam, db: AsyncSession) -> bool:
    """Re-totals an attempt from its responses. Returns True while text answers still await grading."""
    responses = (await db.execute(
        select(AttemptResponse).where(AttemptResponse.attempt_id == attempt.id)
    )).scalars().all()
    total = sum(float(r.marks_obtained) for r in responses if r.marks_obtained is not None)
    pending = any(enum_value(r.grade_status) == "pending" and not r.is_skipped for r in responses)
    total = max(0.0, total)  # floor at 0
    attempt.total_marks_obtained = total
    if exam.total_marks and float(exam.total_marks) > 0:
        attempt.percentage = round(min(100.0, (total / float(exam.total_marks)) * 100), 2)
    # Pass/fail is only final once every answer is graded
    if exam.passing_marks is not None:
        attempt.is_passed = None if pending else total >= float(exam.passing_marks)
    return pending

async def finalize_attempt(attempt: ExamAttempt, exam: Exam, db: AsyncSession, status: AttemptStatus = AttemptStatus.submitted) -> bool:
    """Auto-grades objective answers and closes the attempt. Returns True if text answers await AI grading."""
    questions = {q.id: (eq, q, opts) for eq, q, opts in await _questions_for_exam(exam, db)}
    responses = (await db.execute(
        select(AttemptResponse).where(AttemptResponse.attempt_id == attempt.id)
    )).scalars().all()

    for resp in responses:
        entry = questions.get(resp.question_id)
        if not entry:
            continue
        eq, q, opts = entry
        q_type = enum_value(q.question_type)
        question_marks = _max_marks(eq, q)
        negative = float(q.negative_marks or 0)

        if q_type == "text":
            if resp.is_skipped or not (resp.text_response or "").strip():
                resp.marks_obtained = 0
                resp.grade_status = GradeStatus.graded
            else:
                # LLM grading — mark as pending, background task handles it
                resp.grade_status = GradeStatus.pending
            continue

        selected = {str(oid) for oid in (resp.selected_option_ids or [])}
        if resp.is_skipped or not selected:
            resp.marks_obtained = 0
        else:
            correct = {str(o.id) for o in opts if o.is_correct}
            resp.marks_obtained = question_marks if selected == correct else -negative
        resp.grade_status = GradeStatus.graded

    now = _now()
    elapsed = int((now - _aware(attempt.started_at)).total_seconds())
    attempt.status = status
    attempt.submitted_at = now
    attempt.time_taken_seconds = max(0, min(elapsed, exam.duration_minutes * 60))
    await db.flush()
    pending = await recalculate_attempt(attempt, exam, db)

    # The proctoring session ends with the attempt, whether or not the client says goodbye
    sess = (await db.execute(select(ProctorSession).where(ProctorSession.attempt_id == attempt.id))).scalar_one_or_none()
    if sess and sess.ended_at is None:
        sess.ended_at = func.now()
        if sess.final_trust_score is None:
            sess.final_trust_score = 100
        attempt.final_trust_score = sess.final_trust_score
        if sess.is_flagged:
            attempt.is_flagged = True

    await db.commit()
    await db.refresh(attempt)
    return pending

def _queue_text_grading(attempt_id) -> None:
    from app.services.grading_service import grade_attempt_text_responses
    try:
        asyncio.get_running_loop().create_task(grade_attempt_text_responses(str(attempt_id)))
    except RuntimeError:
        logger.warning("No running loop to grade attempt %s", attempt_id)

async def _expire_if_needed(attempt: ExamAttempt, exam: Exam, db: AsyncSession) -> bool:
    """Closes an attempt whose time ran out while the learner was away."""
    if attempt.status == AttemptStatus.in_progress and _is_expired(attempt, exam):
        if await finalize_attempt(attempt, exam, db, AttemptStatus.timed_out):
            _queue_text_grading(attempt.id)
        return True
    return False

# ── Learner: Exam discovery ───────────────────────

async def _is_enrolled(course_id, learner: User, db: AsyncSession) -> bool:
    res = await db.execute(
        select(Enrollment.id).where(and_(Enrollment.learner_id == learner.id, Enrollment.course_id == course_id)).limit(1)
    )
    return res.scalar_one_or_none() is not None

def _window_state(exam: Exam) -> str:
    now = _now()
    if exam.scheduled_start and now < _aware(exam.scheduled_start):
        return "upcoming"
    if exam.scheduled_end and now > _aware(exam.scheduled_end):
        return "closed"
    return "open"

async def _learner_exam_view(exam: Exam, learner: User, extras: dict, db: AsyncSession) -> dict:
    attempts = (await db.execute(
        select(ExamAttempt).where(and_(ExamAttempt.exam_id == exam.id, ExamAttempt.learner_id == learner.id))
        .order_by(ExamAttempt.started_at.desc())
    )).scalars().all()
    for a in attempts:
        await _expire_if_needed(a, exam, db)
    finished = [a for a in attempts if a.status in FINISHED]
    in_progress = next((a for a in attempts if a.status == AttemptStatus.in_progress), None)
    scores = [float(a.percentage) for a in finished if a.percentage is not None]
    info = extras.get(exam.id, {})
    return {
        "id": str(exam.id), "course_id": str(exam.course_id), "course_title": info.get("course_title"),
        "title": exam.title, "description": exam.description, "instructions": exam.instructions,
        "exam_type": enum_value(exam.exam_type), "status": enum_value(exam.status),
        "duration_minutes": exam.duration_minutes,
        "total_marks": num(exam.total_marks), "passing_marks": num(exam.passing_marks),
        "max_attempts": exam.max_attempts, "is_proctored": bool(exam.is_proctored),
        "show_result_immediately": bool(exam.show_result_immediately),
        "scheduled_start": exam.scheduled_start, "scheduled_end": exam.scheduled_end,
        "question_count": info.get("question_count", 0),
        "window": _window_state(exam),
        "attempts_used": len(finished),
        "attempts_left": max(0, (exam.max_attempts or 1) - len(finished)),
        "in_progress_attempt_id": str(in_progress.id) if in_progress else None,
        "last_attempt_id": str(finished[0].id) if finished else None,
        "best_percentage": max(scores) if scores and exam.show_result_immediately else None,
    }

async def get_learner_exams(learner: User, db: AsyncSession):
    exams = (await db.execute(
        select(Exam)
        .join(Enrollment, Enrollment.course_id == Exam.course_id)
        .where(and_(
            Enrollment.learner_id == learner.id,
            Exam.is_deleted == False,
            Exam.status.in_([ExamStatus.active, ExamStatus.completed])
        ))
        .order_by(Exam.created_at.desc())
    )).scalars().all()
    extras = await exam_extras(exams, db)
    return [await _learner_exam_view(e, learner, extras, db) for e in exams]

async def get_learner_exam(exam_id: str, learner: User, db: AsyncSession):
    exam = await get_exam_by_id(exam_id, db)
    if exam.status not in (ExamStatus.active, ExamStatus.completed):
        raise HTTPException(status_code=404, detail="Exam not found")
    if not await _is_enrolled(exam.course_id, learner, db):
        raise HTTPException(status_code=403, detail="Enrol in the course to take this exam")
    extras = await exam_extras([exam], db)
    return await _learner_exam_view(exam, learner, extras, db)

async def get_learner_attempts(learner: User, db: AsyncSession):
    rows = (await db.execute(
        select(ExamAttempt, Exam)
        .join(Exam, Exam.id == ExamAttempt.exam_id)
        .where(ExamAttempt.learner_id == learner.id)
        .order_by(ExamAttempt.started_at.desc())
    )).all()
    out = []
    for attempt, exam in rows:
        await _expire_if_needed(attempt, exam, db)
        reveal = bool(exam.show_result_immediately)
        out.append({
            "attempt_id": str(attempt.id), "exam_id": str(exam.id), "exam_title": exam.title,
            "status": enum_value(attempt.status), "attempt_number": attempt.attempt_number,
            "started_at": attempt.started_at, "submitted_at": attempt.submitted_at,
            "time_taken_seconds": attempt.time_taken_seconds,
            "total_marks": num(exam.total_marks),
            "total_marks_obtained": num(attempt.total_marks_obtained) if reveal else None,
            "percentage": num(attempt.percentage) if reveal else None,
            "is_passed": attempt.is_passed if reveal else None,
            "final_trust_score": num(attempt.final_trust_score),
            "is_flagged": bool(attempt.is_flagged), "is_proctored": bool(exam.is_proctored),
        })
    return out

# ── Learner: Attempt Flow ─────────────────────────

async def _attempt_questions(attempt: ExamAttempt, exam: Exam, db: AsyncSession) -> list:
    """Question paper for an attempt. Shuffles are seeded by the attempt so a resumed paper keeps its order."""
    entries = await _questions_for_exam(exam, db)
    rng = random.Random(str(attempt.id))
    if exam.shuffle_questions:
        rng.shuffle(entries)

    questions_for_attempt = []
    for position, (eq, q, opts) in enumerate(entries):
        q_type = enum_value(q.question_type)
        q_data = {
            "id": str(q.id),
            "question_type": q_type,
            "question_text": q.question_text,
            "marks": _max_marks(eq, q),
            "negative_marks": float(q.negative_marks or 0),
            "order_index": position,
            "options": None
        }
        if q_type in ["mcq", "msq"]:
            opts = list(opts)
            if exam.shuffle_options:
                rng.shuffle(opts)
            # Never expose is_correct to learner
            q_data["options"] = [
                {"id": str(o.id), "option_text": o.option_text, "order_index": o.order_index}
                for o in opts
            ]
        questions_for_attempt.append(q_data)
    return questions_for_attempt

def _read_identity_token(token, exam: Exam, learner: User):
    payload = decode_token(token) if token else None
    if (
        not payload or payload.get("type") != "identity"
        or payload.get("sub") != str(learner.id) or payload.get("exam_id") != str(exam.id)
    ):
        raise HTTPException(status_code=400, detail="Identity check required before starting this exam")
    return payload

async def start_attempt(exam_id: str, learner: User, db: AsyncSession, identity_token: str = None):
    exam = await get_exam_by_id(exam_id, db)
    if exam.status != ExamStatus.active:
        raise HTTPException(status_code=400, detail="Exam is not active")
    if not await _is_enrolled(exam.course_id, learner, db):
        raise HTTPException(status_code=403, detail="Enrol in the course to take this exam")
    window = _window_state(exam)
    if window == "upcoming":
        raise HTTPException(status_code=400, detail="This exam has not opened yet")
    if window == "closed":
        raise HTTPException(status_code=400, detail="This exam has closed")

    # Lock this learner's attempts for the exam so a double click cannot open two papers
    result = await db.execute(
        select(ExamAttempt).where(
            and_(ExamAttempt.exam_id == exam.id, ExamAttempt.learner_id == learner.id)
        ).with_for_update()
    )
    existing_attempts = result.scalars().all()
    for a in existing_attempts:
        await _expire_if_needed(a, exam, db)

    in_progress = [a for a in existing_attempts if a.status == AttemptStatus.in_progress]
    if in_progress:
        # Resume instead of stranding the learner outside their own paper
        attempt = in_progress[0]
        return attempt, exam, await _attempt_questions(attempt, exam, db)

    completed = [a for a in existing_attempts if a.status in FINISHED]
    if len(completed) >= (exam.max_attempts or 1):
        raise HTTPException(status_code=400, detail="Maximum attempts reached")

    identity = _read_identity_token(identity_token, exam, learner) if exam.is_proctored else None

    attempt = ExamAttempt(
        exam_id=exam.id,
        learner_id=learner.id,
        attempt_number=len(existing_attempts) + 1,
        started_at=_now()
    )
    if identity:
        attempt.identity_status = identity.get("status")
        attempt.identity_photo_url = identity.get("photo_url")
        attempt.identity_match_score = identity.get("score")
        if identity.get("status") == "mismatch":
            attempt.is_flagged = True
    db.add(attempt)
    await db.commit()
    await db.refresh(attempt)

    return attempt, exam, await _attempt_questions(attempt, exam, db)

async def _owned_attempt(attempt_id: str, learner: User, db: AsyncSession) -> ExamAttempt:
    result = await db.execute(
        select(ExamAttempt).where(
            and_(ExamAttempt.id == to_uuid(attempt_id, "Attempt"), ExamAttempt.learner_id == learner.id)
        )
    )
    attempt = result.scalar_one_or_none()
    if not attempt:
        raise HTTPException(status_code=404, detail="Attempt not found")
    return attempt

async def get_attempt_state(attempt_id: str, learner: User, db: AsyncSession):
    """Everything the exam screen needs to resume an attempt after a reload."""
    attempt = await _owned_attempt(attempt_id, learner, db)
    exam = await get_exam_by_id(str(attempt.exam_id), db)
    await _expire_if_needed(attempt, exam, db)
    questions = []
    saved = []
    if attempt.status == AttemptStatus.in_progress:
        questions = await _attempt_questions(attempt, exam, db)
        responses = (await db.execute(
            select(AttemptResponse).where(AttemptResponse.attempt_id == attempt.id)
        )).scalars().all()
        saved = [{
            "question_id": str(r.question_id),
            "selected_option_ids": [str(o) for o in (r.selected_option_ids or [])],
            "text_response": r.text_response,
            "is_skipped": bool(r.is_skipped),
        } for r in responses]
    return attempt, exam, questions, saved

async def save_response(attempt_id: str, data: SubmitResponseRequest, learner: User, db: AsyncSession):
    attempt = await _owned_attempt(attempt_id, learner, db)
    if attempt.status != AttemptStatus.in_progress:
        raise HTTPException(status_code=400, detail="Attempt is not in progress")
    exam = await get_exam_by_id(str(attempt.exam_id), db)
    if await _expire_if_needed(attempt, exam, db):
        raise HTTPException(status_code=400, detail="Time is up. Your attempt has been submitted.")

    question_id = to_uuid(data.question_id, "Question")
    in_exam = await db.execute(
        select(ExamQuestion.id).where(and_(ExamQuestion.exam_id == exam.id, ExamQuestion.question_id == question_id))
    )
    if not in_exam.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Question is not part of this exam")

    selected_ids = None
    if data.selected_option_ids:
        selected_ids = [to_uuid(oid, "Option") for oid in data.selected_option_ids]
        valid = set((await db.execute(
            select(QuestionOption.id).where(QuestionOption.question_id == question_id)
        )).scalars().all())
        if not set(selected_ids) <= valid:
            raise HTTPException(status_code=400, detail="Selected option does not belong to this question")

    existing = await db.execute(
        select(AttemptResponse).where(
            and_(AttemptResponse.attempt_id == attempt.id, AttemptResponse.question_id == question_id)
        )
    )
    resp = existing.scalars().first()

    if resp:
        resp.selected_option_ids = selected_ids
        resp.text_response = data.text_response
        resp.time_spent_seconds = data.time_spent_seconds
        resp.is_skipped = data.is_skipped
    else:
        resp = AttemptResponse(
            attempt_id=attempt.id,
            question_id=question_id,
            selected_option_ids=selected_ids,
            text_response=data.text_response,
            time_spent_seconds=data.time_spent_seconds,
            is_skipped=data.is_skipped
        )
        db.add(resp)
    await db.commit()
    return resp

async def submit_attempt(attempt_id: str, learner: User, db: AsyncSession):
    """Returns (attempt, has_pending_text_answers)."""
    attempt = await _owned_attempt(attempt_id, learner, db)
    if attempt.status != AttemptStatus.in_progress:
        raise HTTPException(status_code=400, detail="Attempt already submitted")

    exam = await get_exam_by_id(str(attempt.exam_id), db)
    status = AttemptStatus.timed_out if _is_expired(attempt, exam) else AttemptStatus.submitted
    pending = await finalize_attempt(attempt, exam, db, status)
    return attempt, exam, pending

async def _result_payload(attempt: ExamAttempt, exam: Exam, db: AsyncSession, reveal: bool) -> list:
    """Per-question breakdown covering every question on the paper, answered or not."""
    responses = {
        r.question_id: r for r in (await db.execute(
            select(AttemptResponse).where(AttemptResponse.attempt_id == attempt.id)
        )).scalars().all()
    }
    out = []
    for position, (eq, q, opts) in enumerate(await _questions_for_exam(exam, db)):
        r = responses.get(q.id)
        answered = bool(r and not r.is_skipped and (r.selected_option_ids or (r.text_response or "").strip()))
        out.append({
            "question_id": str(q.id),
            "order_index": position,
            "question_text": q.question_text,
            "question_type": enum_value(q.question_type),
            "max_marks": _max_marks(eq, q),
            "marks_obtained": (num(r.marks_obtained) if r else 0.0) if reveal else None,
            "grade_status": (enum_value(r.grade_status) if r else "graded"),
            "is_skipped": not answered,
            "selected_option_ids": [str(o) for o in (r.selected_option_ids or [])] if r else [],
            "text_response": r.text_response if r else None,
            "options": [
                {"id": str(o.id), "option_text": o.option_text, "is_correct": bool(o.is_correct) if reveal else None}
                for o in opts
            ] if opts else None,
            "explanation": q.explanation if reveal else None,
            "llm_feedback": (r.llm_feedback if r else None) if reveal else None,
            "llm_citation_highlights": (r.llm_citation_highlights if r else None) if reveal else None,
            "manual_override_marks": (num(r.manual_override_marks) if r else None) if reveal else None,
            "manual_override_reason": (r.manual_override_reason if r else None) if reveal else None,
        })
    return out

async def get_attempt_result(attempt_id: str, learner: User, db: AsyncSession):
    attempt = await _owned_attempt(attempt_id, learner, db)
    exam = await get_exam_by_id(str(attempt.exam_id), db)
    await _expire_if_needed(attempt, exam, db)
    if attempt.status == AttemptStatus.in_progress:
        raise HTTPException(status_code=400, detail="Attempt is still in progress")
    reveal = bool(exam.show_result_immediately)
    return attempt, exam, await _result_payload(attempt, exam, db, reveal), reveal

# ── Educator: Results & review ────────────────────

async def get_exam_attempts(exam_id: str, educator: User, db: AsyncSession):
    exam = await get_owned_exam(exam_id, educator, db)
    rows = (await db.execute(
        select(ExamAttempt, User)
        .join(User, User.id == ExamAttempt.learner_id)
        .where(ExamAttempt.exam_id == exam.id)
        .order_by(ExamAttempt.started_at.desc())
    )).all()
    out = []
    for attempt, learner in rows:
        await _expire_if_needed(attempt, exam, db)
        alerts = (await db.execute(
            select(func.count(ProctorAlert.id)).where(ProctorAlert.attempt_id == attempt.id)
        )).scalar() or 0
        pending = (await db.execute(
            select(func.count(AttemptResponse.id)).where(and_(
                AttemptResponse.attempt_id == attempt.id,
                AttemptResponse.grade_status == GradeStatus.pending,
                AttemptResponse.is_skipped == False
            ))
        )).scalar() or 0
        out.append({
            "attempt_id": str(attempt.id), "attempt_number": attempt.attempt_number,
            "learner_id": str(learner.id), "learner_name": f"{learner.first_name} {learner.last_name}",
            "learner_email": learner.email, "learner_avatar_url": learner.avatar_url,
            "status": enum_value(attempt.status),
            "started_at": attempt.started_at, "submitted_at": attempt.submitted_at,
            "time_taken_seconds": attempt.time_taken_seconds,
            "total_marks_obtained": num(attempt.total_marks_obtained), "percentage": num(attempt.percentage),
            "is_passed": attempt.is_passed,
            "final_trust_score": num(attempt.final_trust_score), "is_flagged": bool(attempt.is_flagged),
            "identity_status": attempt.identity_status, "alert_count": alerts,
            "pending_grading": pending,
        })
    return exam, out

async def get_attempt_for_review(attempt_id: str, educator: User, db: AsyncSession):
    result = await db.execute(select(ExamAttempt).where(ExamAttempt.id == to_uuid(attempt_id, "Attempt")))
    attempt = result.scalar_one_or_none()
    if not attempt:
        raise HTTPException(status_code=404, detail="Attempt not found")
    exam = await get_owned_exam(str(attempt.exam_id), educator, db)
    return attempt, exam

async def get_attempt_review(attempt_id: str, educator: User, db: AsyncSession) -> dict:
    attempt, exam = await get_attempt_for_review(attempt_id, educator, db)
    learner = (await db.execute(select(User).where(User.id == attempt.learner_id))).scalar_one_or_none()
    alerts = (await db.execute(
        select(ProctorAlert).where(ProctorAlert.attempt_id == attempt.id).order_by(ProctorAlert.created_at)
    )).scalars().all()
    started = _aware(attempt.started_at).timestamp()
    return {
        "attempt_id": str(attempt.id), "exam_id": str(exam.id), "exam_title": exam.title,
        "attempt_number": attempt.attempt_number, "status": enum_value(attempt.status),
        "started_at": attempt.started_at, "submitted_at": attempt.submitted_at,
        "time_taken_seconds": attempt.time_taken_seconds,
        "total_marks": num(exam.total_marks), "passing_marks": num(exam.passing_marks),
        "total_marks_obtained": num(attempt.total_marks_obtained), "percentage": num(attempt.percentage),
        "is_passed": attempt.is_passed, "is_proctored": bool(exam.is_proctored),
        "final_trust_score": num(attempt.final_trust_score), "is_flagged": bool(attempt.is_flagged),
        "proctor_notes": attempt.proctor_notes,
        "learner": {
            "id": str(learner.id), "name": f"{learner.first_name} {learner.last_name}",
            "email": learner.email, "avatar_url": learner.avatar_url, "id_photo_url": learner.id_photo_url,
        } if learner else None,
        "identity": {
            "status": attempt.identity_status, "photo_url": attempt.identity_photo_url,
            "match_score": num(attempt.identity_match_score),
        },
        "alerts": [{
            "id": str(a.id), "alert_type": enum_value(a.alert_type), "severity": enum_value(a.severity),
            "confidence": num(a.confidence), "trust_deduction": num(a.trust_deduction),
            "snapshot_url": a.snapshot_url, "created_at": a.created_at,
            "offset_seconds": max(0, int(float(a.timestamp) - started)) if a.timestamp else None,
        } for a in alerts],
        "responses": await _result_payload(attempt, exam, db, reveal=True),
    }

async def override_response_marks(attempt_id: str, question_id: str, marks: float, reason, educator: User, db: AsyncSession):
    attempt, exam = await get_attempt_for_review(attempt_id, educator, db)
    q_uuid = to_uuid(question_id, "Question")
    row = (await db.execute(
        select(ExamQuestion, Question)
        .join(Question, Question.id == ExamQuestion.question_id)
        .where(and_(ExamQuestion.exam_id == exam.id, ExamQuestion.question_id == q_uuid))
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Question is not part of this exam")
    max_marks = _max_marks(*row)
    if marks < 0 or marks > max_marks:
        raise HTTPException(status_code=400, detail=f"Marks must be between 0 and {max_marks:g}")

    resp = (await db.execute(
        select(AttemptResponse).where(and_(AttemptResponse.attempt_id == attempt.id, AttemptResponse.question_id == q_uuid))
    )).scalars().first()
    if not resp:
        resp = AttemptResponse(attempt_id=attempt.id, question_id=q_uuid, is_skipped=True)
        db.add(resp)
    resp.marks_obtained = marks
    resp.manual_override_marks = marks
    resp.manual_override_reason = reason
    resp.overridden_by = educator.id
    resp.overridden_at = func.now()
    resp.grade_status = GradeStatus.reviewed
    await db.flush()
    await recalculate_attempt(attempt, exam, db)
    await db.commit()
    return attempt

async def review_attempt_flag(attempt_id: str, is_flagged: bool, notes, educator: User, db: AsyncSession):
    attempt, _ = await get_attempt_for_review(attempt_id, educator, db)
    attempt.is_flagged = is_flagged
    if notes is not None:
        attempt.proctor_notes = notes
    await db.commit()
    return attempt

async def get_educator_overview(educator: User, db: AsyncSession) -> dict:
    exam_ids = (await db.execute(
        select(Exam.id).where(and_(Exam.educator_id == educator.id, Exam.is_deleted == False))
    )).scalars().all()
    course_ids = (await db.execute(
        select(Course.id).where(and_(Course.educator_id == educator.id, Course.is_deleted == False))
    )).scalars().all()

    learners = 0
    if course_ids:
        learners = (await db.execute(
            select(func.count(func.distinct(Enrollment.learner_id))).where(Enrollment.course_id.in_(course_ids))
        )).scalar() or 0
    questions = (await db.execute(
        select(func.count(Question.id)).where(and_(Question.educator_id == educator.id, Question.is_deleted == False))
    )).scalar() or 0

    attempts = flagged = pending = 0
    avg_score = None
    recent = []
    if exam_ids:
        attempts = (await db.execute(
            select(func.count(ExamAttempt.id)).where(ExamAttempt.exam_id.in_(exam_ids))
        )).scalar() or 0
        flagged = (await db.execute(
            select(func.count(ExamAttempt.id)).where(and_(ExamAttempt.exam_id.in_(exam_ids), ExamAttempt.is_flagged == True))
        )).scalar() or 0
        avg_score = num((await db.execute(
            select(func.avg(ExamAttempt.percentage)).where(ExamAttempt.exam_id.in_(exam_ids))
        )).scalar())
        pending = (await db.execute(
            select(func.count(AttemptResponse.id))
            .join(ExamAttempt, ExamAttempt.id == AttemptResponse.attempt_id)
            .where(and_(
                ExamAttempt.exam_id.in_(exam_ids),
                ExamAttempt.status != AttemptStatus.in_progress,
                AttemptResponse.grade_status == GradeStatus.pending,
                AttemptResponse.is_skipped == False
            ))
        )).scalar() or 0
        rows = (await db.execute(
            select(ExamAttempt, Exam, User)
            .join(Exam, Exam.id == ExamAttempt.exam_id)
            .join(User, User.id == ExamAttempt.learner_id)
            .where(ExamAttempt.exam_id.in_(exam_ids))
            .order_by(ExamAttempt.started_at.desc()).limit(8)
        )).all()
        recent = [{
            "attempt_id": str(a.id), "exam_id": str(e.id), "exam_title": e.title,
            "learner_name": f"{u.first_name} {u.last_name}", "learner_avatar_url": u.avatar_url,
            "status": enum_value(a.status), "percentage": num(a.percentage),
            "final_trust_score": num(a.final_trust_score), "is_flagged": bool(a.is_flagged),
            "started_at": a.started_at,
        } for a, e, u in rows]

    return {
        "courses": len(course_ids), "exams": len(exam_ids), "questions": questions,
        "learners": learners, "attempts": attempts, "flagged_attempts": flagged,
        "pending_grading": pending, "average_percentage": round(avg_score, 1) if avg_score is not None else None,
        "recent_attempts": recent,
    }
