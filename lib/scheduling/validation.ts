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
