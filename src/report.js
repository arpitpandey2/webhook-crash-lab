// Shows the results in the terminal and as a web page.
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const list = (documents) => documents.join(', ') || 'nothing';

export function printReport(results) {
  for (const { passed, type, name, problems } of results) {
    console.log(`${passed ? 'PASS' : 'FAIL'}  ${type.padEnd(10)} ${name}`);
    for (const { collection, expected, got } of problems) {
      console.log(`        ${collection}: expected ${list(expected)}`);
      console.log(`        ${' '.repeat(collection.length)}  got      ${list(got)}`);
    }
  }
  const failed = results.filter((result) => !result.passed).length;
  console.log(`\n${failed ? `${failed} of ${results.length} tests broke the data` : `All ${results.length} tests kept the data correct`}`);
}

export function htmlReport(title, results) {
  const failed = results.filter((result) => !result.passed).length;
  const rows = results.map(({ passed, type, name, problems }) => `
    <tr class="${passed ? 'pass' : 'fail'}"><td>${passed ? 'Pass' : 'Fail'}</td><td>${type}</td><td>${escape(name)}
    ${problems.map((p) => `<pre>${escape(`${p.collection}\n  expected ${list(p.expected)}\n  got      ${list(p.got)}`)}</pre>`).join('')}</td></tr>`);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${escape(title)}</title><style>
body{font:16px/1.5 system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#1c2430}
table{border-collapse:collapse;width:100%}td{padding:10px;border-bottom:1px solid #d9dde2;vertical-align:top}
.pass td:first-child{color:#17694a}.fail td:first-child{color:#b3261e;font-weight:600}
pre{background:#fbe9e7;padding:10px;margin:8px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}</style>
<h1>${failed ? `${failed} of ${results.length} tests broke the data` : `All ${results.length} tests kept the data correct`}</h1>
<p>Handler: ${escape(title)}</p><table>${rows.join('')}</table></html>`;
}