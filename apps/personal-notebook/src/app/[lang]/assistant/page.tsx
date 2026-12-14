import type { Metadata } from 'next';

import { NotebooksAssistant } from '@/components/assistant';
import { pageLocale } from '@/locales';

interface Props {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await pageLocale(params);
  return { title: locale === 'zh' ? '助理' : 'Assistant' };
}

/** Static: the assistant runs in the browser and talks to `/api/agent`. */
export default function AssistantPage() {
  return <NotebooksAssistant />;
}
