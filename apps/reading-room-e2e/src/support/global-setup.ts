import { startStandInModel } from '@rainforest-dev/page-agent/testing';

import { startFeedServer } from './feed-server';
import { resetKbVault } from './kb-vault';
import { MODEL_PORT, readingScript } from './model';
import { resetVault } from './vault';

export default async function globalSetup(): Promise<() => Promise<void>> {
  resetVault();
  resetKbVault();
  const stopFeeds = await startFeedServer();
  const model = await startStandInModel(readingScript, MODEL_PORT);
  return async () => {
    await model.close();
    await stopFeeds();
  };
}
