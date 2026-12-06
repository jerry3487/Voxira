/**
 * VOXIRA Studio performance markup: steering instructions, non-verbal sounds, pauses,
 * emphasis and literal spelling. Inserts at the textarea cursor (or wraps the selection).
 */
import React from 'react';
import { chip } from './ui.jsx';

const STYLE_TAGS = [
  'say warmly', 'say excitedly', 'say sadly', 'say angrily', 'say calmly', 'say playfully',
  'say nervously', 'say confidently', 'whisper', 'shouting', 'say slowly with deliberate pauses',
  'very fast', 'say in a low tone', 'say in a high pitch', 'articulate clearly',
  'sing joyfully', 'sing softly like a lullaby', 'reset',
];

const SOUND_TAGS = ['laugh', 'chuckle', 'giggle', 'sigh', 'breathe', 'gasp', 'clear throat', 'cough', 'yawn', 'sniffle', 'gulp', 'whistle'];

const PAUSES = ['300ms', '500ms', '1s', '2s'];

export function insertAtCursor(textarea, value, onChange, snippet, wrap = null) {
  const el = textarea;
  const start = el ? el.selectionStart : value.length;
  const end = el ? el.selectionEnd : value.length;
  const selected = value.slice(start, end);
  let insert = wrap ? `${wrap[0]}${selected || 'ABC123'}${wrap[1]}` : snippet;
  const before = value.slice(0, start);
  if (!wrap && before && !/\s$/.test(before)) insert = ` ${insert}`;
  if (!wrap && !/^\s/.test(value.slice(end))) insert = `${insert} `;
  const next = before + insert + value.slice(end);
  onChange(next);
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    const caret = start + insert.length;
    el.setSelectionRange(caret, caret);
  });
}

function Group({ title, note, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2">
        <span className="vx-section-label">{title}</span>
        {note && (
          <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            {note}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

const Tag = ({ children, onClick, title }) => (
  <button type="button" onClick={onClick} title={title} className="rounded-md px-2 py-1 font-mono text-[11px] transition-colors" style={chip(false)}>
    {children}
  </button>
);

export default function TagPalette({ textareaRef, value, onChange, flash = false }) {
  const add = (snippet, wrap) => insertAtCursor(textareaRef.current, value, onChange, snippet, wrap);
  return (
    <div className="space-y-3 rounded-xl p-3" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
      <Group title="Delivery" note={flash ? 'VOXIRA Flash ignores delivery tags — switch to VOXIRA Studio' : 'applies until the next tag or [reset]'}>
        {STYLE_TAGS.map((t) => (
          <Tag key={t} onClick={() => add(`[${t}]`)}>
            [{t}]
          </Tag>
        ))}
      </Group>
      <Group title="Sounds" note="inserted once, where you place them">
        {SOUND_TAGS.map((t) => (
          <Tag key={t} onClick={() => add(`[${t}]`)}>
            [{t}]
          </Tag>
        ))}
      </Group>
      <Group title="Pauses & reading" note="up to 20 pauses, 10 s each">
        {PAUSES.map((p) => (
          <Tag key={p} onClick={() => add(`<break time="${p}" />`)}>
            pause {p}
          </Tag>
        ))}
        <Tag title="Spell out codes and IDs letter by letter (select text first)" onClick={() => add('', ['<verbatim>', '</verbatim>'])}>
          spell out
        </Tag>
        <Tag title="Wrap the selection so it is spoken in another language" onClick={() => add('', ['<lang lang="es-ES">', '</lang>'])}>
          language span
        </Tag>
      </Group>
      <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
        Tips: write your own direction like <code>[speak as if barely holding back tears]</code>. CAPITALISE a word to stress it. Use{' '}
        <code>/kriːt/</code> (IPA between slashes) to fix how a word is pronounced.
      </p>
    </div>
  );
}
