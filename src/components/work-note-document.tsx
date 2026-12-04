import { Fragment, type CSSProperties, type ReactNode } from "react";
import { safeExternalNoteLink } from "@/lib/note-links";
import styles from "./work-note-editor.module.css";
import { noteColors, noteHighlights, workNoteDocumentSchema, type WorkNoteBlock, type WorkNoteDocument, type WorkNoteMarks } from "@/lib/work-note-document";

export function noteLinkParts(text: string) {
  return text.split(/(https?:\/\/[^\s<>"']+)/gi).flatMap((part, index) => {
    if (index % 2 === 0) return [{ text: part, href: null }];
    let candidate = part.replace(/[.,!?;:]+$/, "");
    let unmatched = candidate.split(")").length - candidate.split("(").length;
    while (unmatched-- > 0 && candidate.endsWith(")")) candidate = candidate.slice(0, -1);
    const href = safeExternalNoteLink(candidate);
    return href ? [{ text: candidate, href }, { text: part.slice(candidate.length), href: null }] : [{ text: part, href: null }];
  });
}

function NoteRun({ children, marks }: { children: ReactNode; marks: WorkNoteMarks }) {
  const style: CSSProperties = {
    color: marks.color === "default" ? undefined : noteColors[marks.color],
    backgroundColor: marks.highlight === "none" ? undefined : noteHighlights[marks.highlight],
  };
  const explicit = marks.link && safeExternalNoteLink(marks.link);
  let content = explicit ? <a href={explicit} target="_blank" rel="noopener noreferrer">{children}</a> : children;
  if (marks.bold) content = <strong>{content}</strong>;
  if (marks.italic) content = <em>{content}</em>;
  if (marks.underline) content = <u>{content}</u>;
  if (marks.strike) content = <s>{content}</s>;
  return style.color || style.backgroundColor ? <span style={style}>{content}</span> : content;
}

function BlockText({ block }: { block: WorkNoteBlock }) {
  if (!block.text) return <br />;
  const runs = block.runs ?? [{ ...block, length: block.text.length }];
  let position = 0;
  let runIndex = 0;
  let runEnd = runs[0].length;
  const elements: ReactNode[] = [];
  for (const [index, { text, href }] of noteLinkParts(block.text).entries()) {
    const end = position + text.length;
    const pieces = [];
    let explicitLink = false;
    while (position < end) {
      const run = runs[runIndex];
      explicitLink ||= !!run.link;
      const pieceEnd = Math.min(runEnd, end);
      pieces.push(<NoteRun key={position} marks={run}>{block.text.slice(position, pieceEnd)}</NoteRun>);
      position = pieceEnd;
      if (position === runEnd && runIndex + 1 < runs.length) runEnd += runs[++runIndex].length;
    }
    elements.push(href && !explicitLink ? <a key={index} href={href} data-note-autolink="" target="_blank" rel="noopener noreferrer">{pieces}</a>
      : <Fragment key={index}>{pieces}</Fragment>);
  }
  return elements;
}

export function WorkNoteContent({ document }: { document: WorkNoteDocument }) {
  const elements: ReactNode[] = [];
  for (let index = 0; index < document.blocks.length; index++) {
    const block = document.blocks[index];
    if (block.type === "separator") {
      elements.push(<hr key={index} />);
    } else if (block.type === "bullet" || block.type === "numbered") {
      const start = index;
      const items = [];
      do {
        const item = document.blocks[index];
        items.push(<li key={index} style={{ textAlign: item.align }}><BlockText block={item} /></li>);
        index++;
      } while (document.blocks[index]?.type === block.type);
      index--;
      const ListTag = block.type === "bullet" ? "ul" : "ol";
      elements.push(<ListTag key={start}>{items}</ListTag>);
    } else {
      const Tag = block.type === "heading" ? "h3" : block.type === "quote" ? "blockquote" : "p";
      elements.push(<Tag key={index} style={{ textAlign: block.align }}><BlockText block={block} /></Tag>);
    }
  }
  return elements;
}

export function WorkNoteDocumentView({ document }: { document: unknown }) {
  const parsed = workNoteDocumentSchema.safeParse(document);
  if (!parsed.success) return <p>No se pudo mostrar la nota.</p>;
  return <div className={styles.formatted} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><WorkNoteContent document={parsed.data} /></div>;
}
