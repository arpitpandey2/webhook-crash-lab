import { fileURLToPath } from 'node:url';

export function getConfig(handler) {
  return {
    appFile: fileURLToPath(new URL('./demo/server.js', import.meta.url)),
    url: 'http://127.0.0.1:4600/webhook',
    database: 'crashlab_test',
    secret: 'demo_secret',
    env: { HANDLER: handler, WEBHOOK_SECRET: 'demo_secret' },
    seed: { wallets: [{ _id: 'arpit', balance: 0 }] },
    events: [
      { id: 'payment_1', user: 'arpit', amount: 499 },
      { id: 'payment_2', user: 'arpit', amount: 1200 },
      { id: 'refund_1', user: 'arpit', amount: -200 },
    ],
  };
}