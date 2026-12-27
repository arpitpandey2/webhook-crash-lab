// The waiter: sits between the app and MongoDB, and can cause trouble on purpose.
import net from 'node:net';
import { MessageSplitter, readCommand } from './wire.js';

export class Proxy {
  fault = null;
  writes = [];
  held = [];

  constructor({ mongoPort, onCrash }) {
    this.mongoPort = mongoPort;
    this.onCrash = onCrash;
  }

  start(port) {
    this.server = net.createServer((app) => this.connect(app));
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, '127.0.0.1', resolve);
    });
  }

  stop() {
    this.server.close();
  }

  // fault is null, { type: 'crash', after: 2 } or { type: 'race' }
  begin(fault = null) {
    this.fault = fault;
    this.writes = [];
    this.crashed = false;
  }

  connect(app) {
    const mongo = net.connect(this.mongoPort, '127.0.0.1');
    const splitter = new MessageSplitter();

    app.on('data', (chunk) => {
      for (const message of splitter.add(chunk)) this.handle(message, mongo);
    });
    mongo.on('data', (chunk) => app.write(chunk));

    app.on('close', () => mongo.destroy());
    mongo.on('close', () => app.destroy());
    app.on('error', () => mongo.destroy());
    mongo.on('error', () => app.destroy());
  }

  handle(message, mongo) {
    const { label, isWrite } = readCommand(message);
    const send = () => mongo.write(message);
    if (!isWrite) return send();

    if (this.fault?.type === 'crash' && this.writes.length >= this.fault.after) {
      if (!this.crashed) {
        this.crashed = true;
        this.onCrash(); // really kills the app
      }
      return; // this write never reaches MongoDB
    }

    this.writes.push(label);
    if (this.fault?.type === 'race') this.hold(send);
    else send();
  }

  // Makes two writes wait for each other, then lets both go at the same moment.
  hold(send) {
    this.held.push(send);
    clearTimeout(this.timer);
    if (this.held.length >= 2) this.release();
    else this.timer = setTimeout(() => this.release(), 200);
  }

  release() {
    for (const send of this.held.splice(0)) send();
  }
}