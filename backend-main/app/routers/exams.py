from fastapi import APIRouter, Depends, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List, Optional
from app.database import get_db
from app.dependencies import require_educator, require_learner
from app.models.user import User
from app.schemas.exam import (
    ExamCreateRequest, ExamUpdateRequest, ExamResponse,
    AddQuestionRequest, ExamQuestionResponse,
    AttemptStartResponse, SubmitResponseRequest, StartAttemptRequest,
    AttemptResultResponse, MessageResponse, QuestionForAttempt,
    OverrideMarksRequest, ReviewFlagRequest
)
from app.services.exam_service import (
    create_exam, get_owned_exam, get_educator_exams, update_exam,
    publish_exam, close_exam, delete_exam, add_question_to_exam,
    remove_question_from_exam, get_exam_questions, exam_extras,
    start_attempt, save_response, submit_attempt, get_attempt_result,
    get_attempt_state, remaining_seconds,
    get_learner_exams, get_learner_exam, get_learner_attempts,
    get_exam_attempts, get_attempt_review, override_response_marks,
    review_attempt_flag, get_educator_overview, get_attempt_for_review
)
from app.utils.common import enum_value, num

router = APIRouter()

def fmt_exam(e, extras: Optional[dict] = None) -> ExamResponse:
    info = (extras or {}).get(e.id, {})
    return ExamResponse(
        id=str(e.id), course_id=str(e.course_id), educator_id=str(e.educator_id),
        title=e.title, description=e.description, instructions=e.instructions,
        exam_type=enum_value(e.exam_type),
        status=enum_value(e.status),
        duration_minutes=e.duration_minutes,
        total_marks=num(e.total_marks),
        passing_marks=num(e.passing_marks),
        max_attempts=e.max_attempts, shuffle_questions=bool(e.shuffle_questions),
        shuffle_options=bool(e.shuffle_options), show_result_immediately=bool(e.show_result_immediately),
        is_proctored=bool(e.is_proctored), scheduled_start=e.scheduled_start, scheduled_end=e.scheduled_end,
        course_title=info.get("course_title"),
        question_count=info.get("question_count", 0),
        attempt_count=info.get("attempt_count", 0)
    )

def fmt_exam_question(eq, q=None) -> ExamQuestionResponse:
    return ExamQuestionResponse(
        id=str(eq.id), exam_id=str(eq.exam_id), question_id=str(eq.question_id),
        order_index=eq.order_index,
        marks_override=num(eq.marks_override) if eq.marks_override else None,
        question_text=q.question_text if q else None,
        question_type=enum_value(q.question_type) if q else None,
        marks=num(q.marks) if q else None,
        difficulty_level=q.difficulty_level if q else None
    )

def fmt_attempt(attempt, exam, questions, saved=None) -> AttemptStartResponse:
    return AttemptStartResponse(
        attempt_id=str(attempt.id),
        exam_id=str(exam.id),
        exam_title=exam.title,
        duration_minutes=exam.duration_minutes,
        started_at=attempt.started_at,
        is_proctored=bool(exam.is_proctored),
        remaining_seconds=remaining_seconds(attempt, exam),
        status=enum_value(attempt.status),
        identity_status=attempt.identity_status,
        questions=[QuestionForAttempt(**q) for q in questions],
        saved_responses=saved or []
    )

def fmt_result(attempt, exam, responses=None, reveal: bool = True, pending: Optional[bool] = None) -> AttemptResultResponse:
    if pending is None:
        pending = any(r["grade_status"] == "pending" and not r["is_skipped"] for r in (responses or []))
    return AttemptResultResponse(
        attempt_id=str(attempt.id), exam_id=str(attempt.exam_id),
        exam_title=exam.title,
        status=enum_value(attempt.status),
        attempt_number=attempt.attempt_number,
        total_marks=num(exam.total_marks),
        passing_marks=num(exam.passing_marks),
        total_marks_obtained=num(attempt.total_marks_obtained) if reveal else None,
        percentage=num(attempt.percentage) if reveal else None,
        is_passed=attempt.is_passed if reveal else None,
        time_taken_seconds=attempt.time_taken_seconds,
        submitted_at=attempt.submitted_at,
        final_trust_score=num(attempt.final_trust_score),
        is_flagged=bool(attempt.is_flagged),
        is_proctored=bool(exam.is_proctored),
        grading_pending=bool(pending),
        results_released=reveal,
        responses=responses
    )

# ── Educator ──────────────────────────────────────
@router.get("/educator/overview")
async def overview(current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    return await get_educator_overview(current_user, db)

@router.post("/educator/exams", response_model=ExamResponse, status_code=201)
async def create(data: ExamCreateRequest, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    e = await create_exam(data, current_user, db)
    return fmt_exam(e, await exam_extras([e], db))

@router.get("/educator/exams", response_model=List[ExamResponse])
async def list_exams(current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    exams = await get_educator_exams(current_user, db)
    extras = await exam_extras(exams, db)
    return [fmt_exam(e, extras) for e in exams]

@router.get("/educator/exams/{exam_id}", response_model=ExamResponse)
async def get_one(exam_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    e = await get_owned_exam(exam_id, current_user, db)
    return fmt_exam(e, await exam_extras([e], db))

@router.patch("/educator/exams/{exam_id}", response_model=ExamResponse)
async def update(exam_id: str, data: ExamUpdateRequest, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    e = await update_exam(exam_id, data, current_user, db)
    return fmt_exam(e, await exam_extras([e], db))

@router.post("/educator/exams/{exam_id}/publish", response_model=ExamResponse)
async def publish(exam_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    e = await publish_exam(exam_id, current_user, db)
    return fmt_exam(e, await exam_extras([e], db))

@router.post("/educator/exams/{exam_id}/close", response_model=ExamResponse)
async def close(exam_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    e = await close_exam(exam_id, current_user, db)
    return fmt_exam(e, await exam_extras([e], db))

@router.delete("/educator/exams/{exam_id}", response_model=MessageResponse)
async def delete(exam_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    await delete_exam(exam_id, current_user, db)
    return MessageResponse(message="Exam deleted")

@router.post("/educator/exams/{exam_id}/questions", response_model=ExamQuestionResponse, status_code=201)
async def add_question(exam_id: str, data: AddQuestionRequest, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    eq = await add_question_to_exam(exam_id, data, current_user, db)
    return fmt_exam_question(eq)

@router.delete("/educator/exams/{exam_id}/questions/{question_id}", response_model=MessageResponse)
async def remove_question(exam_id: str, question_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    await remove_question_from_exam(exam_id, question_id, current_user, db)
    return MessageResponse(message="Question removed from exam")

@router.get("/educator/exams/{exam_id}/questions", response_model=List[ExamQuestionResponse])
async def list_questions(exam_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    await get_owned_exam(exam_id, current_user, db)
    return [fmt_exam_question(eq, q) for eq, q in await get_exam_questions(exam_id, db)]

@router.get("/educator/exams/{exam_id}/attempts")
async def list_attempts(exam_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    exam, attempts = await get_exam_attempts(exam_id, current_user, db)
    return {"exam": fmt_exam(exam, await exam_extras([exam], db)), "attempts": attempts}

@router.get("/educator/attempts/{attempt_id}")
async def review_attempt(attempt_id: str, current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)):
    return await get_attempt_review(attempt_id, current_user, db)

@router.post("/educator/attempts/{attempt_id}/responses/{question_id}/override", response_model=MessageResponse)
async def override_marks(
    attempt_id: str, question_id: str, data: OverrideMarksRequest,
    current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)
):
    await override_response_marks(attempt_id, question_id, data.marks, data.reason, current_user, db)
    return MessageResponse(message="Marks updated")

@router.post("/educator/attempts/{attempt_id}/flag", response_model=MessageResponse)
async def set_flag(
    attempt_id: str, data: ReviewFlagRequest,
    current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)
):
    await review_attempt_flag(attempt_id, data.is_flagged, data.notes, current_user, db)
    return MessageResponse(message="Review saved")

@router.post("/educator/attempts/{attempt_id}/regrade", response_model=MessageResponse)
async def regrade(
    attempt_id: str, background_tasks: BackgroundTasks,
    current_user: User = Depends(require_educator), db: AsyncSession = Depends(get_db)
):
    attempt, _ = await get_attempt_for_review(attempt_id, current_user, db)
    from app.services.grading_service import grade_attempt_text_responses
    background_tasks.add_task(grade_attempt_text_responses, str(attempt.id))
    return MessageResponse(message="AI grading restarted for pending answers")

# ── Learner ───────────────────────────────────────
@router.get("/learner/exams")
async def my_exams(current_user: User = Depends(require_learner), db: AsyncSession = Depends(get_db)):
    return await get_learner_exams(current_user, db)

@router.get("/learner/exams/{exam_id}")
async def my_exam(exam_id: str, current_user: User = Depends(require_learner), db: AsyncSession = Depends(get_db)):
    return await get_learner_exam(exam_id, current_user, db)

@router.get("/learner/attempts")
async def my_attempts(current_user: User = Depends(require_learner), db: AsyncSession = Depends(get_db)):
    return await get_learner_attempts(current_user, db)

@router.post("/learner/exams/{exam_id}/attempts", response_model=AttemptStartResponse, status_code=201)
async def start(
    exam_id: str,
    data: Optional[StartAttemptRequest] = None,
    current_user: User = Depends(require_learner),
    db: AsyncSession = Depends(get_db)
):
    attempt, exam, questions = await start_attempt(
        exam_id, current_user, db, identity_token=data.identity_token if data else None
    )
    return fmt_attempt(attempt, exam, questions)

@router.get("/learner/attempts/{attempt_id}", response_model=AttemptStartResponse)
async def resume(attempt_id: str, current_user: User = Depends(require_learner), db: AsyncSession = Depends(get_db)):
    attempt, exam, questions, saved = await get_attempt_state(attempt_id, current_user, db)
    return fmt_attempt(attempt, exam, questions, saved)

@router.post("/learner/attempts/{attempt_id}/respond", response_model=MessageResponse)
async def respond(attempt_id: str, data: SubmitResponseRequest, current_user: User = Depends(require_learner), db: AsyncSession = Depends(get_db)):
    await save_response(attempt_id, data, current_user, db)
    return MessageResponse(message="Response saved")

@router.post("/learner/attempts/{attempt_id}/submit", response_model=AttemptResultResponse)
async def submit(
    attempt_id: str,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_learner),
    db: AsyncSession = Depends(get_db)
):
    attempt, exam, pending = await submit_attempt(attempt_id, current_user, db)

    if pending:
        from app.services.grading_service import grade_attempt_text_responses
        background_tasks.add_task(grade_attempt_text_responses, str(attempt.id))

    return fmt_result(attempt, exam, reveal=bool(exam.show_result_immediately), pending=pending)

@router.get("/learner/attempts/{attempt_id}/result", response_model=AttemptResultResponse)
async def get_result(attempt_id: str, current_user: User = Depends(require_learner), db: AsyncSession = Depends(get_db)):
    attempt, exam, responses, reveal = await get_attempt_result(attempt_id, current_user, db)
    return fmt_result(attempt, exam, responses, reveal)
