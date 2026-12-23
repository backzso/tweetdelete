'use strict';
// Timeline mode on the current X page (no data-testid markers). Tweets are read from the page's
// React data and checked against the tweet's own link.
const test = require('node:test');
const assert = require('node:assert/strict');
const { run, sent, SCRIPTS } = require('./harness');
const {
  ME, OTHER_ID, newPage, newTweet, newQuote, newRetweet, tweetFields, attachFields,
} = require('./fixtures');

// A profile tab with a bit of everything, and the data X would hold for each tweet on it.
// `popular` adds two more of your tweets, with 5 and 21852 likes.
function mixedTab({ labels = true, popular = false } = {}) {
  const html = newPage([
    newTweet({ key: 'a', id: '111', likes: 2, labels }),
    newTweet({ key: 'b', id: '112', likes: 0, labels }),
    newQuote({ key: 'c', id: '113', quotedId: '901', quotedHandle: 'other', likes: 4, labels }),
    newRetweet({ key: 'd', id: '222', handle: 'other', likes: 50, labels }),
    newTweet({ key: 'e', id: '333', handle: 'other', likes: 1, labels }),
    newRetweet({ key: 'f', id: '114', handle: ME.handle, likes: 30, labels }),
    ...(popular ? [
      newTweet({ key: 'g', id: '115', likes: 5, labels }),
      newTweet({ key: 'h', id: '116', likes: 21852, labels }),
    ] : []),
  ]);
  const setup = (window) => {
    attachFields(window, 'a', tweetFields({ id: '111', likes: 2 }));
    attachFields(window, 'b', tweetFields({ id: '112', likes: 0 }));
    attachFields(window, 'c', tweetFields({ id: '113', likes: 4 }));
    attachFields(window, 'd', tweetFields({ id: '222', authorId: OTHER_ID, likes: 50, retweetedBy: ME.id }));
    attachFields(window, 'e', tweetFields({ id: '333', authorId: OTHER_ID, likes: 1 }));
    attachFields(window, 'f', tweetFields({ id: '114', likes: 30, retweetedBy: ME.id }));
    if (popular) {
      attachFields(window, 'g', tweetFields({ id: '115', likes: 5 }));
      attachFields(window, 'h', tweetFields({ id: '116', likes: 21852 }));
    }
  };
  return { html, setup };
}

const MIXED_NO_FILTER = [
  'DeleteTweet:111', 'DeleteTweet:112', 'DeleteTweet:113', 'DeleteRetweet:222', 'DeleteTweet:114',
];

// Keys of the articles the script faded on the page.
const fadedKeys = (window) => [...window.document.querySelectorAll('article[data-fx]')]
  .filter((a) => a.style.opacity !== '')
  .map((a) => a.dataset.fx);

// The end-of-run line that says what is still on the page.
const pageSummary = (r) => r.logs.find((l) => l.text.startsWith('🔎'))?.text ?? '';

for (const script of SCRIPTS) {
  test(`${script} new page: deletes own tweets, undoes own retweets, skips the rest`, async () => {
    const r = await run(script, { ...mixedTab(), answers: [''] });
    assert.deepEqual(sent(r), MIXED_NO_FILTER);
  });

  test(`${script} new page: does not depend on button labels`, async () => {
    const r = await run(script, { ...mixedTab({ labels: false }), answers: [''] });
    assert.deepEqual(sent(r), MIXED_NO_FILTER);
  });

  test(`${script} new page: skips data whose id is not in the article links`, async () => {
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '778', likes: 0 })]),
      setup: (window) => attachFields(window, 'a', tweetFields({ id: '777', likes: 0 })),
      answers: [''],
    });
    assert.deepEqual(r.calls, []);
  });

  test(`${script} new page: refuses someone else's profile`, async () => {
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '111' })], { ownProfile: false }),
      setup: (window) => attachFields(window, 'a', tweetFields({ id: '111' })),
      answers: [''],
    });
    assert.equal(r.alerts.length, 1);
    assert.deepEqual(r.calls, []);
  });

  test(`${script} new page: refuses to start without the twid cookie`, async () => {
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '111' })]),
      setup: (window) => attachFields(window, 'a', tweetFields({ id: '111' })),
      cookie: 'ct0=t',
      answers: [''],
    });
    assert.equal(r.alerts.length, 1);
    assert.deepEqual(r.calls, []);
  });

  test(`${script} new page: tweet data that appears after a scroll is handled`, async () => {
    let attached = false;
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '111', likes: 2 })]),
      onScroll: (window) => {
        if (attached) return;
        attached = true;
        attachFields(window, 'a', tweetFields({ id: '111', likes: 2 }));
      },
      answers: [''],
    });
    assert.deepEqual(sent(r), ['DeleteTweet:111']);
  });

  test(`${script} new page: filter 5 deletes only own tweets under 5 likes`, async () => {
    const r = await run(script, { ...mixedTab({ popular: true }), answers: ['5'] });
    // 114 (30), 115 (5) and 116 (21852) stay; the retweet 222 and someone else's 333 are left alone.
    assert.deepEqual(sent(r), ['DeleteTweet:111', 'DeleteTweet:112', 'DeleteTweet:113']);
  });

  test(`${script} new page: unreadable like count keeps the tweet`, async () => {
    const fields = tweetFields({ id: '111' });
    delete fields.engagement_metrics.favorite_count;
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '111' })]),
      setup: (window) => attachFields(window, 'a', fields),
      answers: ['5'],
    });
    assert.deepEqual(r.calls, []);
  });

  test(`${script} new page: first ten decisions are logged`, async () => {
    const ids = Array.from({ length: 12 }, (_, i) => String(500 + i));
    const r = await run(script, {
      html: newPage(ids.map((id) => newTweet({ key: id, id, likes: 0 }))),
      setup: (window) => ids.forEach((id) => attachFields(window, id, tweetFields({ id, likes: 0 }))),
      answers: ['5'],
    });
    assert.equal(r.calls.length, 12);
    assert.equal(r.logs.filter((l) => l.text.includes('x.com/i/status/')).length, 10);
  });

  test(`${script} timeline: cancel at the like question deletes nothing`, async () => {
    const r = await run(script, { ...mixedTab(), answers: [null] });
    assert.deepEqual(r.calls, []);
  });

  test(`${script} new page: warns when none of the tweets read are yours`, async () => {
    const r = await run(script, {
      html: newPage([
        newTweet({ key: 'a', id: '111', likes: 0 }),
        newTweet({ key: 'b', id: '112', likes: 0 }),
      ]),
      // Readable data, but with an author id that isn't the logged-in account's.
      setup: (window) => {
        attachFields(window, 'a', tweetFields({ id: '111', authorId: OTHER_ID }));
        attachFields(window, 'b', tweetFields({ id: '112', authorId: OTHER_ID }));
      },
      answers: [''],
    });
    assert.deepEqual(r.calls, []);
    assert.equal(r.logs.filter((l) => l.type === 'warn').length, 1);
  });

  test(`${script} new page: no ownership warning when your tweets are found`, async () => {
    const r = await run(script, { ...mixedTab(), answers: [''] });
    assert.equal(r.logs.filter((l) => l.type === 'warn').length, 0);
  });

  test(`${script} new page: deleted tweets are faded on the page`, async () => {
    const r = await run(script, { ...mixedTab({ popular: true }), answers: ['5'], after: fadedKeys });
    // 111, 112 and 113 were deleted; kept tweets, the retweet and someone else's tweet look as before.
    assert.deepEqual(r.after, ['a', 'b', 'c']);
  });

  test(`${script} new page: undone retweets are faded too`, async () => {
    const r = await run(script, { ...mixedTab(), answers: [''], after: fadedKeys });
    assert.deepEqual(r.after, ['a', 'b', 'c', 'd', 'f']); // all but someone else's tweet (e)
  });

  test(`${script} new page: the end of a run says what is still on the page`, async () => {
    const line = pageSummary(await run(script, { ...mixedTab({ popular: true }), answers: ['5'] }));
    assert.match(line, /deleted[^|]*: 3/); // 111, 112, 113
    assert.match(line, /kept[^|]*: 3/); // 114 (30), 115 (5), 116 (21852)
    assert.match(line, /retweets left alone: 1/); // 222
    assert.match(line, /other accounts[^|]*: 1/); // 333
    assert.doesNotMatch(line, /could not be read|not deleted yet/);
  });

  test(`${script} new page: the summary counts tweets that could not be read`, async () => {
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '111' }), newTweet({ key: 'b', id: '112' })]),
      setup: (window) => attachFields(window, 'a', tweetFields({ id: '111' })),
      answers: [''],
    });
    assert.match(pageSummary(r), /could not be read: 1/);
  });

  test(`${script} new page: a tweet that keeps failing to delete is reported, not faded`, async () => {
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '111' })]),
      setup: (window) => attachFields(window, 'a', tweetFields({ id: '111' })),
      answers: [''],
      failIds: ['111'],
      after: fadedKeys,
    });
    assert.match(pageSummary(r), /not deleted yet[^|]*: 1/);
    assert.deepEqual(r.after, []);
  });

  test(`${script} new page: dry run sends no delete requests but shows the banner and the stats marker`, async () => {
    const r = await run(script, { ...mixedTab(), answers: [''], dryRun: true });
    assert.deepEqual(r.calls, []);
    assert.ok(r.logs.some((l) => /DRY RUN/.test(l.text)), 'banner logged');
    assert.ok(r.logs.some((l) => /dry run, no delete requests were sent/.test(l.text)), 'stats marker logged');
  });

  test(`${script} new page: dry run does not fade articles on the page`, async () => {
    const r = await run(script, { ...mixedTab(), answers: [''], dryRun: true, after: fadedKeys });
    assert.deepEqual(r.after, []);
  });

  test(`${script} new page: warns once when no tweet can be read`, async () => {
    const r = await run(script, {
      html: newPage([newTweet({ key: 'a', id: '111' }), newTweet({ key: 'b', id: '112' })]),
      answers: [''],
    });
    assert.equal(r.logs.filter((l) => l.type === 'warn').length, 1);
    assert.deepEqual(r.calls, []);
  });
}
