import os from 'node:os';
import path from 'node:path';
import { createMeridianApp } from '../server.ts';

const { app } = createMeridianApp({
  dataDir: path.join(os.tmpdir(), 'meridian-data'),
  disableSweepInterval: true,
});

export default app;
