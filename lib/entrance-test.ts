import { execute, row, rows } from "@/db";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type QuestionType = "mcq" | "matching" | "fill" | "writing" | "speaking";

export type SharedOption = { key: string; text: string };
export type QuestionOption = { key: string; text: string };

const UPLOAD_ROOT = path.join(process.cwd(), "public", "uploads", "entrance-tests");

export async function ensureEntranceTestSchema() {
  await execute(`CREATE TABLE IF NOT EXISTS entrance_exams (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(64) NOT NULL UNIQUE,
    title VARCHAR(255) NOT NULL,
    course_id BIGINT UNSIGNED NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    listening_minutes INT NOT NULL DEFAULT 30,
    reading_minutes INT NOT NULL DEFAULT 35,
    speaking_minutes INT NOT NULL DEFAULT 2,
    note VARCHAR(2000) NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY course_id (course_id),
    KEY status (status)
  )`);
  await execute(`CREATE TABLE IF NOT EXISTS entrance_exam_parts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    exam_id BIGINT UNSIGNED NOT NULL,
    skill VARCHAR(32) NOT NULL DEFAULT 'reading',
    part_number INT NOT NULL DEFAULT 1,
    title VARCHAR(255) NOT NULL DEFAULT '',
    instructions TEXT NOT NULL,
    stimulus TEXT NOT NULL,
    audio_path VARCHAR(500) NOT NULL DEFAULT '',
    image_path VARCHAR(500) NOT NULL DEFAULT '',
    shared_options JSON NOT NULL DEFAULT (JSON_ARRAY()),
    sort_order INT NOT NULL DEFAULT 0,
    KEY exam_id (exam_id)
  )`);
  await execute(`CREATE TABLE IF NOT EXISTS entrance_exam_questions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    part_id BIGINT UNSIGNED NOT NULL,
    question_number INT NOT NULL DEFAULT 1,
    question_type VARCHAR(32) NOT NULL DEFAULT 'mcq',
    prompt TEXT NOT NULL,
    image_path VARCHAR(500) NOT NULL DEFAULT '',
    points INT NOT NULL DEFAULT 1,
    options_json JSON NOT NULL DEFAULT (JSON_ARRAY()),
    correct_answer VARCHAR(255) NOT NULL DEFAULT '',
    min_words INT NOT NULL DEFAULT 0,
    max_words INT NOT NULL DEFAULT 0,
    max_record_seconds INT NOT NULL DEFAULT 120,
    sort_order INT NOT NULL DEFAULT 0,
    KEY part_id (part_id)
  )`);
  await execute(`CREATE TABLE IF NOT EXISTS entrance_test_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    admission_id BIGINT UNSIGNED NOT NULL,
    exam_id BIGINT UNSIGNED NOT NULL,
    student_id BIGINT UNSIGNED NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'in_progress',
    auto_score DECIMAL(8,2) NOT NULL DEFAULT 0,
    manual_score DECIMAL(8,2) NOT NULL DEFAULT 0,
    max_auto_score DECIMAL(8,2) NOT NULL DEFAULT 0,
    started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    submitted_at DATETIME NULL,
    reviewed_at DATETIME NULL,
    reviewed_by VARCHAR(320) NOT NULL DEFAULT '',
    review_note VARCHAR(2000) NOT NULL DEFAULT '',
    UNIQUE KEY admission_attempt (admission_id),
    KEY exam_id (exam_id),
    KEY student_id (student_id),
    KEY status (status)
  )`);
  await execute(`CREATE TABLE IF NOT EXISTS entrance_test_answers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    attempt_id BIGINT UNSIGNED NOT NULL,
    question_id BIGINT UNSIGNED NOT NULL,
    answer_key VARCHAR(16) NOT NULL DEFAULT '',
    answer_text TEXT NOT NULL,
    audio_path VARCHAR(500) NOT NULL DEFAULT '',
    is_correct TINYINT NULL,
    points_awarded DECIMAL(8,2) NOT NULL DEFAULT 0,
    UNIQUE KEY attempt_question (attempt_id, question_id),
    KEY attempt_id (attempt_id)
  )`);
  const courseCol = await row("SHOW COLUMNS FROM courses LIKE 'entrance_exam_id'");
  if (!courseCol) await execute("ALTER TABLE courses ADD COLUMN entrance_exam_id BIGINT UNSIGNED NULL");
  const speakingSecondsCol = await row("SHOW COLUMNS FROM entrance_exams LIKE 'speaking_seconds'");
  const speakingMinutesCol = await row("SHOW COLUMNS FROM entrance_exams LIKE 'speaking_minutes'");
  if (speakingSecondsCol && !speakingMinutesCol) {
    await execute("ALTER TABLE entrance_exams ADD COLUMN speaking_minutes INT NOT NULL DEFAULT 2");
    await execute("UPDATE entrance_exams SET speaking_minutes = GREATEST(1, CEIL(speaking_seconds / 60))");
    await execute("ALTER TABLE entrance_exams DROP COLUMN speaking_seconds");
  }
}

export function normalizeTextAnswer(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function gradeStructuredAnswer(
  questionType: QuestionType,
  correctAnswer: string,
  answerKey: string,
  answerText: string,
  points: number,
) {
  if (questionType === "writing" || questionType === "speaking") {
    return { isCorrect: null as boolean | null, pointsAwarded: 0 };
  }
  if (questionType === "mcq" || questionType === "matching") {
    const expected = String(correctAnswer || "").trim().toUpperCase();
    const given = String(answerKey || "").trim().toUpperCase();
    const ok = expected.length > 0 && given === expected;
    return { isCorrect: ok, pointsAwarded: ok ? points : 0 };
  }
  if (questionType === "fill") {
    const expectedKey = String(correctAnswer || "").trim().toUpperCase();
    const givenKey = String(answerKey || "").trim().toUpperCase();
    if (givenKey && /^[A-Z0-9]$/.test(expectedKey)) {
      const ok = givenKey === expectedKey;
      return { isCorrect: ok, pointsAwarded: ok ? points : 0 };
    }
    const given = normalizeTextAnswer(answerText || answerKey);
    const accepted = String(correctAnswer || "")
      .split("|")
      .map(item => normalizeTextAnswer(item))
      .filter(Boolean);
    const ok = accepted.some(item => item === given);
    return { isCorrect: ok, pointsAwarded: ok ? points : 0 };
  }
  return { isCorrect: false, pointsAwarded: 0 };
}

const AUDIO_MIME_EXT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
};

export function inferMediaExtension(base64: string, fallback = "webm", originalName?: string) {
  const fromData = String(base64).match(/^data:([^;]+);base64,/i);
  if (fromData) {
    const ext = AUDIO_MIME_EXT[fromData[1].toLowerCase()];
    if (ext) return ext;
  }
  const fromName = originalName?.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  if (fromName && ["mp3", "wav", "webm", "ogg", "m4a", "aac"].includes(fromName)) return fromName;
  return fallback;
}

export async function saveBase64Media(subdir: string, filename: string, base64: string) {
  const cleaned = String(base64).replace(/^data:[^;]+;base64,/, "");
  const dir = path.join(UPLOAD_ROOT, subdir);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), Buffer.from(cleaned, "base64"));
  return `/uploads/entrance-tests/${subdir}/${filename}`;
}

export async function loadExamBundle(examId: number, includeAnswers: boolean) {
  const exam = await row<{
    id: number;
    code: string;
    title: string;
    courseId: number | null;
    status: string;
    listeningMinutes: number;
    readingMinutes: number;
    speakingMinutes: number;
    note: string;
  }>(
    "SELECT id,code,title,course_id AS courseId,status,listening_minutes AS listeningMinutes,reading_minutes AS readingMinutes,speaking_minutes AS speakingMinutes,note FROM entrance_exams WHERE id=? LIMIT 1",
    [examId],
  );
  if (!exam) return null;
  const parts = await rows<{
    id: number;
    examId: number;
    skill: string;
    partNumber: number;
    title: string;
    instructions: string;
    stimulus: string;
    audioPath: string;
    imagePath: string;
    sharedOptions: string | SharedOption[];
    sortOrder: number;
  }>(
    "SELECT id,exam_id AS examId,skill,part_number AS partNumber,title,instructions,stimulus,audio_path AS audioPath,image_path AS imagePath,shared_options AS sharedOptions,sort_order AS sortOrder FROM entrance_exam_parts WHERE exam_id=? ORDER BY sort_order,id",
    [examId],
  );
  const partIds = parts.map(part => Number(part.id));
  const questions = partIds.length
    ? await rows<{
        id: number;
        partId: number;
        questionNumber: number;
        questionType: QuestionType;
        prompt: string;
        imagePath: string;
        points: number;
        optionsJson: string | QuestionOption[];
        correctAnswer: string;
        minWords: number;
        maxWords: number;
        maxRecordSeconds: number;
        sortOrder: number;
      }>(
        `SELECT id,part_id AS partId,question_number AS questionNumber,question_type AS questionType,prompt,image_path AS imagePath,points,options_json AS optionsJson,correct_answer AS correctAnswer,min_words AS minWords,max_words AS maxWords,max_record_seconds AS maxRecordSeconds,sort_order AS sortOrder FROM entrance_exam_questions WHERE part_id IN (${partIds.map(() => "?").join(",")}) ORDER BY sort_order,id`,
        partIds,
      )
    : [];
  const questionRows = questions.map(question => ({
    id: Number(question.id),
    partId: Number(question.partId),
    questionNumber: Number(question.questionNumber),
    questionType: question.questionType,
    prompt: question.prompt,
    imagePath: question.imagePath,
    points: Number(question.points) || 1,
    options: typeof question.optionsJson === "string" ? JSON.parse(question.optionsJson || "[]") : (question.optionsJson ?? []),
    correctAnswer: includeAnswers ? String(question.correctAnswer ?? "") : "",
    minWords: Number(question.minWords) || 0,
    maxWords: Number(question.maxWords) || 0,
    maxRecordSeconds: Number(question.maxRecordSeconds) || 120,
    sortOrder: Number(question.sortOrder) || 0,
  }));
  return {
    ...exam,
    id: Number(exam.id),
    courseId: exam.courseId == null ? null : Number(exam.courseId),
    listeningMinutes: Number(exam.listeningMinutes) || 30,
    readingMinutes: Number(exam.readingMinutes) || 35,
    speakingMinutes: Number(exam.speakingMinutes) || 2,
    parts: parts.map(part => ({
      id: Number(part.id),
      examId: Number(part.examId),
      skill: part.skill,
      partNumber: Number(part.partNumber),
      title: part.title,
      instructions: part.instructions,
      stimulus: part.stimulus,
      audioPath: part.audioPath,
      imagePath: part.imagePath,
      sharedOptions: typeof part.sharedOptions === "string" ? JSON.parse(part.sharedOptions || "[]") : (part.sharedOptions ?? []),
      sortOrder: Number(part.sortOrder) || 0,
      questions: questionRows.filter(question => question.partId === Number(part.id)),
    })),
  };
}