'use client';

import { useLibraryLocale } from '@rainforest-dev/library-shell';
import { PageAgentWorkspace } from '@rainforest-dev/page-agent/react';

import { BASE_PATH } from '@/lib';

import { ASSISTANT_WORDS } from './words';

/** The notebooks assistant: it reads the notebooks with their tools and draws what you ask for. */
export function NotebooksAssistant() {
  const locale = useLibraryLocale();
  return (
    <main className="mx-auto w-full max-w-[96rem] px-4 py-6 lg:px-6">
      <h1 className="sr-only">{locale === 'zh' ? '助理' : 'Assistant'}</h1>
      <PageAgentWorkspace
        api={`${BASE_PATH}/api/agent`}
        lang={locale}
        words={ASSISTANT_WORDS[locale]}
      />
    </main>
  );
}
