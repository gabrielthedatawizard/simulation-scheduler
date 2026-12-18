import { z } from "zod";

export const eventInputSchema = z
  .object({
    kind: z.enum(["teaching", "exam", "meeting", "other"]),
    title: z.string().min(1).max(200),
    subject: z.string().max(120).optional(),
    teacherId: z.string().min(1),
    roomId: z.string().min(1),
    classGroupId: z.string().min(1),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
  })
  .refine((v) => new Date(v.end).getTime() > new Date(v.start).getTime(), {
    message: "end must be after start",
    path: ["end"],
  });

export type EventInput = z.infer<typeof eventInputSchema>;

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

/** Scope parameters accepted by schedule retrieval and analysis tools. */
export const scheduleScopeSchema = z
  .object({
    mode: z.enum(["today", "date", "week", "range", "term", "latest-day", "all"]).optional(),
    date: dateOnly.optional(),
    from: z.string().min(1).optional(),
    to: z.string().min(1).optional(),
    teacherId: z.string().min(1).optional(),
    classGroupId: z.string().min(1).optional(),
    roomId: z.string().min(1).optional(),
    subject: z.string().min(1).max(120).optional(),
    kind: z.enum(["teaching", "exam", "meeting", "other"]).optional(),
    limit: z.number().int().positive().max(500).optional(),
  })
  .refine((v) => v.mode !== "range" || (!!v.from && !!v.to), {
    message: "range mode requires from and to",
    path: ["mode"],
  })
  .refine((v) => (v.from ? !Number.isNaN(Date.parse(v.from)) : true), { message: "from must be a valid date or datetime", path: ["from"] })
  .refine((v) => (v.to ? !Number.isNaN(Date.parse(v.to)) : true), { message: "to must be a valid date or datetime", path: ["to"] });

export type ScheduleScopeInputValidated = z.infer<typeof scheduleScopeSchema>;
