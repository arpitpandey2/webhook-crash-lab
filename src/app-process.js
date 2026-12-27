// Starts the app being tested, and kills it for real.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

export class AppProcess {
  constructor({ file, url, env }) {
    Object.assign(this, { file, url, env });
  }

  async start() {
    let errors = '';
    this.child = spawn(process.execPath, [this.file], { env: { ...process.env, ...this.env } });
    this.child.stderr.on('data', (text) => (errors += text));
    this.child.stdout.resume();
    this.exited = once(this.child, 'exit');

    for (let attempt = 0; attempt < 150; attempt++) {
      if (this.child.exitCode !== null) throw new Error(`The app stopped while starting:\n${errors}`);
      try {
        await fetch(this.url); // any answer means it is ready
        return;
      } catch {
        await sleep(100);
      }
    }
    throw new Error('The app did not start within 15 seconds');
  }

  kill() {
    this.child?.kill('SIGKILL');
  }

  async restart() {
    this.kill();
    await this.exited;
    await this.start();
  }
}