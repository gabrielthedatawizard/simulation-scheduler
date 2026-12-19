'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Check, Loader2, RefreshCw, Send, Sparkles, X } from 'lucide-react'

import { Button } from '@ui-sdk/react/button'
import { useAgentChat, type AgentChatEntry } from '@/components/panelo-ui/hooks/use-agent-chat'
import { Sheet, SheetContent, SheetTitle } from '@/components/panelo-ui/ui/sheet'
import { focusRing } from '@/components/panelo-ui/blocks/dashboard-pages/thirteen/data'
import { cn } from '@/components/panelo-ui/lib/utils'
import type { AgentStats, AuditEntry } from '@/lib/scheduling/types'

/**
 * Cion AI panel.
 *
 * Two control paths, both gated:
 * 1. UI actions: Cion drives the real dashboard controls through the Panelo
 *    agent bridge (snapshot/act/query). Steps that need a person surface
 *    through `confirm` below before anything runs.
 * 2. Data actions: Cion proposes creates/deletes through the secret-gated
 *    API (or the chat server tool). They sit in the activity feed as PROPOSED
 *    until a person approves them here. Approved actions refresh the board
 *    through a `cion:data-changed` window event, no page reload.
 * Read-only tools (summarize, clash scan) run immediately and are logged.
 * The activity feed polls while the panel is open. The panel width is
 * resizable by dragging its left edge (or with arrow keys when focused).
 */

const theme = {
    '--page': 'color-mix(in oklab, color-mix(in oklab, var(--background) 96%, var(--foreground)) 97.5%, var(--tone-yellow-solid))',
    '--board': 'color-mix(in oklab, color-mix(in oklab, var(--card) 96.5%, var(--foreground)) 98%, var(--tone-yellow-solid))',
    '--line': 'color-mix(in oklab, var(--card) 91.5%, var(--foreground))',
    '--line-strong': 'color-mix(in oklab, var(--card) 84%, var(--foreground))',
} as CSSProperties

export type CionUiAction = 'next-day' | 'prev-day' | 'week' | 'day' | 'classes' | 'teachers'

const SUGGESTIONS: { label: string; prompt: string; action: CionUiAction; reply: string }[] = [
    { label: 'Show next day', prompt: 'Show the next day', action: 'next-day', reply: 'Moved the board to the next day.' },
    { label: 'Show previous day', prompt: 'Show the previous day', action: 'prev-day', reply: 'Moved the board back one day.' },
    { label: 'Week view', prompt: 'Switch to week view', action: 'week', reply: 'Switched to the week board.' },
    { label: 'Day view', prompt: 'Switch to day view', action: 'day', reply: 'Switched back to the day board.' },
    { label: 'By class', prompt: 'Group the board by class', action: 'classes', reply: 'Grouped the board by class.' },
    { label: 'By teacher', prompt: 'Group the board by teacher', action: 'teachers', reply: 'Grouped the board by teacher.' },
]

const STATUS_CLS: Record<AuditEntry['status'], string> = {
    PROPOSED: 'bg-tone-orange-bg text-tone-orange-fg ring-tone-orange-border',
    APPROVED: 'bg-tone-blue-bg text-tone-blue-fg ring-tone-blue-border',
    EXECUTED: 'bg-tone-green-bg text-tone-green-fg ring-tone-green-border',
    REJECTED: 'bg-destructive/10 text-destructive ring-destructive/30',
    FAILED: 'bg-destructive/10 text-destructive ring-destructive/30',
}

const PANEL_MIN = 320
const PANEL_MAX = 800
const PANEL_DEFAULT = 400

/** Hide internal database ids that older audit rows may contain. */
function cleanText(value?: string): string | undefined {
    if (!value) return value
    return value.replace(/\b[a-z0-9]{24,}\b/gi, '').replace(/\s{2,}/g, ' ').replace(/\s([.,])/g, '$1').trim() || undefined
}

function outcomeText(entry: AuditEntry, updated: AuditEntry): string {
    if (updated.status === 'FAILED') return `Recorded, but execution failed: ${cleanText(updated.result) ?? 'the change could not be applied.'}`
    if (updated.status === 'REJECTED') return 'Rejected. Nothing was changed.'
    const payload = entry.payload as { type?: string; event?: { title?: string; start?: string }; teacher?: { name?: string } } | undefined
    if (payload?.type === 'CREATE_TEACHER') {
        return `Approved. ${payload.teacher?.name ?? 'The teacher'} is registered and listed on the board. Schedule a lesson to add it to the timetable.`
    }
    if (payload?.type === 'CREATE_EVENT' && payload.event?.start) {
        const day = new Date(payload.event.start).toLocaleDateString('en-GB', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
        return `Approved. Created "${payload.event.title}" for ${day}. The board has been refreshed.`
    }
    if (payload?.type === 'DELETE_EVENT') return 'Approved. The lesson was removed and the board has been refreshed.'
    const result = cleanText(updated.result)
    return result ? `Approved. ${result}` : 'Approved. Done.'
}

export function CionPanel({
    open,
    onOpenChange,
    onUiAction,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
    onUiAction?: (action: CionUiAction) => void
}) {
    const { entries, busy, send, confirm } = useAgentChat()
    const [draft, setDraft] = useState('')
    const [localLog, setLocalLog] = useState<AgentChatEntry[]>([])
    const [activity, setActivity] = useState<AuditEntry[]>([])
    const [stats, setStats] = useState<AgentStats | null>(null)
    const [toolText, setToolText] = useState<string | null>(null)
    const [toolBusy, setToolBusy] = useState(false)
    const [decidingId, setDecidingId] = useState<string | null>(null)
    const [panelWidth, setPanelWidth] = useState(PANEL_DEFAULT)
    const prevBusy = useRef(false)

    const refreshActivity = useCallback(async () => {
        try {
            const res = await fetch('/api/agent/activity?limit=30')
            if (!res.ok) return
            const data = await res.json()
            if (Array.isArray(data.activity)) setActivity(data.activity)
            const statsRes = await fetch('/api/agent/stats')
            if (statsRes.ok) {
                const statsData = await statsRes.json()
                if (statsData.stats) setStats(statsData.stats as AgentStats)
            }
        } catch {
            // Feed stays stale until the next poll.
        }
    }, [])

    // Live feed while the panel is open.
    useEffect(() => {
        if (!open) return
        void refreshActivity()
        const timer = window.setInterval(() => void refreshActivity(), 5000)
        return () => window.clearInterval(timer)
    }, [open, refreshActivity])

    // Refresh as soon as a chat run finishes.
    useEffect(() => {
        if (prevBusy.current && !busy) void refreshActivity()
        prevBusy.current = busy
    }, [busy, refreshActivity])

    const clampWidth = (w: number) => Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(w)))

    const onResizeStart = (e: ReactPointerEvent<HTMLDivElement>) => {
        e.preventDefault()
        const startX = e.clientX
        const startWidth = panelWidth
        const onMove = (move: PointerEvent) => setPanelWidth(clampWidth(startWidth + (startX - move.clientX)))
        const onUp = () => {
            window.removeEventListener('pointermove', onMove)
            window.removeEventListener('pointerup', onUp)
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
    }

    const onResizeKey = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'ArrowLeft') {
            e.preventDefault()
            setPanelWidth((w) => clampWidth(w + 16))
        } else if (e.key === 'ArrowRight') {
            e.preventDefault()
            setPanelWidth((w) => clampWidth(w - 16))
        }
    }

    const submitChat = (e: FormEvent) => {
        e.preventDefault()
        const text = draft.trim()
        if (!text || busy) return
        setDraft('')
        void send(text)
    }

    const runTool = async (tool: 'summarize-today' | 'find-clashes' | 'analyze-schedule' | 'find-duplicates') => {
        setToolBusy(true)
        try {
            const res = await fetch('/api/agent/tools', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ tool }),
            })
            const data = await res.json().catch(() => ({}))
            setToolText(res.ok ? data.result?.text ?? 'Done.' : (data.error ?? 'The tool is unavailable right now.'))
        } catch {
            setToolText('The tool is unavailable right now.')
        } finally {
            setToolBusy(false)
            void refreshActivity()
        }
    }

    const runGenerate = async () => {
        setToolBusy(true)
        try {
            const res = await fetch('/api/agent/schedule/generate', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({}),
            })
            const data = await res.json().catch(() => ({}))
            setToolText(
                res.ok && data.activity
                    ? `Proposal recorded: ${data.activity.summary}. Approve it above when ready.`
                    : (data.error ?? 'Schedule generation failed.')
            )
        } catch {
            setToolText('Schedule generation failed. Check the solver service connection.')
        } finally {
            setToolBusy(false)
            void refreshActivity()
        }
    }

    const decide = async (entry: AuditEntry, decision: 'approve' | 'reject') => {
        setDecidingId(entry.id)
        try {
            const res = await fetch(`/api/agent/activity/${entry.id}/decide`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ decision, decidedBy: 'Coordinator (dashboard)' }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                setLocalLog((all) => [...all, { role: 'assistant', text: data.error ?? 'The decision could not be recorded.', error: true }])
                return
            }
            const updated = data.activity as AuditEntry
            if (decision === 'approve' && updated.status === 'EXECUTED') {
                window.dispatchEvent(new CustomEvent('cion:data-changed'))
            }
            setLocalLog((all) => [...all, { role: 'assistant', text: outcomeText(entry, updated) }])
            await refreshActivity()
        } catch {
            setLocalLog((all) => [...all, { role: 'assistant', text: 'The decision could not be recorded. Try again.', error: true }])
        } finally {
            setDecidingId(null)
        }
    }

    const pending = activity.filter((a) => a.status === 'PROPOSED')
    const trail = activity.filter((a) => a.status !== 'PROPOSED')

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="relative max-w-[94vw] overflow-y-auto bg-(--page) p-4 text-foreground" style={{ ...theme, width: panelWidth }}>
                <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize Cion panel"
                    title="Drag to resize. Double-click resets."
                    tabIndex={0}
                    onPointerDown={onResizeStart}
                    onKeyDown={onResizeKey}
                    onDoubleClick={() => setPanelWidth(PANEL_DEFAULT)}
                    className="absolute inset-y-0 left-0 z-10 w-2.5 cursor-col-resize touch-none outline-none focus-visible:bg-foreground/10"
                />
                <SheetTitle className="flex items-center gap-2 text-[15px] font-semibold">
                    <span className="grid size-8 place-items-center rounded-[9px] bg-foreground text-background">
                        <Sparkles className="size-4" aria-hidden />
                    </span>
                    Cion AI
                    <span className="ms-auto flex items-center gap-1.5 rounded-full bg-tone-green-bg px-2.5 py-1 text-[11px] font-medium text-tone-green-fg ring-1 ring-tone-green-border">
                        <span aria-hidden className="relative size-1.5 rounded-full bg-tone-green-solid">
                            <span className="absolute inset-0 animate-ping rounded-full bg-tone-green-solid/60 motion-reduce:hidden" />
                        </span>
                        Agent bridge on
                    </span>
                </SheetTitle>
                <p className="mt-1.5 text-[12.5px] leading-5 text-muted-foreground">
                    Cion operates this dashboard through its real controls and proposes data changes through the API. Proposals do nothing until you approve them below.
                </p>

                {confirm ? (
                    <div role="alertdialog" aria-label="Cion AI confirmation" className="mt-4 rounded-[12px] bg-card p-3.5 ring-1 ring-(--line-strong)">
                        <p className="text-[13px] leading-5">{confirm.text}</p>
                        <div className="mt-3 flex justify-end gap-2">
                            <button type="button" onClick={() => confirm.answer(false)} className={cn('h-8 cursor-pointer rounded-[8px] px-3 text-[12.5px] font-medium text-muted-foreground hover:text-foreground', focusRing)}>
                                Decline
                            </button>
                            <button type="button" onClick={() => confirm.answer(true)} className={cn('h-8 cursor-pointer rounded-[8px] bg-foreground px-3 text-[12.5px] font-medium text-background hover:bg-foreground/90', focusRing)}>
                                Approve
                            </button>
                        </div>
                    </div>
                ) : null}

                <div className="mt-4 flex flex-col gap-4">
                    <section aria-label="Ask Cion" className="rounded-[12px] bg-card p-3.5 ring-1 ring-(--line)">
                        <div className="flex flex-wrap gap-1.5">
                            {SUGGESTIONS.map((s) => (
                                <Button
                                    key={s.label}
                                   
                                    disabled={busy}
                                    onClick={() => {
                                        onUiAction?.(s.action)
                                        setLocalLog((all) => [
                                            ...all,
                                            { role: 'user', text: s.prompt },
                                            { role: 'step', text: `Pressed ${s.label}`, ok: true },
                                            { role: 'assistant', text: s.reply },
                                        ])
                                    }}
                                    className={cn('h-7 cursor-pointer rounded-full px-2.5 text-[12px] font-medium ring-1 ring-(--line) transition-colors hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                    {s.label}
                                </Button>
                            ))}
                        </div>

                        <div className="mt-3 flex max-h-[220px] flex-col gap-2 overflow-y-auto" aria-live="polite">
                            {entries.length === 0 && localLog.length === 0 ? (
                                <p className="text-[12.5px] text-muted-foreground">Ask Cion to work the board, or tap a suggestion above. Suggestions run without a model. Free-form chat needs a Groq key (see README).</p>
                            ) : (
                                <>
                                    {localLog.map((entry, i) => (
                                        <ChatLine key={`s-${i}`} entry={entry} />
                                    ))}
                                    {entries.map((entry, i) => (
                                        <ChatLine key={`c-${i}`} entry={entry} />
                                    ))}
                                </>
                            )}
                            {busy ? (
                                <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                                    <Loader2 className="size-3.5 animate-spin" aria-hidden /> Cion is working…
                                </p>
                            ) : null}
                        </div>

                        <form onSubmit={submitChat} className="mt-3 flex gap-2">
                            <label htmlFor="cion-chat-input" className="sr-only">
                                Message Cion AI
                            </label>
                            <input
                                id="cion-chat-input"
                                value={draft}
                                onChange={(e) => setDraft(e.target.value)}
                                placeholder="Ask Cion to work the board…"
                                className="h-9 min-w-0 flex-1 rounded-[9px] bg-(--board) px-3 text-[13px] ring-1 ring-(--line) outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            />
                            <button type="submit" disabled={busy || !draft.trim()} aria-label="Send to Cion AI" className={cn('grid size-9 shrink-0 cursor-pointer place-items-center rounded-[9px] bg-foreground text-background hover:bg-foreground/90 disabled:opacity-40', focusRing)}>
                                <Send className="size-4" aria-hidden />
                            </button>
                        </form>

                        {pending.length > 0 ? (
                            <div className="mt-3 border-t border-(--line) pt-3">
                                <p className="font-mono text-[10.5px] tracking-[0.06em] text-tone-orange-fg uppercase">Approval needed</p>
                                <div className="mt-2 flex flex-col gap-2">
                                    {pending.map((entry) => (
                                        <div key={entry.id} className="rounded-[10px] bg-tone-orange-bg/60 px-3 py-2.5 ring-1 ring-tone-orange-border">
                                            <p className="text-[12.5px] leading-5">{cleanText(entry.summary)}</p>
                                            <div className="mt-2 flex justify-end gap-2">
                                                <button
                                                    type="button"
                                                    disabled={decidingId === entry.id}
                                                    onClick={() => void decide(entry, 'reject')}
                                                    className={cn('h-7 cursor-pointer rounded-[7px] px-2.5 text-[12px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-40', focusRing)}>
                                                    Reject
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={decidingId === entry.id}
                                                    onClick={() => void decide(entry, 'approve')}
                                                    className={cn('h-7 cursor-pointer rounded-[7px] bg-foreground px-2.5 text-[12px] font-medium text-background hover:bg-foreground/90 disabled:opacity-40', focusRing)}>
                                                    Approve
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                    </section>

                    <section aria-label="Cion read-only tools" className="rounded-[12px] bg-card p-3.5 ring-1 ring-(--line)">
                        <p className="font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">Schedule tools</p>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                            <button type="button" disabled={toolBusy} onClick={() => void runTool('summarize-today')} className={cn('h-8 cursor-pointer rounded-[8px] px-3 text-[12.5px] font-medium ring-1 ring-(--line) hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                Summarize today
                            </button>
                            <button type="button" disabled={toolBusy} onClick={() => void runTool('find-clashes')} className={cn('h-8 cursor-pointer rounded-[8px] px-3 text-[12.5px] font-medium ring-1 ring-(--line) hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                Scan for clashes
                            </button>
                            <button type="button" disabled={toolBusy} onClick={() => void runTool('analyze-schedule')} className={cn('h-8 cursor-pointer rounded-[8px] px-3 text-[12.5px] font-medium ring-1 ring-(--line) hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                Analyze schedule
                            </button>
                            <button type="button" disabled={toolBusy} onClick={() => void runTool('find-duplicates')} className={cn('h-8 cursor-pointer rounded-[8px] px-3 text-[12.5px] font-medium ring-1 ring-(--line) hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                Find duplicates
                            </button>
                            <button type="button" disabled={toolBusy} onClick={() => void runGenerate()} className={cn('h-8 cursor-pointer rounded-[8px] bg-foreground px-3 text-[12.5px] font-medium text-background hover:bg-foreground/90 disabled:opacity-40', focusRing)}>
                                Generate week schedule
                            </button>
                        </div>
                        {toolText ? <p className="mt-2.5 text-[12.5px] leading-5 whitespace-pre-line text-muted-foreground">{toolText}</p> : null}
                    </section>

                    <section aria-label="Agent supervision" className="rounded-[12px] bg-card p-3.5 ring-1 ring-(--line)">
                        <p className="font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">Supervision</p>
                        {stats ? (
                            <>
                                <div className="mt-2.5 grid grid-cols-4 gap-2">
                                    <div className="rounded-[9px] bg-(--board) px-2.5 py-2 ring-1 ring-(--line)">
                                        <p className="font-mono text-[9.5px] tracking-[0.05em] text-muted-foreground uppercase">Success</p>
                                        <p className="mt-0.5 text-[16px] leading-5 font-semibold tabular-nums">{stats.totals.successRate === null ? 'n/a' : `${stats.totals.successRate}%`}</p>
                                    </div>
                                    <div className="rounded-[9px] bg-(--board) px-2.5 py-2 ring-1 ring-(--line)">
                                        <p className="font-mono text-[9.5px] tracking-[0.05em] text-muted-foreground uppercase">Executed</p>
                                        <p className="mt-0.5 text-[16px] leading-5 font-semibold tabular-nums">{stats.totals.executed}</p>
                                    </div>
                                    <div className="rounded-[9px] bg-(--board) px-2.5 py-2 ring-1 ring-(--line)">
                                        <p className="font-mono text-[9.5px] tracking-[0.05em] text-muted-foreground uppercase">Failed</p>
                                        <p className="mt-0.5 text-[16px] leading-5 font-semibold tabular-nums">{stats.totals.failed}</p>
                                    </div>
                                    <div className="rounded-[9px] bg-(--board) px-2.5 py-2 ring-1 ring-(--line)">
                                        <p className="font-mono text-[9.5px] tracking-[0.05em] text-muted-foreground uppercase">Pending</p>
                                        <p className="mt-0.5 text-[16px] leading-5 font-semibold tabular-nums">{stats.totals.proposed}</p>
                                    </div>
                                </div>
                                <div className="mt-3 flex flex-col gap-2">
                                    {stats.byActor.map((actor) => (
                                        <div key={`${actor.actorType}-${actor.actorName}`}>
                                            <div className="flex items-baseline justify-between gap-2 text-[12px]">
                                                <span className="truncate font-medium">{actor.actorName}</span>
                                                <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                                                    {actor.successRate === null ? 'no completed actions yet' : `${actor.executed} ok · ${actor.failed} failed · ${actor.successRate}%`}
                                                </span>
                                            </div>
                                            <div aria-hidden className="mt-1 h-1 overflow-hidden rounded-full bg-(--well)">
                                                <div className="h-full rounded-full bg-foreground/70" style={{ width: `${actor.successRate ?? 0}%` }} />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <p className="mt-2.5 text-[11.5px] leading-4 text-muted-foreground">
                                    Rates count executed against failed agent actions in the audit trail. Rejected proposals are shown in the trail but do not lower the success rate.
                                </p>
                            </>
                        ) : (
                            <p className="mt-2 text-[12.5px] text-muted-foreground">Loading supervision numbers…</p>
                        )}
                    </section>

                    <section aria-label="Agent activity" className="rounded-[12px] bg-card p-3.5 ring-1 ring-(--line)">
                        <div className="flex items-center justify-between">
                            <p className="font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">Activity trail</p>
                            <button type="button" onClick={() => void refreshActivity()} aria-label="Refresh activity" className={cn('grid size-7 cursor-pointer place-items-center rounded-[7px] text-muted-foreground hover:bg-(--board) hover:text-foreground', focusRing)}>
                                <RefreshCw className="size-3.5" aria-hidden />
                            </button>
                        </div>
                        <div className="mt-2.5 flex flex-col gap-2.5">
                            {trail.length === 0 ? (
                                <p className="text-[12.5px] text-muted-foreground">No recorded activity yet. Runs and proposals appear here.</p>
                            ) : (
                                trail.map((entry) => (
                                    <div key={entry.id} className="rounded-[10px] bg-(--board) px-3 py-2.5 ring-1 ring-(--line)">
                                        <div className="flex items-center gap-2">
                                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] uppercase ring-1', entry.actorType === 'AGENT' ? 'bg-tone-violet-bg text-tone-violet-fg ring-tone-violet-border' : 'bg-card text-muted-foreground ring-(--line)')}>
                                                {entry.actorType === 'AGENT' ? entry.actorName : 'You'}
                                            </span>
                                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] uppercase ring-1', STATUS_CLS[entry.status])}>{entry.status}</span>
                                            <span className="ms-auto font-mono text-[10px] text-muted-foreground">{new Date(entry.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                                        </div>
                                        <p className="mt-1.5 text-[12.5px] leading-5">{cleanText(entry.summary)}</p>
                                        {cleanText(entry.result) ? <p className="mt-1 text-[12px] leading-4 text-muted-foreground">{cleanText(entry.result)}</p> : null}
                                    </div>
                                ))
                            )}
                        </div>
                        <p className="mt-3 text-[11.5px] leading-4 text-muted-foreground">
                            External Cion sessions connect with the agent secret (Vercel project settings, or your local `.env` file). Proposals need that secret. Approvals happen only here.
                        </p>
                    </section>
                </div>
            </SheetContent>
        </Sheet>
    )
}

function ChatLine({ entry }: { entry: AgentChatEntry }) {
    if (entry.role === 'step') {
        return (
            <p className="flex items-start gap-1.5 font-mono text-[11px] leading-4 text-muted-foreground">
                {entry.ok ? <Check className="mt-0.5 size-3 shrink-0 text-tone-green-fg" aria-hidden /> : <X className="mt-0.5 size-3 shrink-0 text-destructive" aria-hidden />}
                {entry.text}
            </p>
        )
    }
    if (entry.role === 'user') {
        return <p className="text-[13px] leading-5 font-medium">{entry.text}</p>
    }
    return <p className={cn('text-[13px] leading-5', entry.error ? 'text-destructive' : 'text-muted-foreground')}>{entry.text}</p>
}
