export interface AssistantLabels {
  chat: string;
  intro: string;
  suggestions: string[];
  ask: string;
  send: string;
  stop: string;
  you: string;
  assistant: string;
  working: string;
  answeredBy: string;
  error: string;
  busy: string;
  off: string;
  canvas: string;
  canvasEmpty: string;
  shown: string;
  showAgain: string;
  tools: Record<
    | 'snapshot'
    | 'query'
    | 'act'
    | 'actFailed'
    | 'renderView'
    | 'renderViewFailed'
    | 'lookup'
    | 'failed',
    string
  >;
}
