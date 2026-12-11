import type { CardChange, PlannerSource } from '../core';

/** Every string the studio shows. Hosts pass their own translation; English and Chinese ship. */
export interface StudioLabels {
  chatTitle: string;
  chatIntro: string;
  placeholder: string;
  send: string;
  thinking: string;
  apply: string;
  discard: string;
  undo: string;
  reset: string;
  applied: string;
  discarded: string;
  failed: (error: string) => string;
  previewing: string;
  source: Record<PlannerSource, string>;
  change: Record<CardChange, string>;
  select: (title: string) => string;
  selected: string;
  clearSelection: string;
  other: string;
  empty: string;
  missing: (dataset: string) => string;
  rows: (n: number) => string;
  suggestions: string[];
  model: {
    off: string;
    on: string;
    enable: string;
    downloading: (p: number) => string;
  };
}

export const STUDIO_LABELS_EN: StudioLabels = {
  chatTitle: 'Ask for a change',
  chatIntro:
    'Describe a card or a change. Each answer is a preview: nothing on the board changes until you apply it.',
  placeholder: 'e.g. books per month, top creators, only notebooks',
  send: 'Send',
  thinking: 'Planning…',
  apply: 'Apply',
  discard: 'Discard',
  undo: 'Undo',
  reset: 'Reset board',
  applied: 'Applied.',
  discarded: 'Discarded.',
  failed: (error) => `That change does not fit the board: ${error}`,
  previewing: 'Preview',
  source: { rules: 'Rules', model: 'On-device model' },
  change: {
    added: 'New',
    changed: 'Changed',
    moved: 'Moved',
    removed: 'Removed',
  },
  select: (title) => `Select ${title}`,
  selected: 'Selected',
  clearSelection: 'Clear selection',
  other: 'Other',
  empty: 'Nothing matches.',
  missing: (dataset) => `No data from ${dataset}.`,
  rows: (n) => `${n} in all`,
  suggestions: [],
  model: {
    off: 'Rules only',
    on: 'On-device model',
    enable: 'Use the on-device model',
    downloading: (p) => `Downloading model ${Math.round(p * 100)}%`,
  },
};

export const STUDIO_LABELS_ZH: StudioLabels = {
  chatTitle: '想怎麼改',
  chatIntro: '描述一張卡片或一個修改。每個回答都是預覽，按下套用前看板不會變。',
  placeholder: '例如：每月新增的書、最常見的作者、只看筆記本',
  send: '送出',
  thinking: '規劃中…',
  apply: '套用',
  discard: '捨棄',
  undo: '復原',
  reset: '重設看板',
  applied: '已套用。',
  discarded: '已捨棄。',
  failed: (error) => `這個修改放不進看板：${error}`,
  previewing: '預覽',
  source: { rules: '規則', model: '裝置上的模型' },
  change: { added: '新增', changed: '修改', moved: '移動', removed: '移除' },
  select: (title) => `選取「${title}」`,
  selected: '已選取',
  clearSelection: '取消選取',
  other: '其他',
  empty: '沒有符合的資料。',
  missing: (dataset) => `沒有 ${dataset} 的資料。`,
  rows: (n) => `共 ${n} 筆`,
  suggestions: [],
  model: {
    off: '只用規則',
    on: '裝置上的模型',
    enable: '啟用裝置上的模型',
    downloading: (p) => `模型下載中 ${Math.round(p * 100)}%`,
  },
};
