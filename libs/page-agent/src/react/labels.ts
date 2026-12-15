import type { PageAgentChatLabels } from './chat';

export type PageAgentLang = 'zh' | 'en';

/** What the chat says for the tools every page agent has: the bridge, render and the docs. */
export const BASE_TOOL_LINES: Record<PageAgentLang, Record<string, string>> = {
  zh: {
    snapshot: '讀了這一頁',
    query: '在頁面上找了一下',
    act: '調整了頁面',
    actFailed: '沒能調整頁面',
    render: '做了一個畫面',
    render_patch: '改了畫面的一塊',
    ui_sdk_docs: '查了元件文件',
  },
  en: {
    snapshot: 'Read the page',
    query: 'Looked on the page',
    act: 'Changed the page',
    actFailed: 'Could not change the page',
    render: 'Made a view',
    render_patch: 'Changed one part of the view',
    ui_sdk_docs: 'Read the component docs',
  },
};

/** An app's own words: what the panel offers first, and a line per tool of its own. */
export interface PageAgentAppWords {
  intro: string;
  suggestions: readonly string[];
  tools?: Readonly<Record<string, string>>;
}

/** The chat panel's strings in one language, with an app's own intro, suggestions and tools. */
export function pageAgentLabels(
  lang: PageAgentLang,
  app: PageAgentAppWords,
): PageAgentChatLabels {
  const tools = { ...BASE_TOOL_LINES[lang], ...app.tools };
  return lang === 'zh'
    ? {
        title: '助理',
        intro: app.intro,
        suggestions: app.suggestions,
        ask: '傳訊息給助理',
        send: '送出',
        stop: '停止',
        off: '這台伺服器沒有設定模型，所以助理沒開。',
        error: '助理沒能回答，請稍後再試。',
        limited: '短時間內問題有點多，請過幾分鐘再試。',
        tooLong: '這段對話太長，沒辦法再繼續。',
        newChat: '開始新對話',
        you: '你',
        assistant: '助理',
        working: '處理中…',
        draft: '等候時可以先寫下一個問題',
        about: '關於',
        unpick: '不指定',
        retry: '再試一次',
        showView: '看畫面 →',
        onPage: (title: string) => `在「${title}」`,
        thisPage: '這一頁',
        dropPage: '不附上這一頁',
        answeredBy: (model) => `由 ${model} 回答`,
        tools,
        toolFailed: '工具執行失敗',
      }
    : {
        title: 'Assistant',
        intro: app.intro,
        suggestions: app.suggestions,
        ask: 'Message the assistant',
        send: 'Send',
        stop: 'Stop',
        off: 'No model is set up on this server, so the assistant is off.',
        error: 'The assistant could not answer. Try again in a little while.',
        limited:
          'That is a lot of questions in a short time. Try again in a few minutes.',
        tooLong: 'This conversation has grown too long to continue.',
        newChat: 'Start a new conversation',
        you: 'You',
        assistant: 'Assistant',
        working: 'Working…',
        draft: 'Write your next question while you wait',
        about: 'About:',
        unpick: 'Clear',
        retry: 'Try again',
        showView: 'See the view →',
        onPage: (title: string) => `On ${title}`,
        thisPage: 'This page:',
        dropPage: 'Leave this page out',
        answeredBy: (model) => `Answered by ${model}`,
        tools,
        toolFailed: 'A tool failed',
      };
}

/** The workspace's own strings around the view. */
export const WORKSPACE_LABELS: Record<
  PageAgentLang,
  {
    madeForYou: string;
    madeByBrowserAgent: string;
    closeView: string;
    empty: string;
  }
> = {
  zh: {
    madeForYou: '助理為你產生的畫面',
    madeByBrowserAgent: '瀏覽器的 agent 透過 WebMCP 產生的畫面',
    closeView: '關閉產生的畫面',
    empty:
      '請助理做點什麼，或讓瀏覽器裡的 agent 透過 WebMCP 來畫，做好的畫面會出現在這裡。',
  },
  en: {
    madeForYou: 'Made for you by the assistant',
    madeByBrowserAgent: "Made by your browser's agent over WebMCP",
    closeView: 'Close the generated view',
    empty:
      "Ask the assistant for something, or let your browser's agent draw here over WebMCP; what it makes shows here.",
  },
};
