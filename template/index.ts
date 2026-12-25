import { AppRegistry, processColor } from 'react-native';
import { mount } from './clever/renderer';

// React never renders: this takes the place of `registerRootComponent`.
AppRegistry.registerRunnable('main', ({ rootTag }) => {
  const draw = (core: any) => mount((globalThis as any).nativeFabricUIManager, Number(rootTag), core, processColor);
  if (__DEV__) {
    require('expo');
    const app = require('./clever/hot').default;
    app.redraw = draw(app.core);
  } else draw(require('./modules/clever-core').default);
});
