import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BSON } from 'mongodb';
import { getConfig } from '../crashlab.config.js';
import { compare, testApp } from '../src/tester.js';
import { MessageSplitter, readCommand } from '../src/wire.js';

function makeMessage(document) {
  const body = BSON.serialize(document);
  const header = Buffer.alloc(21);
  header.writeInt32LE(21 + body.length, 0);
  header.writeInt32LE(2013, 12);
  return Buffer.concat([header, body]);
}

test('joins a message that arrives in pieces', () => {
  const both = Buffer.concat([makeMessage({ insert: 'wallets' }), makeMessage({ find: 'wallets' })]);
  for (let cut = 0; cut <= both.length; cut++) {
    const splitter = new MessageSplitter();
    const messages = [...splitter.add(both.subarray(0, cut)), ...splitter.add(both.subarray(cut))];
    assert.deepEqual(messages.map((m) => readCommand(m).label), ['insert wallets', 'find wallets']);
  }
});

test('knows a write from a read', () => {
  assert.equal(readCommand(makeMessage({ update: 'wallets' })).isWrite, true);
  assert.equal(readCommand(makeMessage({ find: 'wallets' })).isWrite, false);
});

test('compare shows only what is different', () => {
  assert.deepEqual(compare({ a: ['1', '2'] }, { a: ['1', '3'] }), [{ collection: 'a', expected: ['2'], got: ['3'] }]);
  assert.deepEqual(compare({ a: ['1'] }, { a: ['1'] }), []);
});

test('refuses a database that is not for testing', async () => {
  await assert.rejects(testApp({ ...getConfig('safe'), database: 'production' }), /must contain "test"/);
});

const expectedFailures = {
  naive: ['crash', 'duplicate', 'race'],
  'check-first': ['crash', 'race'],
  'claim-first': ['crash'],
  safe: [],
};
for (const [handler, expected] of Object.entries(expectedFailures)) {
  test(`${handler} fails on: ${expected.join(', ') || 'nothing'}`, async () => {
    const results = await testApp(getConfig(handler));
    const failed = new Set(results.filter((result) => !result.passed).map((result) => result.type));
    assert.deepEqual([...failed].sort(), expected);
  });
}