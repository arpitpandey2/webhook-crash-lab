// A small payment app that receives webhooks.
import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { MongoClient } from 'mongodb';
import { handlers } from './handlers.js';

const { HANDLER, MONGODB_URI, WEBHOOK_SECRET } = process.env;
const handle = handlers[HANDLER];
if (!handle) throw new Error(`No handler called "${HANDLER}". Use one of: ${Object.keys(handlers).join(', ')}`);

const client = await new MongoClient(MONGODB_URI).connect();
const app = express();

app.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const expected = createHmac('sha256', WEBHOOK_SECRET).update(req.body).digest();
  const received = Buffer.from(req.get('x-signature') ?? '', 'hex');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return res.sendStatus(401);
  try {
    await handle(client.db(), JSON.parse(req.body));
    res.sendStatus(200);
  } catch (error) {
    console.error(error.message);
    res.sendStatus(500);
  }
});

app.listen(4600, '127.0.0.1');