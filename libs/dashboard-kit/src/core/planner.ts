import { z } from 'zod';

import { applyOps, type BoardOp, proposalSchema } from './ops';
import type { Board, Dataset } from './schema';

export interface PlanRequest {
  prompt: string;
  board: Board;
  /** The card the person has selected, which “this”, “only …” and “wider” refer to. */
  selectedId?: string;
  datasets: readonly Dataset[];
  locale?: string;
  signal?: AbortSignal;
}

/** Which planner wrote a proposal, shown next to it so the person knows what they are trusting. */
export type PlannerSource = 'rules' | 'model';

export interface Proposal {
  summary: string;
  ops: BoardOp[];
  source: PlannerSource;
}

export type Planner = (request: PlanRequest) => Promise<Proposal>;

/**
 * Sends a prompt to a language model with a JSON schema the answer must follow, and returns the
 * parsed answer. The host chooses the model: Chrome's built-in one through
 * `@rainforest-dev/web-ai`'s `selectTool`, or a server route.
 */
export type ConstrainedComplete = (
  prompt: string,
  schema: Record<string, unknown>,
  opts: { signal?: AbortSignal },
) => Promise<unknown>;

/** The proposal schema as JSON Schema, for a model's structured output. */
export function proposalJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(proposalSchema, { io: 'input' }) as Record<
    string,
    unknown
  >;
}

function describeDatasets(datasets: readonly Dataset[]): string {
  return datasets
    .map((d) => {
      const fields = d.fields
        .map((f) => {
          const values =
            f.type === 'category'
              ? [...new Set(d.rows.map((r) => r[f.name]).filter(Boolean))]
                  .slice(0, 12)
                  .map(String)
              : [];
          return `  - ${f.name} (${f.type}, “${f.label}”)${values.length ? `: ${values.join(', ')}` : ''}`;
        })
        .join('\n');
      const measure = d.defaultMeasure
        ? `\n  Count with ${JSON.stringify(d.defaultMeasure)} unless the request says otherwise.`
        : '';
      return `Dataset ${d.id} (“${d.label}”, ${d.rows.length} ${d.noun.other}):\n${fields}${measure}`;
    })
    .join('\n');
}

/** The prompt a model planner sends. Exported so tests and hosts can see exactly what it asks. */
export function plannerPrompt(request: PlanRequest): string {
  const language = request.locale?.startsWith('zh')
    ? 'Traditional Chinese'
    : 'English';
  return [
    'You edit a dashboard. Answer with a summary and a list of operations.',
    'Operations: add {card, after}, replace {id, card}, remove {id}, move {id, after}, retitle {title}.',
    'Card kinds: stat (one number), bars (ranking by a category or tags field), trend (by a month field),',
    'share (one 100% bar by a category), list (rows; columns are field names), note (text).',
    'Widths: quarter, third, half, full. Ids are lowercase words joined by -.',
    'Use only the datasets and fields below. Filters keep rows whose field equals a value.',
    `Write the summary and every title in ${language}. Change only what the request asks.`,
    '',
    describeDatasets(request.datasets),
    '',
    `Board now: ${JSON.stringify(request.board)}`,
    request.selectedId
      ? `Selected card: ${request.selectedId}`
      : 'No card is selected.',
    '',
    `Request: ${request.prompt}`,
  ].join('\n');
}

/**
 * A planner backed by a language model, checked like every other: the answer must parse as a
 * proposal and apply cleanly to the board. When it does not, or the model is unavailable, the
 * fallback planner answers instead.
 */
export function createModelPlanner(
  complete: ConstrainedComplete,
  fallback: Planner,
): Planner {
  return async (request) => {
    try {
      const raw = await complete(plannerPrompt(request), proposalJsonSchema(), {
        signal: request.signal,
      });
      const parsed = proposalSchema.safeParse(raw);
      if (parsed.success && parsed.data.ops.length > 0) {
        const applied = applyOps(
          request.board,
          parsed.data.ops,
          request.datasets,
        );
        if (applied.ok) return { ...parsed.data, source: 'model' };
      }
    } catch (error) {
      if (request.signal?.aborted) throw error;
    }
    return fallback(request);
  };
}
