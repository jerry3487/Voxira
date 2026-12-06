/** ⌘K / Ctrl+K command palette: jump to any studio or run a quick action. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';

export default function CommandPalette({ open, onClose, items }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return items;
    return items.filter((i) => `${i.label} ${i.group} ${i.keywords || ''}`.toLowerCase().includes(term));
  }, [items, query]);

  useEffect(() => setIndex(0), [query]);

  if (!open) return null;

  const run = (item) => {
    onClose();
    item?.run();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[index]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  let lastGroup = null;
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div
        className="relative w-full max-w-xl overflow-hidden rounded-2xl vx-animate-appear"
        style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', boxShadow: '0 30px 80px -20px rgba(0,0,0,0.6)' }}
      >
        <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid var(--color-border)' }}>
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search studios and actions…"
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--color-text-primary)' }}
            aria-label="Search commands"
          />
          <span className="vx-kbd">Esc</span>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
              Nothing matches “{query}”.
            </li>
          )}
          {results.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            const Icon = item.icon;
            const active = i === index;
            return (
              <React.Fragment key={item.id}>
                {header && <li className="vx-section-label px-3 pb-1 pt-3">{header}</li>}
                <li
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => run(item)}
                  className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm"
                  style={active ? { background: 'var(--color-accent-glow)', color: 'var(--color-accent)' } : { color: 'var(--color-text-secondary)' }}
                >
                  {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  <span className="flex-1">{item.label}</span>
                  {item.hint && <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>{item.hint}</span>}
                  {active && <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
