import { NextResponse } from "next/server";
import { deleteTeacher, InUseError } from "@/lib/scheduling/repository";

/** DELETE /api/catalog/teachers/:id (409 when scheduled lessons reference the teacher). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await deleteTeacher(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InUseError) return NextResponse.json({ error: error.message }, { status: 409 });
    return NextResponse.json({ error: "Teacher not found." }, { status: 404 });
  }
}
