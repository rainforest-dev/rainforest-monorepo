import {
  isLibraryLocale,
  type LibraryLocale,
  pageTitle,
} from '@rainforest-dev/library-contract';
import type { Metadata } from 'next';

import { DeskApp } from '@/components/desk';
import { hallMessages } from '@/locales';

interface Props {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  const locale: LibraryLocale = isLibraryLocale(lang) ? lang : 'zh';
  const { desk } = hallMessages(locale);
  return {
    title: `${desk.title} · ${pageTitle(locale, 'hall')}`,
    description: desk.description,
  };
}

/** Static like the hall: the board is drawn in the browser from `/api/items`. */
export default function DeskPage() {
  return <DeskApp />;
}
