'use client'

import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { Check, Loader2, RefreshCw, Send, Sparkles, X } from 'lucide-react'

import { useAgentChat, type AgentChatEntry } from '@/components/panelo-ui/hooks/use-agent-chat'
import { Sheet, SheetContent, SheetTitle } from '@/components/panelo-ui/ui/sheet'
import { focusRing } from '@/components/panelo-ui/blocks/dashboard-pages/thirteen/data'
import { cn } from '@/components/panelo-ui/lib/utils'
import type { AuditEntry } from '@/lib/scheduling/types'

/**
 * Cion AI panel.
 *
 * Two control paths, both gated:
 * 1. UI actions: Cion drives the real dashboard controls through the Panelo
 *    agent bridge (snapshot/act/query). Steps that need a person surface
 *    through `confirm` below before anything runs.
 * 2. Data actions: Cion proposes creates/deletes through the secret-gated
 *    API. They sit in the activity feed as PROPOSED until a person approves
 *    them here. Approved actions reload the board with server truth.
 * Read-only tools (summarize, clash scan) run immediately and are logged.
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
    const [suggestionLog, setSuggestionLog] = useState<AgentChatEntry[]>([])
    const [activity, setActivity] = useState<AuditEntry[]>([])
    const [toolText, setToolText] = useState<string | null>(null)
    const [toolBusy, setToolBusy] = useState(false)
    const [decidingId, setDecidingId] = useState<string | null>(null)

    const refreshActivity = useCallback(async () => {
        try {
            const res = await fetch('/api/agent/activity?limit=30')
            if (!res.ok) return
            const data = await res.json()
            if (Array.isArray(data.activity)) setActivity(data.activity)
        } catch {
            // Feed stays stale until the next refresh.
        }
    }, [])

    useEffect(() => {
        if (open) void refreshActivity()
    }, [open, refreshActivity])

    const submitChat = (e: FormEvent) => {
        e.preventDefault()
        const text = draft.trim()
        if (!text || busy) return
        setDraft('')
        void send(text)
    }

    const runTool = async (tool: 'summarize-today' | 'find-clashes') => {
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

    const decide = async (id: string, decision: 'approve' | 'reject') => {
        setDecidingId(id)
        try {
            const res = await fetch(`/api/agent/activity/${id}/decide`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ decision, decidedBy: 'Coordinator (dashboard)' }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                setToolText(data.error ?? 'The decision could not be recorded.')
                return
            }
            if (decision === 'approve') {
                // Server state changed: reload so the board shows database truth.
                window.location.reload()
                return
            }
            await refreshActivity()
        } catch {
            setToolText('The decision could not be recorded.')
        } finally {
            setDecidingId(null)
        }
    }

    return (
        <Sheet side="right" open={open} onOpenChange={onOpenChange}>
            <SheetContent className="w-[400px] max-w-[94vw] overflow-y-auto bg-(--page) p-4 text-foreground" style={theme}>
                <SheetTitle className="flex items-center gap-2 text-[15px] font-semibold">
                    <span className="grid size-8 place-items-center rounded-[9px] bg-foreground text-background">
                        <Sparkles className="size-4" aria-hidden />
                    </span>
                    Cion AI
                    <span className="ms-auto rounded-full bg-tone-green-bg px-2.5 py-1 text-[11px] font-medium text-tone-green-fg ring-1 ring-tone-green-border">Agent bridge on</span>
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
                                <button
                                    key={s.label}
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        onUiAction?.(s.action)
                                        setSuggestionLog((all) => [
                                            ...all,
                                            { role: 'user', text: s.prompt },
                                            { role: 'step', text: `Pressed ${s.label}`, ok: true },
                                            { role: 'assistant', text: s.reply },
                                        ])
                                    }}
                                    className={cn('h-7 cursor-pointer rounded-full px-2.5 text-[12px] font-medium ring-1 ring-(--line) transition-colors hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                    {s.label}
                                </button>
                            ))}
                        </div>

                        <div className="mt-3 flex max-h-[220px] flex-col gap-2 overflow-y-auto" aria-live="polite">
                            {entries.length === 0 && suggestionLog.length === 0 ? (
                                <p className="text-[12.5px] text-muted-foreground">Ask Cion to work the board, or tap a suggestion above. Suggestions run without a model. Free-form chat needs a Groq key (see README).</p>
                            ) : (
                                <>
                                    {suggestionLog.map((entry, i) => (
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
                    </section>

                    <section aria-label="Cion read-only tools" className="rounded-[12px] bg-card p-3.5 ring-1 ring-(--line)">
                        <p className="font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">Read-only checks</p>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                            <button type="button" disabled={toolBusy} onClick={() => void runTool('summarize-today')} className={cn('h-8 cursor-pointer rounded-[8px] px-3 text-[12.5px] font-medium ring-1 ring-(--line) hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                Summarize today
                            </button>
                            <button type="button" disabled={toolBusy} onClick={() => void runTool('find-clashes')} className={cn('h-8 cursor-pointer rounded-[8px] px-3 text-[12.5px] font-medium ring-1 ring-(--line) hover:bg-(--board) disabled:opacity-40', focusRing)}>
                                Scan for clashes
                            </button>
                        </div>
                        {toolText ? <p className="mt-2.5 text-[12.5px] leading-5 text-muted-foreground">{toolText}</p> : null}
                    </section>

                    <section aria-label="Agent activity" className="rounded-[12px] bg-card p-3.5 ring-1 ring-(--line)">
                        <div className="flex items-center justify-between">
                            <p className="font-mono text-[10.5px] tracking-[0.06em] text-muted-foreground uppercase">Activity trail</p>
                            <button type="button" onClick={() => void refreshActivity()} aria-label="Refresh activity" className={cn('grid size-7 cursor-pointer place-items-center rounded-[7px] text-muted-foreground hover:bg-(--board) hover:text-foreground', focusRing)}>
                                <RefreshCw className="size-3.5" aria-hidden />
                            </button>
                        </div>
                        <div className="mt-2.5 flex flex-col gap-2.5">
                            {activity.length === 0 ? (
                                <p className="text-[12.5px] text-muted-foreground">No recorded activity yet. Runs and proposals appear here.</p>
                            ) : (
                                activity.map((entry) => (
                                    <div key={entry.id} className="rounded-[10px] bg-(--board) px-3 py-2.5 ring-1 ring-(--line)">
                                        <div className="flex items-center gap-2">
                                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] uppercase ring-1', entry.actorType === 'AGENT' ? 'bg-tone-violet-bg text-tone-violet-fg ring-tone-violet-border' : 'bg-card text-muted-foreground ring-(--line)')}>
                                                {entry.actorType === 'AGENT' ? entry.actorName : 'You'}
                                            </span>
                                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] uppercase ring-1', STATUS_CLS[entry.status])}>{entry.status}</span>
                                            <span className="ms-auto font-mono text-[10px] text-muted-foreground">{new Date(entry.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                                        </div>
                                        <p className="mt-1.5 text-[12.5px] leading-5">{entry.summary}</p>
                                        {entry.result ? <p className="mt-1 text-[12px] leading-4 text-muted-foreground">{entry.result}</p> : null}
                                        {entry.status === 'PROPOSED' ? (
                                            <div className="mt-2 flex justify-end gap-2">
                                                <button
                                                    type="button"
                                                    disabled={decidingId === entry.id}
                                                    onClick={() => void decide(entry.id, 'reject')}
                                                    className={cn('h-7 cursor-pointer rounded-[7px] px-2.5 text-[12px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-40', focusRing)}>
                                                    Reject
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={decidingId === entry.id}
                                                    onClick={() => void decide(entry.id, 'approve')}
                                                    className={cn('h-7 cursor-pointer rounded-[7px] bg-foreground px-2.5 text-[12px] font-medium text-background hover:bg-foreground/90 disabled:opacity-40', focusRing)}>
                                                    Approve
                                                </button>
                                            </div>
                                        ) : null}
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
