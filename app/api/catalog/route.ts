import { NextResponse } from "next/server";
import { classGroups, rooms, teachers } from "@/lib/scheduling/store";

/** GET /api/catalog — teachers, rooms and class groups used by scheduling forms. */
export function GET() {
  return NextResponse.json({ teachers, rooms, classGroups });
}
