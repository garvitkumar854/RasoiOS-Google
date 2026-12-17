import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '../lib/format';
import { ImageKind, mediaUrl, uploadImage } from '../lib/media';
import { Button } from './ui';

interface Props {
  label: string;
  hint?: string;
  kind: ImageKind;
  folder: string;
  value: string | null;
  /** The caller saves the new path, then removes the old file with removeImage(). */
  onChange: (path: string | null) => void;
  round?: boolean;
}

export function ImagePicker({ label, hint, kind, folder, value, onChange, round }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = mediaUrl(value);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadImage(file, kind, folder));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label={url ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
        className={cn('grid size-24 shrink-0 place-items-center overflow-hidden border border-dashed bg-sunken text-soft hover:border-brand hover:text-brand', round ? 'rounded-full' : 'rounded-xl')}
      >
        {busy ? <Loader2 className="size-5 animate-spin" /> : url ? <img src={url} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5" />}
      </button>
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-soft">{hint ?? 'JPG, PNG or WebP. It is made smaller for you.'}</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
            {url ? 'Change' : 'Upload'}
          </Button>
          {url && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onChange(null)}>
              <Trash2 /> Remove
            </Button>
          )}
        </div>
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
    </div>
  );
}
