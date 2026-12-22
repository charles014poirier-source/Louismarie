import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';

const { title, description } = pageMetadata('/musique');

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/musique' },
};

export default function MusiqueLayout({ children }: { children: React.ReactNode }) {
  return children;
}
