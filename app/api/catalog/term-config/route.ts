import { NextResponse } from "next/server";
import { z } from "zod";
import { getTermConfig, updateTermConfig } from "@/lib/scheduling/repository";

const schema = z
  .object({
    dayStartMinutes: z.number().int().min(0).max(1439),
    dayEndMinutes: z.number().int().min(1).max(1440),
    periodMinutes: z.number().int().min(5).max(480),
  })
  .refine((v) => v.dayEndMinutes > v.dayStartMinutes, { message: "dayEndMinutes must be after dayStartMinutes", path: ["dayEndMinutes"] });

/** GET /api/catalog/term-config: school day window and period length. */
export async function GET() {
  return NextResponse.json({ termConfig: await getTermConfig() });
}

/** POST /api/catalog/term-config: update the latest term day window. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid term config", issues: parsed.error.issues }, { status: 400 });
  }
  try {
    const termConfig = await updateTermConfig(parsed.data);
    return NextResponse.json({ termConfig });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update term config." }, { status: 400 });
  }
}
