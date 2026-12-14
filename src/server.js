import { config } from './config.js';
import { createApp } from './app.js';

const settings = config();
const { app } = await createApp({ settings });
const server = app.listen(settings.port, settings.host, () => {
  console.log(settings.scenario + ' listening at http://' + settings.host + ':' + server.address().port);
});
