import { ArrowDown, ArrowUp, CheckSquare, Copy, EyeOff, MoreHorizontal, Pencil, Plus, Star, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { useState } from 'react';
import type { Category, MenuItem } from '../../../shared/types';
import { Badge, Button, Card, Confirm, Dialog, Empty, FoodMark, IconButton, Input, Loaded, Menu, PageHeader, Segmented, Switch, Toggle } from '../../components/ui';
import { useAction, useCategories, useMenuItems } from '../../lib/data';
import { menuPrice } from '../../lib/cart';
import { cn, plural } from '../../lib/format';
import { mediaUrl, removeImage } from '../../lib/media';
import { useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';
import { ItemForm } from './ItemForm';
import { SearchBox } from './TakeOrder';
import { Illustration } from '../../components/Illustration';

const REFRESH = ['items', 'dashboard'];
const nextOrder = (rows: { sort_order: number }[] = []) => Math.max(0, ...rows.map((r) => r.sort_order)) + 1;

/** Moves one row up or down and saves only the rows whose position changed. */
async function reorder(table: string, rows: { id: string; sort_order: number }[], id: string, by: -1 | 1) {
  const list = [...rows];
  const from = list.findIndex((r) => r.id === id);
  const to = from + by;
  if (to < 0 || to >= list.length) return;
  [list[from], list[to]] = [list[to], list[from]];
  await Promise.all(list.flatMap((r, i) => (r.sort_order === i + 1 ? [] : run(supabase.from(table).update({ sort_order: i + 1 }).eq('id', r.id)))));
}

export default function MenuEditor() {
  const { readOnly } = useWorkspace();
  const categories = useCategories();
  const items = useMenuItems();
  const [category, setCategory] = useState('');
  const [find, setFind] = useState('');
  const [item, setItem] = useState<Partial<MenuItem> | null>(null);
  const [cat, setCat] = useState<Category | 'new' | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null);

  const update = useAction((a: { ids: string[]; change: Partial<MenuItem> }) => run(supabase.from('menu_items').update(a.change).in('id', a.ids)), { refresh: REFRESH });
  const remove = useAction(
    async (rows: MenuItem[]) => {
      await run(supabase.from('menu_items').delete().in('id', rows.map((r) => r.id)));
      rows.forEach((r) => removeImage(r.image_path));
    },
    { refresh: REFRESH, success: 'Removed from the menu', onDone: () => setPicked(null) }
  );
  const move = useAction((a: { table: string; rows: (MenuItem | Category)[]; id: string; by: -1 | 1 }) => reorder(a.table, a.rows, a.id, a.by), { refresh: ['items', 'categories'] });

  return (
    <>
      <PageHeader title="Menu" hint={items.data && `${plural(items.data.length, 'item')}, ${items.data.filter((i) => !i.in_stock).length} sold out`}>
        <SearchBox label="Find an item" value={find} onChange={setFind} />
        {!readOnly && !!items.data?.length && (
          <Button variant="secondary" onClick={() => setPicked(picked ? null : [])}>{picked ? <><X /> Done</> : <><CheckSquare /> Select</>}</Button>
        )}
        {!readOnly && !!categories.data?.length && <Button onClick={() => setItem({ category_id: category || categories.data[0].id })}><Plus /> Item</Button>}
      </PageHeader>
      <Loaded
        query={{
          data: categories.data && items.data && { cats: categories.data, all: items.data },
          error: categories.error ?? items.error,
          refetch: () => void Promise.all([categories.refetch(), items.refetch()]),
        }}
      >
        {({ cats, all }) => {
          if (!cats.length)
            return (
              <Empty art={<Illustration name="menu" />} title="Start with a category" action={!readOnly && <Button onClick={() => setCat('new')}>Add a category</Button>}>
                For example Starters, Mains or Drinks. Then add items with a photo and price.
              </Empty>
            );
          const text = find.trim().toLowerCase();
          const groups = cats
            .filter((c) => text || !category || c.id === category)
            .map((c) => ({ c, rows: all.filter((i) => i.category_id === c.id && (!text || `${i.name} ${i.name_hi} ${i.tags.join(' ')}`.toLowerCase().includes(text))) }))
            .filter((g) => !text || g.rows.length);
          const chosen = all.filter((i) => picked?.includes(i.id));
          return (
            <>
              <div className="mb-5 flex items-center gap-2">
                <Segmented
                  label="Category"
                  value={category}
                  onChange={setCategory}
                  options={[{ value: '', label: 'All' }, ...cats.map((c) => ({ value: c.id, label: `${c.name} ${all.filter((i) => i.category_id === c.id).length}` }))]}
                />
                {!readOnly && <IconButton variant="secondary" label="Add a category" onClick={() => setCat('new')}><Plus /></IconButton>}
              </div>
              <div className="space-y-7">
                {groups.map(({ c, rows }) => (
                  <section key={c.id}>
                    <div className="mb-2 flex items-center gap-2">
                      <h2 className="text-lg font-semibold">{c.name}</h2>
                      {c.name_hi && <span className="text-sm text-soft" lang="hi">{c.name_hi}</span>}
                      {!c.is_active && <Badge><EyeOff /> Hidden</Badge>}
                      {!readOnly && (
                        <Menu
                          trigger={<IconButton label={`Options for ${c.name}`}><MoreHorizontal /></IconButton>}
                          items={[
                            { label: 'Edit category', icon: <Pencil />, onSelect: () => setCat(c) },
                            { label: 'Add an item here', icon: <Plus />, onSelect: () => setItem({ category_id: c.id }) },
                            c !== cats[0] && { label: 'Move up', icon: <ArrowUp />, onSelect: () => move.mutate({ table: 'menu_categories', rows: cats, id: c.id, by: -1 }) },
                            c !== cats.at(-1) && { label: 'Move down', icon: <ArrowDown />, onSelect: () => move.mutate({ table: 'menu_categories', rows: cats, id: c.id, by: 1 }) },
                          ]}
                        />
                      )}
                    </div>
                    {rows.length ? (
                      <Card className="divide-y">
                        {rows.map((i) => (
                          <div key={i.id} className={cn('flex items-center gap-3 p-3', !i.is_available && 'opacity-60')}>
                            {picked && (
                              <input
                                type="checkbox"
                                className="size-5 accent-brand"
                                aria-label={`Select ${i.name}`}
                                checked={picked.includes(i.id)}
                                onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id))}
                              />
                            )}
                            <button disabled={readOnly} className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setItem(i)}>
                              {i.image_path ? (
                                <img src={mediaUrl(i.image_path, true)!} alt="" loading="lazy" className="size-12 rounded-lg object-cover" />
                              ) : (
                                <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-sunken text-soft"><UtensilsCrossed className="size-4" /></span>
                              )}
                              <span className="min-w-0">
                                <span className="flex items-center gap-1.5 text-sm font-medium">
                                  <FoodMark type={i.food_type} />
                                  <span className="truncate">{i.name}</span>
                                  {i.is_bestseller && <Star className="size-3.5 shrink-0 fill-warn text-warn" aria-label="Bestseller" />}
                                </span>
                                <span className="block truncate text-sm text-soft">
                                  {[menuPrice(i), i.variants.length && plural(i.variants.length, 'size'), i.addons.length && plural(i.addons.length, 'add-on'), !i.is_available && 'Hidden'].filter(Boolean).join(' · ')}
                                </span>
                              </span>
                            </button>
                            <span className={cn('text-xs max-sm:hidden', i.in_stock ? 'text-soft' : 'font-medium text-bad')}>{i.in_stock ? 'In stock' : 'Sold out'}</span>
                            <Toggle aria-label={`${i.name} in stock`} checked={i.in_stock} disabled={readOnly} onChange={(in_stock) => update.mutate({ ids: [i.id], change: { in_stock } })} />
                            {!readOnly && (
                              <Menu
                                trigger={<IconButton label={`Options for ${i.name}`}><MoreHorizontal /></IconButton>}
                                items={[
                                  { label: 'Edit', icon: <Pencil />, onSelect: () => setItem(i) },
                                  { label: 'Duplicate', icon: <Copy />, onSelect: () => setItem({ ...i, id: undefined, name: `${i.name} (copy)`, image_path: null }) },
                                  !text && i !== rows[0] && { label: 'Move up', icon: <ArrowUp />, onSelect: () => move.mutate({ table: 'menu_items', rows, id: i.id, by: -1 }) },
                                  !text && i !== rows.at(-1) && { label: 'Move down', icon: <ArrowDown />, onSelect: () => move.mutate({ table: 'menu_items', rows, id: i.id, by: 1 }) },
                                  { label: i.is_available ? 'Hide from menus' : 'Show on menus', icon: <EyeOff />, onSelect: () => update.mutate({ ids: [i.id], change: { is_available: !i.is_available } }) },
                                ]}
                              />
                            )}
                          </div>
                        ))}
                      </Card>
                    ) : (
                      <p className="text-sm text-soft">No items yet.</p>
                    )}
                  </section>
                ))}
                {!groups.length && <Empty art={<Illustration name="search" />} title="Nothing matches">Try another word.</Empty>}
              </div>
              {picked && (
                <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-2xl animate-up flex-wrap items-center gap-2 rounded-xl border bg-surface p-3 shadow-lg lg:bottom-6">
                  <span className="mr-auto px-1 text-sm font-medium">{chosen.length} selected</span>
                  <Button size="sm" variant="secondary" disabled={!chosen.length} onClick={() => update.mutate({ ids: picked, change: { in_stock: false } })}>Sold out</Button>
                  <Button size="sm" variant="secondary" disabled={!chosen.length} onClick={() => update.mutate({ ids: picked, change: { in_stock: true } })}>In stock</Button>
                  <select
                    aria-label="Move to category"
                    className="h-9 rounded-lg border bg-surface px-2 text-sm disabled:opacity-50"
                    disabled={!chosen.length}
                    value=""
                    onChange={(e) => update.mutate({ ids: picked, change: { category_id: e.target.value } })}
                  >
                    <option value="" disabled>Move to…</option>
                    {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <Confirm title={`Remove ${chosen.length} from the menu?`} action="Remove" onConfirm={() => remove.mutateAsync(chosen)} trigger={<Button size="sm" variant="danger" disabled={!chosen.length}><Trash2 /> Remove</Button>}>
                    The items and their photos are deleted for good. Past orders keep the names and prices.
                  </Confirm>
                </div>
              )}
            </>
          );
        }}
      </Loaded>
      {cat && <CategoryForm category={cat === 'new' ? null : cat} items={items.data ?? []} order={nextOrder(categories.data)} onClose={() => setCat(null)} />}
      {item && <ItemForm item={item} categories={categories.data ?? []} order={nextOrder(items.data)} onClose={() => setItem(null)} />}
    </>
  );
}

function CategoryForm({ category, items, order, onClose }: { category: Category | null; items: MenuItem[]; order: number; onClose: () => void }) {
  const { rid } = useWorkspace();
  const [active, setActive] = useState(category?.is_active ?? true);
  const used = items.some((i) => i.category_id === category?.id);
  const save = useAction(
    (f: { name: string; name_hi: string; is_active: boolean }) =>
      run(category ? supabase.from('menu_categories').update(f).eq('id', category.id) : supabase.from('menu_categories').insert({ ...f, restaurant_id: rid, sort_order: order })),
    { refresh: ['categories'], success: 'Category saved', onDone: onClose }
  );
  const remove = useAction(() => run(supabase.from('menu_categories').delete().eq('id', category!.id)), { refresh: ['categories'], success: 'Category removed', onDone: onClose });
  return (
    <Dialog
      open
      onClose={onClose}
      title={category ? 'Edit category' : 'Add a category'}
      footer={
        <>
          {category && <Button variant="danger" className="mr-auto" disabled={used} loading={remove.isPending} onClick={() => remove.mutate()}>Remove</Button>}
          <Button type="submit" form="category" loading={save.isPending}>Save</Button>
        </>
      }
    >
      <form
        id="category"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save.mutate({ name: String(f.get('name')).trim(), name_hi: String(f.get('name_hi')).trim(), is_active: active });
        }}
      >
        <Input label="Name" name="name" defaultValue={category?.name} required maxLength={80} autoFocus />
        <Input label="Hindi name (optional)" name="name_hi" lang="hi" defaultValue={category?.name_hi} maxLength={80} />
        <Switch label="Show on menus" hint={used ? 'Move or remove its items before you can remove this category.' : undefined} checked={active} onChange={setActive} />
      </form>
    </Dialog>
  );
}
