import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/site';

const { title, description } = pageMetadata('/photos');

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/photos' },
};

export default function PhotosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
