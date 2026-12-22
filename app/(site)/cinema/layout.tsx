import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';

const { title, description } = pageMetadata('/cinema');

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/cinema' },
};

export default function CinemaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
