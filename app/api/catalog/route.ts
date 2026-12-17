import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/scheduling/repository";

/** GET /api/catalog: teachers, rooms and class groups used by scheduling forms. */
export async function GET() {
  return NextResponse.json(await getCatalog());
}
