'use strict';
// Timeline mode on the older X page (data-testid markers, <time> in the permalink), which some
// accounts may still get. Today's behavior must hold, and the like filter reads the like button label.
const test = require('node:test');
const assert = require('node:assert/strict');
const { run, sent, SCRIPTS } = require('./harness');
const { oldPage, oldTweet } = require('./fixtures');

for (const script of SCRIPTS) {
  test(`${script} old page: no filter keeps today's behavior`, async () => {
    const r = await run(script, {
      html: oldPage([
        oldTweet({ id: '555', likeLabel: '12 Likes. Like' }),
        oldTweet({ id: '666', handle: 'other', retweeted: true }),
        oldTweet({ id: '667', handle: 'other' }), // someone else's tweet shown above your reply
      ]),
      answers: [''],
    });
    assert.deepEqual(sent(r), ['DeleteTweet:555', 'DeleteRetweet:666']);
  });

  test(`${script} old page: filter 5 reads likes from the like button label`, async () => {
    const r = await run(script, {
      html: oldPage([
        oldTweet({ id: '555', likeLabel: '12 Likes. Like' }), // kept
        oldTweet({ id: '556', likeLabel: 'Like' }), // no likes: deleted
        oldTweet({ id: '557', likeLabel: '3 Likes. Like' }), // deleted
        oldTweet({ id: '558', likeLabel: '1.2K Likes. Like' }), // not exact: kept
        oldTweet({ id: '559', likeLabel: '2 Likes. Liked', liked: true }), // you liked it: deleted
        oldTweet({ id: '666', handle: 'other', retweeted: true }), // retweet: left alone
      ]),
      answers: ['5'],
    });
    assert.deepEqual(sent(r), ['DeleteTweet:556', 'DeleteTweet:557', 'DeleteTweet:559']);
  });
}
