import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Gesundheit' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
