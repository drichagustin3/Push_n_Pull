const fs = require('node:fs');
const path = require('node:path');
const { decorate } = require('../workspace/view');

function salesPage() {
  const html = fs.readFileSync(path.resolve(__dirname, '../../public/sales.html'), 'utf8');
  return decorate(html);
}

module.exports = { salesPage };
