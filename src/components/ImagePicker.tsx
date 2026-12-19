import { ImagePlus, Loader2, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '../lib/format';
import { checkImage, Crop, ImageKind, mediaUrl, uploadImage } from '../lib/media';
import { CropDialog } from './ImageCrop';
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

/** Choose a photo, position it in the crop dialog, and it is made small and uploaded. */
export function ImagePicker({ label, hint, kind, folder, value, onChange, round }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const url = mediaUrl(value);

  async function upload(chosen: File, crop?: Crop) {
    setBusy(true);
    try {
      onChange(await uploadImage(chosen, kind, folder, crop));
      setFile(null);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function pick(chosen: File | undefined) {
    if (input.current) input.current.value = '';
    if (!chosen) return;
    try {
      checkImage(chosen);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    // A UPI QR code is never cropped or squeezed, so it always scans.
    if (kind === 'qr') void upload(chosen);
    else setFile(chosen);
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label={url ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
        className={cn(
          'group relative grid size-24 shrink-0 place-items-center overflow-hidden border bg-sunken text-soft transition-colors hover:border-brand hover:text-brand',
          url ? 'border-solid' : 'border-dashed',
          round ? 'rounded-full' : 'rounded-2xl'
        )}
      >
        {busy && !file ? <Loader2 className="size-5 animate-spin" /> : url ? <img src={url} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5" />}
        {url && !busy && (
          <span className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
            <Pencil className="size-4" />
          </span>
        )}
      </button>
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-soft">{hint ?? 'JPG, PNG or WebP. You can zoom and position it, and it is made smaller for you.'}</p>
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
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {file && <CropDialog file={file} shape={round ? 'circle' : 'square'} busy={busy} onCancel={() => setFile(null)} onDone={(crop) => void upload(file, crop)} />}
    </div>
  );
}
