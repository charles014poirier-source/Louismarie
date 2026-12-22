import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';

const { title, description } = pageMetadata('/infos');

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/infos' },
};

export default function InfosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
