"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Mic, RotateCcw, Square, X } from "lucide-react";
import { entranceMediaSrc } from "@/lib/entrance-media";

type ExamPart = {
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
    minWords: number;
    maxWords: number;
    maxRecordSeconds: number;
  }>;
};

type Exam = {
  id: number;
  title: string;
  listeningMinutes: number;
  readingMinutes: number;
  speakingMinutes: number;
  parts: ExamPart[];
};

type Attempt = {
  id: number;
  status: string;
  autoScore: number;
  manualScore: number;
  maxAutoScore: number;
};

async function api<T>(url: string, init?: RequestInit) {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? `${config.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const response = await fetch(endpoint, { headers: { "Content-Type": "application/json", ...(config ? { "X-WP-Nonce": config.nonce } : {}), ...(init?.headers ?? {}) }, cache: "no-store", ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý bài test.");
  return body as T;
}

const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none focus:border-[#c77682]";

type ExamOption = { id: number; title: string; code: string };

export function EntranceTestModal({
  admissionId,
  studentName,
  courseName,
  canManage,
  onClose,
  onDone,
}: {
  admissionId: number;
  studentName: string;
  courseName?: string;
  canManage: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [exam, setExam] = useState<Exam | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [courseId, setCourseId] = useState(0);
  const [courseExamId, setCourseExamId] = useState(0);
  const [examOptions, setExamOptions] = useState<ExamOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState(0);
  const [answers, setAnswers] = useState<Record<number, { key: string; text: string; audioPath?: string }>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [manualScore, setManualScore] = useState("0");
  const [reviewNote, setReviewNote] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunks = useRef<Blob[]>([]);
  const [recordingQuestionId, setRecordingQuestionId] = useState(0);

  const activeExamId = useCallback(() => exam?.id || selectedExamId || courseExamId, [exam?.id, selectedExamId, courseExamId]);

  const load = useCallback(async (opts?: { review?: boolean; examId?: number }) => {
    setError("");
    const review = opts?.review ? "&review=1" : "";
    const examParam = opts?.examId ? `&examId=${opts.examId}` : "";
    const data = await api<{
      exam: Exam | null;
      attempt: Attempt | null;
      courseId?: number;
      courseName?: string;
      courseExamId?: number;
      examOptions?: ExamOption[];
      answers?: Array<{ questionId: number; answerKey: string; answerText: string; audioPath: string }>;
    }>(`/api/entrance-tests?admissionId=${admissionId}${review}${examParam}`);
    let payload = data;
    const suggestedId = opts?.examId || Number(data.courseExamId) || Number(data.examOptions?.[0]?.id) || 0;
    if (!payload.exam && suggestedId > 0 && !opts?.examId) {
      payload = await api<typeof data>(`/api/entrance-tests?admissionId=${admissionId}${review}&examId=${suggestedId}`);
    }
    setExam(payload.exam);
    setAttempt(payload.attempt);
    if (payload.exam?.id) setSelectedExamId(Number(payload.exam.id));
    else if (opts?.examId) setSelectedExamId(opts.examId);
    else setSelectedExamId(suggestedId);
    if (payload.courseId) setCourseId(Number(payload.courseId));
    if (payload.courseExamId !== undefined) setCourseExamId(Number(payload.courseExamId));
    if (payload.examOptions) setExamOptions(payload.examOptions);
    if (data.answers) {
      const next: Record<number, { key: string; text: string; audioPath?: string }> = {};
      for (const item of data.answers) next[Number(item.questionId)] = { key: String(item.answerKey ?? ""), text: String(item.answerText ?? ""), audioPath: item.audioPath || undefined };
      setAnswers(next);
    }
  }, [admissionId]);

  useEffect(() => { void load().catch(e => setError(e instanceof Error ? e.message : "Không thể tải bài test.")); }, [load]);

  async function pickExam(examId: number) {
    setSelectedExamId(examId);
    setBusy(true);
    try {
      await load({ examId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được đề.");
    } finally {
      setBusy(false);
    }
  }

  async function linkExamToCourse() {
    if (!courseId || !selectedExamId) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/entrance-tests", { method: "PATCH", body: JSON.stringify({ action: "link_course_exam", courseId, examId: selectedExamId }) });
      setCourseExamId(selectedExamId);
      await load({ examId: selectedExamId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gắn được đề vào khóa.");
    } finally {
      setBusy(false);
    }
  }

  async function newAttempt() {
    if (!confirm("Tạo bài test mới? Câu trả lời và điểm của lần làm hiện tại sẽ bị xóa.")) return;
    const examId = activeExamId();
    if (!examId) { setError("Chọn đề test trước."); return; }
    setBusy(true);
    setError("");
    try {
      const data = await api<{ attemptId: number }>("/api/entrance-tests", {
        method: "POST",
        body: JSON.stringify({
          action: "new_attempt",
          admissionId,
          ...(courseExamId > 0 && courseExamId === examId ? {} : { examId }),
        }),
      });
      setAnswers({});
      setManualScore("0");
      setReviewNote("");
      recorderRef.current?.stop();
      setRecordingQuestionId(0);
      const bundle = await api<{ attempt: Attempt; exam: Exam; answers: Array<{ questionId: number; answerKey: string; answerText: string; audioPath: string }> }>(`/api/entrance-tests?attemptId=${data.attemptId}`);
      setAttempt(bundle.attempt);
      setExam(bundle.exam);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được bài test mới.");
    } finally {
      setBusy(false);
    }
  }

  async function startAttempt() {
    const examId = activeExamId();
    if (!examId) { setError("Chọn đề test trước khi bắt đầu."); return; }
    setBusy(true);
    setError("");
    try {
      const data = await api<{ attemptId: number }>("/api/entrance-tests", {
        method: "POST",
        body: JSON.stringify({
          action: "start",
          admissionId,
          ...(courseExamId > 0 && courseExamId === examId ? {} : { examId }),
        }),
      });
      const bundle = await api<{ attempt: Attempt; exam: Exam; answers: Array<{ questionId: number; answerKey: string; answerText: string; audioPath: string }> }>(`/api/entrance-tests?attemptId=${data.attemptId}`);
      setAttempt(bundle.attempt);
      setExam(bundle.exam);
      if (bundle.answers) {
        const next: Record<number, { key: string; text: string; audioPath?: string }> = {};
        for (const item of bundle.answers) next[Number(item.questionId)] = { key: String(item.answerKey ?? ""), text: String(item.answerText ?? ""), audioPath: item.audioPath || undefined };
        setAnswers(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể bắt đầu bài test.");
    } finally {
      setBusy(false);
    }
  }

  async function saveAnswer(questionId: number, patch: { key?: string; text?: string; audioData?: string }) {
    if (!attempt) return;
    await api("/api/entrance-tests", { method: "POST", body: JSON.stringify({ action: "save_answer", attemptId: attempt.id, questionId, answerKey: patch.key ?? answers[questionId]?.key ?? "", answerText: patch.text ?? answers[questionId]?.text ?? "", audioData: patch.audioData }) });
    setAnswers(current => ({ ...current, [questionId]: { ...current[questionId], key: patch.key ?? current[questionId]?.key ?? "", text: patch.text ?? current[questionId]?.text ?? "", audioPath: patch.audioData ? "saved" : current[questionId]?.audioPath } }));
  }

  async function submitAttempt() {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ autoScore: number }>("/api/entrance-tests", { method: "POST", body: JSON.stringify({ action: "submit", attemptId: attempt.id }) });
      setAttempt(current => current ? { ...current, status: "submitted", autoScore: result.autoScore } : current);
      await load({ review: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể nộp bài.");
    } finally {
      setBusy(false);
    }
  }

  async function finishReview(advance: boolean) {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/entrance-tests", { method: "PATCH", body: JSON.stringify({ action: "review", attemptId: attempt.id, manualScore: Number(manualScore) || 0, reviewNote, advanceAdmission: advance }) });
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu chấm điểm.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleRecord(questionId: number) {
    if (recordingQuestionId === questionId) {
      recorderRef.current?.stop();
      setRecordingQuestionId(0);
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    recordChunks.current = [];
    recorder.ondataavailable = event => { if (event.data.size) recordChunks.current.push(event.data); };
    recorder.onstop = () => {
      void (async () => {
        const blob = new Blob(recordChunks.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = () => {
          void saveAnswer(questionId, { audioData: String(reader.result ?? "") }).catch(e => setError(e instanceof Error ? e.message : "Không lưu được bản ghi âm."));
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach(track => track.stop());
      })();
    };
    recorder.start();
    recorderRef.current = recorder;
    setRecordingQuestionId(questionId);
  }

  const inProgress = attempt?.status === "in_progress";
  const submitted = attempt?.status === "submitted" || attempt?.status === "reviewed";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="my-4 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <h2 className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#f0eaed] px-5 py-4">
          <div>
            <h3 className="font-bold text-[#33242b]">Test đầu vào · {studentName}</h3>
            <p className="mt-1 text-xs text-[#96848d]">
              {exam?.title || (courseName ? `Khóa: ${courseName}` : "Chọn đề test")}
              {courseExamId > 0 ? "" : courseName ? " · chưa gắn đề mặc định" : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]"><X size={18} /></button>
        </h2>
        <div className="flex-1 overflow-y-auto p-5">
          {error && <p className="mb-3 rounded-lg bg-[#fff4f4] px-3 py-2 text-sm text-[#a23848]">{error}</p>}
          {canManage && !attempt && courseExamId === 0 && examOptions.length > 0 && (
            <div className="mb-4 space-y-3 rounded-xl border border-[#e8d0d6] bg-[#fffbfc] p-4">
              <p className="text-sm font-semibold text-[#871827]">Khóa chưa gắn đề — chọn đề để làm</p>
              <p className="text-xs text-[#887780]">Không bắt buộc vào mục Khóa học; có thể chỉ làm lần này hoặc lưu làm đề mặc định cho khóa.</p>
              <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">
                Đề test
                <select
                  className={input}
                  value={selectedExamId || ""}
                  onChange={e => void pickExam(Number(e.target.value))}
                >
                  <option value="">— Chọn đề —</option>
                  {examOptions.map(opt => (
                    <option key={opt.id} value={opt.id}>{opt.title} ({opt.code})</option>
                  ))}
                </select>
              </label>
              {courseId > 0 && selectedExamId > 0 && (
                <button type="button" disabled={busy} onClick={() => void linkExamToCourse()} className="rounded-lg border border-[#871827] px-3 py-2 text-left text-xs font-semibold leading-5 text-[#871827] disabled:opacity-50">
                  Lưu đề này làm mặc định cho khóa:{" "}
                  <span className="font-bold">{courseName || "đang đăng ký"}</span>
                </button>
              )}
            </div>
          )}
          {exam && !attempt && (
            <button type="button" disabled={busy || !canManage} onClick={() => void startAttempt()} className="rounded-lg bg-[#871827] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              Bắt đầu làm bài
            </button>
          )}
          {!exam && !attempt && canManage && examOptions.length === 0 && (
            <p className="text-sm text-[#887780]">Chưa có đề trong hệ thống. Tạo đề tại mục Đề test đầu vào.</p>
          )}
          {attempt && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{attempt.status === "in_progress" ? "Đang làm" : attempt.status === "submitted" ? "Đã nộp" : "Đã chấm"}</span>
              {(submitted || attempt.status === "reviewed") && <span className="rounded-full bg-[#edf7f0] px-3 py-1 text-xs font-semibold text-[#347958]">Tự động: {Number(attempt.autoScore)}/{Number(attempt.maxAutoScore)}</span>}
              {canManage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void newAttempt()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#eadfe4] px-3 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#fbf7f9] disabled:opacity-50"
                >
                  <RotateCcw size={14} />
                  Bài test mới
                </button>
              )}
            </div>
          )}
          {exam?.parts.map(part => (
            <article key={part.id} className="mb-5 rounded-xl border border-[#eee7ea] p-4">
              <h3 className="font-bold text-[#30232a]">{part.skill.toUpperCase()} · Part {part.partNumber}{part.title ? ` · ${part.title}` : ""}</h3>
              {part.instructions && <p className="mt-2 text-xs leading-5 text-[#75646c]">{part.instructions}</p>}
              {part.stimulus && <div className="mt-3 whitespace-pre-wrap rounded-lg bg-[#fcfafb] p-3 text-sm text-[#30232a]">{part.stimulus}</div>}
              {part.audioPath && (
                <audio controls preload="metadata" src={entranceMediaSrc(part.audioPath)} className="mt-3 w-full max-w-md" />
              )}
              {part.sharedOptions.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-[#5b4650]">
                  {part.sharedOptions.map(option => <li key={option.key}><strong>{option.key}.</strong> {option.text}</li>)}
                </ul>
              )}
              {(() => {
                const clozeFills = part.questions.filter(q => q.questionType === "fill" && q.options.length > 0);
                const clozeIds = new Set(clozeFills.map(q => q.id));
                const pureClozePart = part.questions.length > 0 && clozeFills.length === part.questions.length;
                const showClozeBlock = Boolean(part.stimulus) && pureClozePart;
                return (
              <div className="mt-4 space-y-4">
                {showClozeBlock && (
                  <div className="rounded-lg border border-[#f0eaed] p-3">
                    <p className="mb-3 text-xs font-bold uppercase tracking-wide text-[#6c5962]">Chọn từ cho mỗi chỗ trống</p>
                    <div className="space-y-3">
                      {clozeFills.map(question => (
                        <div key={question.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                          <span className="min-w-8 font-bold text-[#30232a]">{question.questionNumber}.</span>
                          {question.options.map(option => (
                            <label key={option.key} className="inline-flex cursor-pointer items-center gap-1.5 text-[#5b4650]">
                              <input type="radio" name={`q-${question.id}`} disabled={!inProgress} checked={(answers[question.id]?.key || "") === option.key} onChange={() => void saveAnswer(question.id, { key: option.key })} className="accent-[#871827]" />
                              <span><strong>{option.key}.</strong> {option.text}</span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {part.questions.map(question => {
                  if (showClozeBlock && clozeIds.has(question.id)) return null;
                  return (
                  <div key={question.id} className="rounded-lg border border-[#f0eaed] p-3">
                    {(question.questionType !== "fill" || question.prompt.trim() || question.options.length === 0) && (
                      <p className="text-sm font-semibold text-[#30232a]">Câu {question.questionNumber}{question.prompt.trim() ? `. ${question.prompt}` : ""}</p>
                    )}
                    {question.questionType === "mcq" && question.options.map(option => (
                      <label key={option.key} className="mt-2 flex cursor-pointer items-start gap-2 text-sm text-[#5b4650]">
                        <input type="radio" name={`q-${question.id}`} disabled={!inProgress} checked={(answers[question.id]?.key || "") === option.key} onChange={() => void saveAnswer(question.id, { key: option.key })} className="mt-1 accent-[#871827]" />
                        <span><strong>{option.key}.</strong> {option.text}</span>
                      </label>
                    ))}
                    {question.questionType === "matching" && (
                      <select disabled={!inProgress} value={answers[question.id]?.key || ""} onChange={e => void saveAnswer(question.id, { key: e.target.value })} className={`${input} mt-2 max-w-xs`}>
                        <option value="">Chọn đáp án</option>
                        {part.sharedOptions.map(option => <option key={option.key} value={option.key}>{option.key} · {option.text}</option>)}
                      </select>
                    )}
                    {question.questionType === "fill" && question.options.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                        {question.options.map(option => (
                          <label key={option.key} className="inline-flex cursor-pointer items-center gap-1.5 text-[#5b4650]">
                            <input type="radio" name={`q-${question.id}`} disabled={!inProgress} checked={(answers[question.id]?.key || "") === option.key} onChange={() => void saveAnswer(question.id, { key: option.key })} className="accent-[#871827]" />
                            <span><strong>{option.key}.</strong> {option.text}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {question.questionType === "fill" && question.options.length === 0 && (
                      <input disabled={!inProgress} value={answers[question.id]?.text || ""} onChange={e => setAnswers(c => ({ ...c, [question.id]: { ...c[question.id], text: e.target.value } }))} onBlur={e => void saveAnswer(question.id, { text: e.target.value })} className={`${input} mt-2`} placeholder="Nhập từ / cụm ngắn" />
                    )}
                    {question.questionType === "writing" && (
                      <textarea disabled={!inProgress} value={answers[question.id]?.text || ""} onChange={e => setAnswers(c => ({ ...c, [question.id]: { ...c[question.id], text: e.target.value } }))} onBlur={e => void saveAnswer(question.id, { text: e.target.value })} rows={4} className="mt-2 w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" placeholder={question.maxWords ? `${question.minWords}-${question.maxWords} từ` : "Viết bài"} />
                    )}
                    {question.questionType === "speaking" && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button type="button" disabled={!inProgress} onClick={() => void toggleRecord(question.id)} className="inline-flex items-center gap-2 rounded-lg border border-[#eadfe4] px-3 py-2 text-xs font-semibold text-[#871827]">
                          {recordingQuestionId === question.id ? <Square size={14} /> : <Mic size={14} />}
                          {recordingQuestionId === question.id ? "Dừng ghi" : "Ghi âm"}
                        </button>
                        {answers[question.id]?.audioPath && (
                          answers[question.id]?.audioPath === "saved"
                            ? <span className="text-xs text-[#347958]">Đã lưu bản ghi</span>
                            : <audio controls preload="metadata" src={entranceMediaSrc(answers[question.id]?.audioPath ?? "")} className="max-w-xs" />
                        )}
                      </div>
                    )}
                  </div>
                );})}
              </div>
                );
              })()}
            </article>
          ))}
          {canManage && inProgress && attempt && (
            <button type="button" disabled={busy} onClick={() => void submitAttempt()} className="rounded-lg bg-[#871827] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Nộp bài và chấm tự động</button>
          )}
          {canManage && attempt?.status === "submitted" && (
            <div className="mt-4 space-y-3 rounded-xl border border-[#eee7ea] bg-[#fcfafb] p-4">
              <p className="text-sm font-semibold text-[#30232a]">Chấm Writing / Speaking (điểm tay)</p>
              <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">
                Điểm bổ sung
                <input type="number" min="0" step="0.5" value={manualScore} onChange={e => setManualScore(e.target.value)} className={input} />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">
                Nhận xét
                <textarea value={reviewNote} onChange={e => setReviewNote(e.target.value)} rows={2} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void finishReview(true)} className="inline-flex items-center gap-2 rounded-lg bg-[#2d5444] px-4 py-2 text-xs font-semibold text-white"><Check size={14} /> Hoàn tất test · chuyển thu học phí</button>
                <button type="button" disabled={busy} onClick={() => void finishReview(false)} className="rounded-lg border border-[#eadfe4] px-4 py-2 text-xs font-semibold text-[#6f5360]">Chỉ lưu điểm</button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}