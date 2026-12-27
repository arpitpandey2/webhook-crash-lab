import { writeFile } from 'node:fs/promises';
import { getConfig } from '../crashlab.config.js';
import { htmlReport, printReport } from './report.js';
import { testApp } from './tester.js';

const handler = process.argv[2] ?? 'claim-first';
try {
  console.log(`Testing "${handler}"...\n`);
  const results = await testApp(getConfig(handler));
  printReport(results);
  await writeFile('report.html', htmlReport(handler, results));
  console.log('Saved report.html');
  process.exitCode = results.every((result) => result.passed) ? 0 : 1;
} catch (error) {
  console.error(`Could not run: ${error.message}`);
  process.exitCode = 2;
}