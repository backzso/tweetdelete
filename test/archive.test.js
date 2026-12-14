'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { run, sent, SCRIPTS } = require('./harness');
const { archiveFile } = require('./fixtures');

const TWEETS = [
  { id_str: '1', favorite_count: '0', full_text: 'a' },
  { id_str: '2', favorite_count: '4', full_text: 'b' },
  { id_str: '3', favorite_count: '5', full_text: 'c' },
  { id_str: '4', favorite_count: '21852', full_text: 'd' },
  { id_str: '5', favorite_count: '0', full_text: 'RT @x: e' }, // a retweet
  { id_str: '6', full_text: 'f' }, // no like count at all
  { id_str: '7', favorite_count: 3, full_text: 'g' }, // count stored as a number
];
const UNDER_5 = ['DeleteTweet:1', 'DeleteTweet:2', 'DeleteTweet:7'];

const runArchive = (script, answers) =>
  run(script, { archive: true, file: archiveFile(TWEETS), answers });

for (const script of SCRIPTS) {
  test(`${script} archive: no filter deletes every entry`, async () => {
    const r = await runArchive(script, ['']);
    assert.deepEqual(sent(r), ['1', '2', '3', '4', '5', '6', '7'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: filter 5 deletes only own tweets under 5 likes`, async () => {
    const r = await runArchive(script, ['5']);
    assert.deepEqual(sent(r), UNDER_5);
  });

  test(`${script} archive: threshold with spaces is accepted`, async () => {
    const r = await runArchive(script, [' 5 ']);
    assert.deepEqual(sent(r), UNDER_5);
  });

  test(`${script} archive: invalid input asks again`, async () => {
    const r = await runArchive(script, ['abc', '0', '5']);
    assert.equal(r.prompts.length, 3);
    assert.match(r.prompts[1], /abc/);
    assert.notEqual(r.prompts[2], r.prompts[0]);
    assert.deepEqual(sent(r), UNDER_5);
  });

  test(`${script} archive: cancel at the like question deletes nothing`, async () => {
    const r = await runArchive(script, [null]);
    assert.deepEqual(r.calls, []);
  });

  test(`${script} archive: like question comes after the file is chosen`, async () => {
    const r = await runArchive(script, ['']);
    assert.deepEqual(r.events, ['confirm', 'file', 'prompt']);
  });
}
