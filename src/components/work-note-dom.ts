import { safeExternalNoteLink } from "@/lib/note-links";
import { emptyWorkNoteBlock, noteColors, noteHighlights, type WorkNoteBlock, type WorkNoteDocument, type WorkNoteMarks, type WorkNoteRun } from "@/lib/work-note-document";
import { noteLinkParts } from "./work-note-document";

const defaultMarks: WorkNoteMarks = { bold: false, italic: false, underline: false, strike: false, color: "default", highlight: "none", link: null };
const paragraphs: Record<string, WorkNoteBlock["type"]> = {
  P: "paragraph", DIV: "paragraph", H1: "heading", H2: "heading", H3: "heading", BLOCKQUOTE: "quote",
};

function paletteColor<T extends string>(palette: Record<T, string>, value: string): T | undefined {
  const rgb = value.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/i);
  const hex = rgb ? "#" + rgb.slice(1).map(part => Number(part).toString(16).padStart(2, "0")).join("") : value.toLowerCase();
  return (Object.keys(palette) as T[]).find(key => palette[key] === hex);
}

function inlineMarks(element: HTMLElement, previous: WorkNoteMarks): WorkNoteMarks {
  const { tagName, style } = element;
  const decoration = style.textDecorationLine || style.textDecoration;
  return {
    bold: style.fontWeight ? style.fontWeight === "bold" || Number(style.fontWeight) >= 600 : previous.bold || tagName === "B" || tagName === "STRONG",
    italic: style.fontStyle ? style.fontStyle === "italic" : previous.italic || tagName === "I" || tagName === "EM",
    underline: previous.underline || tagName === "U" || decoration.includes("underline"),
    strike: previous.strike || tagName === "S" || tagName === "STRIKE" || tagName === "DEL" || decoration.includes("line-through"),
    color: paletteColor(noteColors, style.color || element.getAttribute("color") || "") ?? previous.color,
    highlight: style.backgroundColor === "transparent" ? "none" : paletteColor(noteHighlights, style.backgroundColor) ?? previous.highlight,
    link: tagName === "A" && !element.hasAttribute("data-note-autolink")
      ? safeExternalNoteLink(element.getAttribute("href") ?? "") : previous.link,
  };
}

export function readNoteEditor(root: HTMLElement): WorkNoteDocument {
  const blocks: WorkNoteBlock[] = [];
  function readBlock(nodes: ChildNode[], type: WorkNoteBlock["type"], container?: HTMLElement) {
    const block = { ...emptyWorkNoteBlock(), type };
    const alignment = container?.style.textAlign;
    if (alignment === "center" || alignment === "right") block.align = alignment;
    const runs: WorkNoteRun[] = [];
    function add(text: string, marks: WorkNoteMarks) {
      if (!text) return;
      const normalized = text.replaceAll("\u00a0", " ");
      block.text += normalized;
      const last = runs.at(-1);
      if (last && (Object.keys(defaultMarks) as (keyof WorkNoteMarks)[]).every(key => last[key] === marks[key])) last.length += normalized.length;
      else runs.push({ ...marks, length: normalized.length });
    }
    function readInline(node: ChildNode, marks: WorkNoteMarks) {
      if (node.nodeType === Node.TEXT_NODE) add(node.textContent ?? "", marks);
      if (!(node instanceof HTMLElement)) return;
      if (node.tagName === "BR") add("\n", marks);
      else if (node.tagName !== "UL" && node.tagName !== "OL") {
        const next = inlineMarks(node, marks);
        node.childNodes.forEach(child => readInline(child, next));
      }
    }
    if (nodes.at(-1) instanceof HTMLBRElement && (nodes.length === 1 || nodes.at(-2) instanceof HTMLBRElement)) nodes.pop();
    const inherited = container ? inlineMarks(container, defaultMarks) : defaultMarks;
    nodes.forEach(node => readInline(node, inherited));
    if (runs.length === 1) {
      const { length, ...marks } = runs[0];
      blocks.push({ ...block, ...marks });
    } else {
      blocks.push(runs.length ? { ...block, runs } : block);
    }
  }

  function readList(list: HTMLElement) {
    for (const item of list.children) {
      if (!(item instanceof HTMLElement) || item.tagName !== "LI") continue;
      readBlock([...item.childNodes], list.tagName === "OL" ? "numbered" : "bullet", item);
      for (const nested of item.children) if (nested instanceof HTMLElement && ["UL", "OL"].includes(nested.tagName)) readList(nested);
    }
  }
  function isBlock(node: Node): node is HTMLElement {
    return node instanceof HTMLElement && (Object.hasOwn(paragraphs, node.tagName) || ["UL", "OL", "HR"].includes(node.tagName));
  }
  function readFlow(container: HTMLElement) {
    const type = paragraphs[container.tagName] ?? "paragraph";
    let inline: ChildNode[] = [];
    function flushInline() {
      if (inline.length) readBlock(inline, type, container === root ? undefined : container);
      inline = [];
    }
    for (const node of container.childNodes) {
      if (!isBlock(node)) {
        inline.push(node);
        continue;
      }
      flushInline();
      if (node.tagName === "HR") blocks.push({ ...emptyWorkNoteBlock(), type: "separator" });
      else if (node.tagName === "UL" || node.tagName === "OL") readList(node);
      // Chromium can place a newly formatted list inside its original paragraph.
      else if ([...node.children].some(isBlock)) readFlow(node);
      else readBlock([...node.childNodes], paragraphs[node.tagName], node);
    }
    flushInline();
  }
  readFlow(root);
  return { version: 1, blocks: blocks.length ? blocks : [emptyWorkNoteBlock()] };
}

export function refreshNoteLinks(root: HTMLElement) {
  for (const link of root.querySelectorAll<HTMLAnchorElement>("a[data-note-autolink]")) {
    if (safeExternalNoteLink(link.textContent ?? "") !== link.href) link.replaceWith(...link.childNodes);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, node =>
    node.parentElement?.closest("a") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  const nodes: Node[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
  for (const node of nodes) {
    const parts = noteLinkParts(node.textContent ?? "");
    if (!parts.some(part => part.href)) continue;
    const fragment = document.createDocumentFragment();
    for (const { text, href } of parts) {
      if (!href) { fragment.append(text); continue; }
      const link = document.createElement("a");
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.dataset.noteAutolink = "";
      link.textContent = text;
      fragment.append(link);
    }
    node.parentNode?.replaceChild(fragment, node);
  }
}
