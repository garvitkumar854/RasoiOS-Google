import { useState } from 'react';
import { Button, Input, Notice, Textarea } from '../../components/ui';
import { useAction } from '../../lib/data';
import { rpc } from '../../lib/supabase';

export default function Contact() {
  const [sent, setSent] = useState(false);
  const send = useAction((f: FormData) => rpc('submit_support', { p_name: f.get('name'), p_email: f.get('email'), p_subject: f.get('subject'), p_message: f.get('message') }), { onDone: () => setSent(true) });
  return (
    <div className="mx-auto max-w-xl px-4 py-14 sm:px-6">
      <h1 className="text-4xl font-bold">Contact us</h1>
      <p className="mt-2 text-soft">Questions before you start, help with your account, or a password you cannot recover.</p>
      <div className="mt-8">
        {sent ? (
          <Notice tone="good">Thank you. We have your message and will reply to your email.</Notice>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              send.mutate(new FormData(e.currentTarget));
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Your name" name="name" autoComplete="name" required minLength={2} maxLength={100} />
              <Input label="Email" name="email" type="email" autoComplete="email" required maxLength={180} />
            </div>
            <Input label="Subject" name="subject" required minLength={3} maxLength={150} />
            <Textarea label="Message" name="message" rows={6} required minLength={10} maxLength={2000} hint="Please never send a password." />
            <Button type="submit" size="lg" loading={send.isPending}>Send message</Button>
          </form>
        )}
      </div>
    </div>
  );
}
