"use client";

import { useState, type FormEvent } from "react";
import type { AgentClientPublic } from "@/lib/scheduling/agent-clients";
import type { Catalog, LessonRequirement, TeacherAvailability, TermConfig } from "@/lib/scheduling/types";

type Tab = "teachers" | "rooms" | "classGroups" | "subjects" | "agents" | "inputs";

const TABS: { id: Tab; label: string }[] = [
  { id: "teachers", label: "Teachers" },
  { id: "rooms", label: "Rooms" },
  { id: "classGroups", label: "Classes" },
  { id: "subjects", label: "Subjects" },
  { id: "agents", label: "Agents" },
  { id: "inputs", label: "Schedule inputs" },
];

const inputCls =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]";
const labelCls = "text-[13px] font-medium";
const primaryBtn =
  "h-9 cursor-pointer rounded-md bg-foreground px-4 text-sm font-medium text-background hover:bg-foreground/90 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none";

export function AdminManager({ initial, agents, inputs }: { initial: Catalog; agents: AgentClientPublic[]; inputs: { requirements: Array<LessonRequirement & { subjectName?: string; teacherName?: string; className?: string }>; availability: TeacherAvailability[]; termConfig: TermConfig } }) {
  const [tab, setTab] = useState<Tab>("teachers");
  const [catalog, setCatalog] = useState<Catalog>(initial);
  const [clients, setClients] = useState<AgentClientPublic[]>(agents);
  const [agentName, setAgentName] = useState("");
  const [agentScopes, setAgentScopes] = useState<{ read: boolean; propose: boolean; approve: boolean }>({ read: true, propose: true, approve: false });
  const [createdKey, setCreatedKey] = useState<{ name: string; key: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Teacher form
  const [tName, setTName] = useState("");
  const [tDept, setTDept] = useState("");
  const [tBlock, setTBlock] = useState("Main Block");
  // Room form
  const [rName, setRName] = useState("");
  const [rBlock, setRBlock] = useState("");
  const [rCap, setRCap] = useState("");
  // Class form
  const [cName, setCName] = useState("");
  const [cLevel, setCLevel] = useState("");
  // Subject form
  const [sName, setSName] = useState("");
  const [reqList, setReqList] = useState(inputs.requirements);
  const [availList, setAvailList] = useState<TeacherAvailability[]>(inputs.availability);
  const [cfgStart, setCfgStart] = useState(String(inputs.termConfig.dayStartMinutes));
  const [cfgEnd, setCfgEnd] = useState(String(inputs.termConfig.dayEndMinutes));
  const [cfgPeriod, setCfgPeriod] = useState(String(inputs.termConfig.periodMinutes));
  const [rqClass, setRqClass] = useState("");
  const [rqSubject, setRqSubject] = useState("");
  const [rqTeacher, setRqTeacher] = useState("");
  const [rqKind, setRqKind] = useState("teaching");
  const [rqLessons, setRqLessons] = useState("1");
  const [rqDuration, setRqDuration] = useState("60");
  const [avTeacher, setAvTeacher] = useState("");
  const [avWeekday, setAvWeekday] = useState("0");
  const [avStart, setAvStart] = useState("07:00");
  const [avEnd, setAvEnd] = useState("19:00");
  const toMinutes = (v: string) => { const [h, m] = v.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
  const toClock = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  const [sCode, setSCode] = useState("");

  const post = async (url: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "The change could not be saved.");
        return null;
      }
      return data;
    } catch {
      setError("Network error. The change could not be saved.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const remove = async (url: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? "This item could not be deleted.");
      return res.ok;
    } catch {
      setError("Network error. The item could not be deleted.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitTeacher = async (e: FormEvent) => {
    e.preventDefault();
    const data = await post("/api/catalog/teachers", { name: tName, department: tDept, homeBlock: tBlock });
    if (data?.teacher) {
      setCatalog((c) => ({ ...c, teachers: [...c.teachers, data.teacher].sort((a, b) => a.name.localeCompare(b.name)) }));
      setTName(""); setTDept(""); setTBlock("Main Block");
    }
  };

  const submitRoom = async (e: FormEvent) => {
    e.preventDefault();
    const data = await post("/api/catalog/rooms", {
      name: rName,
      block: rBlock,
      capacity: rCap ? Number(rCap) : undefined,
    });
    if (data?.room) {
      setCatalog((c) => ({ ...c, rooms: [...c.rooms, data.room] }));
      setRName(""); setRBlock(""); setRCap("");
    }
  };

  const submitClass = async (e: FormEvent) => {
    e.preventDefault();
    const data = await post("/api/catalog/class-groups", { name: cName, level: cLevel || "" });
    if (data?.classGroup) {
      setCatalog((c) => ({ ...c, classGroups: [...c.classGroups, data.classGroup].sort((a, b) => a.name.localeCompare(b.name)) }));
      setCName(""); setCLevel("");
    }
  };

  const submitSubject = async (e: FormEvent) => {
    e.preventDefault();
    const data = await post("/api/catalog/subjects", { name: sName, code: sCode || undefined });
    if (data?.subject) {
      setCatalog((c) => ({ ...c, subjects: [...c.subjects, data.subject].sort((a, b) => a.name.localeCompare(b.name)) }));
      setSName(""); setSCode("");
    }
  };

  const deleteTeacher = async (id: string) => { if (await remove(`/api/catalog/teachers/${id}`)) setCatalog((c) => ({ ...c, teachers: c.teachers.filter((t) => t.id !== id) })); };
  const deleteRoom = async (id: string) => { if (await remove(`/api/catalog/rooms/${id}`)) setCatalog((c) => ({ ...c, rooms: c.rooms.filter((r) => r.id !== id) })); };
  const deleteClass = async (id: string) => { if (await remove(`/api/catalog/class-groups/${id}`)) setCatalog((c) => ({ ...c, classGroups: c.classGroups.filter((g) => g.id !== id) })); };
  const deleteSubject = async (id: string) => { if (await remove(`/api/catalog/subjects/${id}`)) setCatalog((c) => ({ ...c, subjects: c.subjects.filter((s) => s.id !== id) })); };

  const submitAgent = async (e: FormEvent) => {
    e.preventDefault();
    const scopes = (Object.keys(agentScopes) as Array<keyof typeof agentScopes>).filter((k) => agentScopes[k]);
    const data = await post("/api/catalog/agent-clients", { name: agentName, scopes });
    if (data?.client && data?.key) {
      setClients((list) => [data.client, ...list]);
      setCreatedKey({ name: data.client.name, key: data.key });
      setAgentName("");
    }
  };

  const revokeAgent = async (id: string) => {
    if (await remove(`/api/catalog/agent-clients/${id}`)) {
      setClients((list) => list.map((c) => (c.id === id ? { ...c, revokedAt: new Date().toISOString() } : c)));
    }
  };

  const submitTermConfig = async (e: FormEvent) => {
    e.preventDefault();
    await post("/api/catalog/term-config", {
      dayStartMinutes: Number(cfgStart),
      dayEndMinutes: Number(cfgEnd),
      periodMinutes: Number(cfgPeriod),
    });
  };

  const submitRequirement = async (e: FormEvent) => {
    e.preventDefault();
    const data = await post("/api/catalog/requirements", {
      classGroupId: rqClass,
      subjectId: rqSubject || undefined,
      teacherId: rqTeacher || undefined,
      kind: rqKind,
      lessonsPerWeek: Number(rqLessons),
      durationMinutes: Number(rqDuration),
    });
    if (data?.requirement) setReqList((list) => [...list, data.requirement]);
  };

  const deleteRequirement = async (id: string) => {
    if (await remove(`/api/catalog/requirements/${id}`)) setReqList((list) => list.filter((r) => r.id !== id));
  };

  const submitAvailability = async (e: FormEvent) => {
    e.preventDefault();
    const data = await post("/api/catalog/availability", {
      teacherId: avTeacher,
      weekday: Number(avWeekday),
      startMinute: toMinutes(avStart),
      endMinute: toMinutes(avEnd),
    });
    if (data?.availability) setAvailList((list) => [...list, data.availability]);
  };

  const deleteAvailability = async (id: string) => {
    if (await remove(`/api/catalog/availability/${id}`)) setAvailList((list) => list.filter((a) => a.id !== id));
  };

  const rowBtn = "h-8 cursor-pointer rounded-md px-2.5 text-[12.5px] font-medium ring-1 ring-border hover:bg-muted disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
  const deleteBtn = "h-8 cursor-pointer rounded-md px-2.5 text-[12.5px] font-medium text-destructive ring-1 ring-destructive/40 hover:bg-destructive/10 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

  return (
    <div>
      <div role="tablist" aria-label="Catalog" className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); setError(null); }}
            className={`h-8 cursor-pointer rounded-[8px] px-3 text-[13px] font-medium ring-1 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${tab === t.id ? "bg-foreground text-background ring-foreground" : "ring-border hover:bg-muted"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-md bg-destructive/10 px-3 py-2 text-[13px] text-destructive ring-1 ring-destructive/30">
          {error}
        </p>
      ) : null}

      {tab === "teachers" && (
        <section aria-label="Teachers" className="mt-5">
          <form onSubmit={submitTeacher} className="grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="t-name">Name</label><input id="t-name" required value={tName} onChange={(e) => setTName(e.target.value)} className={inputCls} placeholder="Jane Mushi" /></div>
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="t-dept">Department</label><input id="t-dept" required value={tDept} onChange={(e) => setTDept(e.target.value)} className={inputCls} placeholder="Mathematics" /></div>
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="t-block">Home block</label><input id="t-block" required value={tBlock} onChange={(e) => setTBlock(e.target.value)} className={inputCls} placeholder="Main Block" /></div>
            <div className="flex items-end"><button type="submit" disabled={busy} className={primaryBtn}>Add teacher</button></div>
          </form>
          <ul className="mt-4 divide-y divide-border rounded-[12px] border border-border">
            {catalog.teachers.map((teacher) => (
              <li key={teacher.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{teacher.name}</p>
                  <p className="text-[12.5px] text-muted-foreground">{teacher.department} · {teacher.homeBlock}</p>
                </div>
                <a href={`/timetable/teacher/${teacher.id}`} target="_blank" rel="noreferrer" className={rowBtn}>Print timetable</a>
                <button type="button" disabled={busy} onClick={() => void deleteTeacher(teacher.id)} className={deleteBtn}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "rooms" && (
        <section aria-label="Rooms" className="mt-5">
          <form onSubmit={submitRoom} className="grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="r-name">Room name</label><input id="r-name" required value={rName} onChange={(e) => setRName(e.target.value)} className={inputCls} placeholder="Room B15" /></div>
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="r-block">Block</label><input id="r-block" required value={rBlock} onChange={(e) => setRBlock(e.target.value)} className={inputCls} placeholder="Main Block" /></div>
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="r-cap">Capacity</label><input id="r-cap" type="number" min={1} value={rCap} onChange={(e) => setRCap(e.target.value)} className={inputCls} placeholder="Optional" /></div>
            <div className="flex items-end"><button type="submit" disabled={busy} className={primaryBtn}>Add room</button></div>
          </form>
          <ul className="mt-4 divide-y divide-border rounded-[12px] border border-border">
            {catalog.rooms.map((room) => (
              <li key={room.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{room.name}</p>
                  <p className="text-[12.5px] text-muted-foreground">{room.block}{room.capacity ? ` · seats ${room.capacity}` : ""}</p>
                </div>
                <button type="button" disabled={busy} onClick={() => void deleteRoom(room.id)} className={deleteBtn}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "classGroups" && (
        <section aria-label="Classes" className="mt-5">
          <form onSubmit={submitClass} className="grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="c-name">Class name</label><input id="c-name" required value={cName} onChange={(e) => setCName(e.target.value)} className={inputCls} placeholder="Form 3E" /></div>
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="c-level">Level</label><input id="c-level" value={cLevel} onChange={(e) => setCLevel(e.target.value)} className={inputCls} placeholder="Form 3 (optional)" /></div>
            <div className="flex items-end sm:col-span-2"><button type="submit" disabled={busy} className={primaryBtn}>Add class</button></div>
          </form>
          <ul className="mt-4 divide-y divide-border rounded-[12px] border border-border">
            {catalog.classGroups.map((group) => (
              <li key={group.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{group.name}</p>
                  <p className="text-[12.5px] text-muted-foreground">{group.level ?? "No level set"}</p>
                </div>
                <a href={`/timetable/class/${group.id}`} target="_blank" rel="noreferrer" className={rowBtn}>Print timetable</a>
                <button type="button" disabled={busy} onClick={() => void deleteClass(group.id)} className={deleteBtn}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "inputs" && (
        <section aria-label="Schedule inputs" className="mt-5 flex flex-col gap-6">
          <div>
            <h2 className="text-[15px] font-semibold">School day</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted-foreground">Minutes from midnight. Example: 420 is 07:00, 1140 is 19:00. The solver places lessons only inside this window, in period-length slots.</p>
            <form onSubmit={submitTermConfig} className="mt-3 grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-4">
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="cfg-start">Day start (minutes)</label><input id="cfg-start" type="number" min={0} max={1439} required value={cfgStart} onChange={(e) => setCfgStart(e.target.value)} className={inputCls} /></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="cfg-end">Day end (minutes)</label><input id="cfg-end" type="number" min={1} max={1440} required value={cfgEnd} onChange={(e) => setCfgEnd(e.target.value)} className={inputCls} /></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="cfg-period">Period length (minutes)</label><input id="cfg-period" type="number" min={5} max={480} required value={cfgPeriod} onChange={(e) => setCfgPeriod(e.target.value)} className={inputCls} /></div>
              <div className="flex items-end"><button type="submit" disabled={busy} className={primaryBtn}>Save day config</button></div>
            </form>
          </div>

          <div>
            <h2 className="text-[15px] font-semibold">Lesson requirements</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted-foreground">How many lessons per week the solver must place. Leave teacher blank to let the solver choose any teacher.</p>
            <form onSubmit={submitRequirement} className="mt-3 grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="rq-class">Class</label>
                <select id="rq-class" required value={rqClass} onChange={(e) => setRqClass(e.target.value)} className={inputCls}><option value="">Select class</option>{catalog.classGroups.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="rq-subject">Subject</label>
                <select id="rq-subject" value={rqSubject} onChange={(e) => setRqSubject(e.target.value)} className={inputCls}><option value="">Any subject label</option>{catalog.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="rq-teacher">Teacher (optional)</label>
                <select id="rq-teacher" value={rqTeacher} onChange={(e) => setRqTeacher(e.target.value)} className={inputCls}><option value="">Any teacher</option>{catalog.teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}</select></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="rq-kind">Kind</label>
                <select id="rq-kind" value={rqKind} onChange={(e) => setRqKind(e.target.value)} className={inputCls}><option value="teaching">Teaching</option><option value="exam">Exam</option><option value="meeting">Meeting</option><option value="other">Other</option></select></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="rq-lessons">Lessons per week</label><input id="rq-lessons" type="number" min={1} max={40} required value={rqLessons} onChange={(e) => setRqLessons(e.target.value)} className={inputCls} /></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="rq-duration">Duration (minutes)</label><input id="rq-duration" type="number" min={5} max={480} required value={rqDuration} onChange={(e) => setRqDuration(e.target.value)} className={inputCls} /></div>
              <div className="flex items-end sm:col-span-3"><button type="submit" disabled={busy} className={primaryBtn}>Add requirement</button></div>
            </form>
            <ul className="mt-4 divide-y divide-border rounded-[12px] border border-border">
              {reqList.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium">{r.className ?? r.classGroupId} · {r.subjectName ?? "No subject"}</p>
                    <p className="text-[12.5px] text-muted-foreground">{r.lessonsPerWeek} per week · {r.durationMinutes} min · {r.kind}{r.teacherName ? ` · ${r.teacherName}` : " · any teacher"}</p>
                  </div>
                  <button type="button" disabled={busy} onClick={() => void deleteRequirement(r.id)} className={deleteBtn}>Delete</button>
                </li>
              ))}
              {reqList.length === 0 ? <li className="px-4 py-3 text-[13px] text-muted-foreground">No requirements yet. The solver has nothing to place until you add some.</li> : null}
            </ul>
          </div>

          <div>
            <h2 className="text-[15px] font-semibold">Teacher availability</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted-foreground">Optional windows per weekday. A teacher with no windows for a weekday is treated as unavailable that day by the solver.</p>
            <form onSubmit={submitAvailability} className="mt-3 grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-4">
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="av-teacher">Teacher</label>
                <select id="av-teacher" required value={avTeacher} onChange={(e) => setAvTeacher(e.target.value)} className={inputCls}><option value="">Select teacher</option>{catalog.teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name}</option>)}</select></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="av-day">Weekday</label>
                <select id="av-day" value={avWeekday} onChange={(e) => setAvWeekday(e.target.value)} className={inputCls}>{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="av-start">Start</label><input id="av-start" type="time" required value={avStart} onChange={(e) => setAvStart(e.target.value)} className={inputCls} /></div>
              <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="av-end">End</label><input id="av-end" type="time" required value={avEnd} onChange={(e) => setAvEnd(e.target.value)} className={inputCls} /></div>
              <div className="flex items-end sm:col-span-4"><button type="submit" disabled={busy} className={primaryBtn}>Add availability</button></div>
            </form>
            <ul className="mt-4 divide-y divide-border rounded-[12px] border border-border">
              {availList.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium">{catalog.teachers.find((teacher) => teacher.id === a.teacherId)?.name ?? a.teacherId}</p>
                    <p className="text-[12.5px] text-muted-foreground">{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][a.weekday]} · {toClock(a.startMinute)} to {toClock(a.endMinute)}</p>
                  </div>
                  <button type="button" disabled={busy} onClick={() => void deleteAvailability(a.id)} className={deleteBtn}>Delete</button>
                </li>
              ))}
              {availList.length === 0 ? <li className="px-4 py-3 text-[13px] text-muted-foreground">No availability windows. Without them the solver treats every teacher as available Monday to Friday in the day window.</li> : null}
            </ul>
          </div>
        </section>
      )}

      {tab === "agents" && (
        <section aria-label="Agent clients" className="mt-5">
          <p className="max-w-2xl text-[13px] leading-5 text-muted-foreground">
            Other agents (MCP clients, scripts, browser agents) connect with their own key and scopes. Read runs checks and lists. Propose creates changes that stay pending until you approve them in the Cion panel. Approve also lets that agent approve proposals, so grant it sparingly. Keys are shown once at creation; only hashes are stored.
          </p>
          {createdKey ? (
            <div role="alert" className="mt-4 rounded-md bg-amber-100 px-3 py-2.5 text-amber-950 ring-1 ring-amber-300">
              <p className="text-[13px] font-medium">Key for {createdKey.name}. Copy it now, it will not be shown again.</p>
              <p className="mt-1 font-mono text-[12px] break-all">{createdKey.key}</p>
              <button type="button" onClick={() => setCreatedKey(null)} className="mt-2 h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium ring-1 ring-amber-400 hover:bg-amber-200">Done</button>
            </div>
          ) : null}
          <form onSubmit={submitAgent} className="mt-4 grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="a-name">Agent name</label><input id="a-name" required value={agentName} onChange={(e) => setAgentName(e.target.value)} className={inputCls} placeholder="e.g. School Assistant (MCP)" /></div>
            <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
              <legend className={labelCls}>Scopes</legend>
              <div className="flex flex-wrap gap-4 pt-1.5">
                {(["read", "propose", "approve"] as const).map((scope) => (
                  <label key={scope} className="flex cursor-pointer items-center gap-1.5 text-[13px]">
                    <input type="checkbox" checked={agentScopes[scope]} onChange={(e) => setAgentScopes((s) => ({ ...s, [scope]: e.target.checked }))} className="size-4 accent-foreground" />
                    {scope}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex items-end"><button type="submit" disabled={busy} className={primaryBtn}>Create agent key</button></div>
          </form>
          <ul className="mt-4 divide-y divide-border rounded-[12px] border border-border">
            {clients.map((client) => (
              <li key={client.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{client.name} {client.revokedAt ? <span className="ms-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive uppercase">Revoked</span> : null}</p>
                  <p className="text-[12.5px] text-muted-foreground">Scopes: {client.scopes.join(", ") || "none"} · Created {new Date(client.createdAt).toLocaleDateString("en-GB")} · Last used {client.lastUsedAt ? new Date(client.lastUsedAt).toLocaleString("en-GB") : "never"}</p>
                </div>
                {!client.revokedAt ? <button type="button" disabled={busy} onClick={() => void revokeAgent(client.id)} className={deleteBtn}>Revoke</button> : null}
              </li>
            ))}
            {clients.length === 0 ? <li className="px-4 py-3 text-[13px] text-muted-foreground">No agent clients yet. The built-in Cion AI chat does not need a client key.</li> : null}
          </ul>
        </section>
      )}

      {tab === "subjects" && (
        <section aria-label="Subjects" className="mt-5">
          <form onSubmit={submitSubject} className="grid gap-3 rounded-[12px] border border-border p-4 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="s-name">Subject name</label><input id="s-name" required value={sName} onChange={(e) => setSName(e.target.value)} className={inputCls} placeholder="Physics" /></div>
            <div className="flex flex-col gap-1.5"><label className={labelCls} htmlFor="s-code">Code</label><input id="s-code" value={sCode} onChange={(e) => setSCode(e.target.value)} className={inputCls} placeholder="PHYS (optional)" /></div>
            <div className="flex items-end sm:col-span-2"><button type="submit" disabled={busy} className={primaryBtn}>Add subject</button></div>
          </form>
          <ul className="mt-4 divide-y divide-border rounded-[12px] border border-border">
            {catalog.subjects.map((subject) => (
              <li key={subject.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{subject.name}</p>
                  <p className="text-[12.5px] text-muted-foreground">{subject.code ?? "No code"}</p>
                </div>
                <button type="button" disabled={busy} onClick={() => void deleteSubject(subject.id)} className={deleteBtn}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
