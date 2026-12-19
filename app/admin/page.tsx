import Link from "next/link";
import { AdminManager } from "./AdminManager";
import { listAgentClients } from "@/lib/scheduling/agent-clients";
import { getCatalog, getTermConfig, listAvailability, listRequirements } from "@/lib/scheduling/repository";

export const instant = false;

/** Catalog management: teachers, rooms, classes, subjects, and print links. */
export default async function AdminPage() {
  const [catalog, agents, requirements, availability, termConfig] = await Promise.all([getCatalog(), listAgentClients(), listRequirements(), listAvailability(), getTermConfig()]);
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] tracking-[0.08em] text-muted-foreground uppercase">SimSchedule</p>
          <h1 className="mt-1 text-[26px] leading-8 font-semibold tracking-[-0.02em]">Manage timetable data</h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-5 text-muted-foreground">
            Teachers, rooms, classes, and subjects used by the schedule board. Items referenced by scheduled lessons cannot be deleted. Print links open clean weekly timetables for teachers and classes.
          </p>
        </div>
        <Link
          href="/"
          className="h-9 rounded-[9px] px-4 py-2 text-[13px] font-medium ring-1 ring-border hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          Back to schedule
        </Link>
      </header>
      <p className="mt-3 text-[12px] text-muted-foreground">
        Demo workspace: no sign-in yet, so treat this page as coordinator-only. Auth arrives in the next phase. Agent activity is tracked separately in the Cion AI panel on the schedule board.
      </p>
      <div className="mt-6">
        <AdminManager initial={catalog} agents={agents} inputs={{ requirements, availability, termConfig }} />
      </div>
    </main>
  );
}
