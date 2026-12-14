import { getToolName, isToolUIPart, type UIMessage } from 'ai';

/** The bridge tools whose results describe the page as it was, and go stale with the next turn. */
export const PAGE_READ_TOOLS: readonly string[] = ['snapshot', 'query'];

export const TRIMMED_OUTPUT = {
  note: 'An older reading of the page was removed. Call snapshot for the page as it is now.',
};

/**
 * Drops what `snapshot` and `query` returned in turns before the person's last message. Those
 * readings are the bulk of a long conversation and describe a page that has since changed, so
 * the model loses nothing it should trust, and the request stays under the server's size cap.
 */
export function trimPageReads<M extends UIMessage>(messages: M[]): M[] {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  return messages.map((message, index) => {
    if (index >= lastUser || message.role !== 'assistant') return message;
    return {
      ...message,
      parts: message.parts.map((part) =>
        isToolUIPart(part) &&
        part.state === 'output-available' &&
        PAGE_READ_TOOLS.includes(getToolName(part))
          ? { ...part, output: TRIMMED_OUTPUT }
          : part,
      ),
    };
  });
}
