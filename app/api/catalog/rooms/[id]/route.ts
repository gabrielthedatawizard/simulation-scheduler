import { NextResponse } from "next/server";
import { deleteRoom, InUseError } from "@/lib/scheduling/repository";

/** DELETE /api/catalog/rooms/:id (409 when scheduled lessons reference the room). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await deleteRoom(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InUseError) return NextResponse.json({ error: error.message }, { status: 409 });
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }
}
