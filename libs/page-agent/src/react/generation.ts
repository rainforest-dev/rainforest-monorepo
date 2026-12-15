import { getToolName, isToolUIPart, type UIMessage } from 'ai';

import type { PageView } from './view';

/**
 * Where the agent is with what it makes, in one word, for the chat and the motion layer alike.
 * `waiting`: a reply is on its way and nothing is being drawn. `drawing`: a view is being
 * written and drawn as it arrives. `rewriting`: one part of the view is being rewritten.
 * `repairing`: the server sent a view back and the model is fixing it. `proposal`: a change to
 * one part waits for the reader. `failed`: the last reply did not finish, or what it made was
 * refused; the last good view stands. `idle`: nothing is going on.
 */
export type GenerationStage =
  | 'idle'
  | 'waiting'
  | 'drawing'
  | 'rewriting'
  | 'repairing'
  | 'proposal'
  | 'failed';

/** Why the last reply did not finish. */
export type GenerationFailure = 'error' | 'limited' | 'tooLong' | 'refused';

export type StepState = 'running' | 'done' | 'failed';

/** One tool call of the latest reply. */
export interface GenerationStep {
  id: string;
  tool: string;
  state: StepState;
}

export interface GenerationState {
  stage: GenerationStage;
  busy: boolean;
  failure?: GenerationFailure;
  /** The latest reply's tool calls, oldest first. */
  steps: readonly GenerationStep[];
  view: PageView | null;
}

const VIEW_TOOLS = new Set(['render', 'render_patch']);

export function stepState(state: string): StepState {
  return state === 'output-error'
    ? 'failed'
    : state === 'output-available'
      ? 'done'
      : 'running';
}

/** The tool calls since the person last wrote. */
export function latestSteps(messages: readonly UIMessage[]): GenerationStep[] {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  return messages.slice(lastUser + 1).flatMap((message) =>
    message.parts.filter(isToolUIPart).map((part) => ({
      id: part.toolCallId,
      tool: getToolName(part),
      state: stepState(part.state),
    })),
  );
}

/** The one state the chat's progress and the view's motion both read. */
export function generationState({
  messages,
  busy,
  view,
  error,
  limited,
  tooLong,
}: {
  messages: readonly UIMessage[];
  busy: boolean;
  view: PageView | null;
  error?: unknown;
  limited?: boolean;
  tooLong?: boolean;
}): GenerationState {
  const steps = latestSteps(messages);
  if (busy) {
    const stage =
      view?.phase === 'drawing'
        ? 'drawing'
        : view?.phase === 'refused'
          ? 'repairing'
          : view?.rewriting
            ? 'rewriting'
            : 'waiting';
    return { stage, busy, steps, view };
  }
  // A reply that ended with its last view call refused made nothing new: the last good view stands.
  const lastView = steps.filter((step) => VIEW_TOOLS.has(step.tool)).at(-1);
  const failure: GenerationFailure | undefined = tooLong
    ? 'tooLong'
    : limited
      ? 'limited'
      : error
        ? 'error'
        : lastView?.state === 'failed'
          ? 'refused'
          : undefined;
  if (failure) return { stage: 'failed', busy, failure, steps, view };
  return { stage: view?.proposal ? 'proposal' : 'idle', busy, steps, view };
}
