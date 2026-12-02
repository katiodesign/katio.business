"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Bold, Highlighter, Italic, List, ListOrdered, Redo2, Strikethrough, Underline, Undo2 } from "lucide-react";
import { noteHighlights, type WorkNoteDocument } from "@/lib/work-note-document";
import { createWorkNoteSaveQueue, type NoteSaveStatus } from "@/lib/work-note-save-queue";
import { WorkNoteContent } from "./work-note-document";
import { readNoteEditor, refreshNoteLinks } from "./work-note-dom";
import styles from "./work-note-editor.module.css";

export type WorkNoteEditorHandle = { flush: () => Promise<void> };
type Props = { initial: WorkNoteDocument; onSave: (next: WorkNoteDocument) => Promise<void>; onSaveStatus: (status: NoteSaveStatus) => void };
const marks = [
  ["bold", "Negrita", Bold], ["italic", "Cursiva", Italic], ["underline", "Subrayado", Underline],
  ["strikeThrough", "Tachado", Strikethrough], ["hiliteColor", "Resaltado", Highlighter],
  ["insertUnorderedList", "Viñetas", List], ["insertOrderedList", "Lista numerada", ListOrdered],
] as const;
type Command = (typeof marks)[number][0];
const blockStyles = { p: "Párrafo", h3: "Encabezado", blockquote: "Cita" };

function hasHighlight(root: HTMLElement, range: Range) {
  function highlighted(node: Node) {
    for (let element = node instanceof HTMLElement ? node : node.parentElement; element && element !== root; element = element.parentElement) {
      const color = element.style.backgroundColor;
      if (color && color !== "transparent" && color !== "rgba(0, 0, 0, 0)") return true;
    }
    return false;
  }
  if (range.collapsed) return highlighted(range.startContainer);
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  let found = false;
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    if (!(node instanceof Text) || !node.length || !range.intersectsNode(node)) continue;
    if ((node === range.startContainer && range.startOffset === node.length) || (node === range.endContainer && range.endOffset === 0)) continue;
    if (!highlighted(node)) return false;
    found = true;
  }
  return found;
}

export const WorkNoteEditor = forwardRef<WorkNoteEditorHandle, Props>(function WorkNoteEditor({ initial, onSave, onSaveStatus }, ref) {
  const editor = useRef<HTMLDivElement>(null);
  const selection = useRef<Range | null>(null);
  const [marked, setMarked] = useState<Command[]>([]);
  const [blockStyle, setBlockStyle] = useState("p");
  const [content] = useState(() => <WorkNoteContent document={initial} />);
  const [empty, setEmpty] = useState(() => !initial.blocks.some(block => block.text || block.type === "separator"));
  const lastDocument = useRef(JSON.stringify(initial));
  const callbacks = useRef({ onSave, onSaveStatus });
  useEffect(() => { callbacks.current = { onSave, onSaveStatus }; }, [onSave, onSaveStatus]);
  const [queue] = useState(() => createWorkNoteSaveQueue(
    document => callbacks.current.onSave(document),
    status => callbacks.current.onSaveStatus(status),
  ));
  useEffect(() => () => queue.dispose(), [queue]);
  useImperativeHandle(ref, () => ({ flush: queue.flush }), [queue]);

  useEffect(() => {
    function capture() {
      const active = window.getSelection();
      const root = editor.current;
      if (!active?.rangeCount || !root?.contains(active.anchorNode) || !root.contains(active.focusNode)) return;
      const range = active.getRangeAt(0);
      selection.current = range.cloneRange();
      setMarked(marks.filter(([command]) => command === "hiliteColor"
        ? hasHighlight(root, range)
        : document.queryCommandState(command)).map(([command]) => command));
      const container = active.anchorNode instanceof Element ? active.anchorNode : active.anchorNode?.parentElement;
      const type = container?.closest("h1,h2,h3,blockquote")?.tagName;
      setBlockStyle(type === "BLOCKQUOTE" ? "blockquote" : type ? "h3" : "p");
    }
    document.addEventListener("selectionchange", capture);
    return () => document.removeEventListener("selectionchange", capture);
  }, []);

  function saveChanges() {
    if (!editor.current) return;
    const next = readNoteEditor(editor.current);
    setEmpty(!next.blocks.some(block => block.text || block.type === "separator"));
    const serialized = JSON.stringify(next);
    if (serialized === lastDocument.current) return;
    lastDocument.current = serialized;
    queue.schedule(next);
  }

  function format(command: string, value?: string) {
    const root = editor.current;
    const active = window.getSelection();
    if (!root || !active || !document.queryCommandSupported(command)) return;
    const range = selection.current;
    root.focus({ preventScroll: true });
    if (range && root.contains(range.startContainer) && root.contains(range.endContainer)) {
      active.removeAllRanges();
      active.addRange(range);
    } else if (!root.contains(active.anchorNode)) {
      active.selectAllChildren(root);
      active.collapseToEnd();
    }
    // Native editing commands keep selected text, typing and toolbar actions in the same undo history.
    const shouldClearHighlight = command === "hiliteColor" && active.rangeCount > 0 && hasHighlight(root, active.getRangeAt(0));
    document.execCommand(command, false, command === "hiliteColor" ? shouldClearHighlight ? "transparent" : noteHighlights.yellow : value);
    saveChanges();
  }

  return <div className={styles.editor} onBlur={event => {
    if (editor.current && !event.currentTarget.contains(event.relatedTarget)) {
      const hasSelection = selection.current && !selection.current.collapsed;
      if (!hasSelection) refreshNoteLinks(editor.current);
    }
  }}>
    <div role="toolbar" aria-label="Formato de la nota" className={styles.toolbar} onMouseDown={event => {
      if ((event.target as Element).closest("button")) event.preventDefault();
    }}>
      <select aria-label="Estilo de párrafo" value={blockStyle} onChange={event => {
        if (event.target.value === "separator") format("insertHorizontalRule");
        else format("formatBlock", event.target.value);
      }}>
        {Object.entries(blockStyles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        <option value="separator">Separador</option>
      </select>
      {marks.map(([command, label, Icon]) => <button type="button" key={command} title={label} aria-label={label} aria-pressed={marked.includes(command)}
        onClick={() => format(command)}>
        <Icon size={16} />
      </button>)}
      <button type="button" title="Deshacer" aria-label="Deshacer" onClick={() => format("undo")}><Undo2 size={16} /></button>
      <button type="button" title="Rehacer" aria-label="Rehacer" onClick={() => format("redo")}><Redo2 size={16} /></button>
    </div>
    <div ref={editor} role="textbox" aria-label="Notas del trabajo" aria-multiline="true" contentEditable suppressContentEditableWarning
      className={`${styles.text} ${styles.formatted}`} data-empty={empty} onFocus={() => document.execCommand("defaultParagraphSeparator", false, "p")}
      onInput={saveChanges} onPaste={event => {
        event.preventDefault();
        document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
        saveChanges();
      }} onDrop={event => event.preventDefault()} onClick={event => {
        const link = (event.target as Element).closest<HTMLAnchorElement>("a");
        if (link && (event.ctrlKey || event.metaKey)) window.open(link.href, "_blank", "noopener,noreferrer");
      }}>{content}</div>
  </div>;
});
