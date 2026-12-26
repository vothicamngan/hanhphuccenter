"use client";

import { useEffect, useState } from "react";

type SessionOption = { sessionNumber: number; lessonDate: string | null };

const input = "h-9 w-full min-w-40 rounded-lg border border-[#e8dfe3] bg-white px-2 text-xs outline-none focus:border-[#c77682]";
const isoToDmY = (iso: string | null) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
};

function defaultStartSession(sessions: SessionOption[], today: string) {
  if (!sessions.length) return "1";
  const upcoming = sessions.find(session => session.lessonDate && session.lessonDate >= today);
  return String(upcoming?.sessionNumber ?? sessions[sessions.length - 1]?.sessionNumber ?? 1);
}

async function loadSessions(classId: number) {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? `${config.restUrl.replace(/\/$/u, "")}/class-program?classId=${classId}` : `/api/class-program?classId=${classId}`;
  const response = await fetch(endpoint, { headers: config ? { "X-WP-Nonce": config.nonce } : {}, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể tải buổi học.");
  return (body.sessions ?? []) as SessionOption[];
}

export function ClassStartSessionSelect({ classId, value, onChange, compact = false }: { classId: number; value: string; onChange: (value: string) => void; compact?: boolean }) {
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [loading, setLoading] = useState(false);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  useEffect(() => {
    if (!classId) {
      setSessions([]);
      return;
    }
    let active = true;
    setLoading(true);
    void loadSessions(classId)
      .then(items => {
        if (!active) return;
        const ordered = [...items].sort((a, b) => a.sessionNumber - b.sessionNumber).map(session => ({
          sessionNumber: Number(session.sessionNumber),
          lessonDate: session.lessonDate ? String(session.lessonDate).slice(0, 10) : null,
        }));
        setSessions(ordered);
        if (!value || !ordered.some(session => String(session.sessionNumber) === value)) {
          onChange(defaultStartSession(ordered, today));
        }
      })
      .catch(() => {
        if (active) setSessions([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [classId, onChange, today]);

  if (!classId) return null;

  return (
    <label className={`grid gap-1 ${compact ? "min-w-44" : ""}`}>
      <span className="text-[11px] font-semibold text-[#6c5962]">Tham gia từ buổi</span>
      <select value={value || "1"} onChange={event => onChange(event.target.value)} className={input} disabled={loading || !sessions.length}>
        {!sessions.length ? <option value="1">Buổi 1</option> : sessions.map(session => (
          <option key={session.sessionNumber} value={session.sessionNumber}>
            Buổi {session.sessionNumber}{isoToDmY(session.lessonDate) ? ` · ${isoToDmY(session.lessonDate)}` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

type ClassOption = { id: number; code: string; name: string; status: string };

export function StudentClassEnrollmentFields({ classes, initialClassId = 0, initialStartSessionNumber = 1 }: { classes: ClassOption[]; initialClassId?: number; initialStartSessionNumber?: number }) {
  const [classId, setClassId] = useState(initialClassId);
  const fieldClass = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none focus:border-[#c77682]";
  useEffect(() => {
    setClassId(initialClassId);
  }, [initialClassId]);
  const startDefault = classId === initialClassId && initialClassId > 0 ? String(initialStartSessionNumber || 1) : "1";
  return (
    <>
      <label className="grid gap-1.5 text-xs font-semibold text-[#6c5962]">
        Xếp vào lớp
        <select name="classId" value={classId || ""} onChange={event => setClassId(Number(event.target.value) || 0)} className={fieldClass}>
          <option value="">Chưa xếp lớp</option>
          {classes.filter(item => item.status === "active").map(item => (
            <option key={item.id} value={item.id}>{item.code} · {item.name}</option>
          ))}
        </select>
      </label>
      {classId > 0 && <ClassStartSessionField key={classId} classId={classId} defaultValue={startDefault} />}
      <p className="text-[11px] leading-5 text-[#96848d]">Học viên vào lớp sau chỉ tham gia đánh giá từ buổi đã chọn; các buổi trước không đổi trạng thái hoàn tất.</p>
    </>
  );
}

export function ClassStartSessionField({ classId, defaultValue = "1", name = "startSessionNumber" }: { classId: number; defaultValue?: string; name?: string }) {
  const [value, setValue] = useState(defaultValue);
  useEffect(() => {
    setValue(defaultValue || "1");
  }, [classId, defaultValue]);
  return (
    <>
      <input type="hidden" name={name} value={value || "1"} />
      <ClassStartSessionSelect classId={classId} value={value} onChange={setValue} />
    </>
  );
}