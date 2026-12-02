import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Extension, type JSONContent } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import History from '@tiptap/extension-history';
import Link from '@tiptap/extension-link';
import Paragraph from '@tiptap/extension-paragraph';
import Placeholder from '@tiptap/extension-placeholder';
import Text from '@tiptap/extension-text';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { ExternalLink, Link2, Unlink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/*
 * Text with inline links, and nothing else: one font, one style (pasted bold or italics come in
 * as plain text). Stored as Markdown links, "Shipped [QOMIX](https://…)", which the PDF and
 * the site render as links.
 */

const LINK = /\[([^[\]]+)\]\(([^()\s]+)\)/g;

function toDoc(md: string, multiline: boolean): JSONContent {
  const paragraph = (line: string): JSONContent => {
    const content: JSONContent[] = [];
    let last = 0;
    for (const m of line.matchAll(LINK)) {
      if (m.index! > last) content.push({ type: 'text', text: line.slice(last, m.index) });
      content.push({ type: 'text', text: m[1]!, marks: [{ type: 'link', attrs: { href: m[2] } }] });
      last = m.index! + m[0].length;
    }
    if (last < line.length) content.push({ type: 'text', text: line.slice(last) });
    return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
  };
  const lines = multiline ? md.split('\n') : [md.replace(/\n/g, ' ')];
  return { type: 'doc', content: lines.map(paragraph) };
}

function toMarkdown(doc: JSONContent, multiline: boolean): string {
  const lines = (doc.content ?? []).map((p) =>
    (p.content ?? [])
      .map((n) => {
        const text = (n.text ?? '').replace(/[[\]]/g, '');
        const href = n.marks?.find((m) => m.type === 'link')?.attrs?.href as string | undefined;
        return href ? `[${text}](${href})` : (n.text ?? '');
      })
      .join(''),
  );
  return multiline ? lines.join('\n') : lines.join(' ');
}

const normaliseURL = (u: string) => {
  const s = u.trim();
  if (!s) return '';
  if (/^(https?:|mailto:)/i.test(s)) return s;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return `mailto:${s}`;
  return `https://${s}`;
};

export interface RichTextHandle {
  focus: (at?: 'start' | 'end') => void;
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Several paragraphs (Enter = new line). Otherwise one line, and Enter calls onEnter. */
  multiline?: boolean;
  onEnter?: () => void;
  /** Backspace in an empty field. */
  onEmptyBackspace?: () => void;
  invalid?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const RichText = forwardRef<RichTextHandle, Props>(function RichText(
  {
    value,
    onChange,
    placeholder,
    multiline,
    onEnter,
    onEmptyBackspace,
    invalid,
    className,
    ariaLabel,
  },
  ref,
) {
  const [linkOpen, setLinkOpen] = useState(false);
  const handlers = useRef({
    onEnter,
    onEmptyBackspace,
    onChange,
    openLink: () => setLinkOpen(true),
  });
  handlers.current = { onEnter, onEmptyBackspace, onChange, openLink: () => setLinkOpen(true) };

  const keys = Extension.create({
    name: 'cvKeys',
    addKeyboardShortcuts() {
      return {
        Enter: () => {
          if (multiline) return false;
          handlers.current.onEnter?.();
          return true;
        },
        Backspace: ({ editor }) => {
          if (editor.isEmpty && handlers.current.onEmptyBackspace) {
            handlers.current.onEmptyBackspace();
            return true;
          }
          return false;
        },
        'Mod-k': () => {
          handlers.current.openLink();
          return true;
        },
      };
    },
  });

  const editor = useEditor({
    extensions: [
      Document,
      Paragraph,
      Text,
      History,
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        protocols: ['mailto'],
      }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
      keys,
    ],
    content: toDoc(value, !!multiline),
    editorProps: {
      attributes: {
        class: 'outline-none',
        ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
        role: 'textbox',
        'aria-multiline': String(!!multiline),
      },
      // Paste as plain text (links are kept by the Link extension's paste rule).
      transformPastedHTML: (html) =>
        html.replace(/<(\/?)(b|strong|i|em|u|s|mark|code|h\d)\b[^>]*>/gi, ''),
    },
    onUpdate: ({ editor }) => handlers.current.onChange(toMarkdown(editor.getJSON(), !!multiline)),
  });

  // Follow outside changes (reorder, discard, AI): only when the text really differs.
  useEffect(() => {
    if (!editor) return;
    if (toMarkdown(editor.getJSON(), !!multiline) !== value) {
      editor.commands.setContent(toDoc(value, !!multiline), false);
    }
  }, [value, editor, multiline]);

  useImperativeHandle(ref, () => ({
    focus: (at = 'end') => editor?.commands.focus(at),
  }));

  return (
    <Popover open={linkOpen} onOpenChange={setLinkOpen}>
      <PopoverAnchor asChild>
        <div
          className={cn(
            'group/rt relative rounded-md border border-input bg-transparent shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30',
            invalid && 'border-destructive ring-destructive/20',
            className,
          )}
        >
          <EditorContent
            editor={editor}
            className="cv-rich px-3 py-2 pr-9 text-sm leading-relaxed"
          />
          <button
            type="button"
            tabIndex={-1}
            title="Add or edit a link (Ctrl+K)"
            aria-label="Add or edit a link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setLinkOpen(true)}
            className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded text-muted-foreground opacity-0 transition-opacity group-focus-within/rt:opacity-100 group-hover/rt:opacity-100 hover:bg-accent hover:text-foreground"
          >
            <Link2 className="size-3.5" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent align="end" className="w-80" onOpenAutoFocus={(e) => e.preventDefault()}>
        {editor && linkOpen && <LinkForm editor={editor} close={() => setLinkOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
});

/** Add a link to the selected words, edit the one under the cursor, or insert a new one. */
function LinkForm({ editor, close }: { editor: Editor; close: () => void }) {
  const current = editor.getAttributes('link').href as string | undefined;
  const { from, to, empty } = editor.state.selection;
  const selected = editor.state.doc.textBetween(from, to, ' ');
  const [url, setUrl] = useState(current ?? '');
  const [text, setText] = useState('');
  const urlRef = useRef<HTMLInputElement>(null);
  useEffect(() => urlRef.current?.focus(), []);

  const apply = () => {
    const href = normaliseURL(url);
    if (!href) return;
    const chain = editor.chain().focus();
    if (current) chain.extendMarkRange('link').setLink({ href }).run();
    else if (!empty) chain.setLink({ href }).run();
    else if (text.trim())
      chain
        .insertContent({
          type: 'text',
          text: text.trim(),
          marks: [{ type: 'link', attrs: { href } }],
        })
        .insertContent(' ')
        .run();
    close();
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <p className="text-sm font-medium">{current ? 'Edit link' : 'Add link'}</p>
      {!current && empty && (
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Text to show, e.g. QOMIX"
        />
      )}
      {!current && !empty && (
        <p className="truncate text-xs text-muted-foreground">
          On “<span className="text-foreground">{selected}</span>”
        </p>
      )}
      <Input
        ref={urlRef}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://… or an email"
      />
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1">
          {current && (
            <>
              <Button type="button" size="sm" variant="ghost" asChild>
                <a href={current} target="_blank" rel="noopener">
                  <ExternalLink /> Open
                </a>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={() => {
                  editor.chain().focus().extendMarkRange('link').unsetLink().run();
                  close();
                }}
              >
                <Unlink /> Remove
              </Button>
            </>
          )}
        </div>
        <Button
          type="submit"
          size="sm"
          disabled={!url.trim() || (!current && empty && !text.trim())}
        >
          {current ? 'Update' : 'Add link'}
        </Button>
      </div>
    </form>
  );
}
