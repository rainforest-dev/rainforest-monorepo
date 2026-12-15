import { PageAgentWorkspace } from '@rainforest-dev/page-agent/react';

/** The album's assistant page: it reads the album with its tools and draws what you ask for. */
export default function MemoriesAssistant() {
  return (
    <PageAgentWorkspace
      lang="zh"
      words={{
        intro:
          '問我某一天、某個人或某段時間發生了什麼，或請我把回憶做成一個畫面。',
        suggestions: [
          '把上個月做成一則有照片的故事',
          '畫一張今年每天有多少訊息的日曆熱圖',
          '我最常和誰聊天？做成排行',
        ],
        tools: {
          search_memories: '搜尋了回憶',
          get_day: '讀了一天的紀錄',
          list_people: '查了人物',
          get_coverage: '查了資料範圍',
          list_markers: '查了標記的日子',
        },
      }}
    />
  );
}
