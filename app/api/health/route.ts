import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "simulation-scheduler",
    storage: process.env.DATABASE_URL ? "postgres" : "memory-demo",
    solver: "ts-clash-check (python OR-Tools service planned)",
    timestamp: new Date().toISOString(),
  });
}
