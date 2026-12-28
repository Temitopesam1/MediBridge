import http from 'node:http';
import { connect, disconnect } from './db.js';
import { createApp } from './app.js';
import { attachRealtime } from './realtime.js';

const port = Number(process.env.PORT) || 3000;
await connect();
const server = http.createServer(createApp({ loginLimit: Number(process.env.LOGIN_LIMIT) || undefined }));
const io = attachRealtime(server);
server.listen(port, () => console.log(`MediBridge is running at http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await io.close();
    await disconnect();
    process.exit(0);
  });
}
