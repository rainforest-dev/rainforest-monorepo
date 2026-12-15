'use client';

import { useLibraryT } from '@rainforest-dev/library-shell';
import {
  PageAgentChat,
  type usePageAgentChat,
} from '@rainforest-dev/page-agent/react';

import { HALL_NAMESPACE } from '@/locales';

/** The desk's assistant: the shared chat panel in the library's language. */
export function DeskChat({
  chat,
}: {
  chat: ReturnType<typeof usePageAgentChat>;
}) {
  const t = useLibraryT(HALL_NAMESPACE);
  return (
    <PageAgentChat
      chat={chat}
      labels={{
        title: t('desk.chat.title'),
        intro: t('desk.chat.intro'),
        suggestions: t('desk.chat.suggestions', {
          returnObjects: true,
        }) as string[],
        ask: t('desk.chat.ask'),
        send: t('desk.chat.send'),
        stop: t('desk.chat.stop'),
        off: t('desk.chat.off'),
        error: t('desk.chat.error'),
        tooLong: t('desk.chat.tooLong'),
        newChat: t('desk.chat.newChat'),
        you: t('desk.chat.you'),
        assistant: t('desk.chat.assistant'),
        working: t('desk.chat.working'),
        draft: t('desk.chat.draft'),
        about: t('desk.chat.about'),
        unpick: t('desk.chat.unpick'),
        retry: t('desk.chat.retry'),
        showView: t('desk.chat.showView'),
        answeredBy: (model) => t('desk.chat.answeredBy', { model }),
        tools: t('desk.chat.tools', { returnObjects: true }) as Record<
          string,
          string
        >,
        toolFailed: t('desk.chat.tools.failed'),
      }}
    />
  );
}
