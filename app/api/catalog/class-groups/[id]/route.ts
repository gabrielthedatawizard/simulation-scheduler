import { NextResponse } from "next/server";
import { deleteClassGroup, InUseError } from "@/lib/scheduling/repository";

/** DELETE /api/catalog/class-groups/:id (409 when scheduled lessons reference the class). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await deleteClassGroup(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof InUseError) return NextResponse.json({ error: error.message }, { status: 409 });
    return NextResponse.json({ error: "Class group not found." }, { status: 404 });
  }
}
