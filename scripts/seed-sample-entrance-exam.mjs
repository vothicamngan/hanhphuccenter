/**
 * Đề mẫu theo hình ảnh đã soạn (Hanh Phuc Center — Starters/placement):
 * - Reading Part 2: Matching People ↔ Places A–G (câu 6–10)
 * - Reading: đoạn Mia + điền từ chọn A/B/C (câu 16–20)
 * - Listening Part 1: một file, 5 câu MCQ (mẫu Starters)
 * Chạy: pnpm db:seed-entrance-sample
 */
import { createConnection } from "mysql2/promise";
import { updateSchema } from "./init-mysql.mjs";

const SAMPLE_CODE = "DE-HPC-STARTERS-MẪU";

function mcq(n, prompt, answer, options) {
  return { questionNumber: n, questionType: "mcq", prompt, points: 1, options, correctAnswer: answer };
}

function fillChoice(n, answer, options) {
  return { questionNumber: n, questionType: "fill", prompt: "", points: 1, options, correctAnswer: answer };
}

function matching(n, prompt, answer) {
  return { questionNumber: n, questionType: "matching", prompt, points: 1, options: [], correctAnswer: answer };
}

/** Nội dung khớp hình PART 2 — Matching */
const READING_MATCHING = {
  skill: "reading",
  partNumber: 2,
  title: "PART 2 — Matching",
  instructions:
    "Questions 6–10. Read the descriptions. Match each person (6–10) with the correct place (A–G). There are TWO extra places. (5 marks)",
  stimulus: "",
  sharedOptions: [
    { key: "A", text: "The library – You can read books and do your homework here." },
    { key: "B", text: "The kitchen – People cook and prepare food here." },
    { key: "C", text: "The bedroom – You sleep and keep your clothes here." },
    { key: "D", text: "The living room – Families watch TV and talk here." },
    { key: "E", text: "The classroom – Students learn and keep their school things here." },
    { key: "F", text: "The bathroom – You wash your face and brush your teeth here." },
    { key: "G", text: "The garden – You can play outside and see flowers here." },
  ],
  questions: [
    matching(6, "Ben wants to find a book about dinosaurs.", "A"),
    matching(7, "Anna is making lunch for her family.", "B"),
    matching(8, "Tom is tired. He wants to sleep and put on his pyjamas.", "C"),
    matching(9, "Lucy has a maths lesson with her classmates.", "E"),
    matching(10, "Jack wants to watch a film with his parents.", "D"),
  ],
};

/** Nội dung khớp hình đoạn Mia — Complete the text */
const MIA_STIMULUS = `Hello! My name is Mia and I'm eleven years old. I live (16) _____ a house with my family. There (17) _____ four people in my family. My brother is called Leo. He (18) _____ got a red bike and I've got a yellow one. Our bikes are (19) _____ the garage. My favourite room is my bedroom because I can read books and listen (20) _____ music there.`;

const READING_CLOZE = {
  skill: "reading",
  partNumber: 3,
  title: "Complete the text",
  instructions: "Questions 16–20. Read the text. Choose A, B or C for each gap.",
  stimulus: MIA_STIMULUS,
  sharedOptions: [],
  questions: [
    fillChoice(16, "A", [
      { key: "A", text: "in" },
      { key: "B", text: "on" },
      { key: "C", text: "at" },
    ]),
    fillChoice(17, "C", [
      { key: "A", text: "am" },
      { key: "B", text: "is" },
      { key: "C", text: "are" },
    ]),
    fillChoice(18, "B", [
      { key: "A", text: "have" },
      { key: "B", text: "has" },
      { key: "C", text: "is" },
    ]),
    fillChoice(19, "B", [
      { key: "A", text: "under" },
      { key: "B", text: "in" },
      { key: "C", text: "between" },
    ]),
    fillChoice(20, "A", [
      { key: "A", text: "to" },
      { key: "B", text: "at" },
      { key: "C", text: "for" },
    ]),
  ],
};

/** Listening — một audio, 5 MCQ (mẫu Starters đã thảo luận) */
const LISTENING_MCQ = {
  skill: "listening",
  partNumber: 1,
  title: "Part 1 — Listen and choose",
  instructions: "Questions 1–5. You will hear a conversation. Choose A, B or C.",
  stimulus: "",
  sharedOptions: [],
  questions: [
    mcq(1, "What has the boy got?", "A", [
      { key: "A", text: "only a camera" },
      { key: "B", text: "a camera and a bag" },
      { key: "C", text: "a phone and a bag" },
    ]),
    mcq(2, "Where are they?", "B", [
      { key: "A", text: "at school" },
      { key: "B", text: "in the park" },
      { key: "C", text: "at home" },
    ]),
    mcq(3, "What is the girl doing?", "B", [
      { key: "A", text: "reading" },
      { key: "B", text: "taking a photo" },
      { key: "C", text: "playing football" },
    ]),
    mcq(4, "What colour is the bag?", "C", [
      { key: "A", text: "blue" },
      { key: "B", text: "green" },
      { key: "C", text: "red" },
    ]),
    mcq(5, "Who is talking?", "B", [
      { key: "A", text: "a teacher and students" },
      { key: "B", text: "two friends" },
      { key: "C", text: "a mother and son" },
    ]),
  ],
};

const SPEAKING = {
  skill: "speaking",
  partNumber: 1,
  title: "Speaking",
  instructions: "Answer the questions. Record your answers.",
  stimulus: "",
  sharedOptions: [],
  questions: [
    { questionNumber: 1, questionType: "speaking", prompt: "What is your name? How old are you?", points: 2, options: [], correctAnswer: "", minWords: 0, maxWords: 0, maxRecordSeconds: 90 },
    { questionNumber: 2, questionType: "speaking", prompt: "What is your favourite room at home? Why?", points: 2, options: [], correctAnswer: "", minWords: 0, maxWords: 0, maxRecordSeconds: 120 },
  ],
};

async function insertPart(connection, examId, part, sortOrder) {
  const [result] = await connection.execute(
    `INSERT INTO entrance_exam_parts (exam_id, skill, part_number, title, instructions, stimulus, audio_path, shared_options, sort_order)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [examId, part.skill, part.partNumber, part.title, part.instructions, part.stimulus, "", JSON.stringify(part.sharedOptions ?? []), sortOrder],
  );
  const partId = result.insertId;
  for (const q of part.questions) {
    await connection.execute(
      `INSERT INTO entrance_exam_questions (part_id, question_number, question_type, prompt, points, options_json, correct_answer, min_words, max_words, max_record_seconds, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        partId,
        q.questionNumber,
        q.questionType,
        q.prompt ?? "",
        q.points ?? 1,
        JSON.stringify(q.options ?? []),
        q.correctAnswer ?? "",
        q.minWords ?? 0,
        q.maxWords ?? 0,
        q.maxRecordSeconds ?? 0,
        q.questionNumber,
      ],
    );
  }
  return partId;
}

async function deleteExamByCode(connection, code) {
  const [rows] = await connection.query("SELECT id FROM entrance_exams WHERE code=? LIMIT 1", [code]);
  if (!rows.length) return;
  const id = rows[0].id;
  const [parts] = await connection.query("SELECT id FROM entrance_exam_parts WHERE exam_id=?", [id]);
  const partIds = parts.map(p => p.id);
  if (partIds.length) {
    await connection.query(`DELETE FROM entrance_exam_questions WHERE part_id IN (${partIds.map(() => "?").join(",")})`, partIds);
  }
  await connection.query("DELETE FROM entrance_exam_parts WHERE exam_id=?", [id]);
  await connection.query("UPDATE courses SET entrance_exam_id=NULL WHERE entrance_exam_id=?", [id]);
  await connection.query("DELETE FROM entrance_exams WHERE id=?", [id]);
}

async function main() {
  const connectionUrl = process.env.MYSQL_ADMIN_URL || process.env.MYSQL_URL;
  if (!connectionUrl) {
    console.error("Cần MYSQL_URL trong .env.local");
    process.exit(1);
  }
  const force = process.argv.includes("--force");

  await updateSchema();
  const connection = await createConnection(connectionUrl);
  try {
    const [existing] = await connection.query("SELECT id FROM entrance_exams WHERE code=? LIMIT 1", [SAMPLE_CODE]);
    if (existing.length > 0 && !force) {
      console.log(`Đề «theo hình ảnh» đã có (${SAMPLE_CODE}, id ${existing[0].id}). Chạy lại với --force để tạo mới.`);
      return;
    }
    if (existing.length > 0 && force) await deleteExamByCode(connection, SAMPLE_CODE);

    const note = [
      "Đề mẫu theo hình PART 2 Matching (Places A–G, câu 6–10) và đoạn Mia điền từ (16–20).",
      "Nghe Part 1: tải một file audio cho 5 câu trắc nghiệm trong mục Đề test đầu vào.",
    ].join(" ");

    const [examResult] = await connection.execute(
      `INSERT INTO entrance_exams (code, title, course_id, status, listening_minutes, reading_minutes, speaking_minutes, note)
       VALUES (?,?,NULL,'active',?,?,?,?)`,
      [SAMPLE_CODE, "Đề đầu vào mẫu — Matching + Mia (theo hình)", 15, 20, 5, note],
    );
    const examId = examResult.insertId;
    let order = 0;
    await insertPart(connection, examId, LISTENING_MCQ, order++);
    await insertPart(connection, examId, READING_MATCHING, order++);
    await insertPart(connection, examId, READING_CLOZE, order++);
    await insertPart(connection, examId, SPEAKING, order++);

    const [counts] = await connection.query(
      `SELECT (SELECT COUNT(*) FROM entrance_exam_parts WHERE exam_id=?) AS parts,
              (SELECT COUNT(*) FROM entrance_exam_questions q JOIN entrance_exam_parts p ON p.id=q.part_id WHERE p.exam_id=?) AS questions`,
      [examId, examId],
    );
    console.log(`Đã tạo đề theo hình ảnh: id=${examId}, code=${SAMPLE_CODE}`);
    console.log(`  ${counts[0].parts} phần · ${counts[0].questions} câu`);
    console.log("Mở Đề test đầu vào → gắn vào khóa học → tải file nghe Part 1.");
  } finally {
    await connection.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});