import {
  DashboardStudio,
  type DataRow,
  rulePlanner,
  STUDIO_LABELS_ZH,
} from '@rainforest-dev/dashboard-kit';
import { useMemo } from 'react';

import { MEMORY_STARTER_BOARD, memoryDataset } from '@/lib/board.ts';

const LABELS = {
  ...STUDIO_LABELS_ZH,
  placeholder: '例如：每月照片、誰最常傳訊息、只看 LINE',
  suggestions: [
    '每月的照片',
    '各類型的佔比',
    '最常拍照的地點',
    '備註：明年多拍日常',
  ],
};

/**
 * The album as a board. It runs the rule planner only: the counts never leave the page, and
 * the board is kept in this browser.
 */
export default function MemoryBoard({ rows }: { rows: DataRow[] }) {
  const datasets = useMemo(() => [memoryDataset(rows)], [rows]);
  return (
    <DashboardStudio
      initialBoard={MEMORY_STARTER_BOARD}
      datasets={datasets}
      planner={rulePlanner}
      labels={LABELS}
      locale="zh-TW"
      storageKey="memories:board"
    />
  );
}
