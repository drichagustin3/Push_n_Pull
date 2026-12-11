const fs = require('node:fs');
const path = require('node:path');
const { decorate } = require('../workspace/view');

function reportsPage() {
  const fragment = fs.readFileSync(path.resolve(__dirname, '../../public/reports.html'), 'utf8');
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>HOPE ERP Workspace - Reports</title>
  <link rel="stylesheet" href="/reports.css">
  <script src="/reports.js" defer></script>
</head>
<body>
  <main>
${fragment}
  </main>
</body>
</html>`;
  return decorate(html);
}

module.exports = { reportsPage };