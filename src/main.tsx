import { QueryClientProvider } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { Toaster } from 'sonner';
import { App } from './App';
import './index.css';
import { queryClient } from './lib/data';

const phone = matchMedia('(max-width: 640px)').matches;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <Toaster
          position={phone ? 'top-center' : 'bottom-right'}
          gap={10}
          visibleToasts={4}
          closeButton
          icons={{ success: <CheckCircle2 />, error: <XCircle />, warning: <AlertTriangle />, info: <Info />, loading: <Loader2 className="animate-spin" /> }}
          toastOptions={{
            unstyled: true,
            classNames: {
              toast:
                'group flex w-full items-start gap-3 rounded-2xl border bg-surface/95 p-3.5 pr-9 text-sm text-ink shadow-lg backdrop-blur-md [&_[data-icon]]:mt-px [&_[data-icon]_svg]:size-5',
              title: 'font-medium',
              description: 'mt-0.5 text-soft',
              success: '[&_[data-icon]]:text-good',
              error: '[&_[data-icon]]:text-bad',
              warning: '[&_[data-icon]]:text-warn',
              info: '[&_[data-icon]]:text-brand',
              actionButton: 'ml-auto shrink-0 self-center rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand hover:bg-brand-strong',
              cancelButton: 'shrink-0 self-center rounded-lg px-2 py-1.5 text-xs font-medium text-soft hover:bg-sunken',
              closeButton: 'absolute top-3 right-2.5 grid size-6 place-items-center rounded-md text-soft hover:bg-sunken hover:text-ink [&_svg]:size-3.5',
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);
