import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const auditSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  area: z.string().optional().catch(undefined),
  actorId: z.string().uuid().optional().catch(undefined),
  from: day.optional().catch(undefined),
  to: day.optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

export type AuditSearch = z.infer<typeof auditSearchSchema>;
