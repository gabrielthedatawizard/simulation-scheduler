'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Bell, ChevronDown, ChevronLeft, ChevronRight, Inbox, MapPin, PanelLeft, Plus, Sparkles } from 'lucide-react'

import { Button } from '@ui-sdk/react/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/panelo-ui/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/panelo-ui/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/panelo-ui/ui/popover'
import { Sheet, SheetContent, SheetTitle } from '@/components/panelo-ui/ui/sheet'
import { useMedia } from '@/components/panelo-ui/hooks/use-media'
import { cn } from '@/components/panelo-ui/lib/utils'

import { Board, type BoardRow, WeekBoard, type WeekRow } from './board'
import { alerts, AREAS, type Area, caregivers, clockFull, DAY_END, DAY_START, focusRing, PINNED, STATUS, type Status, type Visit, visits as seed } from './data'
import { NewVisitDialog } from './new-visit'
import { CionPanel } from '@/components/cion/CionPanel'
import { mapApiEvents, mapCatalogTeacher } from '@/lib/scheduling/board-mapper'
import type { ClassGroup, Room, ScheduleEvent } from '@/lib/scheduling/types'
import { Sidebar } from './sidebar'

/* -------------------------------------------------------------------------- */
/*  School schedule (Panelo dashboard-pages/thirteen, adapted): who is        */
/*  teaching where, now. Day and week boards, by teacher or by class, filtered */
/*  by block and search; a lesson opens its card in place, and new lessons are */
/*  clash-checked before they are added.                                      */
/* -------------------------------------------------------------------------- */

/** Warm neutrals from the theme: mixing toward --foreground means dark mode flips itself. */
const theme = {
    '--page': 'color-mix(in oklab, color-mix(in oklab, var(--background) 96%, var(--foreground)) 97.5%, var(--tone-yellow-solid))',
    '--board': 'color-mix(in oklab, color-mix(in oklab, var(--card) 96.5%, var(--foreground)) 98%, var(--tone-yellow-solid))',
    '--rail': 'color-mix(in oklab, var(--card) 98.2%, var(--foreground))',
    '--well': 'color-mix(in oklab, color-mix(in oklab, var(--card) 92.5%, var(--foreground)) 97.5%, var(--tone-yellow-solid))',
    '--line': 'color-mix(in oklab, var(--card) 91.5%, var(--foreground))',
    '--line-strong': 'color-mix(in oklab, var(--card) 84%, var(--foreground))',
} as CSSProperties

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const hash = (text: string) => {
    let h = 2166136261
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
    return (h >>> 0) / 4294967296
}
const first = (name: string) => {
    const [a, b] = name.split(' ')
    return b ? `${a} ${b[0]}.` : a
}

const segment = 'flex rounded-[10px] bg-(--board) p-[3px] ring-1 ring-(--line)'
const segmentItem = 'h-7 cursor-pointer rounded-[7px] px-2.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-xs aria-pressed:ring-1 aria-pressed:ring-(--line)'
const control = 'flex h-[34px] items-center justify-center gap-1.5 rounded-[10px] bg-card text-[13px] font-medium ring-1 ring-(--line) transition-colors hover:bg-(--board)'

/** Demo inbox messages (the bell shows operational alerts; these are read messages). */
const inboxMessages = [
    { id: 'm1', from: 'Marisol Quintanar', text: 'Form 4A quiz results are ready to review.', time: '12:04 PM' },
    { id: 'm2', from: 'Desmond Okonjo', text: 'Reported absent today at 8:31 AM. Cover arranged.', time: '8:52 AM' },
    { id: 'm3', from: 'System', text: '3 lessons reassigned for cover at 8:52 AM.', time: '8:52 AM' },
] as const

export default function SchedulePage() {
    const [offset, setOffset] = useState(0)
    const [view, setView] = useState<'day' | 'week'>('day')
    const [mode, setMode] = useState<'caregivers' | 'clients'>('caregivers')
    const [blocks, setBlocks] = useState<string[]>([...AREAS])
    const [area, setArea] = useState<string | null>(null)
    const [query, setQuery] = useState('')
    const [showAll, setShowAll] = useState(false)
    const [selected, setSelected] = useState<string | null>(null)
    const [flash, setFlash] = useState<string | null>(null)
    const [added, setAdded] = useState<Visit[]>([])
    // Board data starts as the static demo set, then swaps to API/DB data when available.
    const [boardTeachers, setBoardTeachers] = useState(caregivers)
    const [boardSeed, setBoardSeed] = useState<Visit[]>(seed)
    const [catalogRooms, setCatalogRooms] = useState<Room[]>([])
    const [catalogClasses, setCatalogClasses] = useState<ClassGroup[]>([])
    const [creating, setCreating] = useState(false)
    const [collapsed, setCollapsed] = useState(false)
    const [sheet, setSheet] = useState(false)
    const [alertsOpen, setAlertsOpen] = useState(false)
    const [inboxOpen, setInboxOpen] = useState(false)
    const [reportsOpen, setReportsOpen] = useState(false)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [cionOpen, setCionOpen] = useState(false)
    const [helpOpen, setHelpOpen] = useState(false)
    const [dark, setDark] = useState(false)
    const [showDrive, setShowDrive] = useState(true)
    const search = useRef<HTMLInputElement>(null)
    const wide = useMedia('(min-width: 1024px)')

    // Real-time clock: today is the viewer's actual today, ticking every 20 seconds.
    // Starts null so prerender and first client paint agree (Cache Components rule).
    const [nowDate, setNowDate] = useState<Date | null>(null)
    useEffect(() => {
        setNowDate(new Date())
        const timer = window.setInterval(() => setNowDate(new Date()), 20_000)
        return () => window.clearInterval(timer)
    }, [])
    const TODAY_BASE = nowDate ? Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()) : 0
    const dateOf = (offsetDays: number) => {
        const d = new Date(TODAY_BASE + offsetDays * 86_400_000)
        return { weekday: WEEKDAYS[(d.getUTCDay() + 6) % 7], month: MONTHS[d.getUTCMonth()], date: d.getUTCDate(), index: (d.getUTCDay() + 6) % 7 }
    }
    const todayInfo = dateOf(0)
    const nowMinutes = nowDate ? nowDate.getHours() * 60 + nowDate.getMinutes() : DAY_START
    const showNowLine = nowDate !== null && nowMinutes >= DAY_START && nowMinutes <= DAY_END

    const all = useMemo(() => [...boardSeed, ...added], [boardSeed, added])

    /** The day's lessons. Today is the live board; other days replay the timetable: done before, booked after. */
    const dayVisits = useMemo(
        () =>
            (day: number): Visit[] => {
                if (day === 0) return all
                const weekend = dateOf(day).index >= 5
                return boardSeed
                    .filter((v) => !weekend || hash(`${v.id}:${day}`) > 0.42)
                    .map((v) => ({ ...v, caregiver: v.from ?? v.caregiver, status: (day < 0 ? 'completed' : 'confirmed') as Status, evv: day < 0 ? 'Room confirmed' : 'Scheduled', note: undefined }))
            },
        [all, boardSeed]
    )

    const today = dayVisits(offset)
    const q = query.trim().toLowerCase()
    const inScope = (v: Visit) => (!area || v.area === area) && (!q || `${v.clientFull} ${boardTeachers.find((c) => c.id === v.caregiver)?.name}`.toLowerCase().includes(q))
    const scoped = today.filter(inScope)
    const caregiverOf = (id: string) => boardTeachers.find((c) => c.id === id)

    const date = dateOf(offset)
    const onShift = new Set(today.map((v) => v.caregiver)).size
    const areaCounts = Object.fromEntries(blocks.map((a) => [a, today.filter((v) => v.area === a).length])) as Record<string, number>

    // Dark mode flips the shadcn/Panelo tokens on <html> so portalled dialogs follow too.
    useEffect(() => {
        document.documentElement.classList.toggle('dark', dark)
        return () => document.documentElement.classList.remove('dark')
    }, [dark])

    // ⌘K / Ctrl+K focuses search, opening the drawer first on small screens.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return
            event.preventDefault()
            if (!wide) setSheet(true)
            else setCollapsed(false)
            // Wait a frame so a drawer or a collapsed sidebar is there to receive focus.
            requestAnimationFrame(() => requestAnimationFrame(() => search.current?.focus()))
        }
        window.addEventListener('keydown', onKey)
        return () => window.addEventListener('keydown', onKey)
    }, [wide])

    // Desktop opens on the lesson the coordinator was reviewing; a phone opens on the board itself.
    useEffect(() => {
        if (window.matchMedia('(min-width: 1024px)').matches) setSelected('marisol-1')
    }, [])

    useEffect(() => {
        if (!flash) return
        const timer = window.setTimeout(() => setFlash(null), 1800)
        return () => window.clearTimeout(timer)
    }, [flash])

    // Load the persisted timetable (Postgres via the API). Falls back to the static demo set.
    const loadBoardData = useCallback(async () => {
        try {
            const [catRes, evRes] = await Promise.all([fetch('/api/catalog'), fetch('/api/events')])
            if (!catRes.ok || !evRes.ok) return
            const [cat, ev] = await Promise.all([catRes.json(), evRes.json()])
            if (!Array.isArray(ev.events) || ev.events.length === 0) return
            setCatalogRooms(cat.rooms ?? [])
            setCatalogClasses(cat.classGroups ?? [])
            if (Array.isArray(cat.teachers) && cat.teachers.length > 0) setBoardTeachers(cat.teachers.map(mapCatalogTeacher))
            const mapped = mapApiEvents(ev.events as ScheduleEvent[], cat)
            setBoardSeed(mapped)
            // Drop optimistic copies once the persisted version arrives (e.g. after a Cion approval).
            setAdded((prev) =>
                prev.filter(
                    (a) => !mapped.some((m) => m.caregiver === a.caregiver && m.start === a.start && m.end === a.end && m.clientFull === a.clientFull)
                )
            )
            setBlocks((prev) => [...new Set([...prev, ...(cat.rooms ?? []).map((r: Room) => r.block)])])
        } catch {
            // Static demo data remains in place.
        }
    }, [])

    useEffect(() => {
        void loadBoardData()
    }, [loadBoardData])

    // Cion panel dispatches this after an approved change executes. Also poll
    // periodically so changes from other sessions and agents appear live.
    useEffect(() => {
        const onChanged = () => void loadBoardData()
        window.addEventListener('cion:data-changed', onChanged)
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') void loadBoardData()
        }, 30_000)
        return () => {
            window.removeEventListener('cion:data-changed', onChanged)
            window.clearInterval(timer)
        }
    }, [loadBoardData])

    /** Sidebar nav actions: every item does something visible on this board. */
    const handleNav = (label: string) => {
        setSheet(false)
        switch (label) {
            case 'Dashboard':
                setOffset(0)
                setView('day')
                setMode('caregivers')
                setArea(null)
                setQuery('')
                setShowAll(false)
                setSelected(null)
                break
            case 'Schedule':
                setOffset(0)
                setSelected(null)
                break
            case 'Lessons':
                setMode('clients')
                setView('day')
                setSelected(null)
                break
            case 'Alerts':
                setAlertsOpen(true)
                break
            case 'Teachers':
                setMode('caregivers')
                setSelected(null)
                break
            case 'Classes':
                setMode('clients')
                setSelected(null)
                break
            case 'Exams':
                setQuery('Exam')
                setView('day')
                setSelected(null)
                break
            case 'Reports':
                setReportsOpen(true)
                break
            case 'Manage':
                window.location.assign('/admin')
                break
        }
    }

    /** Download today's board as CSV (generated in the browser from board data). */
    const downloadCsv = () => {
        const rows: (string | number)[][] = [
            ['Teacher', 'Lesson', 'Subject · Room', 'Block', 'Start', 'End', 'Status'],
            ...dayVisits(0).map((v) => [
                caregiverOf(v.caregiver)?.name ?? v.caregiver,
                v.clientFull,
                v.service,
                String(v.area),
                clockFull(v.start),
                clockFull(v.end),
                STATUS[v.status].label,
            ]),
        ]
        const csv = rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\n')
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `schedule-${todayInfo.month.toLowerCase()}-${todayInfo.date}.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    const reportList = dayVisits(0)
    const reportStats = [
        { label: 'Lessons today', value: reportList.length },
        { label: 'Teachers teaching', value: new Set(reportList.map((v) => v.caregiver)).size },
        { label: 'Exams today', value: reportList.filter((v) => /exam/i.test(v.service)).length },
        { label: 'Missed / at risk', value: reportList.filter((v) => v.status === 'missed' || v.status === 'at-risk').length },
    ]

    /* ------------------------------- Day rows ------------------------------ */

    const hoursOf = (list: Visit[]) => list.reduce((sum, v) => sum + (v.end - v.start), 0) / 60
    const dayRows: BoardRow[] =
        mode === 'caregivers'
            ? boardTeachers.flatMap((c): BoardRow[] => {
                  const mine = scoped.filter((v) => v.caregiver === c.id).sort((a, b) => a.start - b.start)
                  const out = offset === 0 && c.calledOut && (!area || c.area === area) && (!q || c.name.toLowerCase().includes(q))
                  // Every registered teacher gets a row in this view, even with no lessons today,
                  // so newly registered teachers are visible immediately (empty track).
                  const matchesFilters = (!area || c.area === area) && (!q || c.name.toLowerCase().includes(q))
                  if (!mine.length && !out && !matchesFilters) return []
                  return [
                      {
                          key: c.id,
                          title: c.name,
                          avatar: c.avatar,
                          notice: out ? c.calledOut : undefined,
                          subtitle: out ? <span className="text-destructive uppercase">{c.role} · Absent</span> : `${c.role} · ${hoursOf(today.filter((v) => v.caregiver === c.id)).toFixed(1)} h`,
                          visits: mine,
                      },
                  ]
              })
            : Object.values(
                  scoped.reduce<Record<string, Visit[]>>((groups, v) => {
                      ;(groups[v.clientFull] ??= []).push(v)
                      return groups
                  }, {})
              )
                  .sort((a, b) => Math.min(...a.map((v) => v.start)) - Math.min(...b.map((v) => v.start)))
                  .map((list) => ({ key: list[0].clientFull, title: list[0].clientFull, subtitle: `${list[0].area} · ${list[0].service}`, visits: list.sort((a, b) => a.start - b.start) }))

    // The absent row stays last; "Show all" reveals the rest of the timetable.
    const ordered = [...dayRows.filter((r) => !r.notice), ...dayRows.filter((r) => r.notice)]
    const pinned = ordered.filter((r) => !r.notice).slice(0, PINNED - ordered.filter((r) => r.notice).length)
    const rows = showAll || q || area ? ordered : [...pinned, ...ordered.filter((r) => r.notice)]
    const noun = mode === 'caregivers' ? 'teachers' : 'classes'

    const summary =
        offset === 0
            ? { ok: true, title: 'All covered', detail: `${today.length} of ${today.length} lessons`, banner: 'Nothing needs cover · Desmond’s 3 lessons went to Marisol, Emil and Bronagh at 8:52 AM' }
            : offset < 0
              ? { ok: true, title: 'Day closed', detail: `${today.length} of ${today.length} lessons`, banner: `All ${today.length} lessons completed` }
              : { ok: true, title: 'All assigned', detail: `${today.length} of ${today.length} lessons`, banner: 'Every lesson has a teacher · no open slots' }

    /* ------------------------------- Week rows ----------------------------- */

    const weekStart = offset - date.index
    const weekDays = Array.from({ length: 7 }, (_, i) => {
        const d = dateOf(weekStart + i)
        return { offset: weekStart + i, label: `${d.weekday.slice(0, 3)} ${d.date}` }
    })
    const weekRows: WeekRow[] = useMemo(() => {
        const perDay = weekDays.map((d) => dayVisits(d.offset).filter(inScope))
        const keys = mode === 'caregivers' ? boardTeachers.map((c) => c.id) : [...new Set(perDay.flat().map((v) => v.clientFull))]
        return keys
            .map((key): WeekRow => {
                const c = caregiverOf(key)
                const days = perDay.map((list) => {
                    const mine = list.filter((v) => (mode === 'caregivers' ? v.caregiver === key : v.clientFull === key))
                    return { hours: hoursOf(mine), visits: mine.length }
                })
                const total = days.reduce((s, d) => s + d.hours, 0)
                return { key, title: c?.name ?? key, avatar: c?.avatar, subtitle: `${c ? `${c.role} · ` : ''}${total.toFixed(1)} h this week`, days }
            })
            .filter((r) => r.days.some((d) => d.visits))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, weekStart, area, q, dayVisits])

    const weekTotals = useMemo(() => {
        const list = weekDays.flatMap((d) => dayVisits(d.offset))
        return { visits: list.length, caregivers: new Set(list.map((v) => v.caregiver)).size }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [weekStart, dayVisits])

    const step = (direction: number) => {
        setSelected(null)
        setOffset((o) => o + direction * (view === 'week' ? 7 : 1))
    }

    /** Persist a newly added lesson through the API. On a server clash (room or class), remove the optimistic copy and explain why. */
    const persistLesson = async (draft: Omit<Visit, 'id' | 'status' | 'area'>, localId: string, area: Area) => {
        try {
            const room = catalogRooms.find((r) => r.block === area) ?? catalogRooms[0]
            let classGroupId = catalogClasses.find((c) => c.name === draft.client)?.id
            if (!classGroupId) {
                const res = await fetch('/api/catalog/class-groups', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: draft.client }),
                })
                if (res.ok) {
                    const data = await res.json()
                    classGroupId = data.classGroup.id as string
                    setCatalogClasses((list) => [...list, data.classGroup])
                }
            }
            if (!room || !classGroupId) return
            const res = await fetch('/api/events', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    kind: /exam/i.test(draft.service) ? 'exam' : 'teaching',
                    title: draft.clientFull,
                    subject: draft.service.split(' · ')[0],
                    teacherId: draft.caregiver,
                    roomId: room.id,
                    classGroupId,
                    start: new Date(TODAY_BASE + draft.start * 60_000).toISOString(),
                    end: new Date(TODAY_BASE + draft.end * 60_000).toISOString(),
                }),
            })
            if (res.status === 409) {
                const data = await res.json().catch(() => null)
                setAdded((list) => list.filter((v) => v.id !== localId))
                window.alert(
                    Array.isArray(data?.clashes)
                        ? data.clashes.map((c: { message: string }) => c.message).join('\n')
                        : 'That time clashes with an existing lesson.'
                )
            }
        } catch {
            // Keep the local lesson if the network fails. The server data wins on reload.
        }
    }

    const sidebar = (
        <Sidebar
            query={query}
            onQuery={setQuery}
            searchRef={search}
            area={area}
            onArea={(next) => {
                setArea(next)
                setSelected(null)
                setSheet(false)
            }}
            areaCounts={areaCounts}
            blocks={blocks}
            onAddBlock={(name) => setBlocks((list) => (list.includes(name) ? list : [...list, name]))}
            onNav={handleNav}
            onHelp={() => {
                setSheet(false)
                setHelpOpen(true)
            }}
            onSettings={() => {
                setSheet(false)
                setSettingsOpen(true)
            }}
        />
    )

    return (
        <div style={theme} className={cn('flex h-svh min-h-[640px] bg-(--page) p-2 text-foreground sm:p-3 [--board-cols:168px_minmax(0,1fr)] md:[--board-cols:208px_minmax(0,1fr)]', !showDrive && 'hide-drive-links')}>
            {/* Docked sidebar: collapses to nothing on desktop; below lg it lives in a drawer. */}
            <aside inert={collapsed || undefined} className={cn('hidden shrink-0 overflow-hidden transition-[width] duration-300 ease-out lg:block', collapsed ? 'w-0' : 'w-[238px]')}>
                <div className="h-full w-[238px] py-1 ps-2 pe-3.5">{sidebar}</div>
            </aside>
            {!wide ? (
                <Sheet side="left" open={sheet} onOpenChange={setSheet}>
                    <SheetContent className="w-[280px] bg-(--page) p-3" style={theme}>
                        <SheetTitle className="sr-only">Navigation</SheetTitle>
                        {sidebar}
                    </SheetContent>
                </Sheet>
            ) : null}

            <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] bg-card shadow-xs ring-1 ring-(--line)">
                <div className="flex h-[54px] shrink-0 items-center gap-3 border-b border-(--line) ps-3.5 pe-3">
                    <Button
                        aria-label={wide ? (collapsed ? 'Show sidebar' : 'Hide sidebar') : 'Open navigation'}
                        aria-expanded={wide ? !collapsed : sheet}
                        onClick={() => (wide ? setCollapsed((v) => !v) : setSheet(true))}
                        className={cn('grid size-7 place-items-center rounded-[7px] text-muted-foreground hover:bg-(--board) hover:text-foreground', focusRing)}>
                        <PanelLeft className="size-4" aria-hidden />
                    </Button>
                    <span aria-hidden className="h-4 w-px bg-(--line)" />
                    <nav aria-label="Breadcrumb" className="min-w-0">
                        <ol className="flex items-center gap-2 text-[13.5px]">
                            <li className="hidden text-muted-foreground sm:block">
                                <Button onClick={() => (wide ? setCollapsed(false) : setSheet(true))} className={cn('cursor-pointer rounded-sm hover:text-foreground', focusRing)}>
                                    Operations
                                </Button>
                            </li>
                            <li aria-hidden className="hidden text-muted-foreground/60 sm:block">
                                <ChevronRight className="size-3.5" />
                            </li>
                            <li aria-current="page" className="font-medium">
                                Schedule
                            </li>
                        </ol>
                    </nav>
                    <div className="ms-auto flex items-center gap-2">
                        <span className="hidden h-[30px] items-center gap-2 rounded-full bg-(--board) px-3 font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase ring-1 ring-(--line) sm:flex">
                            <span aria-hidden className="relative size-1.5 rounded-full bg-tone-green-solid">
                                <span className="absolute inset-0 animate-ping rounded-full bg-tone-green-solid/60 motion-reduce:hidden" />
                            </span>
                            {todayInfo.weekday.slice(0, 3).toUpperCase()}, {todayInfo.month} {todayInfo.date} · {clockFull(nowMinutes)}
                        </span>
                        <Popover open={inboxOpen} onOpenChange={setInboxOpen}>
                            <PopoverTrigger aria-label="Inbox" className={cn(control, 'size-[34px] cursor-pointer', focusRing)}>
                                <Inbox className="size-4" aria-hidden />
                            </PopoverTrigger>
                            <PopoverContent align="end" sideOffset={8} className="w-80 rounded-[14px] p-1.5">
                                <p className="px-2.5 pt-1.5 pb-2 font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">Inbox · today</p>
                                <ul className="flex flex-col">
                                    {inboxMessages.map((m) => (
                                        <li key={m.id} className="flex gap-2.5 rounded-[9px] px-2.5 py-2 hover:bg-(--board)">
                                            <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-baseline justify-between gap-2">
                                                    <span className="truncate text-[13px] font-medium">{m.from}</span>
                                                    <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">{m.time}</span>
                                                </span>
                                                <span className="block text-[12.5px] text-muted-foreground">{m.text}</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                <p className="px-2.5 pt-1 pb-1.5 text-[11.5px] text-muted-foreground">Demo inbox. Messages arrive with accounts.</p>
                            </PopoverContent>
                        </Popover>
                        <Popover open={alertsOpen} onOpenChange={setAlertsOpen}>
                            <PopoverTrigger aria-label={`Alerts, ${alerts.length} new`} className={cn(control, 'relative size-[34px] cursor-pointer', focusRing)}>
                                <Bell className="size-4" aria-hidden />
                                <span aria-hidden className="absolute end-[7px] top-[7px] size-[7px] rounded-full bg-destructive ring-2 ring-card" />
                            </PopoverTrigger>
                            <PopoverContent align="end" sideOffset={8} className="w-80 rounded-[14px] p-1.5">
                                <p className="px-2.5 pt-1.5 pb-2 font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">Alerts · today</p>
                                <ul className="flex flex-col">
                                    {alerts.map((a) => (
                                        <li key={a.id} className="flex gap-2.5 rounded-[9px] px-2.5 py-2 hover:bg-(--board)">
                                            <span aria-hidden className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', a.tone === 'danger' ? 'bg-destructive' : a.tone === 'warning' ? 'bg-tone-orange-solid' : 'bg-muted-foreground/50')} />
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-baseline justify-between gap-2">
                                                    <span className="truncate text-[13px] font-medium">{a.title}</span>
                                                    <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">{a.time}</span>
                                                </span>
                                                <span className="block text-[12.5px] text-muted-foreground">{a.body}</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </PopoverContent>
                        </Popover>
                        <Button
                           
                            aria-label="Cion AI agent panel"
                            aria-expanded={cionOpen}
                            onClick={() => setCionOpen((v) => !v)}
                            className={cn(control, 'cursor-pointer bg-foreground text-background hover:bg-foreground/90 size-[34px]', focusRing)}>
                            <Sparkles className="size-4" aria-hidden />
                        </Button>
                    </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-[22px] pb-6 sm:px-6">
                    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                        <div className="min-w-0">
                            <h1 className="text-[26px] leading-8 font-medium tracking-[-0.02em]">Schedule</h1>
                            <p className="mt-0.5 text-[13.5px] text-muted-foreground">
                                {view === 'week' ? `Week of ${dateOf(weekStart).month} ${dateOf(weekStart).date} · ${weekTotals.visits} lessons · ${weekTotals.caregivers} teachers` : `${date.weekday}, ${date.month} ${date.date} · ${today.length} lessons · ${onShift} teachers teaching`}
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-1.5">
                                <Button aria-label={view === 'week' ? 'Previous week' : 'Previous day'} onClick={() => step(-1)} className={cn(control, 'size-[34px] cursor-pointer', focusRing)}>
                                    <ChevronLeft className="size-4" aria-hidden />
                                </Button>
                                <Button aria-disabled={offset === 0} onClick={() => offset !== 0 && (setOffset(0), setSelected(null))} className={cn(control, 'cursor-pointer px-3 aria-disabled:cursor-default', focusRing)}>
                                    Today
                                </Button>
                                <Button aria-label={view === 'week' ? 'Next week' : 'Next day'} onClick={() => step(1)} className={cn(control, 'size-[34px] cursor-pointer', focusRing)}>
                                    <ChevronRight className="size-4" aria-hidden />
                                </Button>
                            </div>
                            <div role="group" aria-label="Range" className={segment}>
                                {(['day', 'week'] as const).map((v) => (
                                    <Button key={v} aria-pressed={view === v} onClick={() => (setView(v), setSelected(null))} className={cn(segmentItem, focusRing)}>
                                        {v === 'day' ? 'Day' : 'Week'}
                                    </Button>
                                ))}
                            </div>
                            <div role="group" aria-label="Group by" className={segment}>
                                {(['caregivers', 'clients'] as const).map((m) => (
                                    <Button key={m} aria-pressed={mode === m} onClick={() => (setMode(m), setSelected(null), setShowAll(false))} className={cn(segmentItem, focusRing)}>
                                        {m === 'caregivers' ? 'Teachers' : 'Classes'}
                                    </Button>
                                ))}
                            </div>
                            <DropdownMenu>
                                <DropdownMenuTrigger className={cn(control, 'cursor-pointer gap-2 px-3 aria-expanded:bg-(--board)', focusRing)}>
                                    <MapPin className="size-4 text-muted-foreground" aria-hidden />
                                    {area ?? 'All blocks'}
                                    <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-52">
                                    <DropdownMenuRadioGroup value={area ?? 'all'} onValueChange={(v) => (setArea(v === 'all' ? null : String(v)), setSelected(null))}>
                                        <DropdownMenuRadioItem value="all">All blocks</DropdownMenuRadioItem>
                                        <DropdownMenuSeparator />
                                        {blocks.map((a) => (
                                            <DropdownMenuRadioItem key={a} value={a}>
                                                <span className="flex-1">{a}</span>
                                                <span className="font-mono text-[11px] text-muted-foreground">{areaCounts[a] ?? 0}</span>
                                            </DropdownMenuRadioItem>
                                        ))}
                                    </DropdownMenuRadioGroup>
                                </DropdownMenuContent>
                            </DropdownMenu>
                            <Button onClick={() => setCreating(true)} className={cn('flex h-[34px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-foreground px-3.5 text-[13px] font-medium text-background hover:bg-foreground/90', focusRing)}>
                                <Plus className="size-4" aria-hidden />
                                New lesson
                            </Button>
                        </div>
                    </div>

                    <div className="mt-[18px]">
                        {view === 'day' ? (
                            <Board
                                title={`${date.weekday.slice(0, 3)}, ${date.month} ${date.date} · by ${mode === 'caregivers' ? 'teacher' : 'class'}`}
                                columnLabel={mode === 'caregivers' ? 'Teacher · hours today' : 'Class · subject'}
                                rows={rows}
                                summary={summary}
                                now={offset === 0 && showNowLine ? nowMinutes : null}
                                caregiverOf={caregiverOf}
                                labelOf={(v) => (mode === 'caregivers' ? v.client : first(caregiverOf(v.caregiver)?.name ?? ''))}
                                selected={selected}
                                onSelect={setSelected}
                                flash={flash}
                                footer={
                                    rows.length ? (
                                        <span className="flex items-center gap-2">
                                            Showing {rows.length} of {ordered.length} {noun}
                                            {ordered.length > rows.length || showAll ? (
                                                <Button onClick={() => setShowAll((v) => !v)} className={cn('rounded-sm text-foreground uppercase underline-offset-2 hover:underline', focusRing)}>
                                                    · {showAll ? 'Show fewer' : 'Show all'}
                                                </Button>
                                            ) : null}
                                        </span>
                                    ) : (
                                        <span>No {noun} match{q ? ` “${query.trim()}”` : ''}{area ? ` in ${area}` : ''}</span>
                                    )
                                }
                            />
                        ) : (
                            <WeekBoard
                                title={`Week of ${dateOf(weekStart).month} ${dateOf(weekStart).date} · by ${mode === 'caregivers' ? 'teacher' : 'class'}`}
                                days={weekDays}
                                today={0}
                                rows={weekRows}
                                onOpenDay={(day) => {
                                    setOffset(day)
                                    setView('day')
                                    setSelected(null)
                                }}
                                footer={<span>{weekRows.length} {noun} this week</span>}
                            />
                        )}
                    </div>
                </div>
            </main>

            <CionPanel
                open={cionOpen}
                onOpenChange={setCionOpen}
                onUiAction={(action) => {
                    if (action === 'next-day') step(1)
                    else if (action === 'prev-day') step(-1)
                    else if (action === 'week') {
                        setView('week')
                        setSelected(null)
                    } else if (action === 'day') {
                        setView('day')
                        setSelected(null)
                    } else if (action === 'classes') {
                        setMode('clients')
                        setSelected(null)
                        setShowAll(false)
                    } else {
                        setMode('caregivers')
                        setSelected(null)
                        setShowAll(false)
                    }
                }}
            />

            <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
                <DialogContent className="sm:max-w-[440px]">
                    <DialogHeader>
                        <DialogTitle>Settings</DialogTitle>
                        <DialogDescription>Board preferences for this demo. They apply immediately and reset on reload.</DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-2.5">
                        <ToggleRow label="Dark mode" description="Switch the board to the dark theme." on={dark} onToggle={() => setDark((v) => !v)} />
                        <ToggleRow label="Passing-time links" description="Show dotted links between a teacher’s lessons." on={showDrive} onToggle={() => setShowDrive((v) => !v)} />
                    </div>
                    <DialogFooter>
                        <DialogClose className={cn('h-9 rounded-[9px] bg-foreground px-3.5 text-[13px] font-medium text-background hover:bg-foreground/90', focusRing)}>Done</DialogClose>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={reportsOpen} onOpenChange={setReportsOpen}>
                <DialogContent className="sm:max-w-[440px]">
                    <DialogHeader>
                        <DialogTitle>Today’s report</DialogTitle>
                        <DialogDescription>
                            {date.weekday}, {date.month} {date.date}. Totals for the full day, independent of the current filter.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-2 gap-2.5">
                        {reportStats.map((s) => (
                            <div key={s.label} className="rounded-[10px] bg-(--board) px-3 py-2.5 ring-1 ring-(--line)">
                                <p className="font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">{s.label}</p>
                                <p className="mt-1 text-[20px] leading-6 font-semibold tabular-nums">{s.value}</p>
                            </div>
                        ))}
                    </div>
                    <DialogFooter>
                        <DialogClose className={cn('h-9 rounded-[9px] px-3.5 text-[13px] font-medium ring-1 ring-(--line) hover:bg-(--board)', focusRing)}>Close</DialogClose>
                        <button type="button" onClick={downloadCsv} className={cn('h-9 rounded-[9px] bg-foreground px-3.5 text-[13px] font-medium text-background hover:bg-foreground/90', focusRing)}>
                            Download CSV
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
                <DialogContent className="sm:max-w-[440px]">
                    <DialogHeader>
                        <DialogTitle>Help and support</DialogTitle>
                        <DialogDescription>How this timetable board works.</DialogDescription>
                    </DialogHeader>
                    <ul className="flex flex-col gap-2 text-[13px] leading-5 text-muted-foreground">
                        <li>
                            <span className="font-medium text-foreground">Search</span>: press <kbd className="rounded-[5px] px-1.5 py-0.5 font-mono text-[10px] ring-1 ring-(--line)">⌘K</kbd> /{' '}
                            <kbd className="rounded-[5px] px-1.5 py-0.5 font-mono text-[10px] ring-1 ring-(--line)">Ctrl+K</kbd> and type a teacher or class name.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">Day / Week</span>: switch ranges; in Week, select any day cell to open that day.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">Teachers / Classes</span>: group the board’s rows by teacher or by class group.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">Blocks</span>: filter by school block (sidebar list or the dropdown); use “+” in the sidebar to add a block.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">New lesson</span>: adds a lesson after a clash check against the teacher’s timetable.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">Lesson cards</span>: select any block for its room, teacher and notes, and to message the teacher.
                        </li>
                        <li>
                            <span className="font-medium text-foreground">Reports</span>: sidebar → Reports downloads today’s timetable as CSV.
                        </li>
                    </ul>
                    <DialogFooter>
                        <DialogClose className={cn('h-9 rounded-[9px] bg-foreground px-3.5 text-[13px] font-medium text-background hover:bg-foreground/90', focusRing)}>Done</DialogClose>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <NewVisitDialog
                open={creating}
                onOpenChange={setCreating}
                caregivers={boardTeachers.filter((c) => !c.calledOut)}
                visits={dayVisits(0)}
                onCreate={(draft) => {
                    const id = `new-${added.length + 1}`
                    const area = (caregiverOf(draft.caregiver)?.area ?? blocks[0]) as Area
                    setAdded((list) => [...list, { ...draft, id, area, status: 'confirmed' }])
                    void persistLesson(draft, id, area)
                    setOffset(0)
                    setView('day')
                    setShowAll(true)
                    setSelected(null)
                    setFlash(id)
                }}
            />
        </div>
    )
}

/** A settings row with a working switch. */
function ToggleRow({ label, description, on, onToggle }: { label: string; description: string; on: boolean; onToggle: () => void }) {
    return (
        <div className="flex items-center justify-between gap-4 rounded-[10px] bg-(--board) px-3 py-2.5 ring-1 ring-(--line)">
            <div className="min-w-0">
                <p className="text-[13px] font-medium">{label}</p>
                <p className="text-[12px] leading-4 text-muted-foreground">{description}</p>
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={label}
                onClick={onToggle}
                className={cn('relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors', on ? 'bg-foreground' : 'bg-muted-foreground/30', focusRing)}>
                <span aria-hidden className={cn('absolute top-0.5 size-5 rounded-full bg-card shadow transition-all', on ? 'start-[22px]' : 'start-0.5')} />
            </button>
        </div>
    )
}
