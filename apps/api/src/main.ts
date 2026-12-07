import 'reflect-metadata';
import { createApp } from './create-app.js';

const app = await createApp();
const port = Number.parseInt(process.env.PORT ?? '3000', 10);
await app.listen(port);
console.log(`API listening on http://localhost:${String(port)}`);
