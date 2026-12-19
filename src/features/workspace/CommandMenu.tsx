import { Search } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { NavItem } from './nav';

/** Ctrl+K: type a few letters to open any page. */
export function CommandMenu({ open, onClose, items }: { open: boolean; onClose: () => void; items: NavItem[] }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const found = items.filter((i) => `${i.label} ${i.words ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  const go = (i: NavItem | undefined) => {
    if (!i) return;
    void navigate(`/app/${i.to}`);
    onClose();
    setQuery('');
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-in bg-black/40 backdrop-blur-[2px] data-[state=closed]:animate-out" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-4 top-[12vh] z-50 mx-auto max-w-lg animate-pop overflow-hidden rounded-2xl border bg-surface shadow-xl ring-1 ring-black/5 data-[state=closed]:animate-pop-out">
          <Dialog.Title className="sr-only">Go to a page</Dialog.Title>
          <div className="flex items-center gap-3 border-b px-4">
            <Search className="size-4 text-soft" />
            <input
              role="combobox"
              aria-expanded
              aria-controls="command-list"
              aria-activedescendant={found[active] && `command-${found[active].to}`}
              aria-label="Search pages"
              placeholder="Search pages: GST, QR, password…"
              className="h-13 flex-1 bg-transparent text-sm outline-none placeholder:text-soft"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') setActive((a) => Math.min(found.length - 1, a + 1));
                else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
                else if (e.key === 'Enter') go(found[active]);
                else return;
                e.preventDefault();
              }}
            />
          </div>
          <ul id="command-list" role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-2">
            {found.map((i, n) => (
              <li
                key={i.to}
                id={`command-${i.to}`}
                role="option"
                aria-selected={n === active}
                onMouseMove={() => setActive(n)}
                onClick={() => go(i)}
                className="group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors aria-selected:bg-brand-tint aria-selected:text-brand"
              >
                <span className="grid size-7 place-items-center rounded-lg bg-sunken text-soft group-aria-selected:bg-surface group-aria-selected:text-brand"><i.icon className="size-4" /></span> <span className="font-medium">{i.label}</span>
                <span className="ml-auto text-xs text-soft">{i.group}</span>
              </li>
            ))}
            {!found.length && <li className="px-3 py-6 text-center text-sm text-soft">No page matches "{query}".</li>}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
