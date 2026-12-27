// The brain: runs the events normally, then with faults, and compares the data.
import { createHmac } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { AppProcess } from './app-process.js';
import { Proxy } from './proxy.js';

export async function testApp(config) {
  // Every run empties the database, so never allow a real one.
  if (!config.database.includes('test')) throw new Error('The database name must contain "test"');

  const { mongoPort = 27017, proxyPort = 27117 } = config;
  const client = new MongoClient(`mongodb://127.0.0.1:${mongoPort}`, { serverSelectionTimeoutMS: 4000 });
  const app = new AppProcess({
    file: config.appFile,
    url: config.url,
    env: { ...config.env, MONGODB_URI: `mongodb://127.0.0.1:${proxyPort}/${config.database}?directConnection=true` },
  });
  const proxy = new Proxy({ mongoPort, onCrash: () => app.kill() });

  try {
    await client.connect();
    await proxy.start(proxyPort);
    await app.start();
    return await runAll({ config, app, proxy, db: client.db(config.database) });
  } finally {
    app.kill();
    proxy.stop();
    await client.close();
  }
}

async function runAll({ config, app, proxy, db }) {
  const { events } = config;

  // 1. Learn: no faults. This gives the correct data and the writes of each event.
  await reset(db, config.seed);
  const writes = [];
  for (const event of events) {
    proxy.begin();
    const status = await send(config, event);
    if (status !== 200) throw new Error(`"${event.id}" failed with status ${status} even without faults`);
    writes.push(proxy.writes);
  }
  if (!writes.flat().length) throw new Error('No writes seen. Is the app using MONGODB_URI?');
  const correct = await readData(db);

  // 2. Make the list of faults to try.
  const cases = [];
  events.forEach((event, index) => {
    cases.push({ type: 'duplicate', event, index, name: `${event.id} sent twice` });
    cases.push({ type: 'race', event, index, name: `${event.id} sent twice at the same moment` });
    writes[index].forEach((next, after) => {
      cases.push({ type: 'crash', event, index, after, name: `crash during ${event.id}, just before "${next}"` });
    });
  });

  // 3. Try each one and compare the data at the end.
  const results = [];
  for (const test of cases) {
    await reset(db, config.seed);
    for (const [index, event] of events.entries()) {
      if (index === test.index) await sendWithFault({ config, app, proxy, test });
      else await deliver(config, proxy, event);
    }
    const problems = compare(correct, await readData(db));
    results.push({ type: test.type, name: test.name, passed: problems.length === 0, problems });
  }
  return results;
}

async function sendWithFault({ config, app, proxy, test }) {
  if (test.type === 'duplicate') {
    await deliver(config, proxy, test.event);
    await deliver(config, proxy, test.event);
  }
  if (test.type === 'race') {
    proxy.begin({ type: 'race' });
    const statuses = await Promise.all([send(config, test.event), send(config, test.event)]);
    if (!statuses.includes(200)) await deliver(config, proxy, test.event);
  }
  if (test.type === 'crash') {
    proxy.begin({ type: 'crash', after: test.after });
    const status = await send(config, test.event);
    if (proxy.crashed) await app.restart();
    if (status !== 200) await deliver(config, proxy, test.event); // the provider tries again
  }
}

// Sends an event the way a payment provider does: again and again until it gets a 200.
async function deliver(config, proxy, event) {
  proxy.begin();
  for (let attempt = 0; attempt < 3; attempt++) {
    if ((await send(config, event)) === 200) return;
  }
}

async function send({ url, secret }, event) {
  const body = JSON.stringify(event);
  const signature = createHmac('sha256', secret).update(body).digest('hex');
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-signature': signature },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    await response.text();
    return response.status;
  } catch {
    return 0; // no answer, for example because the app died
  }
}

async function reset(db, seed) {
  for (const { name } of await db.listCollections().toArray()) await db.collection(name).deleteMany({});
  for (const [name, documents] of Object.entries(seed)) {
    await db.collection(name).insertMany(documents.map((document) => ({ ...document })));
  }
}

async function readData(db) {
  const data = {};
  for (const { name } of await db.listCollections().toArray()) {
    const documents = await db.collection(name).find().toArray();
    data[name] = documents.map(withoutRandomValues).sort();
  }
  return data;
}

// Generated ids and dates differ on every run, so they are left out.
function withoutRandomValues(document) {
  const kept = Object.entries(document).filter(([, value]) => !(value instanceof Date) && value?._bsontype !== 'ObjectId');
  return JSON.stringify(Object.fromEntries(kept));
}

export function compare(correct, actual) {
  const problems = [];
  for (const name of new Set([...Object.keys(correct), ...Object.keys(actual)])) {
    const expected = correct[name] ?? [];
    const got = actual[name] ?? [];
    if (JSON.stringify(expected) !== JSON.stringify(got)) problems.push({ collection: name, ...onlyDifferent(expected, got) });
  }
  return problems;
}

function onlyDifferent(expected, got) {
  const extra = [...got];
  const missing = expected.filter((document) => {
    const position = extra.indexOf(document);
    if (position >= 0) extra.splice(position, 1);
    return position < 0;
  });
  return { expected: missing, got: extra };
}