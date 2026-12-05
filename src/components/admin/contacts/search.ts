import { z } from "zod";

export const contactsSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

export type ContactsSearch = z.infer<typeof contactsSearchSchema>;
