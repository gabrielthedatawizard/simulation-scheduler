'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { flash, getAgent, pendingConfirm } from '@/components/panelo-ui/lib/agent'

type Block = { type: string; id?: string; name?: string; input?: any; text?: string }
export type AgentStep = { ref: string; action: string; args?: unknown[] }
type Step = AgentStep

export type AgentChatEntry = { role: 'user'; text: string } | { role: 'assistant'; text: string; error?: boolean } | { role: 'step'; text: string; ok: boolean }

// ponytail: a hard stop on tool round trips per request; raised so multi-stage
// retrieve, analyze, verify, propose tasks can finish instead of truncating.
const MAX_TURNS = 14

/** A step in plain words for the activity log, like "Set Search workflows to slack". */
function describe({ ref, action, args = [] }: Step) {
    const [arg] = args
    switch (action) {
        case 'press':
            return args.length ? `Chose “${arg}” from ${ref}` : `Pressed ${ref}`
        case 'setValue':
            return `Set ${ref} to “${arg}”`
        case 'setPressed':
        case 'setChecked':
            return arg ? ref : `Turned off ${ref}`
        case 'setOpen':
            return `${arg ? 'Opened' : 'Closed'} ${ref}`
        case 'clear':
            return `Cleared ${ref}`
        default:
            return `${action} ${ref}`
    }
}

/**
 * A failed step's reason in one sentence a person can act on. The bridge's errors are written for
 * the model (one lists every label on the page), so a person gets the gist and the model the rest.
 */
export function humanize(message: string) {
    const missing = message.match(/No component "([^"]+)"/)
    if (missing) return `I couldn’t find “${missing[1]}” on the page, so I stopped there.`
    return message.split(/(?<=\.)\s/)[0]
}

/**
 * Chat with an agent that operates the page through the agent bridge. The model runs on the server
 * (`endpoint`); its snapshot, act and query calls run here, against the components on screen.
 */
export function useAgentChat({ endpoint = '/api/agent', onRun }: { endpoint?: string; onRun?: () => void } = {}) {
    const [entries, setEntries] = useState<AgentChatEntry[]>([])
    const [busy, setBusy] = useState(false)
    const history = useRef<{ role: 'user' | 'assistant'; content: unknown }[]>([])
    const confirm = useSyncExternalStore(pendingConfirm.subscribe, pendingConfirm.get, pendingConfirm.getServer)

    // Components register with the bridge as they mount, so create it with the page.
    useEffect(() => void getAgent(), [])

    const add = (entry: AgentChatEntry) => setEntries((all) => [...all, entry])

    // Runs act steps on the page and logs each one, the same way for the model and for scripted demos.
    async function runSteps(steps: Step[]) {
        const result = await getAgent().act({ steps })
        steps.forEach((step, i) => {
            if (result.error && i > result.error.step) return
            add({ role: 'step', text: describe(step), ok: !result.error || i < result.error.step })
        })
        result.steps.forEach((done) => flash(done.ref))
        return result
    }

    async function runTool(call: Block) {
        const agent = getAgent()
        try {
            if (call.name === 'snapshot') {
                add({ role: 'step', text: 'Read the dashboard', ok: true })
                return JSON.stringify(agent.snapshot())
            }
            if (call.name === 'query') {
                add({ role: 'step', text: `Looked for ${call.input?.text ?? call.input?.within ?? call.input?.kind}`, ok: true })
                return JSON.stringify(await agent.query(call.input))
            }
            if (call.name === 'act') return JSON.stringify(await runSteps(call.input?.steps ?? []))
            return `Unknown tool ${call.name}`
        } catch (error) {
            add({ role: 'step', text: `${call.name} failed`, ok: false })
            return `Error: ${(error as Error).message}`
        }
    }

    async function send(text: string) {
        if (busy || !text.trim()) return
        onRun?.()
        setBusy(true)
        add({ role: 'user', text })
        history.current.push({ role: 'user', content: text })
        let replied = false
        try {
            for (let turn = 0; turn < MAX_TURNS; turn++) {
                const res = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ messages: history.current }),
                })
                const data = await res.json().catch(() => ({}))
                if (!res.ok) throw new Error(data.error ?? 'The assistant is unavailable right now.')

                const content: Block[] = data.content
                history.current.push({ role: 'assistant', content })
                content.forEach((block) => {
                    if (block.type === 'text' && block.text?.trim()) {
                        replied = true
                        add({ role: 'assistant', text: block.text })
                    }
                })

                const calls = content.filter((block) => block.type === 'tool_use')
                if (!calls.length) break
                const results = []
                for (const call of calls) results.push({ type: 'tool_result', tool_use_id: call.id, content: await runTool(call) })
                history.current.push({ role: 'user', content: results })
            }
            // A run that ends on tool calls (or hits the turn cap) must still tell the person the outcome.
            if (!replied) {
                add({
                    role: 'assistant',
                    text: 'I stopped there without completing that task, and no changes were made. Try a suggestion chip above, the read-only checks below, or ask me to propose the change for your approval instead.',
                    error: true,
                })
            }
        } catch (error) {
            // A half-finished turn can't be continued, so the next message starts a fresh conversation.
            history.current = []
            add({ role: 'assistant', text: (error as Error).message, error: true })
        } finally {
            setBusy(false)
        }
    }

    /**
     * Plays known steps without calling the model: free, instant and the same every time. Made for
     * suggestion buttons on a public demo, so only typed requests cost a model call.
     */
    async function play({ prompt, steps, reply }: { prompt: string; steps: Step[]; reply: string }) {
        if (busy) return
        onRun?.()
        setBusy(true)
        add({ role: 'user', text: prompt })
        try {
            const result = await runSteps(steps)
            add({ role: 'assistant', text: result.error ? `${humanize(result.error.message)} Nothing after that step ran.` : reply, error: Boolean(result.error) })
        } catch (error) {
            add({ role: 'assistant', text: (error as Error).message, error: true })
        } finally {
            setBusy(false)
        }
    }

    return { entries, busy, send, play, confirm }
}
