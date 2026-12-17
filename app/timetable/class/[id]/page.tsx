import { notFound } from "next/navigation";
import { TimetablePrint } from "@/components/printable/TimetablePrint";
import { prisma } from "@/lib/prisma";
import { getCatalog, getEventsForClass, getStorageBackend } from "@/lib/scheduling/repository";

export const instant = false;

/** Printable week timetable for one class group. */
export default async function ClassTimetablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const catalog = await getCatalog();
  const classGroup = catalog.classGroups.find((c) => c.id === id);
  if (!classGroup) notFound();

  const events = await getEventsForClass(id);
  const term =
    getStorageBackend() === "postgres"
      ? await prisma.term.findFirst({ orderBy: { startsAt: "desc" }, include: { school: true } })
      : null;

  const subheading = [
    term?.school.name ?? "SimSchedule",
    term?.name ?? "Current term",
    `${events.length} scheduled items`,
  ].join(" · ");

  return (
    <TimetablePrint
      heading={`${classGroup.name} timetable`}
      subheading={subheading}
      events={events}
      catalog={catalog}
      showTeacher
      showClass={false}
    />
  );
}
