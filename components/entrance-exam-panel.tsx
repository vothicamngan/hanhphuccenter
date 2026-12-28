"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { BookOpenCheck, ChevronLeft, Headphones, Mic, Pencil, Plus, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { entranceMediaSrc } from "@/lib/entrance-media";

type ExamRow = { id: number; code: string; title: string; status: string; partCount: number; questionCount: number; linkedCourseCount: number };
type ExamBundle = {
  id: number;
  code: string;
  title: string;
  status: string;
  listeningMinutes: number;
  readingMinutes: number;
  speakingMinutes: number;
  note: string;
  parts: Array<{
    id: number;
    skill: string;
    partNumber: number;
    title: string;
    instructions: string;
    stimulus: string;
    audioPath: string;
    sharedOptions: Array<{ key: string; text: string }>;
    questions: Array<{
      id: number;
      questionNumber: number;
      questionType: string;
      prompt: string;
      points: number;
      options: Array<{ key: string; text: string }>;
      correctAnswer: string;
      minWords: number;
      maxWords: number;
      maxRecordSeconds: number;
    }>;
  }>;
};

const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none focus:border-[#c77682]";
const label = "grid gap-1 text-xs font-semibold text-[#6c5962]";
const questionTypes = [
  { value: "mcq", label: "Trắc nghiệm A/B/C" },
  { value: "matching", label: "Ghép đáp án (A–G)" },
  { value: "fill", label: "Điền từ (chọn A/B/C hoặc gõ chữ)" },
  { value: "writing", label: "Viết (chấm tay)" },
  { value: "speaking", label: "Nói (ghi âm)" },
];

async function request<T>(url: string, init?: RequestInit) {
  const wpConfig = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = wpConfig ? `${wpConfig.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const response = await fetch(endpoint, { headers: { "Content-Type": "application/json", ...(wpConfig ? { "X-WP-Nonce": wpConfig.nonce } : {}), ...(init?.headers ?? {}) }, cache: "no-store", ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const wpMessage = typeof body.message === "string" ? body.message : "";
    throw new Error((typeof body.error === "string" ? body.error : "") || wpMessage || "Không thể xử lý yêu cầu.");
  }
  return body as T;
}

function formatOptionLines(options: Array<{ key: string; text: string }>) {
  return options.map(option => `${option.key}. ${option.text}`).join("\n");
}

function parseOptionLines(value: string) {
  return value
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const match = line.match(/^([A-Za-z0-9]+)[.|)]\s*(.+)$/u);
      if (match) return { key: match[1].toUpperCase(), text: match[2].trim() };
      const pipe = line.indexOf("|");
      if (pipe > 0) return { key: line.slice(0, pipe).trim().toUpperCase(), text: line.slice(pipe + 1).trim() };
      return { key: "", text: line };
    })
    .filter(item => item.key && item.text);
}

export default function EntranceExamPanel({ canManage }: { canManage: boolean }) {
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [selectedId, setSelectedId] = useState(0);
  const [bundle, setBundle] = useState<ExamBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState(0);

  const nextPartNumber = (bundle?.parts.length ?? 0) + 1;

  const reloadList = useCallback(async () => {
    const examData = await request<{ exams: ExamRow[] }>("/api/entrance-exams");
    setExams(examData.exams);
  }, []);

  const loadExam = useCallback(async (id: number) => {
    if (!id) { setBundle(null); return; }
    const data = await request<{ exam: ExamBundle }>(`/api/entrance-exams?examId=${id}`);
    setBundle(data.exam);
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      setError("");
      try { await reloadList(); } catch (e) {
        const message = e instanceof Error ? e.message : "Không tải được danh sách đề.";
        setError(message.includes("rest_no_route") || message.includes("No route") ? "Máy chủ chưa cập nhật API đề test. Chạy lại build/deploy hoặc cập nhật plugin WordPress." : message);
      }
      finally { setLoading(false); }
    })();
  }, [reloadList]);

  useEffect(() => {
    if (selectedId) void loadExam(selectedId).catch(e => setError(e instanceof Error ? e.message : "Không tải được đề."));
  }, [selectedId, loadExam]);

  async function createExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const result = await request<{ id: number }>("/api/entrance-exams", {
        method: "POST",
        body: JSON.stringify({
          title: data.title,
          listeningMinutes: Number(data.listeningMinutes || 30),
          readingMinutes: Number(data.readingMinutes || 35),
          speakingMinutes: Number(data.speakingMinutes || data.speakingSeconds || 2),
          note: data.note,
        }),
      });
      setCreateOpen(false);
      await reloadList();
      setSelectedId(result.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được đề.");
    } finally { setBusy(false); }
  }

  async function saveExamMeta(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bundle || !canManage) return;
    setBusy(true);
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await request("/api/entrance-exams", {
        method: "PATCH",
        body: JSON.stringify({
          action: "update_exam",
          id: bundle.id,
          title: data.title,
          status: data.status,
          listeningMinutes: Number(data.listeningMinutes),
          readingMinutes: Number(data.readingMinutes),
          speakingMinutes: Number(data.speakingMinutes || data.speakingSeconds || 2),
          note: data.note,
        }),
      });
      await reloadList();
      await loadExam(bundle.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được đề.");
    } finally { setBusy(false); }
  }

  async function addPartBundle(
    event: FormEvent<HTMLFormElement>,
    skill: string,
    questionRows: DraftQuestion[],
    audioFile: File | null,
    sharedOptionsText: string,
  ) {
    event.preventDefault();
    if (!bundle || !canManage) return;
    if (skill === "listening" && !audioFile) { setError("Phần nghe cần một file audio cho tất cả câu hỏi."); return; }
    if (!questionRows.some(row => rowCountsAsQuestion(row))) { setError("Thêm ít nhất một câu (điền từ chỉ cần số câu + A/B/C)."); return; }
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const questions = questionRows
        .filter(row => rowCountsAsQuestion(row))
        .map((row, index) => ({
          questionNumber: row.questionNumber || index + 1,
          questionType: skill === "listening" ? "mcq" : row.questionType,
          prompt: row.prompt.trim(),
          points: row.points || 1,
          options: row.questionType === "mcq" || row.questionType === "fill" || skill === "listening" ? parseOptionLines(row.optionsText) : [],
          correctAnswer: row.correctAnswer.trim(),
          minWords: row.minWords || 0,
          maxWords: row.maxWords || 0,
          maxRecordSeconds: row.maxRecordSeconds || 120,
        }));
      const payload: Record<string, unknown> = {
        action: "add_part_bundle",
        examId: bundle.id,
        skill,
        partNumber: Number(data.partNumber || nextPartNumber),
        title: data.title,
        instructions: data.instructions,
        stimulus: data.stimulus,
        sharedOptions: parseOptionLines(sharedOptionsText),
        questions,
      };
      if (skill === "listening" && audioFile) {
        payload.audioData = await readFileAsDataUrl(audioFile);
        payload.audioFileName = audioFile.name;
      }
      await request("/api/entrance-exams", { method: "POST", body: JSON.stringify(payload) });
      await loadExam(bundle.id);
      await reloadList();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được phần thi.");
    } finally { setBusy(false); }
  }

  async function savePartMeta(partId: number, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true);
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await request("/api/entrance-exams", {
        method: "PATCH",
        body: JSON.stringify({
          action: "update_part",
          id: partId,
          skill: data.skill,
          partNumber: Number(data.partNumber || 1),
          title: data.title,
          instructions: data.instructions,
          stimulus: data.stimulus,
          sharedOptions: parseOptionLines(String(data.sharedOptions || "")),
        }),
      });
      if (bundle) await loadExam(bundle.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được phần thi.");
    } finally { setBusy(false); }
  }

  async function saveQuestionMeta(questionId: number, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true);
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await request("/api/entrance-exams", {
        method: "PATCH",
        body: JSON.stringify({
          action: "update_question",
          id: questionId,
          questionNumber: Number(data.questionNumber || 1),
          questionType: data.questionType,
          prompt: data.prompt,
          points: Number(data.points || 1),
          options: parseOptionLines(String(data.options || "")),
          correctAnswer: data.correctAnswer,
          minWords: Number(data.minWords || 0),
          maxWords: Number(data.maxWords || 0),
          maxRecordSeconds: Number(data.maxRecordSeconds || 120),
        }),
      });
      setEditingQuestionId(0);
      if (bundle) await loadExam(bundle.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được câu hỏi.");
    } finally { setBusy(false); }
  }

  async function uploadPartAudio(partId: number, file: File) {
    if (!canManage) return;
    setBusy(true);
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Không đọc được file audio."));
        reader.readAsDataURL(file);
      });
      await request("/api/entrance-exams", { method: "POST", body: JSON.stringify({ action: "upload_part_audio", partId, audioData: base64, originalName: file.name }) });
      if (bundle) await loadExam(bundle.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải audio lên.");
    } finally { setBusy(false); }
  }

  async function addQuestion(partId: number, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true);
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const partSkill = bundle?.parts.find(p => p.id === partId)?.skill;
    const questionType = partSkill === "listening" ? "mcq" : String(data.questionType || "mcq");
    const prompt = String(data.prompt ?? "").trim();
    const options = parseOptionLines(String(data.options || ""));
    if (!prompt && !(questionType === "fill" && options.length > 0)) {
      setError("Nhập câu hỏi, hoặc điền từ với bộ A/B/C (không bắt buộc câu hỏi).");
      setBusy(false);
      return;
    }
    try {
      await request("/api/entrance-exams", {
        method: "POST",
        body: JSON.stringify({
          action: "add_question",
          partId,
          questionNumber: Number(data.questionNumber || 1),
          questionType,
          prompt,
          points: Number(data.points || 1),
          options,
          correctAnswer: data.correctAnswer,
          minWords: Number(data.minWords || 0),
          maxWords: Number(data.maxWords || 0),
          maxRecordSeconds: Number(data.maxRecordSeconds || 120),
        }),
      });
      event.currentTarget.reset();
      if (bundle) await loadExam(bundle.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thêm được câu hỏi.");
    } finally { setBusy(false); }
  }

  async function deleteExam(id: number) {
    if (!canManage || !confirm("Xóa đề thi và toàn bộ câu hỏi?")) return;
    setBusy(true);
    try {
      await request("/api/entrance-exams", { method: "DELETE", body: JSON.stringify({ id }) });
      setSelectedId(0);
      setBundle(null);
      await reloadList();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xóa được đề.");
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      {error && <p className="rounded-xl border border-[#f0c6cc] bg-[#fff4f4] px-4 py-3 text-sm text-[#a23848]">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eee7ea] bg-white p-4">
        <div className="flex items-center gap-2">
          <BookOpenCheck size={18} className="text-[#871827]" />
          <div>
            <h2 className="font-bold">Đề test đầu vào</h2>
            <p className="text-xs text-[#96848d]">Soạn đề độc lập theo phần (nghe / đọc / nói). Gắn đề vào khóa tại mục Khóa học.</p>
          </div>
        </div>
        <div className="flex gap-2">
          {canManage && <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex h-10 items-center gap-1 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white"><Plus size={14} /> Tạo đề mới</button>}
          <button type="button" aria-label="Tải lại" onClick={() => void reloadList()} className="grid size-10 place-items-center rounded-lg border border-[#eadfe4]"><RefreshCw size={14} /></button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <section className="rounded-2xl border border-[#eee7ea] bg-white p-3">
          <p className="px-2 py-1 text-[10px] font-bold tracking-wider text-[#9b8790]">DANH SÁCH ĐỀ</p>
          {loading ? <p className="p-3 text-sm text-[#887780]">Đang tải…</p> : exams.length === 0 ? <p className="p-3 text-sm text-[#887780]">Chưa có đề.</p> : (
            <ul className="space-y-1">
              {exams.map(row => (
                <li key={row.id}>
                  <button type="button" onClick={() => setSelectedId(row.id)} className={`w-full rounded-lg px-3 py-2.5 text-left text-sm ${selectedId === row.id ? "bg-[#f8e8eb] font-semibold text-[#871827]" : "hover:bg-[#fbf7f9]"}`}>
                    <span className="block">{row.title}</span>
                    <span className="mt-0.5 block text-[10px] text-[#9b8991]">{row.code} · {row.partCount} phần · {row.questionCount} câu{Number(row.linkedCourseCount) > 0 ? ` · ${row.linkedCourseCount} khóa đang dùng` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-h-64 rounded-2xl border border-[#eee7ea] bg-white p-5">
          {!bundle ? (
            <p className="text-sm text-[#887780]">Chọn một đề để soạn nội dung hoặc tạo đề mới.</p>
          ) : (
            <div className="space-y-6">
              <ExamMetaForm bundle={bundle} canManage={canManage} busy={busy} onSave={saveExamMeta} onBack={() => setSelectedId(0)} onDelete={() => void deleteExam(bundle.id)} />
              {canManage && (
                <PartBundleCreateForm
                  key={`${bundle.id}-${bundle.parts.length}`}
                  busy={busy}
                  nextPartNumber={nextPartNumber}
                  onSubmit={addPartBundle}
                />
              )}
              {bundle.parts.map(part => (
                <article key={part.id} className="rounded-xl border border-[#eee7ea] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-bold text-[#30232a]">{part.skill.toUpperCase()} · Part {part.partNumber}{part.title ? ` · ${part.title}` : ""}</h3>
                  </div>
                  {canManage && (
                    <p className="mt-2 text-xs font-bold text-[#6c5962]">{part.questions.length} câu hỏi trong phần này</p>
                  )}
                  {part.skill === "listening" && canManage && (
                    <div className="mt-3 space-y-3 rounded-lg border border-[#f0e8eb] bg-[#fffbfc] p-3">
                      <p className="flex items-center gap-2 text-xs font-bold text-[#871827]"><Headphones size={14} /> Một file nghe cho tất cả câu bên dưới</p>
                      <form onSubmit={e => void savePartMeta(part.id, e)} className="space-y-2">
                        <input type="hidden" name="skill" value="listening" />
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className={label}>Số part<input name="partNumber" type="number" min={1} defaultValue={part.partNumber} className={input} /></label>
                          <label className={label}>Tiêu đề<input name="title" defaultValue={part.title} className={input} /></label>
                        </div>
                        <label className={label}>Hướng dẫn<textarea name="instructions" rows={2} defaultValue={part.instructions} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" /></label>
                        <input type="hidden" name="stimulus" value="" />
                        <input type="hidden" name="sharedOptions" value="" />
                        <button type="submit" disabled={busy} className="rounded-lg border border-[#871827] px-3 py-1.5 text-xs font-semibold text-[#871827]">Lưu hướng dẫn phần nghe</button>
                      </form>
                      <ListeningAudioUploadZone
                        headline={part.audioPath ? "Đổi file nghe" : "Tải file nghe cho phần này"}
                        hint="MP3, M4A, WAV, WEBM… — một file dùng chung cho mọi câu bên dưới"
                        selectedName={part.audioPath ? "Đã có file trên máy chủ" : null}
                        onPick={file => { if (file) void uploadPartAudio(part.id, file); }}
                      />
                      {part.audioPath && <audio controls preload="metadata" src={entranceMediaSrc(part.audioPath)} className="mt-2 w-full max-w-lg" />}
                    </div>
                  )}
                  {part.skill !== "listening" && part.audioPath && <audio controls preload="metadata" src={entranceMediaSrc(part.audioPath)} className="mt-2 max-w-xs" />}
                  {part.skill === "listening" && !canManage && part.instructions && <p className="mt-2 text-xs text-[#75646c]">{part.instructions}</p>}
                  {part.skill === "listening" && !canManage && part.audioPath && <audio controls preload="metadata" src={entranceMediaSrc(part.audioPath)} className="mt-2 w-full max-w-md" />}
                  {part.skill !== "listening" && part.instructions && <p className="mt-2 text-xs text-[#75646c]">{part.instructions}</p>}
                  {part.stimulus && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-[#fcfafb] p-3 text-sm">{part.stimulus}</pre>}
                  {part.sharedOptions.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs">{part.sharedOptions.map(o => <li key={o.key}><strong>{o.key}.</strong> {o.text}</li>)}</ul>
                  )}
                  <ol className="mt-4 space-y-3">
                    {part.questions.map(q => (
                      <li key={q.id} className="rounded-lg border border-[#f0eaed] p-3 text-sm">
                        {editingQuestionId === q.id && canManage ? (
                          <form onSubmit={e => void saveQuestionMeta(q.id, e)} className="space-y-2">
                            <p className="text-xs font-bold text-[#6c5962]">Sửa câu hỏi</p>
                            <input type="hidden" name="questionType" value={q.questionType} />
                            <div className="grid gap-2 sm:grid-cols-3">
                              <label className={label}>Số câu<input name="questionNumber" type="number" min={1} defaultValue={q.questionNumber} className={input} /></label>
                              <label className={label}>Điểm<input name="points" type="number" min={1} defaultValue={q.points} className={input} /></label>
                              <label className={label}>Đáp án đúng<input name="correctAnswer" defaultValue={q.correctAnswer} className={input} /></label>
                            </div>
                            {q.questionType !== "fill" && (
                              <label className={label}>Câu hỏi<textarea name="prompt" required rows={2} defaultValue={q.prompt} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" /></label>
                            )}
                            {q.questionType === "fill" && <input type="hidden" name="prompt" value={q.prompt} />}
                            {(q.questionType === "mcq" || q.questionType === "fill") && (
                              <label className={label}>Lựa chọn A/B/C (điền từ dạng chọn — mỗi dòng A. …)<textarea name="options" rows={3} defaultValue={formatOptionLines(q.options)} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 font-mono text-xs" /></label>
                            )}
                            {q.questionType !== "mcq" && q.questionType !== "fill" && <input type="hidden" name="options" value="" />}
                            <input type="hidden" name="minWords" value={q.minWords} />
                            <input type="hidden" name="maxWords" value={q.maxWords} />
                            <input type="hidden" name="maxRecordSeconds" value={q.maxRecordSeconds} />
                            <div className="flex gap-2">
                              <button type="submit" disabled={busy} className="rounded-lg bg-[#871827] px-3 py-1.5 text-xs font-semibold text-white">Lưu câu</button>
                              <button type="button" onClick={() => setEditingQuestionId(0)} className="rounded-lg border px-3 py-1.5 text-xs text-[#76636d]">Hủy</button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="font-semibold">
                                {q.questionType === "fill" && !q.prompt.trim()
                                  ? `${q.questionNumber}. Chọn đáp án · ${q.points} điểm`
                                  : `Câu ${q.questionNumber} · ${questionTypes.find(t => t.value === q.questionType)?.label ?? q.questionType} · ${q.points} điểm`}
                              </p>
                              {canManage && <button type="button" onClick={() => setEditingQuestionId(q.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#871827]"><Pencil size={12} /> Sửa</button>}
                            </div>
                            {q.prompt.trim() && <p className="mt-1 text-[#5b4650]">{q.prompt}</p>}
                            {q.options.length > 0 && <p className="mt-1 text-xs text-[#887780]">{q.options.map(o => `${o.key}. ${o.text}`).join(" · ")}</p>}
                            {canManage && q.correctAnswer && <p className="mt-1 text-xs font-semibold text-[#347958]">Đáp án: {q.correctAnswer}</p>}
                          </>
                        )}
                      </li>
                    ))}
                  </ol>
                  {canManage && (
                    <form onSubmit={e => void addQuestion(part.id, e)} className="mt-4 space-y-2 rounded-lg bg-[#fcfafb] p-3">
                      <p className="text-xs font-bold text-[#6c5962]">{part.skill === "listening" ? "Thêm câu vào cùng file nghe" : "Thêm câu hỏi"}</p>
                      {part.skill === "listening" && <input type="hidden" name="questionType" value="mcq" />}
                      <div className="grid gap-2 sm:grid-cols-4">
                        <label className={label}>Số câu<input name="questionNumber" type="number" min={1} defaultValue={(part.questions.at(-1)?.questionNumber ?? 0) + 1} className={input} /></label>
                        {part.skill !== "listening" && (
                          <label className={label}>Loại<select name="questionType" className={input} defaultValue="mcq">{questionTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
                        )}
                        <label className={label}>Điểm<input name="points" type="number" min={1} defaultValue={1} className={input} /></label>
                        <label className={label}>Đáp án đúng<input name="correctAnswer" className={input} placeholder="A" /></label>
                      </div>
                      <label className={label}>Câu hỏi (điền từ chọn A/B/C có thể để trống)<textarea name="prompt" rows={2} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" placeholder="Bỏ trống nếu chỉ có số câu + đáp án bên dưới" /></label>
                      <label className={label}>Lựa chọn A/B/C (mỗi dòng A. …)<textarea name="options" required={part.skill === "listening"} rows={3} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 font-mono text-xs" placeholder={"A. only a camera\nB. a camera and a bag\nC. a phone and a bag"} /></label>
                      {part.skill !== "listening" && (
                        <div className="grid gap-2 sm:grid-cols-3">
                          <label className={label}>Từ tối thiểu<input name="minWords" type="number" className={input} /></label>
                          <label className={label}>Từ tối đa<input name="maxWords" type="number" className={input} /></label>
                          <label className={label}>Giới hạn ghi âm (giây)<input name="maxRecordSeconds" type="number" defaultValue={120} className={input} /></label>
                        </div>
                      )}
                      {part.skill === "listening" && (
                        <>
                          <input type="hidden" name="minWords" value="0" />
                          <input type="hidden" name="maxWords" value="0" />
                          <input type="hidden" name="maxRecordSeconds" value="0" />
                        </>
                      )}
                      <button type="submit" disabled={busy} className="rounded-lg border border-[#871827] px-3 py-1.5 text-xs font-semibold text-[#871827]">Thêm câu</button>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#24151d]/40 p-4" onMouseDown={e => { if (e.target === e.currentTarget) setCreateOpen(false); }}>
          <form onSubmit={createExam} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between"><h3 className="font-bold">Tạo đề test</h3><button type="button" onClick={() => setCreateOpen(false)}><X size={18} /></button></div>
            <label className={label}>Tên đề<input name="title" required className={input} placeholder="VD: Starters placement test" /></label>
            <div className="grid grid-cols-3 gap-2">
              <label className={label}>Nghe (phút)<input name="listeningMinutes" type="number" defaultValue={30} className={input} /></label>
              <label className={label}>Đọc (phút)<input name="readingMinutes" type="number" defaultValue={35} className={input} /></label>
              <label className={label}>Nói (phút)<input name="speakingMinutes" type="number" min={1} defaultValue={2} className={input} /></label>
            </div>
            <label className={label}>Ghi chú<textarea name="note" rows={2} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" /></label>
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-[#871827] py-2.5 text-sm font-semibold text-white">Tạo</button>
          </form>
        </div>
      )}
    </div>
  );
}

type DraftQuestion = {
  questionNumber: number;
  questionType: string;
  prompt: string;
  optionsText: string;
  correctAnswer: string;
  points: number;
  minWords: number;
  maxWords: number;
  maxRecordSeconds: number;
};

function isClozeFillRow(row: Pick<DraftQuestion, "questionType" | "prompt" | "optionsText">) {
  return row.questionType === "fill" && parseOptionLines(row.optionsText).length > 0;
}

function rowCountsAsQuestion(row: Pick<DraftQuestion, "questionType" | "prompt" | "optionsText">) {
  return Boolean(row.prompt.trim()) || isClozeFillRow(row);
}

function defaultQuestionsForSkill(skill: string, start: number): DraftQuestion[] {
  const mcq = (n: number): DraftQuestion => ({
    questionNumber: n,
    questionType: "mcq",
    prompt: "",
    optionsText: "A. \nB. \nC. ",
    correctAnswer: "A",
    points: 1,
    minWords: 0,
    maxWords: 0,
    maxRecordSeconds: 120,
  });
  const typed = (n: number, questionType: string, extra?: Partial<DraftQuestion>): DraftQuestion => ({
    questionNumber: n,
    questionType,
    prompt: "",
    optionsText: "",
    correctAnswer: "",
    points: 1,
    minWords: questionType === "writing" ? 40 : 0,
    maxWords: questionType === "writing" ? 120 : 0,
    maxRecordSeconds: questionType === "speaking" ? 120 : 0,
    ...extra,
  });
  if (skill === "writing") return [typed(start, "writing")];
  if (skill === "speaking") return [typed(start, "speaking"), typed(start + 1, "speaking")];
  return [1, 2, 3].map(offset => mcq(start + offset - 1));
}

async function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không đọc được file nghe."));
    reader.readAsDataURL(file);
  });
}

function ListeningAudioUploadZone({
  headline,
  hint,
  selectedName,
  onPick,
}: {
  headline: string;
  hint: string;
  selectedName: string | null;
  onPick: (file: File | null) => void;
}) {
  const inputId = `listening-audio-${headline.replace(/\W+/gu, "-").slice(0, 28)}`;
  const hasFile = Boolean(selectedName);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border-2 border-dashed p-5 shadow-[0_4px_14px_rgba(135,24,39,0.08)] ${hasFile ? "border-[#347958] bg-gradient-to-br from-[#f4fbf7] via-white to-[#eaf6f0]" : "border-[#c77682] bg-gradient-to-br from-[#fff6f8] via-[#fffbfc] to-[#fce9ee]"}`}
    >
      <div className="pointer-events-none absolute -right-6 -top-6 size-28 rounded-full bg-[#871827]/5" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#871827] text-white shadow-md">
          <Headphones size={26} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-bold text-[#871827]">{headline}</p>
          <p className="text-xs text-[#75646c]">{hint}</p>
          {hasFile && (
            <p className="truncate text-xs font-semibold text-[#347958]">
              Đã chọn: {selectedName}
            </p>
          )}
        </div>
        <label
          htmlFor={inputId}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#871827] px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-[#6f1420] active:scale-[0.98]"
        >
          <Upload size={18} />
          {hasFile ? "Chọn file khác" : "Chọn hoặc tải file lên"}
        </label>
        <input
          id={inputId}
          type="file"
          accept="audio/*"
          className="sr-only"
          onChange={e => {
            const file = e.target.files?.[0] ?? null;
            onPick(file);
          }}
        />
      </div>
    </div>
  );
}

function PartBundleCreateForm({ busy, nextPartNumber, onSubmit }: {
  busy: boolean;
  nextPartNumber: number;
  onSubmit: (event: FormEvent<HTMLFormElement>, skill: string, rows: DraftQuestion[], audio: File | null, sharedOptionsText: string) => void;
}) {
  const [skill, setSkill] = useState("listening");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [sharedOptionsText, setSharedOptionsText] = useState("A. \nB. \nC. \nD. ");
  const [questions, setQuestions] = useState(() => defaultQuestionsForSkill("listening", nextPartNumber));

  function changeSkill(next: string) {
    setSkill(next);
    setAudioFile(null);
    setQuestions(defaultQuestionsForSkill(next, nextPartNumber));
  }

  function patchQuestion(index: number, patch: Partial<DraftQuestion>) {
    setQuestions(current => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addQuestionRow() {
    const nextNumber = (questions.at(-1)?.questionNumber ?? nextPartNumber - 1) + 1;
    const row = defaultQuestionsForSkill(skill, nextNumber).slice(-1)[0];
    setQuestions(current => [...current, { ...row, questionNumber: nextNumber }]);
  }

  const skillIcon = skill === "listening" ? Headphones : skill === "speaking" ? Mic : Pencil;
  const SkillIcon = skillIcon;

  return (
    <form noValidate onSubmit={e => onSubmit(e, skill, questions, audioFile, sharedOptionsText)} className="space-y-3 rounded-xl border border-[#e8d0d6] bg-[#fffbfc] p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#871827]"><SkillIcon size={16} /> Thêm phần thi — nhiều câu hỏi cùng lúc</p>
      <p className="text-xs text-[#887780]">Mỗi phần gồm đoạn/ngữ liệu chung (nếu có) và danh sách câu hỏi bên dưới.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>Kỹ năng
          <select className={input} value={skill} onChange={e => changeSkill(e.target.value)}>
            <option value="listening">Nghe (Listening)</option>
            <option value="reading">Đọc (Reading)</option>
            <option value="writing">Viết (Writing)</option>
            <option value="speaking">Nói (Speaking)</option>
          </select>
        </label>
        <label className={label}>Số part<input name="partNumber" type="number" min={1} defaultValue={nextPartNumber} className={input} /></label>
        <label className={label}>Tiêu đề<input name="title" className={input} placeholder="VD: Part 1" /></label>
      </div>
      <label className={label}>Hướng dẫn<textarea name="instructions" rows={2} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" placeholder={skill === "listening" ? "Questions 1–5. You will hear…" : "Hướng dẫn làm bài…"} /></label>
      {skill !== "listening" && (
        <>
          <label className={label}>Đoạn đọc / đoạn điền từ (stimulus)
            <textarea name="stimulus" rows={5} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" placeholder={"Đoạn văn có chỗ trống (16), (17)…\nVD: Hello! My name is Mia and I'm eleven. I live (16) ___ a house…"} />
          </label>
          <p className="text-[11px] leading-4 text-[#887780]">Điền từ dạng đề giấy: gõ cả đoạn ở đây; mỗi chỗ trống chỉ cần <strong>số câu + A/B/C + đáp án đúng</strong> — không cần ô &quot;câu hỏi&quot; riêng.</p>
        </>
      )}
      {skill === "reading" && (
        <label className={label}>Đáp án dùng chung (matching — mỗi dòng A. …)
          <textarea value={sharedOptionsText} onChange={e => setSharedOptionsText(e.target.value)} rows={4} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 font-mono text-xs" />
        </label>
      )}
      {skill === "listening" && (
        <ListeningAudioUploadZone
          headline="Chọn file nghe *"
          hint="Bắt buộc — tất cả câu trắc nghiệm bên dưới dùng chung file này"
          selectedName={audioFile?.name ?? null}
          onPick={setAudioFile}
        />
      )}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-[#6c5962]">Câu hỏi</p>
          <button type="button" onClick={addQuestionRow} className="text-xs font-semibold text-[#871827]">+ Thêm câu</button>
        </div>
        {questions.map((row, index) => (
          <div key={index} className="space-y-2 rounded-lg border border-[#f0eaed] bg-white p-3">
            <div className="grid gap-2 sm:grid-cols-4">
              <label className={label}>Số câu<input type="number" min={1} value={row.questionNumber} onChange={e => patchQuestion(index, { questionNumber: Number(e.target.value) || 1 })} className={input} /></label>
              {skill !== "listening" && (
                <label className={label}>Loại
                  <select
                    value={row.questionType}
                    onChange={e => {
                      const questionType = e.target.value;
                      patchQuestion(index, {
                        questionType,
                        ...(questionType === "fill" && !row.optionsText.trim() ? { optionsText: "A. \nB. \nC. " } : {}),
                      });
                    }}
                    className={input}
                  >
                    {questionTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </label>
              )}
              <label className={label}>Điểm<input type="number" min={1} value={row.points} onChange={e => patchQuestion(index, { points: Number(e.target.value) || 1 })} className={input} /></label>
              {(row.questionType === "mcq" || row.questionType === "fill" || row.questionType === "matching" || skill === "listening") && (
                <label className={label}>Đáp án đúng<input value={row.correctAnswer} onChange={e => patchQuestion(index, { correctAnswer: e.target.value })} className={input} placeholder="A / từ điền" /></label>
              )}
            </div>
            {row.questionType !== "fill" && (
              <label className={label}>Nội dung câu hỏi<textarea value={row.prompt} onChange={e => patchQuestion(index, { prompt: e.target.value })} rows={2} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" /></label>
            )}
            {row.questionType === "fill" && (
              <p className="text-[11px] text-[#887780]">Chỗ trống <strong>{row.questionNumber}</strong>: chỉ khai báo A/B/C và đáp án đúng (đoạn văn nằm ở stimulus phía trên).</p>
            )}
            {(row.questionType === "mcq" || row.questionType === "fill" || skill === "listening") && (
              <label className={label}>{row.questionType === "fill" ? "Lựa chọn cho chỗ trống (A. in / B. on…)" : "Lựa chọn A/B/C"}
                <textarea value={row.optionsText} onChange={e => patchQuestion(index, { optionsText: e.target.value })} rows={3} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 font-mono text-xs" placeholder={row.questionType === "fill" ? "A. in\nB. on\nC. at" : undefined} />
              </label>
            )}
            {(row.questionType === "writing" || row.questionType === "speaking") && (
              <div className="grid gap-2 sm:grid-cols-3">
                {row.questionType === "writing" && (
                  <>
                    <label className={label}>Từ tối thiểu<input type="number" value={row.minWords} onChange={e => patchQuestion(index, { minWords: Number(e.target.value) || 0 })} className={input} /></label>
                    <label className={label}>Từ tối đa<input type="number" value={row.maxWords} onChange={e => patchQuestion(index, { maxWords: Number(e.target.value) || 0 })} className={input} /></label>
                  </>
                )}
                {row.questionType === "speaking" && (
                  <label className={label}>Giới hạn ghi âm (giây)<input type="number" value={row.maxRecordSeconds} onChange={e => patchQuestion(index, { maxRecordSeconds: Number(e.target.value) || 120 })} className={input} /></label>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <button type="submit" disabled={busy} className="rounded-lg bg-[#871827] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Lưu phần + {questions.length} câu</button>
    </form>
  );
}

function ExamMetaForm({ bundle, canManage, busy, onSave, onBack, onDelete }: {
  bundle: ExamBundle;
  canManage: boolean;
  busy: boolean;
  onSave: (e: FormEvent<HTMLFormElement>) => void;
  onBack: () => void;
  onDelete: () => void;
}) {
  return (
    <form onSubmit={onSave} className="space-y-3 border-b border-[#f0eaed] pb-5">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs text-[#765b68] lg:hidden"><ChevronLeft size={14} /> Danh sách</button>
        <span className="text-xs text-[#9b8991]">{bundle.code}</span>
        {canManage && <button type="button" onClick={onDelete} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#f0c6cc] px-2 py-1 text-xs text-[#a23848]"><Trash2 size={12} /> Xóa đề</button>}
      </div>
      <label className={label}>Tên đề<input name="title" defaultValue={bundle.title} required className={input} readOnly={!canManage} /></label>
      <div className="grid grid-cols-4 gap-2">
        <label className={label}>Nghe (phút)<input name="listeningMinutes" type="number" defaultValue={bundle.listeningMinutes} readOnly={!canManage} className={input} /></label>
        <label className={label}>Đọc (phút)<input name="readingMinutes" type="number" defaultValue={bundle.readingMinutes} readOnly={!canManage} className={input} /></label>
        <label className={label}>Nói (phút)<input name="speakingMinutes" type="number" min={1} defaultValue={bundle.speakingMinutes} readOnly={!canManage} className={input} /></label>
        <label className={label}>Trạng thái<select name="status" defaultValue={bundle.status} disabled={!canManage} className={input}><option value="active">Đang dùng</option><option value="inactive">Tạm ẩn</option></select></label>
      </div>
      <label className={label}>Ghi chú<textarea name="note" rows={2} defaultValue={bundle.note} readOnly={!canManage} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" /></label>
      {canManage && <button type="submit" disabled={busy} className="rounded-lg bg-[#2d5444] px-4 py-2 text-xs font-semibold text-white">Lưu thông tin đề</button>}
    </form>
  );
}