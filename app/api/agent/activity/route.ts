import { NextResponse } from "next/server";
import { listActivity } from "@/lib/scheduling/repository";

/** GET /api/agent/activity?limit=30: recent human and agent activity, newest first. */
export async function GET(request: Request) {
  const limit = Number(new URL(request.url).searchParams.get("limit") ?? 30);
  const activity = await listActivity(Number.isFinite(limit) ? limit : 30);
  return NextResponse.json({ activity });
}
