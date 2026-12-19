import { NextResponse } from "next/server";
import { deleteAvailability } from "@/lib/scheduling/repository";

/** DELETE /api/catalog/availability/:id */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await deleteAvailability(id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Availability window not found." }, { status: 404 });
  }
}
