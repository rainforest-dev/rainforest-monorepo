import fs from 'node:fs';

import { startStandInModel } from '@rainforest-dev/page-agent/testing';

import { DATA_DIR, MODEL_PORT } from './env';
import { notebooksScript } from './model';

/** Empties the data folder and starts the assistant's stand-in model, stopped at the end. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const model = await startStandInModel(notebooksScript, MODEL_PORT);
  return model.close;
}
