import { notFound } from "next/navigation";
import { TimetablePrint } from "@/components/printable/TimetablePrint";
import { prisma } from "@/lib/prisma";
import { getCatalog, getEventsForTeacher, getStorageBackend } from "@/lib/scheduling/repository";

export const instant = false;

/** Printable week timetable for one teacher. */
export default async function TeacherTimetablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const catalog = await getCatalog();
  const teacher = catalog.teachers.find((t) => t.id === id);
  if (!teacher) notFound();

  const events = await getEventsForTeacher(id);
  const term =
    getStorageBackend() === "postgres"
      ? await prisma.term.findFirst({ orderBy: { startsAt: "desc" }, include: { school: true } })
      : null;

  const subheading = [
    teacher.department,
    term?.school.name ?? "SimSchedule",
    term?.name ?? "Current term",
    `${events.length} scheduled items`,
  ].join(" · ");

  return (
    <TimetablePrint
      heading={`${teacher.name} timetable`}
      subheading={subheading}
      events={events}
      catalog={catalog}
      showTeacher={false}
      showClass
    />
  );
}
