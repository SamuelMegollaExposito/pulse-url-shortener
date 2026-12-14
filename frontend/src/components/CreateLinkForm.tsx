import { ChevronDown, Link2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { useCreateLink } from '../lib/queries';
import type { CreateLinkPayload, Link } from '../lib/types';
import { CopyButton } from './CopyButton';
import { Button, Card, CardHeader, ErrorMessage, Field } from './ui';

/**
 * Formats a date for `<input type="datetime-local">` (local time, minute precision).
 *
 * @param date - Instant to format.
 * @returns e.g. `"2026-12-15T18:30"`.
 */
function toLocalInputValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/**
 * Form to shorten a URL, with optional custom alias, title and expiration date.
 * On success it shows the new short URL with a copy button.
 */
export function CreateLinkForm() {
  const createLink = useCreateLink();
  const [advanced, setAdvanced] = useState(false);
  const [created, setCreated] = useState<Link | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (name: string) => String(data.get(name) ?? '').trim();

    const payload: CreateLinkPayload = { targetUrl: read('targetUrl') };
    if (read('title')) payload.title = read('title');
    if (read('customCode')) payload.customCode = read('customCode');
    if (read('expiresAt')) payload.expiresAt = new Date(read('expiresAt')).toISOString();

    const { link } = await createLink.mutateAsync(payload);
    setCreated(link);
    form.reset();
  };

  return (
    <Card>
      <CardHeader
        title="Shorten a link"
        subtitle="Generated codes are 7-character Base62, or pick your own alias."
      />
      <form onSubmit={(event) => void submit(event).catch(() => undefined)} className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field
            className="flex-1"
            label="Destination URL"
            name="targetUrl"
            type="url"
            required
            placeholder="https://example.com/very/long/campaign-url?utm_source=..."
          />
          <Button type="submit" loading={createLink.isPending} className="sm:w-36">
            <Link2 className="size-4" aria-hidden />
            Shorten
          </Button>
        </div>

        <button
          type="button"
          onClick={() => setAdvanced(!advanced)}
          className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700"
          aria-expanded={advanced}
        >
          <ChevronDown
            className={`size-4 transition-transform ${advanced ? 'rotate-180' : ''}`}
            aria-hidden
          />
          Advanced options
        </button>

        {advanced && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Title" name="title" maxLength={200} placeholder="Winter campaign" />
            <Field
              label="Custom alias"
              name="customCode"
              pattern="[A-Za-z0-9_\-]{3,32}"
              placeholder="winter-sale"
              hint="3–32 letters, digits, - or _"
            />
            <Field
              label="Expires at"
              name="expiresAt"
              type="datetime-local"
              min={toLocalInputValue(new Date())}
              hint="Optional, in your local time"
            />
          </div>
        )}

        {createLink.error && (
          <ErrorMessage
            message={
              createLink.error instanceof ApiError
                ? createLink.error.message
                : 'Could not create the link'
            }
          />
        )}

        {created && !createLink.error && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-brand-50 px-3 py-2 text-sm">
            <span className="truncate">
              Created{' '}
              <a
                href={created.shortUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-brand-700 underline-offset-2 hover:underline"
              >
                {created.shortUrl}
              </a>
            </span>
            <CopyButton value={created.shortUrl} />
          </div>
        )}
      </form>
    </Card>
  );
}
