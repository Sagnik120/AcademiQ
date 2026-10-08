from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from fastapi import HTTPException, status
from app.models.course import Course, CourseSection, CourseContent, Enrollment, Category, CourseStatus
from app.models.user import User
from app.schemas.course import CourseCreateRequest, CourseUpdateRequest, SectionCreateRequest, ContentCreateRequest
from app.utils.common import to_uuid, enum_value
from sqlalchemy import func
import re
import uuid

def slugify(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"[^\w\s-]", "", text)
    text = re.sub(r"[\s_-]+", "-", text)
    return text

async def create_course(data: CourseCreateRequest, educator: User, db: AsyncSession):
    base_slug = slugify(data.title)
    slug = base_slug
    counter = 1
    while True:
        result = await db.execute(select(Course).where(Course.slug == slug))
        if not result.scalar_one_or_none():
            break
        slug = f"{base_slug}-{counter}"
        counter += 1

    course = Course(
        educator_id=educator.id,
        title=data.title,
        slug=slug,
        description=data.description,
        category_id=uuid.UUID(data.category_id) if data.category_id else None,
        is_paid=data.is_paid,
        price=data.price if data.is_paid else 0.0
    )
    db.add(course)
    await db.commit()
    await db.refresh(course)
    return course

async def get_my_courses(educator: User, db: AsyncSession):
    result = await db.execute(
        select(Course).where(
            and_(Course.educator_id == educator.id, Course.is_deleted == False)
        ).order_by(Course.created_at.desc())
    )
    return result.scalars().all()

async def get_published_courses(db: AsyncSession, skip: int = 0, limit: int = 20):
    result = await db.execute(
        select(Course).where(
            and_(Course.status == CourseStatus.published, Course.is_deleted == False)
        ).order_by(Course.created_at.desc()).offset(skip).limit(limit)
    )
    return result.scalars().all()

async def get_course_by_id(course_id: str, db: AsyncSession):
    result = await db.execute(
        select(Course).where(and_(Course.id == to_uuid(course_id, "Course"), Course.is_deleted == False))
    )
    course = result.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
    return course

async def update_course(course_id: str, data: CourseUpdateRequest, educator: User, db: AsyncSession):
    course = await get_course_by_id(course_id, db)
    if str(course.educator_id) != str(educator.id):
        raise HTTPException(status_code=403, detail="Not your course")
    if data.title is not None:
        course.title = data.title
    if data.description is not None:
        course.description = data.description
    if data.is_paid is not None:
        course.is_paid = data.is_paid
    if data.price is not None:
        course.price = data.price
    if data.thumbnail_url is not None:
        course.thumbnail_url = data.thumbnail_url
    if data.category_id is not None:
        course.category_id = uuid.UUID(data.category_id) if data.category_id else None
    await db.commit()
    await db.refresh(course)
    return course

async def publish_course(course_id: str, educator: User, db: AsyncSession):
    course = await get_course_by_id(course_id, db)
    if str(course.educator_id) != str(educator.id):
        raise HTTPException(status_code=403, detail="Not your course")
    has_content = await db.execute(select(CourseContent.id).where(CourseContent.course_id == course.id).limit(1))
    if not has_content.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Add at least one lesson before publishing")
    course.status = CourseStatus.published
    await db.commit()
    await db.refresh(course)
    return course

async def delete_course(course_id: str, educator: User, db: AsyncSession):
    course = await get_course_by_id(course_id, db)
    if str(course.educator_id) != str(educator.id):
        raise HTTPException(status_code=403, detail="Not your course")
    course.is_deleted = True
    await db.commit()

async def create_section(course_id: str, data: SectionCreateRequest, educator: User, db: AsyncSession):
    course = await get_course_by_id(course_id, db)
    if str(course.educator_id) != str(educator.id):
        raise HTTPException(status_code=403, detail="Not your course")
    section = CourseSection(course_id=course.id, title=data.title, order_index=data.order_index)
    db.add(section)
    await db.commit()
    await db.refresh(section)
    return section

async def get_sections(course_id: str, db: AsyncSession):
    result = await db.execute(
        select(CourseSection).where(CourseSection.course_id == to_uuid(course_id, "Course")).order_by(CourseSection.order_index)
    )
    return result.scalars().all()

async def create_content(course_id: str, section_id: str, data: ContentCreateRequest, educator: User, db: AsyncSession):
    course = await get_course_by_id(course_id, db)
    if str(course.educator_id) != str(educator.id):
        raise HTTPException(status_code=403, detail="Not your course")
    section = (await db.execute(
        select(CourseSection).where(and_(
            CourseSection.id == to_uuid(section_id, "Section"), CourseSection.course_id == course.id
        ))
    )).scalar_one_or_none()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    content = CourseContent(
        section_id=section.id,
        course_id=course.id,
        title=data.title,
        content_type=data.content_type.value,
        content_url=data.content_url,
        duration_seconds=data.duration_seconds,
        order_index=data.order_index,
        is_preview=data.is_preview
    )
    db.add(content)
    await db.commit()
    await db.refresh(content)
    return content

async def enroll_learner(course_id: str, learner: User, db: AsyncSession):
    course = await get_course_by_id(course_id, db)
    if course.status != CourseStatus.published:
        raise HTTPException(status_code=400, detail="Course is not published")
    existing = await db.execute(
        select(Enrollment).where(and_(Enrollment.learner_id == learner.id, Enrollment.course_id == course.id))
    )
    if existing.scalars().first():
        raise HTTPException(status_code=409, detail="Already enrolled")
    enrollment = Enrollment(learner_id=learner.id, course_id=course.id)
    db.add(enrollment)
    course.total_enrollments = (course.total_enrollments or 0) + 1
    await db.commit()
    await db.refresh(enrollment)
    return enrollment

async def get_enrolled_courses(learner: User, db: AsyncSession):
    result = await db.execute(
        select(Course).join(Enrollment, Enrollment.course_id == Course.id).where(
            and_(Enrollment.learner_id == learner.id, Course.is_deleted == False)
        )
    )
    return result.scalars().all()

async def get_categories(db: AsyncSession):
    result = await db.execute(select(Category).order_by(Category.name))
    return result.scalars().all()

async def course_extras(courses, db: AsyncSession, viewer: User = None) -> dict:
    """Educator name, lesson count and the viewer's enrolment for a batch of courses."""
    if not courses:
        return {}
    ids = [c.id for c in courses]
    educators = {
        u.id: u for u in (await db.execute(
            select(User).where(User.id.in_({c.educator_id for c in courses}))
        )).scalars().all()
    }
    lessons = dict((await db.execute(
        select(CourseContent.course_id, func.count(CourseContent.id))
        .where(CourseContent.course_id.in_(ids)).group_by(CourseContent.course_id)
    )).all())
    enrolled = set()
    if viewer is not None:
        enrolled = set((await db.execute(
            select(Enrollment.course_id).where(and_(Enrollment.learner_id == viewer.id, Enrollment.course_id.in_(ids)))
        )).scalars().all())
    out = {}
    for c in courses:
        edu = educators.get(c.educator_id)
        out[c.id] = {
            "educator_name": f"{edu.first_name} {edu.last_name}" if edu else None,
            "educator_avatar_url": edu.avatar_url if edu else None,
            "lesson_count": lessons.get(c.id, 0),
            "is_enrolled": (c.id in enrolled) if viewer is not None else None,
        }
    return out

async def get_course_outline(course_id: str, viewer: User, db: AsyncSession):
    """
    Sections and lessons of a course. Lesson links are only handed to the owning educator,
    enrolled learners, or anyone for lessons marked as a free preview.
    """
    course = await get_course_by_id(course_id, db)
    is_owner = course.educator_id == viewer.id or enum_value(viewer.role) == "admin"
    if course.status != CourseStatus.published and not is_owner:
        raise HTTPException(status_code=404, detail="Course not found")
    enrolled = (await db.execute(
        select(Enrollment.id).where(and_(Enrollment.learner_id == viewer.id, Enrollment.course_id == course.id)).limit(1)
    )).scalar_one_or_none() is not None
    sections = await get_sections(str(course.id), db)
    contents = (await db.execute(
        select(CourseContent).where(CourseContent.course_id == course.id).order_by(CourseContent.order_index)
    )).scalars().all()
    by_section: dict = {}
    for item in contents:
        unlocked = is_owner or enrolled or bool(item.is_preview)
        by_section.setdefault(item.section_id, []).append({
            "id": str(item.id), "section_id": str(item.section_id), "title": item.title,
            "content_type": enum_value(item.content_type),
            "content_url": item.content_url if unlocked else None,
            "duration_seconds": item.duration_seconds, "order_index": item.order_index,
            "is_preview": bool(item.is_preview), "is_locked": not unlocked,
        })
    return course, enrolled, is_owner, [
        {"id": str(s.id), "title": s.title, "order_index": s.order_index, "contents": by_section.get(s.id, [])}
        for s in sections
    ]

async def _owned(course_id: str, educator: User, db: AsyncSession) -> Course:
    course = await get_course_by_id(course_id, db)
    if str(course.educator_id) != str(educator.id):
        raise HTTPException(status_code=403, detail="Not your course")
    return course

async def delete_section(course_id: str, section_id: str, educator: User, db: AsyncSession):
    course = await _owned(course_id, educator, db)
    section = (await db.execute(
        select(CourseSection).where(and_(
            CourseSection.id == to_uuid(section_id, "Section"), CourseSection.course_id == course.id
        ))
    )).scalar_one_or_none()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    for item in (await db.execute(select(CourseContent).where(CourseContent.section_id == section.id))).scalars().all():
        await db.delete(item)
    await db.delete(section)
    await db.commit()

async def delete_content(course_id: str, content_id: str, educator: User, db: AsyncSession):
    course = await _owned(course_id, educator, db)
    item = (await db.execute(
        select(CourseContent).where(and_(
            CourseContent.id == to_uuid(content_id, "Lesson"), CourseContent.course_id == course.id
        ))
    )).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Lesson not found")
    await db.delete(item)
    await db.commit()

async def get_course_learners(course_id: str, educator: User, db: AsyncSession):
    course = await _owned(course_id, educator, db)
    rows = (await db.execute(
        select(User, Enrollment).join(Enrollment, Enrollment.learner_id == User.id)
        .where(Enrollment.course_id == course.id).order_by(Enrollment.enrolled_at.desc())
    )).all()
    return [{
        "id": str(u.id), "name": f"{u.first_name} {u.last_name}", "email": u.email,
        "avatar_url": u.avatar_url, "enrolled_at": e.enrolled_at,
    } for u, e in rows]
