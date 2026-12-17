import { Plus, X } from 'lucide-react';
import { FormEvent, useState } from 'react';
import type { Addon, Category, FoodType, MenuItem, SpiceLevel, Variant } from '../../../shared/types';
import { ImagePicker } from '../../components/ImagePicker';
import { Button, Dialog, IconButton, Input, Segmented, Select, Switch, Textarea } from '../../components/ui';
import { useAction } from '../../lib/data';
import { cn } from '../../lib/format';
import { removeImage } from '../../lib/media';
import { useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';

const SPICE: Record<SpiceLevel, string> = { MILD: 'Mild', MEDIUM: 'Medium', HOT: 'Hot', EXTRA_HOT: 'Extra hot' };

/** Adds an item when it has no id yet, otherwise edits it. */
export function ItemForm({ item, categories, order, onClose }: { item: Partial<MenuItem>; categories: Category[]; order: number; onClose: () => void }) {
  const { rid } = useWorkspace();
  const saved = item.image_path ?? null;
  const [image, setImage] = useState(saved);
  const [food, setFood] = useState<FoodType>(item.food_type ?? 'VEG');
  const [flags, setFlags] = useState({ is_bestseller: item.is_bestseller ?? false, is_available: item.is_available ?? true });
  const [variants, setVariants] = useState<Variant[]>(item.variants ?? []);
  const [addons, setAddons] = useState<Addon[]>(item.addons ?? []);

  // A photo that was uploaded but not saved is deleted again.
  const dropUnsaved = () => image !== saved && removeImage(image);
  const close = () => {
    dropUnsaved();
    onClose();
  };

  const save = useAction((f: Partial<MenuItem>) => run(item.id ? supabase.from('menu_items').update(f).eq('id', item.id) : supabase.from('menu_items').insert({ ...f, restaurant_id: rid, sort_order: order })), {
    refresh: ['items', 'dashboard'],
    success: 'Item saved',
    onDone: () => {
      if (image !== saved) removeImage(saved);
      onClose();
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim();
    const named = <T extends { name: string }>(rows: T[]) => rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name);
    save.mutate({
      name: text('name'),
      name_hi: text('name_hi'),
      description: text('description'),
      category_id: text('category_id'),
      price: Number(f.get('price')),
      spice_level: text('spice_level') as SpiceLevel,
      tags: [...new Set(text('tags').split(',').map((t) => t.trim().slice(0, 24)).filter(Boolean))].slice(0, 8),
      food_type: food,
      image_path: image,
      ...flags,
      variants: named(variants),
      addons: named(addons),
    });
  }

  return (
    <Dialog
      open
      wide
      onClose={close}
      title={item.id ? 'Edit item' : 'Add an item'}
      footer={
        <>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button type="submit" form="item" loading={save.isPending}>Save item</Button>
        </>
      }
    >
      <form id="item" onSubmit={submit} className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <ImagePicker
            label="Photo"
            kind="menu"
            folder={`${rid}/menu`}
            value={image}
            onChange={(path) => {
              dropUnsaved();
              setImage(path);
            }}
          />
        </div>
        <Input label="Name" name="name" defaultValue={item.name} required maxLength={120} />
        <Input label="Hindi name (optional)" name="name_hi" lang="hi" defaultValue={item.name_hi} maxLength={120} />
        <Select label="Category" name="category_id" defaultValue={item.category_id}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Input label="Price in ₹, before tax" name="price" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={item.price} required />
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Food type</p>
          <Segmented label="Food type" className="w-fit" value={food} onChange={setFood} options={[{ value: 'VEG', label: 'Veg' }, { value: 'EGG', label: 'Egg' }, { value: 'NON_VEG', label: 'Non-veg' }]} />
        </div>
        <Select label="Spice" name="spice_level" defaultValue={item.spice_level ?? 'MEDIUM'}>{Object.entries(SPICE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Textarea wrapClass="sm:col-span-2" label="Description" name="description" rows={2} maxLength={400} defaultValue={item.description} />
        <Input wrapClass="sm:col-span-2" label="Tags" name="tags" placeholder="Jain, gluten free, chef's special" defaultValue={item.tags?.join(', ')} hint="Separate with commas. Guests can search by them." />
        <OptionRows title="Sizes" hint="The difference from the price above. Use a minus for a smaller size." field="price_delta" rows={variants} onChange={setVariants} />
        <OptionRows title="Add-ons" hint="Guests can choose more than one." field="price" rows={addons} onChange={setAddons} />
        <Switch label="Bestseller" checked={flags.is_bestseller} onChange={(is_bestseller) => setFlags({ ...flags, is_bestseller })} />
        <Switch label="Show on menus" checked={flags.is_available} onChange={(is_available) => setFlags({ ...flags, is_available })} />
      </form>
    </Dialog>
  );
}

type Option = { id: string; name: string };

function OptionRows<T extends Option>({ title, hint, field, rows, onChange }: { title: string; hint: string; field: keyof T & string; rows: T[]; onChange: (rows: T[]) => void }) {
  const set = (id: string, change: object) => onChange(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const box = 'h-9 w-full min-w-0 rounded-lg border bg-surface px-2.5 text-sm';
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium">{title}</legend>
      {rows.map((r) => (
        <div key={r.id} className="flex gap-2">
          <input aria-label={`${title}: name`} className={box} placeholder="Name" maxLength={60} value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} />
          <input
            aria-label={`${title}: price in rupees`}
            className={cn(box, 'w-24 shrink-0')}
            type="number"
            step="0.01"
            required
            min={field === 'price' ? 0 : undefined}
            defaultValue={Number(r[field])}
            onChange={(e) => set(r.id, { [field]: Number(e.target.value) })}
          />
          <IconButton className="size-9" label={`Remove ${r.name || 'row'}`} onClick={() => onChange(rows.filter((x) => x.id !== r.id))}><X /></IconButton>
        </div>
      ))}
      <Button size="sm" variant="secondary" disabled={rows.length >= 20} onClick={() => onChange([...rows, { id: crypto.randomUUID().slice(0, 8), name: '', [field]: 0 } as unknown as T])}>
        <Plus /> Add
      </Button>
      <p className="text-xs text-soft">{hint}</p>
    </fieldset>
  );
}
