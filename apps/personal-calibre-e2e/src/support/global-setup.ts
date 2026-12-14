import { startStandInModel } from '@rainforest-dev/page-agent/testing';

import { booksScript } from './model';
import { MODEL_PORT } from './port';
import { FIXTURES_DIR, fixtureSize, seedFixtures } from './seed';

/** Seeds the fixture library and starts the assistant's stand-in model, stopped at the end. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  if (process.env['CALIBRE_SKIP_SEED'] !== '1') {
    const size = fixtureSize();
    seedFixtures(size);
    console.log(`[e2e] ${size} fixture library at ${FIXTURES_DIR}`);
  }
  const model = await startStandInModel(booksScript, MODEL_PORT);
  return model.close;
}
