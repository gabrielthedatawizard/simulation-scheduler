'use client'

import { type FormEvent, type Ref, useState } from 'react'
import { ArrowUpDown, CircleHelp, Plus, Search, Settings } from 'lucide-react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/panelo-ui/ui/avatar'
import { Input } from '@/components/panelo-ui/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/panelo-ui/ui/popover'
import { cn } from '@/components/panelo-ui/lib/utils'

import { focusRing, initials, nav, org, user } from './data'

type SidebarProps = {
    query: string
    onQuery: (value: string) => void
    searchRef?: Ref<HTMLInputElement>
    area: string | null
    onArea: (area: string | null) => void
    areaCounts: Record<string, number>
    /** School blocks in the filter list (starts as AREAS; "Add block" extends it). */
    blocks: string[]
    onAddBlock: (name: string) => void
    /** Nav clicks are handled by the page: Dashboard/Schedule reset, Lessons/Teachers/Classes switch the board, Alerts opens the bell, Exams filters, Reports opens the report dialog. */
    onNav: (label: string) => void
    onHelp: () => void
    onSettings: () => void
}

const item = 'flex h-8 w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[14px] text-foreground/75 transition-colors duration-150 hover:bg-(--rail) hover:text-foreground'
const label = 'px-2.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground/80'
const surface = 'bg-card shadow-xs ring-1 ring-(--line)'

export function Sidebar({ query, onQuery, searchRef, area, onArea, areaCounts, blocks, onAddBlock, onNav, onHelp, onSettings }: SidebarProps) {
    const [activeNav, setActiveNav] = useState(() => nav.flatMap((g) => g.items).find((i) => i.active)?.label ?? 'Schedule')
    const [addOpen, setAddOpen] = useState(false)
    const [newBlock, setNewBlock] = useState('')
    const [blockError, setBlockError] = useState(false)

    const submitBlock = (e: FormEvent) => {
        e.preventDefault()
        const name = newBlock.trim()
        if (!name || blocks.some((b) => b.toLowerCase() === name.toLowerCase())) {
            setBlockError(true)
            return
        }
        onAddBlock(name)
        setNewBlock('')
        setBlockError(false)
        setAddOpen(false)
    }

    return (
        <nav aria-label="Main" className="flex h-full flex-col">
            <Popover>
                <PopoverTrigger className={cn('flex h-[54px] w-full items-center gap-2.5 rounded-[12px] px-2.5 text-start', surface, focusRing)}>
                    <span className="grid size-[30px] shrink-0 place-items-center rounded-[8px] bg-foreground text-background">
                        <VisitlyMark className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] leading-[18px] font-semibold">{org.name}</span>
                        <span className="block truncate text-[12px] leading-4 text-muted-foreground">{org.agency}</span>
                    </span>
                    <ArrowUpDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="sr-only">About this workspace</span>
                </PopoverTrigger>
                <PopoverContent side="bottom" align="start" sideOffset={8} className="w-72 rounded-[14px] p-3.5 shadow-xl">
                    <p className="text-[14px] leading-5 font-semibold">{org.name}</p>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">{org.agency}</p>
                    <div className="mt-3 rounded-[10px] bg-(--board) px-3 py-2.5 text-[12.5px] ring-1 ring-(--line)">
                        <p className="font-medium">Demo workspace</p>
                        <p className="mt-1 leading-5 text-muted-foreground">
                            Sample school data in a single workspace. Multi-school workspaces arrive with accounts in the persistence phase.
                        </p>
                    </div>
                </PopoverContent>
            </Popover>

            <label className={cn('mt-2.5 flex h-9 items-center gap-2 rounded-[10px] px-2.5 focus-within:ring-2 focus-within:ring-ring', surface)}>
                <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <input
                    ref={searchRef}
                    type="search"
                    value={query}
                    onChange={(e) => onQuery(e.currentTarget.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape' && query) {
                            e.preventDefault()
                            onQuery('')
                        }
                    }}
                    placeholder="Search"
                    aria-label="Search teachers and classes"
                    aria-keyshortcuts="Meta+K Control+K"
                    className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[13.5px] [&::-webkit-search-cancel-button]:hidden"
                />
                <kbd className="rounded-[5px] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground ring-1 ring-(--line)">⌘K</kbd>
            </label>

            <div className="mt-6 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pb-6 [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)] [scrollbar-width:none]">
                {nav.map((group) => (
                    <div key={group.label}>
                        <p className={label}>{group.label}</p>
                        <ul className="mt-2 flex flex-col gap-1.5">
                            {group.items.map((entry) => (
                                <li key={entry.label}>
                                    <button
                                        type="button"
                                        aria-current={activeNav === entry.label ? 'page' : undefined}
                                        onClick={() => {
                                            setActiveNav(entry.label)
                                            onNav(entry.label)
                                        }}
                                        className={cn(item, 'text-start', focusRing, activeNav === entry.label && cn(surface, 'font-medium text-foreground hover:bg-card'))}>
                                        <entry.icon className="size-4 shrink-0 opacity-80" aria-hidden />
                                        <span className="flex-1">{entry.label}</span>
                                        {entry.badge ? (
                                            <span className="grid h-[18px] min-w-[18px] place-items-center rounded-[5px] bg-destructive px-1 text-[11px] font-semibold text-white tabular-nums">
                                                {entry.badge}
                                                <span className="sr-only"> new</span>
                                            </span>
                                        ) : null}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}

                <div>
                    <div className="flex items-center justify-between pe-1">
                        <p className={label}>Blocks</p>
                        <Popover open={addOpen} onOpenChange={setAddOpen}>
                            <PopoverTrigger aria-label="Add block" className={cn('grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-(--rail) hover:text-foreground', focusRing)}>
                                <Plus className="size-3.5" aria-hidden />
                            </PopoverTrigger>
                            <PopoverContent side="bottom" align="end" sideOffset={6} className="w-60 rounded-[14px] p-3 shadow-xl">
                                <form
                                    onSubmit={submitBlock}
                                    className="flex flex-col gap-2.5">
                                    <label htmlFor="add-block-name" className="text-[12.5px] font-medium">
                                        New block name
                                    </label>
                                    <Input
                                        id="add-block-name"
                                        autoFocus
                                        placeholder="eg. Library Wing"
                                        value={newBlock}
                                        onValueChange={(v) => {
                                            setNewBlock(String(v ?? ''))
                                            setBlockError(false)
                                        }}
                                        aria-invalid={blockError || undefined}
                                    />
                                    {blockError ? (
                                        <p role="alert" className="text-[12px] text-destructive">
                                            Enter a new block name that is not already listed.
                                        </p>
                                    ) : null}
                                    <div className="flex justify-end gap-2">
                                        <button type="button" onClick={() => setAddOpen(false)} className={cn('h-8 rounded-[8px] px-3 text-[12.5px] text-muted-foreground hover:text-foreground', focusRing)}>
                                            Cancel
                                        </button>
                                        <button type="submit" className={cn('h-8 rounded-[8px] bg-foreground px-3 text-[12.5px] font-medium text-background hover:bg-foreground/90', focusRing)}>
                                            Add block
                                        </button>
                                    </div>
                                </form>
                            </PopoverContent>
                        </Popover>
                    </div>
                    <ul className="mt-1.5 flex flex-col gap-0.5">
                        {blocks.map((name) => {
                            const on = area === name
                            return (
                                <li key={name}>
                                    <button
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => onArea(on ? null : name)}
                                        className={cn(item, 'h-[30px] text-[13.5px]', focusRing, on && cn(surface, 'text-foreground hover:bg-card'))}>
                                        <span aria-hidden className={cn('size-2 shrink-0 rounded-[2px]', on ? 'bg-foreground' : 'bg-muted-foreground/30')} />
                                        <span className="flex-1 text-start">{name}</span>
                                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{areaCounts[name] ?? 0}</span>
                                    </button>
                                </li>
                            )
                        })}
                    </ul>
                </div>
            </div>

            <ul className="flex flex-col gap-1">
                <li>
                    <button type="button" onClick={onHelp} className={cn(item, 'text-start', focusRing)}>
                        <CircleHelp className="size-4 opacity-80" aria-hidden />
                        Help and support
                    </button>
                </li>
                <li>
                    <button type="button" onClick={onSettings} className={cn(item, 'text-start', focusRing)}>
                        <Settings className="size-4 opacity-80" aria-hidden />
                        Settings
                    </button>
                </li>
            </ul>
            <Popover>
                <PopoverTrigger className={cn('mt-3 flex h-[54px] w-full items-center gap-2.5 rounded-[12px] px-2.5 text-start', surface, focusRing)}>
                    <Avatar className="size-8">
                        {user.avatar ? <AvatarImage src={user.avatar} alt="" /> : null}
                        <AvatarFallback>{initials(user.name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] leading-[18px] font-semibold">{user.name}</span>
                        <span className="block truncate text-[12px] leading-4 text-muted-foreground">{user.role}</span>
                    </span>
                    <ArrowUpDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="sr-only">Account</span>
                </PopoverTrigger>
                <PopoverContent side="top" align="start" sideOffset={8} className="w-72 rounded-[14px] p-3.5 shadow-xl">
                    <p className="text-[14px] leading-5 font-semibold">{user.name}</p>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">{user.role} · SimSchedule</p>
                    <div className="mt-3 rounded-[10px] bg-(--board) px-3 py-2.5 text-[12.5px] ring-1 ring-(--line)">
                        <p className="font-medium">Demo sign-in</p>
                        <p className="mt-1 leading-5 text-muted-foreground">
                            You are browsing as the timetable coordinator — no password in this demo. Real accounts arrive with the Postgres/auth phase.
                        </p>
                    </div>
                </PopoverContent>
            </Popover>
        </nav>
    )
}

/** The demo brand: a V with a dot, like a pin dropped on a visit. */
function VisitlyMark({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
            <path d="M2.5 3.5 7 13l3.2-6.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="12.4" cy="3.9" r="1.7" fill="currentColor" />
        </svg>
    )
}
