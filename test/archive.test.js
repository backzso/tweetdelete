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
  { id_str: '5', favorite_count: '0', full_text: 'RT @x: e', retweeted_status: { id_str: '999' } }, // a retweet
  { id_str: '6', full_text: 'f' }, // no like count at all
  { id_str: '7', favorite_count: 3, full_text: 'g' }, // count stored as a number
];
const UNDER_5 = ['DeleteTweet:1', 'DeleteTweet:2', 'DeleteTweet:7'];

// Tweets built to exercise the retweet-count filter.
const RTS = [
  { id_str: '80', full_text: 'none', retweet_count: '0' },
  { id_str: '81', full_text: 'few', retweet_count: '9' },
  { id_str: '82', full_text: 'ten', retweet_count: '10' },
  { id_str: '83', full_text: 'many', retweet_count: 42 }, // stored as a number
  { id_str: '84', full_text: 'no rt count' },             // retweet_count missing
  { id_str: '85', full_text: 'RT @x: y', retweet_count: '0', retweeted_status: { id_str: '999' } }, // retweet, left alone when any filter on
];

// Tweets built to exercise entities.user_mentions. Likes are irrelevant here (no like filter).
const MENTIONS = [
  { id_str: '10', full_text: 'plain tweet' },                                                        // no entities
  { id_str: '11', full_text: '@alice hi', entities: { user_mentions: [{ screen_name: 'alice' }] } }, // one mention
  { id_str: '12', full_text: 'empty mentions', entities: { user_mentions: [] } },                    // empty array
  { id_str: '13', full_text: '@a @b', entities: { user_mentions: [{ screen_name: 'a' }, { screen_name: 'b' }] } },
  { id_str: '14', full_text: 'RT @x: hi', retweeted_status: { id_str: '999' }, entities: { user_mentions: [{ screen_name: 'x' }] } },     // a retweet
  { id_str: '15', full_text: 'entities but no mentions', entities: {} },                             // field missing
];
const WITH_MENTION = ['DeleteTweet:11', 'DeleteTweet:13'];

// Tweets built to exercise text contains/excludes filters.
const TEXTS = [
  { id_str: '30', full_text: 'I love Linux' },
  { id_str: '31', full_text: 'windows forever' },
  { id_str: '32', full_text: 'LINUX is fine too' },   // case insensitive contains match
  { id_str: '33', full_text: 'My wedding photos' },
  { id_str: '34', full_text: 'nothing interesting' },
  { id_str: '35', full_text: 'RT @x: linux is best', retweeted_status: { id_str: '999' } }, // retweet, left alone when any filter on
];

// Tweets built to exercise the reply filter.
const REPLIES = [
  { id_str: '40', full_text: 'standalone a' },
  { id_str: '41', full_text: '@x hi', in_reply_to_status_id_str: '999' }, // a reply
  { id_str: '42', full_text: 'standalone b' },
  { id_str: '43', full_text: '@y there', in_reply_to_status_id_str: '998' }, // a reply
  { id_str: '44', full_text: 'RT @x: hi', retweeted_status: { id_str: '999' } }, // retweet, left alone when any filter on
];

// Tweets built to exercise the date range filter. created_at is the exact format
// the real X archive ships (Twitter's %a %b %d %H:%M:%S %z %Y).
const DATED = [
  { id_str: '50', full_text: 'old one',  created_at: 'Sat Jan 02 12:00:00 +0000 2016' },
  { id_str: '51', full_text: 'early 20', created_at: 'Wed Jan 01 00:00:00 +0000 2020' },
  { id_str: '52', full_text: 'mid 22',   created_at: 'Sat Jul 02 10:00:00 +0000 2022' },
  { id_str: '53', full_text: 'late 24',  created_at: 'Tue Dec 31 23:59:59 +0000 2024' },
  { id_str: '54', full_text: 'no date' }, // created_at missing: unreadable
  { id_str: '55', full_text: 'RT @x: y', retweeted_status: { id_str: '999' }, created_at: 'Sat Jul 02 10:00:00 +0000 2022' },
];

// Tweets built to exercise the link / media / quote filters.
const CONTENT = [
  { id_str: '60', full_text: 'plain' },
  { id_str: '61', full_text: 'with link', entities: { urls: [{ url: 'https://t.co/x' }] } },
  { id_str: '62', full_text: 'empty urls', entities: { urls: [] } },
  { id_str: '63', full_text: 'photo', extended_entities: { media: [{ type: 'photo' }] } },
  { id_str: '64', full_text: 'legacy media', entities: { media: [{ type: 'photo' }] } },
  { id_str: '65', full_text: 'quote via flag', is_quote_status: true },
  { id_str: '66', full_text: 'quote via id', quoted_status_id_str: '12345' },
  { id_str: '67', full_text: 'RT @x: link', retweeted_status: { id_str: '999' }, entities: { urls: [{ url: 'https://t.co/y' }] } },
];

const runArchive = (script, answers, filterConfirms = []) =>
  run(script, { archive: true, file: archiveFile(TWEETS), answers, filterConfirms });
const runArchiveWith = (script, tweets, answers, filterConfirms = []) =>
  run(script, { archive: true, file: archiveFile(tweets), answers, filterConfirms });

for (const script of SCRIPTS) {
  test(`${script} archive: no filter deletes every entry`, async () => {
    const r = await runArchive(script, ['', '']);
    assert.deepEqual(sent(r), ['1', '2', '3', '4', '5', '6', '7'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: filter 5 deletes only own tweets under 5 likes`, async () => {
    const r = await runArchive(script, ['5', '']);
    assert.deepEqual(sent(r), UNDER_5);
  });

  test(`${script} archive: threshold with spaces is accepted`, async () => {
    const r = await runArchive(script, [' 5 ', '']);
    assert.deepEqual(sent(r), UNDER_5);
  });

  test(`${script} archive: invalid input asks again`, async () => {
    const r = await runArchive(script, ['abc', '0', '5', '']);
    const likePrompts = r.prompts.filter((p) => p.includes('Like filter'));
    assert.equal(likePrompts.length, 3);
    assert.match(likePrompts[1], /abc/);
    assert.notEqual(likePrompts[2], likePrompts[0]);
    assert.deepEqual(sent(r), UNDER_5);
  });

  test(`${script} archive: cancel at the like question deletes nothing`, async () => {
    const r = await runArchive(script, [null]);
    assert.deepEqual(r.calls, []);
  });

  test(`${script} archive: like question comes after the file is chosen, mention and text questions after it`, async () => {
    const r = await runArchive(script, ['', '']);
    assert.deepEqual(r.events, [
      'confirm', 'file', 'prompt', 'prompt', 'confirm',
      'prompt', 'prompt', 'prompt', 'prompt', 'prompt', 'prompt',
      'confirm', 'confirm', 'confirm', 'confirm',
    ]);
  });

  test(`${script} archive: declining the mention filter leaves behavior unchanged`, async () => {
    const r = await runArchive(script, ['', ''], [false]);
    assert.deepEqual(sent(r), ['1', '2', '3', '4', '5', '6', '7'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: mention filter deletes only tweets with a non-empty user_mentions`, async () => {
    const r = await runArchiveWith(script, MENTIONS, ['', ''], [true]);
    assert.deepEqual(sent(r), WITH_MENTION);
  });

  test(`${script} archive: mention filter leaves retweets alone`, async () => {
    const r = await runArchiveWith(script, MENTIONS, ['', ''], [true]);
    assert.ok(!sent(r).includes('DeleteTweet:14'));
  });

  test(`${script} archive: like filter and mention filter combine (AND)`, async () => {
    // id 2 has 4 likes and no mentions; id 11 has unknown likes (unreadable, kept by like filter);
    // id 20 is the only tweet that satisfies both filters (under 5 likes AND mentions).
    const both = [
      { id_str: '2', favorite_count: '4', full_text: 'low likes, no mention' },
      { id_str: '11', full_text: 'no like count', entities: { user_mentions: [{ screen_name: 'a' }] } },
      { id_str: '20', favorite_count: '1', full_text: '@a hi', entities: { user_mentions: [{ screen_name: 'a' }] } },
      { id_str: '21', favorite_count: '99', full_text: '@a many likes', entities: { user_mentions: [{ screen_name: 'a' }] } },
      { id_str: '22', favorite_count: '0', full_text: 'RT @x: y', retweeted_status: { id_str: '999' }, entities: { user_mentions: [{ screen_name: 'x' }] } },
    ];
    const r = await runArchiveWith(script, both, ['5', ''], [true]);
    assert.deepEqual(sent(r), ['DeleteTweet:20']);
  });

  test(`${script} archive: dry run sends no delete requests but shows the banner and the summary`, async () => {
    const r = await run(script, { archive: true, file: archiveFile(TWEETS), answers: ['', ''], dryRun: true });
    assert.deepEqual(r.calls, []);
    assert.ok(r.logs.some((l) => /DRY RUN/.test(l.text)), 'banner logged');
    assert.ok(r.logs.some((l) => /dry run, no delete requests were sent/.test(l.text)), 'stats marker logged');
    assert.ok(r.logs.some((l) => /Found 7 entries/.test(l.text)), 'pre-run summary logged');
  });

  test(`${script} archive: dry run with a filter counts what would be deleted`, async () => {
    const r = await run(script, { archive: true, file: archiveFile(TWEETS), answers: ['5', ''], dryRun: true });
    assert.deepEqual(r.calls, []);
    // UNDER_5 has 3 tweets; stats.deleted is bumped for every would-be delete.
    assert.ok(r.logs.some((l) => /Deleted: 3 /.test(l.text)), 'final stats reports 3 would-be deletes');
  });

  test(`${script} archive: retweet-count filter deletes only tweets with fewer than N retweets`, async () => {
    const r = await runArchiveWith(script, RTS, ['', '10']);
    // id 84 has no retweet_count (unreadable, kept); id 85 is a retweet (left alone).
    assert.deepEqual(sent(r), ['DeleteTweet:80', 'DeleteTweet:81']);
  });

  test(`${script} archive: retweet-count filter empty answer leaves it off`, async () => {
    const r = await runArchiveWith(script, RTS, ['', '']);
    assert.deepEqual(sent(r), ['80', '81', '82', '83', '84', '85'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: retweet-count filter cancel leaves it off (not abort)`, async () => {
    const r = await runArchiveWith(script, RTS, ['', null]);
    assert.deepEqual(sent(r), ['80', '81', '82', '83', '84', '85'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: retweet-count filter asks again on invalid input`, async () => {
    const r = await runArchiveWith(script, RTS, ['', 'abc', '0', '10']);
    const rtPrompts = r.prompts.filter((p) => p.includes('Retweet-count filter'));
    assert.equal(rtPrompts.length, 3);
    assert.match(rtPrompts[1], /abc/);
    assert.deepEqual(sent(r), ['DeleteTweet:80', 'DeleteTweet:81']);
  });

  test(`${script} archive: like and retweet-count filters combine (AND)`, async () => {
    const both = [
      { id_str: '90', favorite_count: '1', retweet_count: '1', full_text: 'low both' },         // delete
      { id_str: '91', favorite_count: '99', retweet_count: '1', full_text: 'high likes' },      // kept by like
      { id_str: '92', favorite_count: '1', retweet_count: '99', full_text: 'high rts' },        // kept by rt
      { id_str: '93', favorite_count: '99', retweet_count: '99', full_text: 'high both' },      // kept
      { id_str: '94', favorite_count: '0', retweet_count: '0', full_text: 'RT @x: y', retweeted_status: { id_str: '999' } },         // retweet, left alone
    ];
    const r = await runArchiveWith(script, both, ['5', '10']);
    assert.deepEqual(sent(r), ['DeleteTweet:90']);
  });

  test(`${script} archive: cancel at the like question skips the mention question`, async () => {
    const r = await runArchive(script, [null], [true]);
    assert.deepEqual(r.events, ['confirm', 'file', 'prompt']);
    assert.deepEqual(r.calls, []);
  });

  test(`${script} archive: text contains filter deletes only tweets containing the substring (case insensitive)`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', 'linux']);
    assert.deepEqual(sent(r), ['DeleteTweet:30', 'DeleteTweet:32']);
  });

  test(`${script} archive: text excludes filter keeps tweets containing the substring (case insensitive)`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', '', 'wedding']);
    // id 35 is a retweet (left alone when any filter on); 33 contains wedding (kept).
    assert.deepEqual(sent(r), ['DeleteTweet:30', 'DeleteTweet:31', 'DeleteTweet:32', 'DeleteTweet:34']);
  });

  test(`${script} archive: contains and excludes combine (AND)`, async () => {
    // Keep tweets containing 'linux' AND not containing 'is'. Only id 30 qualifies; 32 has 'is'.
    const r = await runArchiveWith(script, TEXTS, ['', '', 'linux', 'is']);
    assert.deepEqual(sent(r), ['DeleteTweet:30']);
  });

  test(`${script} archive: empty text answer leaves the text filter off`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', '  ']);
    // Whitespace-only answer = off, so with no other filter every entry is deleted.
    assert.deepEqual(sent(r), ['30', '31', '32', '33', '34', '35'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: cancel at the text contains question leaves that filter off`, async () => {
    // null for the text contains prompt should mean "no filter" (not "abort the run").
    const r = await runArchiveWith(script, TEXTS, ['', '', null, 'wedding']);
    // wedding is still excluded; contains is off; retweet left alone because the excludes filter is on.
    assert.deepEqual(sent(r), ['DeleteTweet:30', 'DeleteTweet:31', 'DeleteTweet:32', 'DeleteTweet:34']);
  });

  test(`${script} archive: regex filter deletes only tweets whose text matches (case insensitive)`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', '', '', '^lin']);
    // 30 starts with 'I', 31 with 'windows', 32 with 'LINUX' (matches ^lin case insensitive),
    // 33 with 'My', 34 with 'nothing'; 35 is a retweet (left alone).
    assert.deepEqual(sent(r), ['DeleteTweet:32']);
  });

  test(`${script} archive: regex filter combines with text contains (AND)`, async () => {
    // Contains 'linux' AND matches /is/: only id 32 ("LINUX is fine too") qualifies.
    const r = await runArchiveWith(script, TEXTS, ['', '', 'linux', '', 'is']);
    assert.deepEqual(sent(r), ['DeleteTweet:32']);
  });

  test(`${script} archive: regex filter empty answer leaves it off`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', '', '', '']);
    assert.deepEqual(sent(r), ['30', '31', '32', '33', '34', '35'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: regex filter cancel leaves it off (not abort)`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', '', 'wedding', null]);
    // 33 kept by excludes; 35 is a retweet (left alone).
    assert.deepEqual(sent(r), ['DeleteTweet:30', 'DeleteTweet:31', 'DeleteTweet:32', 'DeleteTweet:34']);
  });

  test(`${script} archive: regex filter asks again on invalid input`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', '', '', '[unterminated', '^lin']);
    const regexPrompts = r.prompts.filter((p) => p.includes('Regex filter'));
    assert.equal(regexPrompts.length, 2);
    assert.match(regexPrompts[1], /unterminated/);
    assert.deepEqual(sent(r), ['DeleteTweet:32']);
  });

  test(`${script} archive: reply filter "r" deletes only replies`, async () => {
    const r = await runArchiveWith(script, REPLIES, ['', '', '', '', '', 'r']);
    assert.deepEqual(sent(r), ['DeleteTweet:41', 'DeleteTweet:43']);
  });

  test(`${script} archive: reply filter "o" deletes only non-replies`, async () => {
    const r = await runArchiveWith(script, REPLIES, ['', '', '', '', '', 'o']);
    // id 44 is a retweet, left alone when any filter is on.
    assert.deepEqual(sent(r), ['DeleteTweet:40', 'DeleteTweet:42']);
  });

  test(`${script} archive: reply filter long words are accepted`, async () => {
    const r = await runArchiveWith(script, REPLIES, ['', '', '', '', '', 'Replies']);
    assert.deepEqual(sent(r), ['DeleteTweet:41', 'DeleteTweet:43']);
  });

  test(`${script} archive: reply filter asks again on invalid input`, async () => {
    const r = await runArchiveWith(script, REPLIES, ['', '', '', '', '', 'maybe', 'r']);
    const replyPrompts = r.prompts.filter((p) => p.includes('Reply filter'));
    assert.equal(replyPrompts.length, 2);
    assert.match(replyPrompts[1], /maybe/);
    assert.deepEqual(sent(r), ['DeleteTweet:41', 'DeleteTweet:43']);
  });

  test(`${script} archive: reply filter empty answer leaves it off`, async () => {
    const r = await runArchiveWith(script, REPLIES, ['', '', '', '', '', '']);
    assert.deepEqual(sent(r), ['40', '41', '42', '43', '44'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: before date filter keeps tweets dated on or after the cutoff`, async () => {
    const r = await runArchiveWith(script, DATED, ['', '', '', '', '', '', '2022-01-01']);
    // id 54 has no date (unreadable, kept); id 55 is a retweet (left alone).
    assert.deepEqual(sent(r), ['DeleteTweet:50', 'DeleteTweet:51']);
  });

  test(`${script} archive: after date filter keeps tweets dated before the cutoff`, async () => {
    const r = await runArchiveWith(script, DATED, ['', '', '', '', '', '', '', '2022-01-01']);
    assert.deepEqual(sent(r), ['DeleteTweet:52', 'DeleteTweet:53']);
  });

  test(`${script} archive: date range combines before and after`, async () => {
    // Keep only tweets in [2020-01-01, 2024-01-01).
    const r = await runArchiveWith(script, DATED, ['', '', '', '', '', '', '2024-01-01', '2020-01-01']);
    assert.deepEqual(sent(r), ['DeleteTweet:51', 'DeleteTweet:52']);
  });

  test(`${script} archive: date filter asks again on invalid input`, async () => {
    const r = await runArchiveWith(script, DATED, ['', '', '', '', '', '', '2020/01/01', '2020-02-31', '2022-01-01']);
    const beforePrompts = r.prompts.filter((p) => p.includes('BEFORE'));
    assert.equal(beforePrompts.length, 3);
    assert.match(beforePrompts[1], /2020\/01\/01/);
    assert.match(beforePrompts[2], /2020-02-31/);
    assert.deepEqual(sent(r), ['DeleteTweet:50', 'DeleteTweet:51']);
  });

  test(`${script} archive: date filter empty answer leaves that side off`, async () => {
    const r = await runArchiveWith(script, DATED, ['', '', '', '', '', '', '']);
    assert.deepEqual(sent(r), ['50', '51', '52', '53', '54', '55'].map((id) => `DeleteTweet:${id}`));
  });

  // filterConfirms order after the mode confirm: [mention, link, media, quote].
  test(`${script} archive: link filter deletes only tweets with a non-empty urls list`, async () => {
    const r = await runArchiveWith(script, CONTENT, ['', ''], [false, true, false, false]);
    // 67 is a retweet, left alone when any filter is on.
    assert.deepEqual(sent(r), ['DeleteTweet:61']);
  });

  test(`${script} archive: media filter accepts extended_entities or legacy entities.media`, async () => {
    const r = await runArchiveWith(script, CONTENT, ['', ''], [false, false, true, false]);
    assert.deepEqual(sent(r), ['DeleteTweet:63', 'DeleteTweet:64']);
  });

  test(`${script} archive: quote filter accepts is_quote_status or quoted_status_id_str`, async () => {
    const r = await runArchiveWith(script, CONTENT, ['', ''], [false, false, false, true]);
    assert.deepEqual(sent(r), ['DeleteTweet:65', 'DeleteTweet:66']);
  });

  test(`${script} archive: quote filter accepts is_quote_status stored as a string`, async () => {
    // Some archive vintages stringify the booleans; keep() handles both forms.
    const stringQuote = [
      { id_str: '70', full_text: 'plain' },
      { id_str: '71', full_text: 'string quote', is_quote_status: 'true' },
    ];
    const r = await runArchiveWith(script, stringQuote, ['', ''], [false, false, false, true]);
    assert.deepEqual(sent(r), ['DeleteTweet:71']);
  });

  test(`${script} archive: link, media and quote filters combine (AND)`, async () => {
    // No tweet has link AND media AND is a quote -> nothing is sent.
    const r = await runArchiveWith(script, CONTENT, ['', ''], [false, true, true, true]);
    assert.deepEqual(sent(r), []);
  });

  test(`${script} archive: declining the content type filters leaves behavior unchanged`, async () => {
    const r = await runArchiveWith(script, CONTENT, ['', '']);
    // With everything off, every entry (retweet included) is deleted.
    assert.deepEqual(sent(r), ['60', '61', '62', '63', '64', '65', '66', '67'].map((id) => `DeleteTweet:${id}`));
  });

  test(`${script} archive: a null entry in tweets.js does not crash the run`, async () => {
    // A hand-edited or truncated archive can contain a literal null entry.
    const withNull = [
      { tweet: { id_str: '100', full_text: 'ok' } },
      null,
      { tweet: { id_str: '101', full_text: 'ok too' } },
    ];
    const r = await run(script, {
      archive: true,
      file: `window.YTD.tweets.part0 = ${JSON.stringify(withNull)}`,
      answers: ['', ''],
    });
    assert.deepEqual(sent(r), ['DeleteTweet:100', 'DeleteTweet:101']);
  });

  test(`${script} archive: an original tweet whose text starts "RT @" is not treated as a retweet`, async () => {
    // Native retweets have retweeted_status; the old text heuristic matched this
    // original tweet too and silently exempted it from every filter.
    const originals = [
      { id_str: '110', full_text: 'RT @nytimes: this headline', entities: { user_mentions: [{ screen_name: 'nytimes' }] } },
      { id_str: '111', full_text: 'ordinary', retweeted_status: { id_str: '999' } },
    ];
    // Mention filter on: the original (with a mention) is deleted; the real retweet is spared.
    const r = await runArchiveWith(script, originals, ['', ''], [true]);
    assert.deepEqual(sent(r), ['DeleteTweet:110']);
  });

  test(`${script} archive: regex accepts /pattern/flags literal form`, async () => {
    // Literal /^lin/ should behave like the bare pattern (case insensitive is forced).
    const r = await runArchiveWith(script, TEXTS, ['', '', '', '', '/^lin/']);
    assert.deepEqual(sent(r), ['DeleteTweet:32']);
  });

  test(`${script} archive: regex /pattern/i literal is honored`, async () => {
    const r = await runArchiveWith(script, TEXTS, ['', '', '', '', '/WEDDING/i']);
    assert.deepEqual(sent(r), ['DeleteTweet:33']);
  });

  test(`${script} archive: cancelling the final proceed confirm deletes nothing`, async () => {
    const r = await run(script, {
      archive: true, file: archiveFile(TWEETS), answers: ['', ''], proceedConfirm: false,
    });
    assert.deepEqual(r.calls, []);
    assert.ok(r.confirms.some((c) => /Proceed with deletion/.test(c)), 'proceed confirm shown');
  });

  test(`${script} archive: dry run skips the proceed confirm`, async () => {
    const r = await run(script, {
      archive: true, file: archiveFile(TWEETS), answers: ['', ''], dryRun: true, proceedConfirm: false,
    });
    // proceedConfirm: false would cancel, but dry run never shows the confirm.
    assert.deepEqual(r.calls, []); // no real calls anyway
    assert.ok(!r.confirms.some((c) => /Proceed with deletion/.test(c)), 'no proceed confirm in dry run');
    // The pre-run summary still ran, meaning the mode did not early-return via cancel.
    assert.ok(r.logs.some((l) => /Found 7 entries/.test(l.text)));
  });

  test(`${script} archive: a re-asked prompt keeps the user's previous input as the default`, async () => {
    const r = await runArchive(script, ['abc', '0', '5', '']);
    // Pair each Like filter prompt with the default value the script offered.
    const likeDefaults = r.prompts
      .map((p, i) => [p, r.promptDefaults[i]])
      .filter(([p]) => p.includes('Like filter'))
      .map(([, d]) => d);
    assert.deepEqual(likeDefaults, ['', 'abc', '0'],
      'the re-prompt carries the previous answer as the default');
  });

  test(`${script} archive: inverted date range is rejected and re-asked`, async () => {
    // after=2024-01-01, before=2020-01-01: empty range. Alert, then re-ask both.
    const r = await runArchiveWith(script, DATED,
      ['', '', '', '', '', '', '2020-01-01', '2024-01-01', '2024-01-01', '2020-01-01']);
    // Final pair: before=2024-01-01, after=2020-01-01 keeps tweets in [2020-01-01, 2024-01-01).
    assert.deepEqual(sent(r), ['DeleteTweet:51', 'DeleteTweet:52']);
    assert.ok(r.alerts.some((a) => /on or after Before/.test(a)), 'inversion alert fired');
  });
}
