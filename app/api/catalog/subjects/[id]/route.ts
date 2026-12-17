import { NextResponse } from "next/server";
import { deleteSubject } from "@/lib/scheduling/repository";

/** DELETE /api/catalog/subjects/:id (events keep their title; the subject link is cleared). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await deleteSubject(id);
  return NextResponse.json({ ok: true });
}
