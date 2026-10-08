export type Role = "learner" | "educator" | "admin";

export type User = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  is_email_verified: boolean;
  avatar_url: string | null;
  id_photo_url: string | null;
  bio: string | null;
  institution: string | null;
  created_at: string | null;
};

export type AuthResponse = { user: User; tokens: { access_token: string; refresh_token: string } };

export type Course = {
  id: string;
  educator_id: string;
  title: string;
  slug: string;
  description: string | null;
  thumbnail_url: string | null;
  status: "draft" | "published" | "archived";
  is_paid: boolean;
  price: number;
  currency: string;
  total_enrollments: number;
  educator_name: string | null;
  educator_avatar_url: string | null;
  is_enrolled: boolean | null;
  lesson_count: number;
};

export type Lesson = {
  id: string;
  section_id: string;
  title: string;
  content_type: "video" | "document" | "link";
  content_url: string | null;
  duration_seconds: number | null;
  order_index: number;
  is_preview: boolean;
  is_locked: boolean;
};

export type Section = { id: string; title: string; order_index: number; contents: Lesson[] };
export type Outline = { course: Course; is_enrolled: boolean; is_owner: boolean; sections: Section[] };

export type QuestionType = "mcq" | "msq" | "text";

export type Question = {
  id: string;
  question_type: QuestionType;
  question_text: string;
  marks: number;
  negative_marks: number;
  explanation: string | null;
  difficulty_level: number | null;
  tags: string[] | null;
  is_ai_generated: boolean;
  course_id: string | null;
  options: { id: string; option_text: string; is_correct: boolean; order_index: number }[] | null;
  reference_answer: { reference_text: string; grading_rubric: string | null; max_marks: number } | null;
};

export type Exam = {
  id: string;
  course_id: string;
  course_title: string | null;
  title: string;
  description: string | null;
  instructions: string | null;
  exam_type: "quiz" | "test";
  status: "draft" | "scheduled" | "active" | "completed" | "cancelled";
  duration_minutes: number;
  total_marks: number | null;
  passing_marks: number | null;
  max_attempts: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  show_result_immediately: boolean;
  is_proctored: boolean;
  scheduled_start: string | null;
  scheduled_end: string | null;
  question_count: number;
  attempt_count: number;
};

export type LearnerExam = Exam & {
  window: "open" | "upcoming" | "closed";
  attempts_used: number;
  attempts_left: number;
  in_progress_attempt_id: string | null;
  last_attempt_id: string | null;
  best_percentage: number | null;
};

export type ExamQuestion = {
  id: string;
  exam_id: string;
  question_id: string;
  order_index: number;
  marks_override: number | null;
  question_text: string | null;
  question_type: QuestionType | null;
  marks: number | null;
  difficulty_level: number | null;
};

export type AttemptQuestion = {
  id: string;
  question_type: QuestionType;
  question_text: string;
  marks: number;
  negative_marks: number;
  order_index: number;
  options: { id: string; option_text: string }[] | null;
};

export type AttemptState = {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  duration_minutes: number;
  started_at: string;
  is_proctored: boolean;
  remaining_seconds: number;
  status: string;
  identity_status: string | null;
  questions: AttemptQuestion[];
  saved_responses: { question_id: string; selected_option_ids: string[]; text_response: string | null; is_skipped: boolean }[];
};

export type Citation = { text: string; reason: string; marks: number };

export type ResultResponse = {
  question_id: string;
  order_index: number;
  question_text: string;
  question_type: QuestionType;
  max_marks: number;
  marks_obtained: number | null;
  grade_status: "pending" | "graded" | "reviewed";
  is_skipped: boolean;
  selected_option_ids: string[];
  text_response: string | null;
  options: { id: string; option_text: string; is_correct: boolean | null }[] | null;
  explanation: string | null;
  llm_feedback: string | null;
  llm_citation_highlights: { earned_marks?: Citation[]; lost_marks?: Citation[] } | null;
  manual_override_marks: number | null;
  manual_override_reason: string | null;
};

export type AttemptResult = {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  status: string;
  attempt_number: number;
  total_marks: number | null;
  passing_marks: number | null;
  total_marks_obtained: number | null;
  percentage: number | null;
  is_passed: boolean | null;
  time_taken_seconds: number | null;
  submitted_at: string | null;
  final_trust_score: number | null;
  is_flagged: boolean;
  is_proctored: boolean;
  grading_pending: boolean;
  results_released: boolean;
  responses: ResultResponse[] | null;
};

export type AttemptSummary = {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  status: string;
  attempt_number: number;
  started_at: string;
  submitted_at: string | null;
  time_taken_seconds: number | null;
  total_marks: number | null;
  total_marks_obtained: number | null;
  percentage: number | null;
  is_passed: boolean | null;
  final_trust_score: number | null;
  is_flagged: boolean;
  is_proctored: boolean;
};

export type ProctorResult = {
  alert_type: string | null;
  severity: string | null;
  current_trust_score: number;
  is_flagged: boolean;
  face_count: number | null;
  yaw: number | null;
  pitch: number | null;
  total_alerts: number;
};

export type IdentityCheck = {
  status: "verified" | "mismatch" | "enrolled" | "unavailable";
  match: boolean;
  score: number | null;
  message: string;
  photo_url: string | null;
  identity_token: string;
};

export type EducatorAttempt = {
  attempt_id: string;
  attempt_number: number;
  learner_id: string;
  learner_name: string;
  learner_email: string;
  learner_avatar_url: string | null;
  status: string;
  started_at: string;
  submitted_at: string | null;
  time_taken_seconds: number | null;
  total_marks_obtained: number | null;
  percentage: number | null;
  is_passed: boolean | null;
  final_trust_score: number | null;
  is_flagged: boolean;
  identity_status: string | null;
  alert_count: number;
  pending_grading: number;
};

export type ProctorAlert = {
  id: string;
  alert_type: string;
  severity: "low" | "medium" | "high" | "critical";
  confidence: number | null;
  trust_deduction: number | null;
  snapshot_url: string | null;
  created_at: string;
  offset_seconds: number | null;
};

export type AttemptReview = {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  attempt_number: number;
  status: string;
  started_at: string;
  submitted_at: string | null;
  time_taken_seconds: number | null;
  total_marks: number | null;
  passing_marks: number | null;
  total_marks_obtained: number | null;
  percentage: number | null;
  is_passed: boolean | null;
  is_proctored: boolean;
  final_trust_score: number | null;
  is_flagged: boolean;
  proctor_notes: string | null;
  learner: { id: string; name: string; email: string; avatar_url: string | null; id_photo_url: string | null } | null;
  identity: { status: string | null; photo_url: string | null; match_score: number | null };
  alerts: ProctorAlert[];
  responses: ResultResponse[];
};

export type EducatorOverview = {
  courses: number;
  exams: number;
  questions: number;
  learners: number;
  attempts: number;
  flagged_attempts: number;
  pending_grading: number;
  average_percentage: number | null;
  recent_attempts: {
    attempt_id: string;
    exam_id: string;
    exam_title: string;
    learner_name: string;
    learner_avatar_url: string | null;
    status: string;
    percentage: number | null;
    final_trust_score: number | null;
    is_flagged: boolean;
    started_at: string;
  }[];
};

export type Notification = {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  action_url: string | null;
  created_at: string;
};

export type LiveSession = {
  id: string;
  course_id: string | null;
  course_title: string | null;
  host_educator_id: string;
  host_name: string | null;
  title: string;
  room_id: string;
  scheduled_at: string | null;
  is_active: boolean;
  ended_at: string | null;
  created_at: string;
};

export type GenerationJob = {
  job_id: string;
  status: "pending" | "processing" | "completed" | "failed";
  source_file_name: string | null;
  mcq_count: number;
  msq_count: number;
  text_count: number;
  total_generated: number;
  error_message: string | null;
  created_at: string;
};

export type GeneratedQuestion = {
  id: string;
  job_id: string;
  question_type: QuestionType;
  question_text: string;
  options: { option_text: string; is_correct: boolean }[] | null;
  reference_answer: string | null;
  explanation: string | null;
  difficulty_level: number;
  marks: number;
  is_approved: boolean;
};

export type AdminUser = {
  id: string;
  email: string;
  role: Role;
  first_name: string;
  last_name: string;
  is_active: boolean;
  is_email_verified: boolean;
  avatar_url: string | null;
  last_login_at: string | null;
  created_at: string | null;
};

export type PlatformStats = {
  total_users: number;
  total_learners: number;
  total_educators: number;
  total_admins: number;
  total_courses: number;
  total_exams: number;
  total_exam_attempts: number;
  active_proctor_sessions: number;
  flagged_proctor_sessions: number;
};

export type AuditLog = {
  id: string;
  user_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};
