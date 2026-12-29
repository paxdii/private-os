import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Nicht gefunden' };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16 md:px-8">
      <div className="card py-10 text-center">
        <h1 className="h2">Diese Seite gibt es nicht</h1>
        <p className="mt-2 text-sm text-secondary">Der Link ist veraltet oder vertippt.</p>
        <Link href="/" className="btn btn-primary mt-5">Zu Heute</Link>
      </div>
    </main>
  );
}
