import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from './ui';

/** Lists ask for one row more than a page, which is how we know there is a next page without counting. */
export const Pager = ({ page, more, onChange }: { page: number; more: boolean; onChange: (page: number) => void }) =>
  page || more ? (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm text-soft">
      <IconButton variant="secondary" label="Previous page" disabled={!page} onClick={() => onChange(page - 1)}><ChevronLeft /></IconButton>
      Page {page + 1}
      <IconButton variant="secondary" label="Next page" disabled={!more} onClick={() => onChange(page + 1)}><ChevronRight /></IconButton>
    </div>
  ) : null;
