// Understands MongoDB messages: where each one ends and what it asks for.
import { BSON } from 'mongodb';

const WRITES = ['insert', 'update', 'delete', 'findAndModify'];

// Network data arrives in random pieces. This joins them into whole messages.
export class MessageSplitter {
  buffer = Buffer.alloc(0);

  add(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const messages = [];
    // The first 4 bytes of every message say how long it is.
    while (this.buffer.length >= 4 && this.buffer.length >= this.buffer.readInt32LE(0)) {
      const size = this.buffer.readInt32LE(0);
      messages.push(this.buffer.subarray(0, size));
      this.buffer = this.buffer.subarray(size);
    }
    return messages;
  }
}

// Returns something like { label: 'update wallets', isWrite: true }
export function readCommand(message) {
  const OP_MSG = 2013;
  if (message.readInt32LE(12) !== OP_MSG) return { label: 'hello', isWrite: false };

  let position = 20; // skip the 16-byte header and 4 bytes of flags
  while (position < message.length) {
    const kind = message[position];
    const size = message.readInt32LE(position + 1);
    if (kind === 0) {
      const body = BSON.deserialize(message.subarray(position + 1, position + 1 + size));
      const name = Object.keys(body)[0];
      return { label: `${name} ${body[name]}`, isWrite: WRITES.includes(name) };
    }
    position += 1 + size;
  }
  return { label: 'unknown', isWrite: false };
}