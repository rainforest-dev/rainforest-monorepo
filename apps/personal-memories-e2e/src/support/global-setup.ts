import { startStandInModel } from '@rainforest-dev/page-agent/testing';

import { memoriesScript } from './model';

/** Starts the assistant's stand-in model; Playwright calls the returned function at the end. */
export default async function globalSetup() {
  const port = Number(process.env['MEMORIES_E2E_MODEL_PORT']);
  const model = await startStandInModel(memoriesScript, port);
  return model.close;
}
