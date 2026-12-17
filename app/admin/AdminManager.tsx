"use client";

import { useState, type FormEvent } from "react";
import type { Catalog } from "@/lib/scheduling/types";

type Tab = "teachers" | "rooms" | "classGroups" | "subjects";

const TABS: { id: Tab; label: string }[] = [
  { id: "teachers", label: "Teachers" },
  { id: "rooms", label: "Rooms" },
  { id: "classGroups", label: "Classes" },
  { id: "subjects", label: "Subjects" },
];

const inputCls =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]";
const labelCls = "text-[13px] font-medium";
const primaryBtn =
  "h-9 cursor-pointer rounded-md bg-foreground px-4 text-sm font-medium text-background hover:bg-foreground/90 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none";

export function AdminManager({ initial }: { initial: Catalog }) {
  const [tab, setTab] = useState<Tab>("teachers");
  const [catalog, setCatalog] = useState<Catalog>(initial);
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
