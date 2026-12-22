import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';

const { title, description } = pageMetadata('/theatre');

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/theatre' },
};

export default function TheatreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
