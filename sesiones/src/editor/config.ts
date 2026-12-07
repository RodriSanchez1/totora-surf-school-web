/**
 * What the editor needs from the app that hosts it. The app keeps these values in one data file and passes them in.
 */
import { z } from 'astro/zod';

/** Accent colors a student can have (tokens --c-<color> in the host's tokens.css). */
export const ACCENTS = ['red', 'sky', 'yellow', 'green', 'pink'] as const;

export const editorConfigSchema = z.object({
  /** IANA time zone of the sessions, e.g. America/Lima. Review file names and clip times use it. */
  timeZone: z.string().min(1),
  /** Surf spots offered in the footage form. Empty: the spot is free text. */
  spots: z.array(z.string().min(1)).default([]),
  /** Who can be tagged in a clip or a capture. */
  students: z
    .array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), name: z.string().min(1), color: z.enum(ACCENTS) }))
    .default([]),
  /** Google Drive upload. Without it there is no login and nothing is uploaded: the work stays on this device. */
  drive: z
    .object({
      folderId: z.string().min(1),
      clientId: z.string().endsWith('.apps.googleusercontent.com'),
      /** Who to ask for access, shown when an account cannot write to the folder. */
      contact: z.string().min(1),
    })
    .optional(),
});

export type EditorConfig = z.infer<typeof editorConfigSchema>;
