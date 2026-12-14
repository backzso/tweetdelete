'use strict';
// The site (site/index.html) ships its own copy of the script, so the page needs nothing from
// outside its folder. Every script the page points to must be an exact copy of delete-tweets.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('the site page only points to exact copies of delete-tweets.js', () => {
  const page = read('site/index.html');
  const refs = new Set(
    [...page.matchAll(/(?:fetch\(|href=|download=)['"]([^'"]+\.js)['"]/g)].map((m) => m[1])
  );
  assert.ok(refs.size > 0, 'the page points to no script');
  for (const ref of refs) {
    const file = path.join('site', ref);
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} does not exist`);
    assert.equal(read(file), read('delete-tweets.js'), `${file} differs from delete-tweets.js`);
  }
});
