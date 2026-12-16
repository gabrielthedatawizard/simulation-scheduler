'use client'

import { useId, useState } from 'react'

import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/panelo-ui/ui/dialog'
import { Input } from '@/components/panelo-ui/ui/input'
import { ChevronsUpDown } from 'lucide-react'
import { cn } from '@/components/panelo-ui/lib/utils'

import { type Caregiver, clock, clockFull, DAY_END, DAY_START, focusRing, type Visit } from './data'

const SERVICES = ['Mathematics', 'English', 'Biology', 'Chemistry', 'Physics', 'History', 'Geography', 'Kiswahili', 'Literature', 'ICT', 'Art & Design', 'Physical Education', 'Exam paper', 'Meeting']
const STARTS = Array.from({ length: (DAY_END - DAY_START) / 30 }, (_, i) => DAY_START + i * 30)
const LENGTHS = [60, 90, 120, 180]

/*
 * Native selects styled with Panelo's SelectTrigger classes. The UI-SDK
 * Select popup crashes the embedded Chromium in the OpenCode preview pane
 * (verified: reproducible tab crash, zero app console/network errors), so
 * the dialog uses native selects with the identical trigger look instead.
 */
const nativeSelect =
    'border-input flex h-9 w-full appearance-none items-center rounded-lg border bg-transparent px-3 py-2 pe-9 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'

type NewVisitProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    caregivers: Caregiver[]
    visits: Visit[]
    onCreate: (visit: Omit<Visit, 'id' | 'status' | 'area'>) => void
}

export function NewVisitDialog({ open, onOpenChange, caregivers, visits, onCreate }: NewVisitProps) {
    const id = useId()
    const [client, setClient] = useState('')
    const [service, setService] = useState(SERVICES[0])
    const [caregiver, setCaregiver] = useState(caregivers[0]?.id ?? '')
    const [start, setStart] = useState(String(15 * 60))
    const [length, setLength] = useState('90')
    const [tried, setTried] = useState(false)

    const from = Number(start)
    const to = Math.min(DAY_END, from + Number(length))
    const name = client.trim()
    // The visit can't sit on top of one the caregiver already has.
    const clash = visits.find((v) => v.caregiver === caregiver && v.start < to && from < v.end)
    const error = !name ? 'Enter the class group name.' : clash ? `Overlaps ${clash.client} (${clock(clash.start)} to ${clock(clash.end)}). Pick another time or teacher.` : ''

    const reset = () => {
        setClient('')
        setTried(false)
    }

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                onOpenChange(next)
                if (!next) reset()
            }}>
            <DialogContent className="sm:max-w-[440px]">
                <DialogHeader>
                    <DialogTitle>New lesson</DialogTitle>
                    <DialogDescription>Adds a confirmed lesson to today’s board, clash-checked against the teacher’s timetable.</DialogDescription>
                </DialogHeader>

                <form
                    id={`${id}-form`}
                    noValidate
                    className="grid gap-4"
                    onSubmit={(e) => {
                        e.preventDefault()
                        setTried(true)
                        if (error) return
                        const short = name.split(' ')
                        onCreate({
                            caregiver,
                            client: name.length <= 14 ? name : `${short[0]} ${short[short.length - 1][0]}.`,
                            clientFull: name,
                            service,
                            start: from,
                            end: to,
                            evv: 'Scheduled',
                        })
                        onOpenChange(false)
                        reset()
                    }}>
                    <Field label="Class group" htmlFor={`${id}-client`}>
                        <Input id={`${id}-client`} autoFocus placeholder="eg. Form 3A" value={client} onValueChange={setClient} aria-invalid={tried && !name ? true : undefined} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Subject">
                            <span className="relative block">
                                <select aria-label="Subject" value={service} onChange={(e) => setService(e.target.value)} className={nativeSelect}>
                                    {SERVICES.map((s) => (
                                        <option key={s} value={s}>
                                            {s}
                                        </option>
                                    ))}
                                </select>
                                <ChevronsUpDown aria-hidden className="pointer-events-none absolute end-3 top-1/2 size-3 -translate-y-1/2 text-muted-foreground opacity-50" />
                            </span>
                        </Field>
                        <Field label="Teacher">
                            <span className="relative block">
                                <select aria-label="Teacher" value={caregiver} onChange={(e) => setCaregiver(e.target.value)} className={nativeSelect}>
                                    {caregivers.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                                </select>
                                <ChevronsUpDown aria-hidden className="pointer-events-none absolute end-3 top-1/2 size-3 -translate-y-1/2 text-muted-foreground opacity-50" />
                            </span>
                        </Field>
                        <Field label="Starts">
                            <span className="relative block">
                                <select aria-label="Start time" value={start} onChange={(e) => setStart(e.target.value)} className={nativeSelect}>
                                    {STARTS.map((m) => (
                                        <option key={m} value={String(m)}>
                                            {clockFull(m)}
                                        </option>
                                    ))}
                                </select>
                                <ChevronsUpDown aria-hidden className="pointer-events-none absolute end-3 top-1/2 size-3 -translate-y-1/2 text-muted-foreground opacity-50" />
                            </span>
                        </Field>
                        <Field label="Length">
                            <span className="relative block">
                                <select aria-label="Length" value={length} onChange={(e) => setLength(e.target.value)} className={nativeSelect}>
                                    {LENGTHS.map((m) => (
                                        <option key={m} value={String(m)}>
                                            {m % 60 ? `${m / 60} hours` : m === 60 ? '1 hour' : `${m / 60} hours`}
                                        </option>
                                    ))}
                                </select>
                                <ChevronsUpDown aria-hidden className="pointer-events-none absolute end-3 top-1/2 size-3 -translate-y-1/2 text-muted-foreground opacity-50" />
                            </span>
                        </Field>
                    </div>
                    <p className={cn('text-[12.5px]', tried && error ? 'text-destructive' : 'text-muted-foreground')} role={tried && error ? 'alert' : undefined}>
                        {tried && error ? error : `${clockFull(from)} to ${clockFull(to)}${clash ? ' · overlaps an existing lesson' : ''}`}
                    </p>
                </form>

                <DialogFooter>
                    <DialogClose className={cn('h-9 rounded-[9px] px-3.5 text-[13px] font-medium ring-1 ring-(--line) hover:bg-(--board)', focusRing)}>Cancel</DialogClose>
                    <button type="submit" form={`${id}-form`} className={cn('h-9 rounded-[9px] bg-foreground px-3.5 text-[13px] font-medium text-background hover:bg-foreground/90', focusRing)}>
                        Add lesson
                    </button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
    return (
        <div className="grid gap-1.5">
            {htmlFor ? (
                <label htmlFor={htmlFor} className="text-[12.5px] font-medium">
                    {label}
                </label>
            ) : (
                <span className="text-[12.5px] font-medium">{label}</span>
            )}
            {children}
        </div>
    )
}
