import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModelV4 } from '@ai-sdk/provider';

type Env = Record<string, string | undefined>;

export const ANTHROPIC_KEY_ENV = 'ANTHROPIC_API_KEY';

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
 * An agent's model chain, first to last, from `<prefix>_MODELS`: a comma list of
 * `anthropic/<model>` (needs `ANTHROPIC_API_KEY`) and `local/<model>`, any OpenAI-compatible
 * server such as Ollama at `<prefix>_LOCAL_URL` (with `<prefix>_LOCAL_KEY` when it wants one).
 * An entry that lacks its settings is skipped, so one env line can name the whole chain on
 * every machine.
 */
export function agentModels(env: Env, prefix: string): AgentModels {
  const modelsEnv = `${prefix}_MODELS`;
  const localUrlEnv = `${prefix}_LOCAL_URL`;
  const localKeyEnv = `${prefix}_LOCAL_KEY`;
  const models: AgentModel[] = [];
  const skipped: string[] = [];
  const names = (env[modelsEnv] ?? '')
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
      const baseURL = env[localUrlEnv]?.trim().replace(/\/+$/, '');
      const apiKey = env[localKeyEnv]?.trim();
      if (baseURL)
        models.push({
          name,
          model: createOpenAICompatible({
            name: 'local',
            baseURL,
            ...(apiKey && { apiKey }),
          })(id),
        });
      else skipped.push(`${name}: ${localUrlEnv} is not set`);
    } else {
      skipped.push(`${name}: unknown provider ${provider}`);
    }
  }
  return { models, skipped };
}
