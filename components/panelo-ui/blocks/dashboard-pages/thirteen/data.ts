import { Bell, CalendarDays, ClipboardList, GraduationCap, LayoutGrid, ChartColumn, ShieldCheck, SlidersHorizontal, UsersRound, type LucideIcon } from 'lucide-react'

/* -------------------------------------------------------------------------- */
/*  Demo data for dashboard-pages/thirteen, adapted from Panelo's Home Care   */
/*  Schedule to a school timetable: teachers are the board rows, lessons and  */
/*  exam papers are the blocks, and areas are school blocks. Times are        */
/*  minutes from midnight. Everything the page shows (counts, hours, passing  */
/*  gaps, cover) is derived from these rows. Internal field names are kept    */
/*  from the upstream block so re-installing Panelo updates stay clean.       */
/* -------------------------------------------------------------------------- */

export const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'

export const org = { name: 'SimSchedule', agency: 'School Timetabling' }
export const user = { name: 'Sarah Kimaro', role: 'Timetable coordinator' } as { name: string; role: string; avatar?: string }

/** The board's day, and the minute it treats as "now". */
export const TODAY = { weekday: 'Monday', short: 'Mon', month: 'Oct', date: 5 }
export const NOW = 13 * 60 + 38
/** The timeline runs 7 AM → 7 PM. */
export const DAY_START = 7 * 60
export const DAY_END = 19 * 60

export type NavItem = { label: string; icon: LucideIcon; active?: boolean; badge?: number }
export const nav: { label: string; items: NavItem[] }[] = [
    {
        label: 'Operations',
        items: [
            { label: 'Dashboard', icon: LayoutGrid },
            { label: 'Schedule', icon: CalendarDays, active: true },
            { label: 'Lessons', icon: ClipboardList },
            { label: 'Alerts', icon: Bell, badge: 4 },
        ],
    },
    {
        label: 'People',
        items: [
            { label: 'Teachers', icon: UsersRound },
            { label: 'Classes', icon: GraduationCap },
        ],
    },
    {
        label: 'Records',
        items: [
            { label: 'Exams', icon: ShieldCheck },
            { label: 'Reports', icon: ChartColumn },
            { label: 'Manage', icon: SlidersHorizontal },
        ],
    },
]

/** School blocks: the board's filter. A lesson's area is where its room sits. */
export const AREAS = ['Main Block', 'Science Block', 'Humanities Wing', 'Sports Complex'] as const
export type Area = (typeof AREAS)[number]

export type Status = 'confirmed' | 'in-progress' | 'completed' | 'missed' | 'at-risk'

export const STATUS: Record<Status, { label: string }> = {
    confirmed: { label: 'Confirmed' },
    'in-progress': { label: 'In progress' },
    completed: { label: 'Completed' },
    missed: { label: 'Missed' },
    'at-risk': { label: 'At risk' },
}

/** A teacher. `role` is their main subject/department; `area` their home block. */
export type Caregiver = { id: string; name: string; role: string; avatar?: string; area: Area; calledOut?: string }

/** A lesson or exam paper on the board. `drive` is passing time to the previous lesson. */
export type Visit = {
    id: string
    caregiver: string
    client: string
    /** The full name the lesson card shows, e.g. "Form 3A · Mathematics". */
    clientFull: string
    service: string
    area: Area
    start: number
    end: number
    status: Status
    /** Passing time from the previous lesson, in minutes; drawn as a dotted link. */
    drive?: number
    /** Whose timetable the lesson was moved from today; on any other day it is theirs. */
    from?: string
    evv?: string
    note?: string
}

const t = (h: number, m = 0) => h * 60 + m

export const caregivers: Caregiver[] = [
    { id: 'marisol', name: 'Marisol Quintanar', role: 'Mathematics', avatar: 'https://www.paneloui.com/avatars/maria-lubin.webp', area: 'Main Block' },
    { id: 'abena', name: 'Abena Ofori', role: 'English', avatar: 'https://www.paneloui.com/avatars/kianna-vaccaro.webp', area: 'Humanities Wing' },
    { id: 'davi', name: 'Davi Monteiro', role: 'Physics', avatar: 'https://www.paneloui.com/avatars/john-clarkson.webp', area: 'Science Block' },
    { id: 'noemi', name: 'Noemi Castellano', role: 'History', avatar: 'https://www.paneloui.com/avatars/livia-saris.webp', area: 'Humanities Wing' },
    { id: 'hiwot', name: 'Hiwot Bekele', role: 'Chemistry', avatar: 'https://www.paneloui.com/avatars/ann-press.webp', area: 'Science Block' },
    { id: 'tessa', name: 'Tessa Lindqvist', role: 'Art & Design', area: 'Main Block' },
    { id: 'hana', name: 'Hana Morikawa', role: 'Biology', avatar: 'https://www.paneloui.com/avatars/aspen-lubin.webp', area: 'Science Block' },
    { id: 'emil', name: 'Emil Haddad', role: 'Geography', avatar: 'https://www.paneloui.com/avatars/michael-ekstrom.webp', area: 'Humanities Wing' },
    { id: 'bronagh', name: 'Bronagh Kelleher', role: 'Kiswahili', area: 'Main Block' },
    { id: 'gunnar', name: 'Gunnar Halvorsen', role: 'Physical Education', area: 'Sports Complex' },
    { id: 'priya', name: 'Priya Raman', role: 'Literature', area: 'Humanities Wing' },
    { id: 'tomas', name: 'Tomás Ferreira', role: 'ICT', area: 'Main Block' },
    { id: 'yusuf', name: 'Yusuf Adeyemi', role: 'Mathematics', area: 'Main Block' },
    { id: 'desmond', name: 'Desmond Okonjo', role: 'Physics', area: 'Science Block', calledOut: 'Absent today · reported 8:31 AM in the app · his 3 lessons were covered at 8:52 AM' },
]

/** Rows the board shows before "Show all": the busiest timetables, and anyone absent. */
export const PINNED = 11

type Row = [client: string, full: string, service: string, area: Area, start: number, end: number, status: Status, extra?: Partial<Visit>]

const shifts: Record<string, Row[]> = {
    marisol: [
        ['Form 3B', 'Form 3B · Mathematics', 'Mathematics · Room B12', 'Main Block', t(7, 30), t(9), 'completed'],
        ['Form 4A', 'Form 4A · Mathematics', 'Mathematics · Room B12', 'Main Block', t(10), t(12), 'completed', { drive: 8, evv: 'Room confirmed · B12', note: 'Form 4A quiz results to review' }],
        ['Form 1C', 'Form 1C · Mathematics', 'Mathematics · Room B12', 'Main Block', t(12, 30), t(13, 30), 'completed', { from: 'desmond', note: 'Cover lesson for Desmond' }],
        ['Form 3A', 'Form 3A · Mathematics', 'Mathematics · Room B14', 'Main Block', t(14, 30), t(16), 'confirmed', { drive: 18 }],
        ['Form 2C', 'Form 2C · Mathematics', 'Mathematics · Room B12', 'Main Block', t(16, 30), t(18), 'confirmed', { drive: 15 }],
    ],
    abena: [
        ['Form 2A', 'Form 2A · English', 'English · Room H1', 'Humanities Wing', t(7), t(8, 30), 'completed'],
        ['Form 4C', 'Form 4C · English', 'English · Room H1', 'Humanities Wing', t(15, 30), t(17), 'confirmed'],
        ['Form 3A', 'Form 3A · English', 'English · Room B20', 'Main Block', t(17, 30), t(19), 'confirmed', { drive: 12 }],
    ],
    davi: [
        ['Form 4B', 'Form 4B · Physics', 'Physics · Science Lab 2', 'Science Block', t(7), t(8, 30), 'completed'],
        ['Form 3C', 'Form 3C · Physics', 'Physics · Science Lab 2', 'Science Block', t(9), t(10, 30), 'completed', { drive: 24 }],
        ['Form 2B', 'Form 2B · Physics', 'Physics · Room B8', 'Main Block', t(11), t(12, 30), 'completed'],
        ['Form 4A', 'Form 4A · Physics', 'Physics · Science Lab 2', 'Science Block', t(13, 30), t(15), 'at-risk', { evv: 'Not checked in · 8 min late', note: 'Davi is running late from Form 2B' }],
        ['Form 3A', 'Form 3A · Physics', 'Physics · Science Lab 2', 'Science Block', t(16), t(17, 30), 'confirmed'],
    ],
    noemi: [
        ['Form 1A', 'Form 1A · History', 'History · Room H2', 'Humanities Wing', t(8), t(9, 30), 'completed'],
        ['Form 4A', 'Form 4A · History', 'History · Room H2', 'Humanities Wing', t(10), t(11, 30), 'completed', { drive: 14 }],
        ['Form 2D', 'Form 2D · History', 'History · Room H3', 'Humanities Wing', t(11, 45), t(13, 15), 'completed', { drive: 7 }],
        ['Form 3B', 'Form 3B · History', 'History · Room H2', 'Humanities Wing', t(14, 30), t(16), 'confirmed'],
    ],
    hiwot: [
        ['Form 3A', 'Form 3A · Chemistry', 'Chemistry · Science Lab 1', 'Science Block', t(7), t(8), 'completed'],
        ['Form 4B', 'Form 4B · Chemistry', 'Chemistry · Science Lab 1', 'Science Block', t(8, 30), t(10), 'completed', { drive: 13 }],
        ['Form 2A', 'Form 2A · Chemistry', 'Chemistry · Science Lab 1', 'Science Block', t(13), t(14, 30), 'in-progress', { evv: 'Checked in 12:58 PM · Lab 1' }],
        ['Form 4C', 'Form 4C · Chemistry', 'Chemistry · Science Lab 1', 'Science Block', t(16), t(17, 30), 'confirmed'],
    ],
    tessa: [
        ['Form 1B', 'Form 1B · Art & Design', 'Art & Design · Studio', 'Main Block', t(9), t(10, 30), 'completed'],
        ['Form 2C', 'Form 2C · Art & Design', 'Art & Design · Studio', 'Main Block', t(15, 30), t(17), 'confirmed'],
        ['Form 3A', 'Form 3A · Art Exam', 'Art Exam · Studio', 'Main Block', t(17, 15), t(18, 45), 'confirmed', { drive: 9 }],
    ],
    hana: [
        ['Form 4B', 'Form 4B · Biology', 'Biology · Science Lab 3', 'Science Block', t(9, 30), t(10, 30), 'completed'],
        ['Form 3A', 'Form 3A · Biology', 'Biology · Science Lab 3', 'Science Block', t(11), t(12), 'completed', { drive: 17 }],
        ['Form 4B', 'Form 4B · Biology Exam', 'Biology Exam · Main Hall', 'Main Block', t(13), t(14), 'in-progress', { evv: 'Checked in 12:56 PM · Main Hall' }],
        ['Form 2A', 'Form 2A · Biology', 'Biology · Science Lab 3', 'Science Block', t(14, 30), t(15, 30), 'confirmed', { drive: 12 }],
        ['Form 1C', 'Form 1C · Biology', 'Biology · Science Lab 3', 'Science Block', t(16), t(17), 'confirmed', { drive: 10 }],
    ],
    emil: [
        ['Form 2B', 'Form 2B · Geography', 'Geography · Room H4', 'Humanities Wing', t(7), t(8, 30), 'completed'],
        ['Form 4A', 'Form 4A · Geography', 'Geography · Room H4', 'Humanities Wing', t(9, 30), t(11), 'completed'],
        ['Form 1A', 'Form 1A · Geography', 'Geography · Room H4', 'Humanities Wing', t(11, 30), t(12, 30), 'completed', { drive: 15 }],
        ['Form 3C', 'Form 3C · Geography', 'Geography · Room H4', 'Humanities Wing', t(13), t(15), 'in-progress', { drive: 11, from: 'desmond', evv: 'Checked in 12:58 PM · H4', note: 'Cover lesson for Desmond' }],
        ['Form 4C', 'Form 4C · Geography', 'Geography · Room H4', 'Humanities Wing', t(15, 30), t(17), 'confirmed'],
    ],
    bronagh: [
        ['Form 1C', 'Form 1C · Kiswahili', 'Kiswahili · Room B6', 'Main Block', t(7), t(8, 30), 'completed'],
        ['Form 3B', 'Form 3B · Kiswahili', 'Kiswahili · Room B6', 'Main Block', t(9), t(11), 'completed', { drive: 19 }],
        ['Form 2C', 'Form 2C · Kiswahili', 'Kiswahili · Room B6', 'Main Block', t(11, 30), t(13), 'missed', { drive: 12, evv: 'No check-in recorded', note: 'Lesson missed · class in the library' }],
        ['Form 4A', 'Form 4A · Kiswahili', 'Kiswahili · Room B6', 'Main Block', t(13, 30), t(15, 30), 'in-progress', { drive: 16, from: 'desmond', evv: 'Checked in 1:27 PM · B6', note: 'Cover lesson for Desmond' }],
        ['Form 2A', 'Form 2A · Kiswahili', 'Kiswahili · Room B7', 'Main Block', t(16), t(17, 30), 'confirmed', { drive: 6 }],
    ],
    gunnar: [
        ['Form 1A', 'Form 1A · Physical Education', 'Physical Education · Sports Field', 'Sports Complex', t(7), t(8, 30), 'completed'],
        ['Form 3B', 'Form 3B · Physical Education', 'Physical Education · Sports Field', 'Sports Complex', t(14, 40), t(16, 10), 'confirmed'],
        ['Form 4C', 'Form 4C · Physical Education', 'Physical Education · Sports Field', 'Sports Complex', t(18), t(19), 'confirmed'],
    ],
    priya: [
        ['Form 2D', 'Form 2D · Literature', 'Literature · Room H5', 'Humanities Wing', t(16), t(17), 'confirmed'],
        ['Form 3C', 'Form 3C · Literature', 'Literature · Room H5', 'Humanities Wing', t(17, 30), t(19), 'confirmed'],
    ],
    tomas: [
        ['Form 4C', 'Form 4C · ICT', 'ICT · Computer Lab 4', 'Main Block', t(8), t(9), 'completed'],
        ['Form 3A', 'Form 3A · ICT', 'ICT · Computer Lab 4', 'Main Block', t(9, 30), t(11), 'completed'],
        ['Form 2B', 'Form 2B · ICT Practical Exam', 'ICT Practical Exam · Lab 4', 'Main Block', t(17), t(18), 'confirmed'],
    ],
    yusuf: [
        ['Form 1D', 'Form 1D · Mathematics', 'Mathematics · Room B9', 'Main Block', t(11), t(12), 'completed'],
    ],
}

export const visits: Visit[] = Object.entries(shifts).flatMap(([caregiver, rows]) =>
    rows.map(([client, clientFull, service, area, start, end, status, extra], i) => ({
        id: `${caregiver}-${i}`,
        caregiver,
        client,
        clientFull,
        service,
        area,
        start,
        end,
        status,
        evv: status === 'completed' ? 'Room confirmed' : status === 'confirmed' ? 'Scheduled' : undefined,
        ...extra,
    }))
)

/** What the bell shows. */
export const alerts = [
    { id: 'a1', tone: 'danger', title: 'Missed lesson · Form 2C', body: 'No check-in from Bronagh Kelleher by 11:31 AM.', time: '11:46 AM' },
    { id: 'a2', tone: 'warning', title: 'Running late · Davi Monteiro', body: 'Not checked in for Form 4A Physics yet.', time: '1:38 PM' },
    { id: 'a3', tone: 'info', title: 'Desmond Okonjo absent', body: '3 lessons covered by Marisol, Emil and Bronagh.', time: '8:52 AM' },
    { id: 'a4', tone: 'info', title: 'Cover note to review', body: 'Marisol left a note on Form 4A Mathematics.', time: '12:04 PM' },
] as const

/* --------------------------------- Formats --------------------------------- */

/** "7:30", "12:30": the board's compact clock, no meridiem. */
export const clock = (minutes: number) => `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, '0')}`
/** "10:00 AM". */
export const clockFull = (minutes: number) => `${clock(minutes)} ${minutes < 12 * 60 ? 'AM' : 'PM'}`
/** "7 AM". */
export const hourLabel = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`
export const initials = (name: string) =>
    name
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
