import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModelV4 } from '@ai-sdk/provider';

type Env = Record<string, string | undefined>;

export const MODELS_ENV = 'DESK_AGENT_MODELS';
export const ANTHROPIC_KEY_ENV = 'ANTHROPIC_API_KEY';
export const LOCAL_URL_ENV = 'DESK_AGENT_LOCAL_URL';
export const LOCAL_KEY_ENV = 'DESK_AGENT_LOCAL_KEY';

export interface AgentModel {
  /** `provider/model`, as written in the env. */
  name: string;
  model: LanguageModelV4;
}

export interface AgentModels {
  models: AgentModel[];
  /** Entries left out, each with the reason, for the server log. */
  skipped: string[];
}

/**
 * The desk agent's model chain, first to last, from `DESK_AGENT_MODELS`: a comma list of
 * `anthropic/<model>` (needs `ANTHROPIC_API_KEY`) and `local/<model>`, any OpenAI-compatible
 * server such as Ollama at `DESK_AGENT_LOCAL_URL`. An entry that lacks its settings is skipped,
 * so one env line can name the whole chain on every machine.
 */
export function agentModels(env: Env): AgentModels {
  const models: AgentModel[] = [];
  const skipped: string[] = [];
  const names = (env[MODELS_ENV] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  for (const name of names) {
    const slash = name.indexOf('/');
    const provider = name.slice(0, slash);
    const id = name.slice(slash + 1);
    if (slash < 1 || !id) {
      skipped.push(`${name}: expected provider/model`);
    } else if (provider === 'anthropic') {
      const apiKey = env[ANTHROPIC_KEY_ENV]?.trim();
      if (apiKey) models.push({ name, model: createAnthropic({ apiKey })(id) });
      else skipped.push(`${name}: ${ANTHROPIC_KEY_ENV} is not set`);
    } else if (provider === 'local') {
      const baseURL = env[LOCAL_URL_ENV]?.trim().replace(/\/+$/, '');
      const apiKey = env[LOCAL_KEY_ENV]?.trim();
      if (baseURL)
        models.push({
          name,
          model: createOpenAICompatible({
            name: 'local',
            baseURL,
            ...(apiKey && { apiKey }),
          })(id),
        });
      else skipped.push(`${name}: ${LOCAL_URL_ENV} is not set`);
    } else {
      skipped.push(`${name}: unknown provider ${provider}`);
    }
  }
  return { models, skipped };
}
