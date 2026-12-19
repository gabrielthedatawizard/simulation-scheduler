import { PrismaClient } from "@prisma/client";
import { caregivers, visits } from "../components/panelo-ui/blocks/dashboard-pages/thirteen/data";

const prisma = new PrismaClient();

const slug = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";

const DAY = Date.UTC(2026, 9, 5); // Monday 5 Oct 2026, the board demo day
const at = (minutes: number) => new Date(DAY + minutes * 60_000);

function splitService(service: string): { subject: string; room: string } {
  const [subjectPart, roomPart] = service.split(" · ");
  const subject = subjectPart.replace(/\s+Practical Exam$/, "").replace(/\s+Exam$/, "");
  return { subject, room: roomPart?.trim() ?? "Main Hall" };
}

function roomTypeOf(roomName: string, block: string): string {
  if (/computer/i.test(roomName)) return "Computer Lab";
  if (/lab/i.test(roomName)) return "Lab";
  if (/studio/i.test(roomName)) return "Studio";
  if (/hall/i.test(roomName)) return "Hall";
  if (/field|sports/i.test(`${roomName} ${block}`)) return "Sports";
  return "Standard";
}

function subjectCode(name: string, taken: Set<string>): string {
  let code = name.replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase() || "SUBJ";
  let candidate = code;
  let n = 2;
  while (taken.has(candidate)) candidate = `${code}${n++}`;
  taken.add(candidate);
  return candidate;
}

async function main() {
  const rooms = new Map<string, { id: string; name: string; block: string; roomType: string }>();
  const subjects = new Map<string, { id: string; name: string; code: string }>();
  const takenCodes = new Set<string>();
  const classGroups = new Map<string, { id: string; name: string; level: string | null }>();

  for (const visit of visits) {
    const { subject, room } = splitService(visit.service);
    const roomId = slug(room);
    if (!rooms.has(roomId)) rooms.set(roomId, { id: roomId, name: room, block: visit.area, roomType: roomTypeOf(room, visit.area) });
    if (!subjects.has(subject)) {
      subjects.set(subject, { id: slug(subject), name: subject, code: subjectCode(subject, takenCodes) });
    }
    const level = /^Form\s+\d+/i.exec(visit.client)?.[0] ?? null;
    if (!classGroups.has(visit.client)) {
      classGroups.set(visit.client, { id: slug(visit.client), name: visit.client, level });
    }
  }

  // Weekly requirements derived from the demo Monday pattern (count on Monday x 5 weekdays).
  const requirementMap = new Map<string, { id: string; termId: string; classGroupId: string; subjectId: string; teacherId: string; kind: "TEACHING" | "EXAM"; lessonsPerWeek: number; durationMinutes: number }>();
  for (const visit of visits) {
    const { subject } = splitService(visit.service);
    const kind = /exam/i.test(visit.service) ? "EXAM" as const : "TEACHING" as const;
    const key = `${visit.client}|${subject}|${visit.caregiver}|${kind}`;
    const existing = requirementMap.get(key);
    if (existing) {
      existing.lessonsPerWeek += 5;
    } else {
      requirementMap.set(key, {
        id: `req-${slug(visit.client)}-${slug(subject)}-${visit.caregiver}${kind === "EXAM" ? "-exam" : ""}`,
        termId: "term-1",
        classGroupId: slug(visit.client),
        subjectId: slug(subject),
        teacherId: visit.caregiver,
        kind,
        lessonsPerWeek: 5,
        durationMinutes: visit.end - visit.start,
      });
    }
  }

  await prisma.$transaction([
    prisma.scheduleEvent.deleteMany(),
    prisma.lessonRequirement.deleteMany(),
    prisma.teacherAvailability.deleteMany(),
    prisma.term.deleteMany(),
    prisma.teacher.deleteMany(),
    prisma.room.deleteMany(),
    prisma.classGroup.deleteMany(),
    prisma.subject.deleteMany(),
    prisma.school.deleteMany(),
    prisma.school.create({ data: { id: "school-1", name: "Greenfield Secondary School" } }),
    prisma.term.create({
      data: {
        id: "term-1",
        schoolId: "school-1",
        name: "2026/27 Term 1",
        startsAt: new Date(Date.UTC(2026, 9, 5)),
        endsAt: new Date(Date.UTC(2026, 11, 18, 23, 59, 59)),
      },
    }),
    prisma.teacher.createMany({
      data: caregivers.map((c) => ({
        id: c.id,
        name: c.name,
        department: c.role,
        homeBlock: c.area,
        avatar: c.avatar ?? null,
        calledOut: c.calledOut ?? null,
      })),
    }),
    prisma.room.createMany({ data: [...rooms.values()] }),
    prisma.subject.createMany({ data: [...subjects.values()] }),
    prisma.classGroup.createMany({ data: [...classGroups.values()] }),
    prisma.lessonRequirement.createMany({ data: [...requirementMap.values()] }),
    prisma.scheduleEvent.createMany({
      data: visits.map((v) => {
        const { subject } = splitService(v.service);
        return {
          id: v.id,
          termId: "term-1",
          kind: /exam/i.test(v.service) ? ("EXAM" as const) : ("TEACHING" as const),
          status: v.status.toUpperCase().replace("-", "_") as
            | "CONFIRMED"
            | "IN_PROGRESS"
            | "COMPLETED"
            | "MISSED"
            | "AT_RISK",
          title: v.clientFull,
          subjectId: slug(subject),
          teacherId: v.caregiver,
          roomId: slug(splitService(v.service).room),
          classGroupId: slug(v.client),
          startsAt: at(v.start),
          endsAt: at(v.end),
          note: v.note ?? null,
        };
      }),
    }),
  ]);

  console.log(
    `Seeded: 1 school, 1 term, ${caregivers.length} teachers, ${rooms.size} rooms, ${subjects.size} subjects, ${classGroups.size} class groups, ${visits.length} events`
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
