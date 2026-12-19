import { Printer, Save, Wifi } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { DiningTable, QrDesign } from '../../../shared/types';
import { PlanLock } from '../../components/Upgrade';
import { Button, Dialog, Input, Select, Switch } from '../../components/ui';
import { useAction, useAreas, useRestaurant, useTables } from '../../lib/data';
import { cn, plural } from '../../lib/format';
import { CARD_SIZE, previewHtml, printCards, TemplateId, templateOf, TEMPLATES } from '../../lib/qrCards';
import { useWorkspace } from '../../lib/session';
import { run, supabase } from '../../lib/supabase';

const SWATCHES = ['#C2410C', '#B91C1C', '#A16207', '#15803D', '#0F766E', '#1D4ED8', '#7E22CE', '#1C1917'];

/** A tiny drawing of each template for the picker. */
function Thumb({ id, color }: { id: TemplateId; color: string }) {
  const qr = <span className="block size-5 rounded-[3px] bg-[repeating-linear-gradient(90deg,#1c1917_0_2px,transparent_2px_4px),repeating-linear-gradient(0deg,#1c1917_0_2px,transparent_2px_4px)] opacity-80" />;
  const base = 'mx-auto flex h-16 flex-col items-center justify-center gap-1 overflow-hidden';
  switch (id) {
    case 'minimal':
      return <span className={cn(base, 'w-11 border-y-[3px] border-black bg-white')}>{qr}</span>;
    case 'bold':
      return <span className={cn(base, 'w-11 justify-start rounded-md border bg-white')}><span className="h-5 w-full" style={{ background: color }} /><span className="-mt-2.5 rounded-sm bg-white p-0.5">{qr}</span></span>;
    case 'elegant':
      return <span className={cn(base, 'w-11 rounded-md bg-[#1c1917] ring-1 ring-inset')} style={{ ['--tw-ring-color' as string]: color }}><span className="rounded-sm bg-white p-0.5">{qr}</span></span>;
    case 'tent':
      return <span className={cn(base, 'w-9 rounded-md border border-dashed bg-white')}><span className="rotate-180">{qr}</span><span className="w-full border-t border-dashed" />{qr}</span>;
    case 'sticker':
      return <span className={cn(base, 'size-14 rounded-full border-[3px] bg-white')} style={{ borderColor: color }}>{qr}</span>;
    default:
      return <span className={cn(base, 'w-11 rounded-md border bg-white')}><span className="h-1 w-6 rounded-full" style={{ background: color }} />{qr}<span className="h-1.5 w-4 rounded-full bg-[#1c1917]" /></span>;
  }
}

export function QrStudio({ only, onClose }: { only?: DiningTable; onClose: () => void }) {
  const { rid, has, can, readOnly } = useWorkspace();
  const restaurant = useRestaurant();
  const tables = useTables();
  const areas = useAreas();
  const saved = restaurant.data?.settings.qr_design;
  const [design, setDesign] = useState<QrDesign>({});
  const [area, setArea] = useState('all');
  const [preview, setPreview] = useState('');
  const [printing, setPrinting] = useState(false);
  const [wifi, setWifi] = useState(false);

  useEffect(() => {
    if (saved) {
      setDesign(saved);
      setWifi(Boolean(saved.wifi_name));
    }
  }, [saved]);

  const r = restaurant.data?.restaurant;
  const brand = r && { restaurant: r.name, slug: r.slug, logo_path: r.logo_path, brand_color: restaurant.data!.settings.brand_color };
  const template = templateOf(design);
  const locked = TEMPLATES.find((t) => t.id === template)!.premium && !has('branding');
  const list = only ? [only] : (tables.data ?? []).filter((t) => area === 'all' || t.area_id === area);
  const sample = list[0] ?? { number: 'T1', name: '', qr_token: 'preview' };
  const color = design.color ?? restaurant.data?.settings.brand_color ?? '#C2410C';
  const set = (patch: QrDesign) => setDesign((d) => ({ ...d, ...patch }));

  useEffect(() => {
    if (!brand) return;
    const [w, h] = CARD_SIZE[template];
    const zoom = Math.min(280 / (w * 3.78), 360 / (h * 3.78));
    let live = true;
    void previewHtml(design, brand, sample, zoom).then((html) => live && setPreview(html));
    return () => {
      live = false;
    };
    // The preview follows the design, the chosen template and the first table.
  }, [JSON.stringify(design), template, sample.qr_token, brand?.logo_path, brand?.restaurant]);

  const save = useAction(() => run(supabase.from('restaurant_settings').update({ qr_design: design }).eq('restaurant_id', rid)), { refresh: ['restaurant'], success: 'Saved. Everyone printing cards will use this design.' });

  async function print() {
    if (!brand || !list.length) return;
    setPrinting(true);
    try {
      await printCards(wifi ? design : { ...design, wifi_name: '', wifi_password: '' }, brand, list);
    } catch {
      toast.error('The QR cards could not be opened. Please try again.');
    } finally {
      setPrinting(false);
    }
  }

  return (
    <Dialog
      wide
      open
      onClose={onClose}
      title={only ? `QR card for table ${only.number}` : 'Print QR cards'}
      hint="Choose a design. It prints on A4, or use Save as PDF in the print window."
      footer={
        <>
          {can('settings:write') && !readOnly && !only && (
            <Button variant="secondary" loading={save.isPending} onClick={() => save.mutate()}>
              <Save /> Save as default
            </Button>
          )}
          <Button loading={printing} disabled={locked || !list.length || !brand} onClick={() => void print()}>
            <Printer /> Print {plural(list.length, 'card')}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[1fr_19rem]">
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={template === t.id}
                onClick={() => set({ template: t.id })}
                className="rounded-xl border p-2.5 text-left transition-all hover:border-line-strong aria-pressed:border-brand aria-pressed:bg-brand-tint/50 aria-pressed:ring-2 aria-pressed:ring-brand/15"
              >
                <span className="block rounded-lg bg-sunken py-2"><Thumb id={t.id} color={color} /></span>
                <span className="mt-2 flex items-center justify-between gap-1 text-sm font-medium">{t.name} {t.premium && !has('branding') && <PlanLock feature="branding" />}</span>
                <span className="block text-xs text-soft">{t.note}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Headline" maxLength={40} placeholder="Scan to order" value={design.headline ?? ''} onChange={(e) => set({ headline: e.target.value })} />
            <Input label="Small text" maxLength={90} placeholder="See the menu, order and pay from your phone" value={design.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Colour</p>
            <div className="flex flex-wrap items-center gap-2">
              {SWATCHES.map((c) => (
                <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c.toLowerCase() === color.toLowerCase()} onClick={() => set({ color: c })} className="size-8 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-ink" style={{ background: c }} />
              ))}
              <input type="color" aria-label="Another colour" value={color} onChange={(e) => set({ color: e.target.value })} className="h-8 w-11 cursor-pointer rounded-lg border bg-surface p-1" />
            </div>
          </div>
          <Switch label="Show the logo" hint={r?.logo_path ? undefined : 'Add a logo in Settings first.'} checked={design.show_logo !== false && Boolean(r?.logo_path)} disabled={!r?.logo_path} onChange={(v) => set({ show_logo: v })} />
          <Switch label="Print Wi-Fi details" hint="Guests see the network name and password on the card." checked={wifi} onChange={setWifi} />
          {wifi && (
            <div className="grid animate-up gap-4 sm:grid-cols-2">
              <Input label="Wi-Fi name" maxLength={40} value={design.wifi_name ?? ''} onChange={(e) => set({ wifi_name: e.target.value })} />
              <Input label="Wi-Fi password" maxLength={40} value={design.wifi_password ?? ''} onChange={(e) => set({ wifi_password: e.target.value })} />
            </div>
          )}
          {!only && (areas.data?.length ?? 0) > 1 && (
            <Select label="Tables" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="all">All tables ({tables.data?.length ?? 0})</option>
              {areas.data!.map((a) => <option key={a.id} value={a.id}>{a.name} ({tables.data?.filter((t) => t.area_id === a.id).length ?? 0})</option>)}
            </Select>
          )}
        </div>
        <div className="md:sticky md:top-0">
          <div className="grid h-[24rem] place-items-center rounded-2xl bg-[radial-gradient(var(--line)_1px,transparent_1px)] bg-sunken/60 [background-size:12px_12px]">
            {preview ? <iframe title="Preview of the card" srcDoc={preview} className="h-full w-full rounded-2xl [color-scheme:light]" /> : <span className="size-6 animate-spin rounded-full border-2 border-brand/20 border-t-brand" />}
          </div>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-soft">
            {locked ? <>This design needs a plan with your brand. <PlanLock feature="branding" /></> : <>Preview of table {sample.number}{wifi && design.wifi_name ? <> with <Wifi className="size-3" /> Wi-Fi</> : ''}</>}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
