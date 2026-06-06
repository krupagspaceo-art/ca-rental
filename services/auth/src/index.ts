import { createApp } from './app.js';
import { config } from './config.js';

createApp().listen(config.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`auth service listening on :${config.PORT}`);
});
