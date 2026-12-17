import { NextResponse } from "next/server";
import { getStorageBackend } from "@/lib/scheduling/repository";

export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "simulation-scheduler",
    storage: getStorageBackend(),
    solver: "ts-clash-check (python OR-Tools service planned)",
    timestamp: new Date().toISOString(),
  });
}
