"""
Seeds demo accounts and a small course with a proctored exam.

    cd backend-main && PYTHONPATH=. venv/bin/python scripts/seed_demo.py

Safe to run repeatedly: existing demo rows are left as they are.
"""
import asyncio
from sqlalchemy import select

from app.database import AsyncSessionLocal, engine
from app.db_bootstrap import sync_schema
from app.models.user import User, UserRole
from app.models.course import Course, CourseSection, CourseContent, Enrollment, CourseStatus
from app.models.question import Question, QuestionOption, ReferenceAnswer
from app.models.exam import Exam, ExamQuestion, ExamStatus
from app.utils.password import hash_password

PASSWORD = "Demo@1234"
ACCOUNTS = [
    ("admin@academiq.dev", UserRole.admin, "Asha", "Verma"),
    ("educator@academiq.dev", UserRole.educator, "Rohan", "Mehta"),
    ("learner@academiq.dev", UserRole.learner, "Priya", "Nair"),
]

MCQS = [
    ("Which data structure gives O(1) average lookup by key?",
     ["Linked list", "Hash table", "Binary heap", "Stack"], 1),
    ("What is the worst-case time complexity of quicksort?",
     ["O(n log n)", "O(n)", "O(n^2)", "O(log n)"], 2),
    ("Which traversal of a binary search tree visits keys in sorted order?",
     ["Pre-order", "In-order", "Post-order", "Level-order"], 1),
]
MSQ = ("Which of these sorting algorithms are stable?",
       [("Merge sort", True), ("Quicksort", False), ("Insertion sort", True), ("Heap sort", False)])
TEXT = ("Explain why a hash table needs a collision-resolution strategy, and describe one.",
        "Different keys can hash to the same bucket because the key space is larger than the table. "
        "A strategy is needed so both entries stay retrievable. Separate chaining stores a linked list "
        "per bucket; open addressing probes for the next free slot.")


async def main():
    await sync_schema(engine)
    async with AsyncSessionLocal() as db:
        users = {}
        for email, role, first, last in ACCOUNTS:
            user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
            if not user:
                user = User(email=email, password_hash=hash_password(PASSWORD), role=role,
                            first_name=first, last_name=last, is_email_verified=True)
                db.add(user)
                await db.flush()
                print(f"created {role.value:8} {email}")
            users[role] = user

        educator, learner = users[UserRole.educator], users[UserRole.learner]
        slug = "data-structures-essentials"
        course = (await db.execute(select(Course).where(Course.slug == slug))).scalar_one_or_none()
        if not course:
            course = Course(
                educator_id=educator.id, title="Data Structures Essentials", slug=slug,
                description="Arrays, hashing, trees and sorting, with a proctored assessment at the end.",
                status=CourseStatus.published, total_enrollments=1
            )
            db.add(course)
            await db.flush()
            section = CourseSection(course_id=course.id, title="Hashing and sorting", order_index=0)
            db.add(section)
            await db.flush()
            db.add_all([
                CourseContent(section_id=section.id, course_id=course.id, title="Hash tables in 100 seconds",
                              content_type="video", content_url="https://www.youtube.com/watch?v=knV86FlSXJ8",
                              duration_seconds=140, order_index=0, is_preview=True),
                CourseContent(section_id=section.id, course_id=course.id, title="Sorting algorithm reference",
                              content_type="link", content_url="https://en.wikipedia.org/wiki/Sorting_algorithm",
                              order_index=1),
            ])
            db.add(Enrollment(learner_id=learner.id, course_id=course.id))

            exam = Exam(
                course_id=course.id, educator_id=educator.id, title="Unit test: hashing and sorting",
                description="Five questions: objective and one written answer graded by AI.",
                instructions="Stay in fullscreen. Keep your face in view. Do not switch tabs.",
                exam_type="test", duration_minutes=15, passing_marks=4, max_attempts=3,
                shuffle_options=True, is_proctored=True, status=ExamStatus.active
            )
            db.add(exam)
            await db.flush()

            order, total = 0, 0.0
            for text, options, correct in MCQS:
                q = Question(educator_id=educator.id, course_id=course.id, question_type="mcq",
                             question_text=text, marks=1, negative_marks=0, difficulty_level=2)
                db.add(q)
                await db.flush()
                db.add_all([QuestionOption(question_id=q.id, option_text=o, is_correct=(i == correct), order_index=i)
                            for i, o in enumerate(options)])
                db.add(ExamQuestion(exam_id=exam.id, question_id=q.id, order_index=order))
                order, total = order + 1, total + 1

            q = Question(educator_id=educator.id, course_id=course.id, question_type="msq",
                         question_text=MSQ[0], marks=2, negative_marks=0, difficulty_level=3)
            db.add(q)
            await db.flush()
            db.add_all([QuestionOption(question_id=q.id, option_text=t, is_correct=c, order_index=i)
                        for i, (t, c) in enumerate(MSQ[1])])
            db.add(ExamQuestion(exam_id=exam.id, question_id=q.id, order_index=order))
            order, total = order + 1, total + 2

            q = Question(educator_id=educator.id, course_id=course.id, question_type="text",
                         question_text=TEXT[0], marks=5, negative_marks=0, difficulty_level=3)
            db.add(q)
            await db.flush()
            db.add(ReferenceAnswer(question_id=q.id, reference_text=TEXT[1], max_marks=5))
            db.add(ExamQuestion(exam_id=exam.id, question_id=q.id, order_index=order))
            total += 5

            exam.total_marks = total
            print(f"created course '{course.title}' with a proctored exam")

        await db.commit()
    print(f"\nDemo password for all three accounts: {PASSWORD}")

asyncio.run(main())
