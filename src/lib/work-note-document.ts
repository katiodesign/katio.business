import { z } from "zod";
import { safeExternalNoteLink } from "@/lib/note-links";

// Structured data only: no HTML, event handlers, arbitrary CSS or embedded media.
const link = z.string().max(2048).refine(value => safeExternalNoteLink(value) !== null, "Enlace no válido");
const marks = {
  bold: z.boolean(), italic: z.boolean(), underline: z.boolean(), strike: z.boolean(),
  color: z.enum(["default", "red", "blue", "green", "purple"]),
  highlight: z.enum(["none", "yellow", "green", "blue"]),
  link: link.nullable(),
};
const run = z.object({ ...marks, length: z.number().int().positive() }).strict();
const block = z.object({
  type: z.enum(["paragraph", "heading", "quote", "bullet", "numbered", "separator"]),
  text: z.string().max(100000),
  ...marks,
  align: z.enum(["left", "center", "right"]),
  runs: z.array(run).min(1).max(1000).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.type === "separator" && (value.text || value.link)) ctx.addIssue({ code: "custom", message: "El separador no admite texto ni enlaces." });
  if (value.runs && value.runs.reduce((sum, part) => sum + part.length, 0) !== value.text.length) {
    ctx.addIssue({ code: "custom", message: "El formato de la nota no coincide con el texto." });
  }
});

export const workNoteDocumentSchema = z.object({ version: z.literal(1), blocks: z.array(block).max(1000) }).strict().superRefine((value, ctx) => {
  if (value.blocks.reduce((sum, current) => sum + current.text.length, 0) > 100000) ctx.addIssue({ code: "custom", message: "La nota es demasiado extensa." });
});
export type WorkNoteDocument = z.infer<typeof workNoteDocumentSchema>;
export type WorkNoteBlock = WorkNoteDocument["blocks"][number];
export type WorkNoteRun = z.infer<typeof run>;
export type WorkNoteMarks = Omit<WorkNoteRun, "length">;
export const noteColors = { default: "inherit", red: "#bb3131", blue: "#2459b4", green: "#167346", purple: "#7244a8" } as const;
export const noteHighlights = { none: "transparent", yellow: "#fff2aa", green: "#c7f2d0", blue: "#cbe6ff" } as const;
export const emptyWorkNoteBlock = (): WorkNoteBlock => ({ type: "paragraph", text: "", bold: false, italic: false, underline: false, strike: false, align: "left", color: "default", highlight: "none", link: null });
export const emptyWorkNote = (): WorkNoteDocument => ({ version: 1, blocks: [emptyWorkNoteBlock()] });
export const plainTextWorkNote = (text: string): WorkNoteDocument => ({ version: 1, blocks: text.split(/\r?\n/).map(value => ({ ...emptyWorkNoteBlock(), text: value })) });
