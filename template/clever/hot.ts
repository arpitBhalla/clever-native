// Development only: Metro runs this file again each time `clever-native dev` compiles app.clvr.
import { devCore } from './dev';

declare const module: { hot?: { accept(): void } };

const { api } = require('./generated/dev.mjs').instantiate();
const app: { core: ReturnType<typeof devCore>; redraw?: () => void } = ((globalThis as any).cleverDev ??= { core: devCore(api) });
if (app.redraw) {
  app.core.swap(api);
  app.redraw();
}
module.hot?.accept();

export default app;
