import { NextResponse } from "next/server";
import { deleteRequirement } from "@/lib/scheduling/repository";

/** DELETE /api/catalog/requirements/:id */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await deleteRequirement(id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Requirement not found." }, { status: 404 });
  }
}
