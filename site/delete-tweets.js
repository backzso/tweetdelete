/**
 * ============================================================================
 *  X (Twitter) BULK DELETE SCRIPT
 *  Deletes your tweets + replies (mentions) + retweets.
 * ============================================================================
 *
 *  Runs in the browser console and calls X's internal GraphQL API using your
 *  existing session, so it is far faster than clicking through the UI. It works
 *  only on your own account and cannot touch anyone else's posts.
 *
 *  HOW TO USE:
 *  1. Log in to x.com in your browser.
 *  2. Open your profile and pick the tab you want to clean:
 *     Posts (your tweets), Replies (your replies) or Reposts (your retweets).
 *  3. Open DevTools (Cmd+Option+J on macOS / F12 -> Console).
 *     Note: the first time you paste code, Chrome may ask you to type
 *     "allow pasting": type it and press Enter.
 *  4. Copy the ENTIRE contents of this file, paste it into the console, Enter.
 *  5. In the dialog that appears:
 *     - "Cancel" = TIMELINE MODE: scrolls the current tab and deletes everything on it.
 *     - "OK"     = ARCHIVE MODE: you pick your archive's tweets.js file and
 *                  EVERY tweet in it is deleted (old tweets included, complete).
 *  6. Next it asks for filters (in archive mode, after you pick the file):
 *     - a LIKE FILTER:
 *       - a number, e.g. 5: only your tweets and replies with fewer than 5 likes are
 *         deleted. Tweets with 5 or more likes stay, and retweets are left alone.
 *       - empty: no like filter.
 *       - Cancel: stop without deleting anything.
 *     - a RETWEET-COUNT FILTER:
 *       - a number, e.g. 10: only tweets with fewer than 10 retweets are deleted.
 *       - empty or Cancel: no retweet-count filter.
 *     - a MENTION FILTER (asked next, unless you cancelled above):
 *       - OK: only tweets that mention another user (@handle) are deleted.
 *       - Cancel: no mention filter.
 *     - a TEXT CONTAINS FILTER:
 *       - some text, e.g. "linux": only tweets whose text contains "linux" (case
 *         insensitive) are deleted.
 *       - empty or Cancel: no text contains filter.
 *     - a TEXT EXCLUDES FILTER:
 *       - some text, e.g. "wedding": tweets whose text contains "wedding" are kept.
 *       - empty or Cancel: no text excludes filter.
 *     - a REGEX FILTER:
 *       - a JS regex, e.g. "^@" or "https?://\\S+" (case insensitive): only tweets
 *         whose text matches the pattern are deleted.
 *       - empty or Cancel: no regex filter.
 *     - a REPLY FILTER:
 *       - "r": only replies are deleted (tweets that answer another tweet).
 *       - "o": only originals are deleted (standalone tweets).
 *       - empty or Cancel: no reply filter.
 *     - a DATE RANGE (two questions, before and after):
 *       - "before" YYYY-MM-DD: delete only tweets dated before this day.
 *       - "after"  YYYY-MM-DD: delete only tweets dated on or after this day.
 *       - Set both to delete only tweets inside the range.
 *       - Empty or Cancel on either: that side of the range is off.
 *     - a LINK FILTER: OK to delete only tweets with at least one link; Cancel for no filter.
 *     - a MEDIA FILTER: OK to delete only tweets with a photo, GIF or video; Cancel for no filter.
 *     - a QUOTE FILTER: OK to delete only quote tweets; Cancel for no filter.
 *     With every filter off, every tweet in the archive is deleted. With any filter
 *     on, retweets are left alone.
 *
 *  To stop early, type this in the console:  STOP_DELETE = true
 *
 *  ARCHIVE MODE (recommended for a full wipe):
 *  X -> Settings -> Your account -> Download an archive of your data.
 *  Preparing the archive can take a few hours. Once ready, download and unzip
 *  it, then select the data/tweets.js file when this script asks for it.
 *
 *  DRY RUN:
 *  To see what the script would delete without actually deleting anything, set
 *  DRY_RUN = true in the SETTINGS block below. The console shows the same per-tweet
 *  and summary lines, but no delete request is sent.
 *
 *  Rate limits are enforced server-side per account and cannot be bypassed.
 *  When the limit is hit the script reads X's x-rate-limit-reset header and
 *  waits exactly until the window resets, then resumes automatically.
 *
 *  If the internal API returns 404/403, you may need to fill in the two values
 *  below. Get them from DevTools -> Network -> Fetch/XHR: perform any action on
 *  the page (e.g. like a tweet), click the request, and copy
 *  "x-client-transaction-id" and "x-client-uuid" from the Request Headers.
 * ============================================================================
 */

(async () => {
  // ============================ SETTINGS ============================
  const DELETE_DELAY_MS = 400;   // minimum wait between delete calls (ms)
  const SMOOTH_PACING = true;    // true:  spread deletes evenly across the window so you never see a 429
                                 //        (same total speed, looks less like a bot)
                                 // false: delete at full speed, then wait for the window to reset
  const SCROLL_DELAY_MS = 1500;  // wait at the end of the list for X to load more tweets (ms)
  const MAX_IDLE_SCROLLS = 12;   // stop after this many scrolls with no new tweets
  const X_CLIENT_TRANSACTION_ID = ''; // fill in only if you get 404/403 (see note above)
  const X_CLIENT_UUID = '';           // fill in only if you get 404/403
  const DRY_RUN = false;              // true: log what would be deleted, send no API calls
  // =================================================================

  // ============================ FILTERS ============================
  // What to delete. A null (or false) filter is off: with every filter off,
  // every tweet is deleted. Adding a new archive filter is three edits: a field
  // here, a row in FILTER_META and a row in REASONS (both below). Retweets are
  // left alone whenever any filter is on.
  //
  //   minLikes    number, e.g. 5: delete only tweets with fewer than 5 likes.
  //               null: no like filter (set interactively by askMinLikes()).
  //   minRetweets number, e.g. 10: delete only tweets with fewer than 10 retweets.
  //               null: no filter (set interactively by askMinRetweets()). Archive-only;
  //               timelineMode does not read retweet counts.
  //   hasMention  true: delete only tweets that mention another user, i.e.
  //               those with a non-empty entities.user_mentions in the archive
  //               entry. null: no mention filter (set interactively by
  //               askHasMention()). Archive-only; timelineMode does not read
  //               user_mentions.
  //   textContains  string: delete only tweets whose full_text contains this
  //                 substring (case insensitive). null: no filter.
  //                 Archive-only; the current page does not expose tweet text.
  //   textExcludes  string: keep tweets whose full_text contains this substring
  //                 (case insensitive). null: no filter. Archive-only.
  //   textRegex   RegExp (compiled from a user pattern, case insensitive):
  //               delete only tweets whose full_text matches. null: no filter.
  //               Archive-only.
  //   replyKind   'replies': delete only tweets that are replies (have an
  //               in_reply_to_status_id_str). 'originals': delete only tweets
  //               that are NOT replies. null: no filter. Archive-only.
  //   before      ms timestamp (UTC midnight): delete only tweets dated before
  //               this instant. null: no filter. Archive-only.
  //   after       ms timestamp (UTC midnight): delete only tweets dated at or
  //               after this instant. null: no filter. Archive-only. Set both
  //               to delete only tweets inside [after, before).
  //   hasLink     true: delete only tweets with a non-empty entities.urls.
  //               null: no filter. Archive-only.
  //   hasMedia    true: delete only tweets with a photo, GIF or video
  //               (extended_entities.media or entities.media non-empty).
  //               null: no filter. Archive-only.
  //   isQuote     true: delete only quote tweets (is_quote_status true or
  //               quoted_status_id_str set). null: no filter. Archive-only.
  const FILTERS = {
    minLikes: null,
    minRetweets: null,
    hasMention: null,
    textContains: null,
    textExcludes: null,
    textRegex: null,
    replyKind: null,
    before: null,
    after: null,
    hasLink: null,
    hasMedia: null,
    isQuote: null,
  };
  // Mode functions set their own fields; this guards against stale state leaking in
  // if the two modes are ever run back to back in the same page load.
  const resetFilters = () => { for (const k of Object.keys(FILTERS)) FILTERS[k] = null; };
  // =================================================================

  // ============================ MESSAGES ============================
  // Everything the script says, in one place.
  const say = {
    notOnX: 'Run this script on x.com.',
    noSession: 'No session found (ct0 cookie missing). Make sure you are logged in to x.com.',
    networkError: (n) => `Network error (attempt ${n}), waiting ${10 * n}s...`,
    rateLimited: (min, until) => `⏳ Rate limit reached. Waiting ~${min} min (until ${until})...`,
    fewLeft: (n) => `⚠️ ${n} deletions left in this window.`,
    fatal: (op, status, details) =>
      `❌ ${op} returned ${status}. Fill in X_CLIENT_TRANSACTION_ID and X_CLIENT_UUID as described ` +
      `in the header comment, then retry. Details: ${details}`,
    failed: (op, status, details) => `${op} failed (HTTP ${status}): ${details}`,
    likeQuestion:
      'Like filter\n\n' +
      'Cancel: abort the entire run (nothing is deleted). This is the only abort gate\n' +
      '        until the final "Proceed with deletion?" confirm at the end.\n' +
      'OK (empty): no like filter, continue to the next filter question.\n' +
      'OK (number): delete only tweets with fewer than that many likes.\n\n' +
      'Example: 5 deletes tweets with 0 to 4 likes and keeps those with 5 or more.\n' +
      'Retweets are left alone when any filter is on.',
    retweetQuestion:
      'Retweet-count filter\n\n' +
      'Delete only tweets with fewer than how many retweets?\n' +
      'Example: 10 deletes tweets with 0 to 9 retweets and keeps those with 10 or more.\n' +
      'Retweets of other people are left alone when any filter is on.\n\n' +
      'Leave empty (or press Cancel) for no retweet-count filter.',
    mentionQuestion:
      'Mention filter\n\n' +
      'Delete only tweets that mention another user (@handle)?\n' +
      'Uses the mention list X stores in the archive, so it skips things like email addresses.\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'OK: only tweets with a mention are deleted.\n' +
      'Cancel: no mention filter.',
    textContainsQuestion:
      'Text contains filter\n\n' +
      'Delete only tweets whose text contains this (case insensitive).\n' +
      'Example: "linux" deletes tweets containing linux, Linux or LINUX.\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'Leave empty (or press Cancel) for no text contains filter.',
    textExcludesQuestion:
      'Text excludes filter\n\n' +
      'Keep tweets whose text contains this (case insensitive).\n' +
      'Example: "wedding" leaves tweets containing wedding, Wedding or WEDDING alone.\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'Leave empty (or press Cancel) for no text excludes filter.',
    regexQuestion:
      'Regex filter\n\n' +
      'Delete only tweets whose text matches this JS regular expression (case insensitive).\n' +
      'Examples: ^@ (starts with a mention), https?://\\S+ (has a URL), \\d{4} (has a 4-digit run).\n' +
      'Literal form /pattern/flags is also accepted; "i" is added if you omit it.\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'Leave empty (or press Cancel) for no regex filter.',
    badRegex: (text, message) => `"${text}" is not a valid regex: ${message}. Try a simpler pattern, like ^@ or /foo/i.\n\n`,
    replyKindQuestion:
      'Reply filter\n\n' +
      'R: delete only replies (tweets answering another tweet).\n' +
      'O: delete only originals (standalone tweets).\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'Leave empty (or press Cancel) for no reply filter.',
    replyKindInvalid: (text) => `"${text}" is not R or O.\n\n`,
    beforeDateQuestion:
      'Date range: BEFORE\n\n' +
      'Delete only tweets dated before this day (UTC), format YYYY-MM-DD.\n' +
      'Example: 2020-01-01 deletes tweets from 2019 and earlier.\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'Leave empty (or press Cancel) for no upper date limit.',
    afterDateQuestion:
      'Date range: AFTER\n\n' +
      'Delete only tweets dated on or after this day (UTC), format YYYY-MM-DD.\n' +
      'Example: 2020-01-01 deletes tweets from 2020 onwards.\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'Leave empty (or press Cancel) for no lower date limit.',
    badDate: (text) => `"${text}" is not a valid YYYY-MM-DD date. Example: 2020-01-15.\n\n`,
    dateRangeEmpty: (after, before) =>
      `After (${after}) is on or after Before (${before}): no tweet can be in this range. Please re-enter both dates.`,
    hasLinkQuestion:
      'Link filter\n\n' +
      'Delete only tweets with at least one link?\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'OK: only tweets with a link are deleted.\n' +
      'Cancel: no link filter.',
    hasMediaQuestion:
      'Media filter\n\n' +
      'Delete only tweets with a photo, GIF or video?\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'OK: only tweets with media are deleted.\n' +
      'Cancel: no media filter.',
    isQuoteQuestion:
      'Quote filter\n\n' +
      'Delete only quote tweets (tweets that embed another tweet)?\n' +
      'Retweets are left alone when any filter is on.\n\n' +
      'OK: only quote tweets are deleted.\n' +
      'Cancel: no quote filter.',
    notWholeNumber: (text) => `"${text}" is not a whole number. Enter an integer like 5.\n\n`,
    zeroLikes: '0 would delete nothing: no tweet has fewer than 0 likes. To delete tweets with no likes, enter 1.\n\n',
    zeroRetweets: '0 would delete nothing: no tweet has fewer than 0 retweets. To delete tweets with no retweets, enter 1.\n\n',
    unreadable: (url) => `❔ Like count unreadable, keeping ${url}`,
    decision: (likes, deleting, url) =>
      `${deleting ? '🗑️' : '💚'} ${likes} likes, ${deleting ? 'deleting' : 'keeping'} ${url}`,
    dryRunBanner: '🧪 DRY RUN: no tweet will actually be deleted; counts shown are what the script would delete.',
    nothingToDelete: '✅ Nothing to delete: no tweet in the archive matches the active filters.',
    stats: (s) =>
      `📊 Deleted: ${s.deleted} | Unretweeted: ${s.unretweeted} | ` +
      `Already gone: ${s.alreadyGone} | Failed: ${s.failed}`,
    statsDryRun: ' - dry run, no delete requests were sent',
    statsSummary: (f, s) =>
      ' | ' + SUMMARY_ORDER.map((r) => REASONS[r].summary(f, s)).filter(Boolean).join(' | '),
    pickArchive: '📂 Select your archive\'s data/tweets.js file...',
    noFile: 'No file selected, cancelled.',
    badFile: 'Unexpected file format (make sure you picked tweets.js).',
    parseError: (details) => `Could not parse the file: ${details}`,
    cancelled: 'Cancelled. Nothing was deleted.',
    archiveAll: (total) => `🗑️ Found ${total} entries in the archive. Starting deletion...`,
    archiveFiltered: (total, count, label, f, s) => {
      const extras = EXTRA_ORDER.map((r) => REASONS[r].extra(f, s)).filter(Boolean);
      const likesNote = f.minLikes !== null ? ' Like counts are from the day you downloaded the archive.' : '';
      return `🗑️ Found ${total} entries: ${count} match (${label}) and will be deleted, ` +
        `${extras.join(', ')}.${likesNote} Starting deletion...`;
    },
    howToStop: 'To stop: STOP_DELETE = true',
    confirmProceed: (count, total, parts) =>
      'Proceed with deletion?\n\n' +
      `This will delete ${count} of ${total} tweets` +
      (parts.length ? ' matching:\n' + parts.map((p) => `  • ${p}`).join('\n') : '.') +
      '\n\nThis cannot be undone.\n\n' +
      'OK: proceed.\n' +
      'Cancel: abort (no tweet is touched).\n\n' +
      'To preview without deleting, cancel here and set DRY_RUN = true at the top of the script.',
    stopped: '⏹️ Stopped.',
    progress: (done, total) => `... ${done}/${total} processed`,
    archiveDone: '✅ Archive mode finished.',
    openOwnProfile: 'Open your own profile (Posts, Replies or Reposts tab) and run the script there.',
    otherProfile: (handle, loggedIn) =>
      `This is @${handle}'s profile, but you are logged in as @${loggedIn}.\n` +
      'Open your own profile and run the script there.',
    notOwnProfile: (handle) =>
      `This doesn't look like your own profile: there is no "Edit profile" button on @${handle}.\n` +
      'Open your own profile and run the script there.',
    noTwid:
      'Could not tell which account is logged in (the twid cookie is missing).\n' +
      'Log in to x.com again and retry.',
    startAll: (handle) => `👤 Account: @${handle}. Every tweet, reply and retweet on this tab will be deleted.`,
    startFiltered: (handle, min) =>
      `👤 Account: @${handle}. Your tweets and replies on this tab with fewer than ${min} likes ` +
      'will be deleted. Retweets are left alone.',
    unreadablePage:
      '⚠️ There are tweets on the page, but none of them could be read, so nothing is deleted. ' +
      'X may have changed its page layout and the script needs an update.',
    noneYours:
      '⚠️ None of the tweets read on this tab are yours or your retweets, so nothing was deleted. ' +
      'If this is your own profile, X may have changed its page data and the script needs an update.',
    tabDone: '✅ Processed everything on this tab.',
    pageSummary: (c, min) => '🔎 Still on this page: ' + [
      c.deleted && `deleted (gone after F5): ${c.deleted}`,
      c.kept && `kept (${min}+ likes): ${c.kept}`,
      c.unreadableLikes && `kept, like count unreadable: ${c.unreadableLikes}`,
      c.retweets && `retweets left alone: ${c.retweets}`,
      c.others && `other accounts' tweets: ${c.others}`,
      c.pending && `not deleted yet (run again): ${c.pending}`,
      c.unreadable && `could not be read: ${c.unreadable}`,
    ].filter(Boolean).join(' | '),
    hintAll:
      '💡 Refresh the page (F5) and run the script again: the timeline only loads a limited ' +
      'number of tweets at a time. Repeat until the tab is empty, then do the same on your other ' +
      'tabs (Posts / Replies / Reposts). If old tweets never appear, use ARCHIVE MODE instead.',
    hintFiltered:
      '💡 Refresh the page (F5) and run the script again until nothing more gets deleted. The tweets ' +
      'you keep stay on the page and take up the room X loads, so very old tweets may never show up ' +
      'here. For those, use ARCHIVE MODE.',
    chooseMode:
      'Delete using ARCHIVE MODE?\n\n' +
      'OK     = Archive mode: pick your tweets.js file, ALL tweets are deleted (complete).\n' +
      'Cancel = Timeline mode: delete everything on the current tab.',
  };

  // ============================ FILTER REGISTRY ============================
  // One row per filter drives anyFilter(), filterParts(), filterLabel() and keep().
  // active(f):  true when the filter is on (reads FILTERS).
  // parts(f):   human phrases shown in the proceed-confirm bullet list and the
  //             filter label (one filter may contribute two phrases: date range).
  // compile(f): built once per run for each ACTIVE filter; returns the per-tweet
  //             predicate used by keep(). The compile step pre-closes over the
  //             current filter values so the per-tweet hot path does no FILTERS
  //             lookups and no repeated lowercasing. Returns one of REASONS' keys
  //             when the tweet is kept, or null when it passes this filter.
  const FILTER_META = [
    {
      key: 'minLikes',
      active: (f) => f.minLikes !== null,
      parts: (f) => [`fewer than ${f.minLikes} likes`],
      compile: (f) => {
        const threshold = f.minLikes;
        return (t) => {
          const likes = toCount(t.favorite_count);
          if (likes === null) return 'unreadableLikes';
          if (likes >= threshold) return 'kept';
          return null;
        };
      },
    },
    {
      key: 'minRetweets',
      active: (f) => f.minRetweets !== null,
      parts: (f) => [`fewer than ${f.minRetweets} retweets`],
      compile: (f) => {
        const threshold = f.minRetweets;
        return (t) => {
          const rts = toCount(t.retweet_count);
          if (rts === null) return 'unreadableRetweets';
          if (rts >= threshold) return 'keptRetweets';
          return null;
        };
      },
    },
    {
      key: 'hasMention',
      active: (f) => f.hasMention === true,
      parts: () => ['mentioning another user'],
      compile: () => (t) => {
        const mentions = t.entities?.user_mentions;
        return !Array.isArray(mentions) || mentions.length === 0 ? 'noMention' : null;
      },
    },
    {
      key: 'textContains',
      active: (f) => f.textContains !== null,
      parts: (f) => [`containing "${f.textContains}"`],
      compile: (f) => {
        const needle = f.textContains.toLowerCase();
        return (t) => ((t.full_text ?? t.text ?? '').toLowerCase().includes(needle) ? null : 'noTextMatch');
      },
    },
    {
      key: 'textExcludes',
      active: (f) => f.textExcludes !== null,
      parts: (f) => [`not containing "${f.textExcludes}"`],
      compile: (f) => {
        const needle = f.textExcludes.toLowerCase();
        return (t) => ((t.full_text ?? t.text ?? '').toLowerCase().includes(needle) ? 'textExcluded' : null);
      },
    },
    {
      key: 'textRegex',
      active: (f) => f.textRegex !== null,
      parts: (f) => [`matching /${f.textRegex.source}/`],
      compile: (f) => {
        const re = f.textRegex;
        return (t) => (re.test(t.full_text ?? t.text ?? '') ? null : 'noRegexMatch');
      },
    },
    {
      key: 'replyKind',
      active: (f) => f.replyKind !== null,
      parts: (f) => [f.replyKind === 'replies' ? 'that are replies' : 'that are not replies'],
      compile: (f) => {
        const want = f.replyKind;
        return (t) => {
          const isReply = !!t.in_reply_to_status_id_str;
          if (want === 'replies' && !isReply) return 'notReply';
          if (want === 'originals' && isReply) return 'isReply';
          return null;
        };
      },
    },
    {
      key: 'dateRange',
      active: (f) => f.before !== null || f.after !== null,
      parts: (f) => {
        const p = [];
        if (f.after !== null) p.push(`dated ${formatDate(f.after)} or later`);
        if (f.before !== null) p.push(`dated before ${formatDate(f.before)}`);
        return p;
      },
      compile: (f) => {
        const before = f.before;
        const after = f.after;
        return (t) => {
          const created = Date.parse(t.created_at ?? '');
          if (Number.isNaN(created)) return 'unreadableDate';
          if (before !== null && created >= before) return 'outsideRange';
          if (after !== null && created < after) return 'outsideRange';
          return null;
        };
      },
    },
    {
      key: 'hasLink',
      active: (f) => f.hasLink === true,
      parts: () => ['with a link'],
      compile: () => (t) => {
        const urls = t.entities?.urls;
        return !Array.isArray(urls) || urls.length === 0 ? 'noLink' : null;
      },
    },
    {
      key: 'hasMedia',
      active: (f) => f.hasMedia === true,
      parts: () => ['with media'],
      compile: () => (t) => {
        const media = t.extended_entities?.media ?? t.entities?.media;
        return !Array.isArray(media) || media.length === 0 ? 'noMedia' : null;
      },
    },
    {
      key: 'isQuote',
      active: (f) => f.isQuote === true,
      parts: () => ['that are quote tweets'],
      compile: () => (t) => {
        const quote = t.is_quote_status === true || t.is_quote_status === 'true' || !!t.quoted_status_id_str;
        return quote ? null : 'notQuote';
      },
    },
  ];

  // Every reason keep() can return, including the 'retweet' short-circuit. Each
  // one maps to a stats bucket (bumped in archiveMode) and to the lines shown in
  // the final report (statsSummary) and the pre-run summary (archiveFiltered). A
  // null from summary or extra means "nothing to show for this reason right now".
  const REASONS = {
    retweet: {
      stat: 'skippedRetweets',
      summary: (_, s) => `Retweets left alone: ${s.skippedRetweets}`,
      extra:   (_, s) => `${s.skippedRetweets} retweets left alone`,
    },
    unreadableLikes: {
      stat: 'unreadable',
      summary: (_, s) => (s.unreadable ? `Like count unreadable (kept): ${s.unreadable}` : null),
      extra:   (_, s) => (s.unreadable ? `${s.unreadable} without a like count kept` : null),
    },
    kept: {
      stat: 'kept',
      // When minLikes is off the "Kept: N" line is dead (nothing bumps s.kept
      // without a like filter), but keep the branch so the output stays stable
      // if a future caller feeds that counter from somewhere else.
      summary: (f, s) => (f.minLikes !== null
        ? `Kept (${f.minLikes}+ likes): ${s.kept}`
        : (s.kept ? `Kept: ${s.kept}` : null)),
      extra:   (_, s) => (s.kept ? `${s.kept} kept` : null),
    },
    keptRetweets: {
      stat: 'keptRetweets',
      summary: (f, s) => (f.minRetweets !== null && s.keptRetweets
        ? `Kept (${f.minRetweets}+ retweets): ${s.keptRetweets}`
        : null),
      extra:   (_, s) => (s.keptRetweets ? `${s.keptRetweets} with enough retweets kept` : null),
    },
    unreadableRetweets: {
      stat: 'unreadableRetweets',
      summary: (_, s) => (s.unreadableRetweets ? `Retweet count unreadable (kept): ${s.unreadableRetweets}` : null),
      extra:   (_, s) => (s.unreadableRetweets ? `${s.unreadableRetweets} without a retweet count kept` : null),
    },
    noMention: {
      stat: 'noMention',
      summary: (_, s) => (s.noMention ? `No mention (kept): ${s.noMention}` : null),
      extra:   (_, s) => (s.noMention ? `${s.noMention} without a mention kept` : null),
    },
    noTextMatch: {
      stat: 'noTextMatch',
      summary: (_, s) => (s.noTextMatch ? `No text match (kept): ${s.noTextMatch}` : null),
      extra:   (_, s) => (s.noTextMatch ? `${s.noTextMatch} without the text kept` : null),
    },
    textExcluded: {
      stat: 'textExcluded',
      summary: (_, s) => (s.textExcluded ? `Text excluded (kept): ${s.textExcluded}` : null),
      extra:   (_, s) => (s.textExcluded ? `${s.textExcluded} containing the excluded text kept` : null),
    },
    noRegexMatch: {
      stat: 'noRegexMatch',
      summary: (_, s) => (s.noRegexMatch ? `No regex match (kept): ${s.noRegexMatch}` : null),
      extra:   (_, s) => (s.noRegexMatch ? `${s.noRegexMatch} not matching the regex kept` : null),
    },
    notReply: {
      stat: 'notReply',
      summary: (_, s) => (s.notReply ? `Not a reply (kept): ${s.notReply}` : null),
      extra:   (_, s) => (s.notReply ? `${s.notReply} non-replies kept` : null),
    },
    isReply: {
      stat: 'isReply',
      summary: (_, s) => (s.isReply ? `Reply (kept): ${s.isReply}` : null),
      extra:   (_, s) => (s.isReply ? `${s.isReply} replies kept` : null),
    },
    outsideRange: {
      stat: 'outsideRange',
      summary: (_, s) => (s.outsideRange ? `Outside date range (kept): ${s.outsideRange}` : null),
      extra:   (_, s) => (s.outsideRange ? `${s.outsideRange} outside the date range kept` : null),
    },
    unreadableDate: {
      stat: 'unreadableDate',
      summary: (_, s) => (s.unreadableDate ? `Date unreadable (kept): ${s.unreadableDate}` : null),
      extra:   (_, s) => (s.unreadableDate ? `${s.unreadableDate} without a readable date kept` : null),
    },
    noLink: {
      stat: 'noLink',
      summary: (_, s) => (s.noLink ? `No link (kept): ${s.noLink}` : null),
      extra:   (_, s) => (s.noLink ? `${s.noLink} without a link kept` : null),
    },
    noMedia: {
      stat: 'noMedia',
      summary: (_, s) => (s.noMedia ? `No media (kept): ${s.noMedia}` : null),
      extra:   (_, s) => (s.noMedia ? `${s.noMedia} without media kept` : null),
    },
    notQuote: {
      stat: 'notQuote',
      summary: (_, s) => (s.notQuote ? `Not a quote (kept): ${s.notQuote}` : null),
      extra:   (_, s) => (s.notQuote ? `${s.notQuote} non-quote tweets kept` : null),
    },
  };

  // Output orderings for the two filter summaries. They differ only in where
  // 'retweet' and 'unreadableLikes' sit; keep the shared middle chunk in sync.
  const SUMMARY_ORDER = [
    'kept', 'retweet', 'unreadableLikes',
    'keptRetweets', 'unreadableRetweets', 'noMention',
    'noTextMatch', 'textExcluded', 'noRegexMatch',
    'notReply', 'isReply', 'outsideRange', 'unreadableDate',
    'noLink', 'noMedia', 'notQuote',
  ];
  const EXTRA_ORDER = [
    'kept', 'keptRetweets', 'unreadableRetweets', 'noMention',
    'noTextMatch', 'textExcluded', 'noRegexMatch',
    'notReply', 'isReply', 'outsideRange', 'unreadableDate',
    'noLink', 'noMedia', 'notQuote',
    'unreadableLikes', 'retweet',
  ];
  // =================================================================

  window.STOP_DELETE = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const getCookie = (name) =>
    document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'))?.[2];

  if (!location.hostname.endsWith('x.com') && !location.hostname.endsWith('twitter.com')) {
    alert(say.notOnX);
    return;
  }

  const csrf = getCookie('ct0');
  if (!csrf) {
    alert(say.noSession);
    return;
  }

  // Public, hardcoded bearer token of X's own web client.
  const HEADERS = {
    authorization:
      'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA',
    'x-csrf-token': csrf,
    'content-type': 'application/json',
    'x-twitter-auth-type': 'OAuth2Session',
    'x-twitter-active-user': 'yes',
  };
  if (X_CLIENT_TRANSACTION_ID) HEADERS['x-client-transaction-id'] = X_CLIENT_TRANSACTION_ID;
  if (X_CLIENT_UUID) HEADERS['x-client-uuid'] = X_CLIENT_UUID;

  const stats = {
    deleted: 0, unretweeted: 0, alreadyGone: 0, failed: 0,
    kept: 0, skippedRetweets: 0, // filters
    unreadable: 0, // like filter
    keptRetweets: 0, unreadableRetweets: 0, // retweet-count filter
    noMention: 0, // mention filter
    noTextMatch: 0, textExcluded: 0, noRegexMatch: 0, // text filters
    notReply: 0, isReply: 0, // reply filter
    outsideRange: 0, unreadableDate: 0, // date range filter
    noLink: 0, noMedia: 0, notQuote: 0, // content type filters
  };
  let adaptiveDelay = DELETE_DELAY_MS; // updated from response headers when SMOOTH_PACING is on

  // Whether any filter is currently narrowing what gets deleted.
  const anyFilter = () => FILTER_META.some((m) => m.active(FILTERS));

  // Active filter(s) as short human phrases. filterLabel joins them for one-line
  // log output; filterParts keeps them separate so the proceed-confirm can list
  // them as bullets (an "and"-joined 12-filter sentence is unreadable in a modal).
  const filterParts = () => FILTER_META.flatMap((m) => (m.active(FILTERS) ? m.parts(FILTERS) : []));
  const filterLabel = () => filterParts().join(' and ');

  async function gqlPost(queryId, opName, variables) {
    let netErrors = 0;
    let csrfRetries = 0;
    while (true) {
      if (window.STOP_DELETE) return { stopped: true };
      // X rotates the ct0 cookie during long sessions; always send the current one.
      HEADERS['x-csrf-token'] = getCookie('ct0') ?? HEADERS['x-csrf-token'];
      let res;
      try {
        res = await fetch(`https://x.com/i/api/graphql/${queryId}/${opName}`, {
          method: 'POST',
          headers: HEADERS,
          credentials: 'include',
          body: JSON.stringify({ variables, queryId }),
        });
      } catch (e) {
        if (++netErrors > 8) return { failed: true };
        console.warn(say.networkError(netErrors), e);
        await sleep(10000 * netErrors);
        continue;
      }

      const remaining = res.headers.get('x-rate-limit-remaining');

      if (res.status === 429) {
        // Wait until the exact reset time X reports, instead of guessing.
        const reset = Number(res.headers.get('x-rate-limit-reset'));
        let waitMs = reset ? reset * 1000 - Date.now() + 5000 : 15 * 60 * 1000;
        waitMs = Math.min(Math.max(waitMs, 5000), 16 * 60 * 1000);
        const until = new Date(Date.now() + waitMs).toLocaleTimeString();
        console.log(say.rateLimited(Math.ceil(waitMs / 60000), until));
        await sleep(waitMs);
        continue;
      }

      if (remaining !== null && Number(remaining) <= 5 && Number(remaining) % 5 === 0) {
        console.log(say.fewLeft(remaining));
      }

      // Spread remaining deletions evenly across the window so a 429 never happens.
      if (SMOOTH_PACING && remaining !== null) {
        const rem = Number(remaining);
        const reset = Number(res.headers.get('x-rate-limit-reset'));
        const msLeft = reset ? reset * 1000 - Date.now() : 0;
        adaptiveDelay = msLeft > 0 && rem >= 0
          ? Math.min(Math.max(DELETE_DELAY_MS, msLeft / (rem + 1)), 90000)
          : DELETE_DELAY_MS;
      }

      const body = await res.json().catch(() => ({}));
      if (res.ok && !body.errors) return { ok: true };

      const msg = JSON.stringify(body.errors ?? body);
      // Already deleted / no longer exists -> treat as success.
      if (/not found|no status found|already|deleted/i.test(msg)) return { gone: true };
      // 353 = csrf cookie/header mismatch (the cookie just rotated). Retry with the fresh cookie.
      if (msg.includes('"code":353') && ++csrfRetries <= 3) { await sleep(3000); continue; }
      if (res.status === 404 || res.status === 403) {
        console.error(say.fatal(opName, res.status, msg));
        return { fatal: true };
      }
      console.warn(say.failed(opName, res.status, msg));
      return { failed: true };
    }
  }

  const deleteTweet = (id) =>
    DRY_RUN ? Promise.resolve({ ok: true })
      : gqlPost('VaenaVgh5q5ih7kvyVjgtg', 'DeleteTweet', { tweet_id: id, dark_request: false });
  const deleteRetweet = (id) =>
    DRY_RUN ? Promise.resolve({ ok: true })
      : gqlPost('iQtK4dl5hBmXewYZuEOKVw', 'DeleteRetweet', { source_tweet_id: id, dark_request: false });

  // ============================ FILTER DECISION ============================
  // Decide whether to delete one tweet from the archive. Returns { delete: true }
  // or { delete: false, reason }, where reason is a key in REASONS (see above).
  // Precondition: the caller has already verified anyFilter() is true and has
  // called compileActiveKeepers(). In the no-filter branch archiveMode deletes
  // every entry without calling keep().
  let activeKeepers = [];
  const compileActiveKeepers = () => {
    activeKeepers = FILTER_META.filter((m) => m.active(FILTERS)).map((m) => m.compile(FILTERS));
  };
  function keep(t) {
    // Native retweets carry a retweeted_status object in the archive; the older text
    // heuristic ("RT @…") also matched original tweets that happened to start that way.
    if (t.retweeted_status || t.retweeted === true) return { delete: false, reason: 'retweet' };
    for (const predicate of activeKeepers) {
      const reason = predicate(t);
      if (reason) return { delete: false, reason };
    }
    return { delete: true };
  }

  // ============================ LIKE FILTER ============================
  // Asks for the like threshold. Returns a number (delete tweets with fewer likes than that),
  // null (no filter) or undefined (cancelled: delete nothing).
  function askMinLikes() {
    let note = '';
    let last = '';
    while (true) {
      const answer = prompt(note + say.likeQuestion, last);
      if (answer === null) return undefined;
      const text = answer.trim();
      if (text === '') return null;
      last = answer;
      if (!/^\d+$/.test(text)) {
        note = say.notWholeNumber(text);
      } else if (Number(text) === 0) {
        note = say.zeroLikes;
      } else {
        return Number(text);
      }
    }
  }

  // Asks for the retweet-count threshold. Returns a number, or null (no filter:
  // empty answer or Cancel). Unlike askMinLikes, cancel here means "no filter",
  // not "abort the run" (the like question above already provides the abort path).
  function askMinRetweets() {
    let note = '';
    let last = '';
    while (true) {
      const answer = prompt(note + say.retweetQuestion, last);
      if (answer === null) return null;
      const text = answer.trim();
      if (text === '') return null;
      last = answer;
      if (!/^\d+$/.test(text)) {
        note = say.notWholeNumber(text);
      } else if (Number(text) === 0) {
        note = say.zeroRetweets;
      } else {
        return Number(text);
      }
    }
  }

  // Asks whether to only delete tweets that mention another user.
  // Returns true (filter on) or null (filter off). Confirm has no third option,
  // so to abort the whole run, cancel the like question above.
  const askHasMention = () => (confirm(say.mentionQuestion) ? true : null);

  // Asks for a case-insensitive substring to match against the tweet text.
  // Returns the trimmed substring (filter on) or null (filter off: empty or Cancel).
  function askText(question) {
    const answer = prompt(question, '');
    if (answer === null) return null;
    const trimmed = answer.trim();
    return trimmed === '' ? null : trimmed;
  }

  // Asks for a regex to match against the tweet text. Returns a case-insensitive RegExp
  // (filter on) or null (filter off: empty or Cancel). Invalid patterns re-ask with a note.
  // Accepts a bare pattern (treated case insensitive) or JS literal form /pattern/flags
  // ('i' is added if the user did not include it).
  function askRegex(question) {
    let note = '';
    let last = '';
    while (true) {
      const answer = prompt(note + question, last);
      if (answer === null) return null;
      const text = answer.trim();
      if (text === '') return null;
      last = answer;
      const literal = text.match(/^\/(.+)\/([a-z]*)$/);
      const pattern = literal ? literal[1] : text;
      const flags = literal ? (literal[2].includes('i') ? literal[2] : literal[2] + 'i') : 'i';
      try {
        return new RegExp(pattern, flags);
      } catch (e) {
        note = say.badRegex(text, e.message);
      }
    }
  }

  // Parses a YYYY-MM-DD string to a UTC-midnight ms timestamp, or null if invalid.
  // Rejects values like 2020-02-31 that JS's Date would otherwise silently roll forward.
  function parseIsoDate(text) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const ms = Date.parse(`${text}T00:00:00Z`);
    if (Number.isNaN(ms)) return null;
    const d = new Date(ms);
    const [y, m, day] = text.split('-').map(Number);
    if (d.getUTCFullYear() !== y || d.getUTCMonth() + 1 !== m || d.getUTCDate() !== day) return null;
    return ms;
  }
  const formatDate = (ms) => new Date(ms).toISOString().slice(0, 10);

  // Asks for a YYYY-MM-DD cutoff. Returns a ms timestamp (filter on) or null (off).
  function askDate(question) {
    let note = '';
    let last = '';
    while (true) {
      const answer = prompt(note + question, last);
      if (answer === null) return null;
      const text = answer.trim();
      if (text === '') return null;
      last = answer;
      const parsed = parseIsoDate(text);
      if (parsed !== null) return parsed;
      note = say.badDate(text);
    }
  }

  // Asks whether to limit deletion to replies or originals.
  // Returns 'replies', 'originals' or null (filter off: empty or Cancel).
  function askReplyKind() {
    let note = '';
    let last = '';
    while (true) {
      const answer = prompt(note + say.replyKindQuestion, last);
      if (answer === null) return null;
      const text = answer.trim().toLowerCase();
      if (text === '') return null;
      last = answer;
      if (text === 'r' || text === 'replies') return 'replies';
      if (text === 'o' || text === 'originals') return 'originals';
      note = say.replyKindInvalid(answer);
    }
  }

  // A like count as X stores it ("12" or 12), or null when it isn't a whole number.
  const toCount = (raw) => (/^\d+$/.test(String(raw ?? '')) ? Number(raw) : null);

  // With the filter on, the first 10 decisions are logged so you can check them while it runs.
  let decisionsLogged = 0;
  function logDecision(likes, deleting, id) {
    if (decisionsLogged >= 10) return;
    decisionsLogged++;
    const url = `https://x.com/i/status/${id}`;
    console.log(likes === null ? say.unreadable(url) : say.decision(likes, deleting, url));
  }

  function logStats() {
    let line = say.stats(stats);
    if (anyFilter()) line += say.statsSummary(FILTERS, stats);
    if (DRY_RUN) line += say.statsDryRun;
    console.log(line);
  }

  // Returns false when the caller should stop the whole run (fatal error / user stop).
  function handleResult(r, kind) {
    if (r.ok) { kind === 'rt' ? stats.unretweeted++ : stats.deleted++; return true; }
    if (r.gone) { stats.alreadyGone++; return true; }
    if (r.failed) stats.failed++;
    return !r.fatal && !r.stopped;
  }

  // ============================ ARCHIVE MODE ============================
  async function archiveMode() {
    resetFilters();
    console.log(say.pickArchive);
    const file = await new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.js,.json,.txt';
      input.onchange = () => resolve(input.files[0]);
      input.click();
    });
    if (!file) { console.log(say.noFile); return; }

    const text = await file.text();
    // tweets.js is a JS assignment (window.YTD... = [...]); slice off everything before the array.
    const jsonStart = text.indexOf('[');
    if (jsonStart === -1) { alert(say.badFile); return; }
    let entries;
    try {
      entries = JSON.parse(text.slice(jsonStart));
    } catch (e) {
      alert(say.parseError(e.message));
      return;
    }

    const all = entries.filter(Boolean).map((e) => e.tweet ?? e).filter((t) => t && t.id_str);
    const chosenLikes = askMinLikes();
    if (chosenLikes === undefined) { console.log(say.cancelled); return; }
    FILTERS.minLikes = chosenLikes;
    FILTERS.minRetweets = askMinRetweets();
    FILTERS.hasMention = askHasMention();
    FILTERS.textContains = askText(say.textContainsQuestion);
    FILTERS.textExcludes = askText(say.textExcludesQuestion);
    FILTERS.textRegex = askRegex(say.regexQuestion);
    FILTERS.replyKind = askReplyKind();
    while (true) {
      FILTERS.before = askDate(say.beforeDateQuestion);
      FILTERS.after = askDate(say.afterDateQuestion);
      // Only re-ask when both are set and the range is empty (after >= before).
      if (FILTERS.before === null || FILTERS.after === null || FILTERS.after < FILTERS.before) break;
      alert(say.dateRangeEmpty(formatDate(FILTERS.after), formatDate(FILTERS.before)));
    }
    FILTERS.hasLink = confirm(say.hasLinkQuestion) ? true : null;
    FILTERS.hasMedia = confirm(say.hasMediaQuestion) ? true : null;
    FILTERS.isQuote = confirm(say.isQuoteQuestion) ? true : null;

    // Pre-close over the chosen filter values once: the per-tweet keep() hot path
    // then walks only the active predicates, with no FILTERS lookups or per-tweet
    // lowercasing.
    compileActiveKeepers();

    if (DRY_RUN) console.log(say.dryRunBanner);
    let tweets = all;
    if (!anyFilter()) {
      console.log(say.archiveAll(all.length));
    } else {
      tweets = [];
      for (const t of all) {
        const d = keep(t);
        if (d.delete) { tweets.push(t); continue; }
        stats[REASONS[d.reason].stat]++;
      }
      console.log(say.archiveFiltered(all.length, tweets.length, filterLabel(), FILTERS, stats));
    }
    if (tweets.length === 0) {
      console.log(say.nothingToDelete);
      return;
    }
    // Final safety check before sending any delete: a user who misset a filter
    // or picked the wrong file can still back out here. Dry run skips it because
    // nothing is actually sent.
    if (!DRY_RUN && !confirm(say.confirmProceed(tweets.length, all.length, filterParts()))) {
      console.log(say.cancelled);
      return;
    }
    console.log(say.howToStop);

    for (let i = 0; i < tweets.length; i++) {
      if (window.STOP_DELETE) { console.log(say.stopped); break; }
      if (FILTERS.minLikes !== null) logDecision(toCount(tweets[i].favorite_count), true, tweets[i].id_str);
      // Retweets also appear in the archive under their own id and are removed via DeleteTweet.
      const r = await deleteTweet(tweets[i].id_str);
      if (!handleResult(r, 'tweet')) break;
      if ((i + 1) % 50 === 0) {
        console.log(say.progress(i + 1, tweets.length));
        logStats();
      }
      await sleep(adaptiveDelay);
    }
    console.log(say.archiveDone);
    logStats();
  }

  // ============================ READING TWEETS ============================
  // Each article on a profile tab is read into { id, mine, myRetweet, likes }:
  //   id         the tweet to act on (for a retweet: the original tweet's id)
  //   mine       you wrote it (a tweet or a reply)
  //   myRetweet  you retweeted someone else's tweet
  //   likes      like count; null = shown but unreadable; undefined = not rendered yet (older page)
  // A tweet that can't be read yet gives null and is tried again on the next pass.

  // Logged-in account's numeric id, from X's twid cookie ("u%3D123" means u=123).
  const userIdFromCookie = () => decodeURIComponent(getCookie('twid') ?? '').match(/u=(\d+)/)?.[1] ?? null;

  // Current X page: there are no data-testid markers, but X keeps each tweet's data in the React
  // props of its article (`fields`). Ids and counts there are plain numbers, so this reads the same
  // in every interface language. The data must belong to this article: its id has to appear in one
  // of the article's /status/ links, otherwise the tweet is skipped.
  function readFields(article, myUserId) {
    const key = Object.keys(article).find((k) => k.startsWith('__reactFiber$'));
    let fields = null;
    for (let fiber = key ? article[key] : null, depth = 0; fiber && depth < 80; fiber = fiber.return, depth++) {
      const candidate = fiber.memoizedProps?.fields;
      if (candidate && typeof candidate === 'object' && candidate.engagement_metrics) {
        fields = candidate;
        break;
      }
    }
    if (!fields) return null;
    const id = String(fields.id ?? '');
    if (!/^\d+$/.test(id)) return null;
    const linked = [...article.querySelectorAll('a[href*="/status/"]')]
      .some((a) => a.getAttribute('href').split('/')[3] === id);
    if (!linked) return null;
    const mine = String(fields.author_id ?? '') === myUserId;
    return {
      id,
      mine,
      myRetweet: !mine && String(fields.retweet_author_id ?? '') === myUserId,
      likes: toCount(fields.engagement_metrics.favorite_count),
    };
  }

  // Older X page (with data-testid markers): the permalink carrying a <time> element belongs to the
  // article's main tweet (a quote tweet's own link comes first), and an "unretweet" button marks
  // posts you reposted.
  function readLegacyDom(article, myHandle) {
    const link = article.querySelector('a[href*="/status/"] time')?.closest('a');
    const m = link?.getAttribute('href').match(/^\/([^/]+)\/status\/(\d+)/);
    if (!m) return null;
    const [, author, id] = m;
    const mine = author.toLowerCase() === myHandle;
    // Until the action bar renders, a retweet looks like someone else's tweet; retry next pass.
    if (!mine && !article.querySelector('[data-testid="retweet"], [data-testid="unretweet"]')) return null;
    const likeButton = article.querySelector('[data-testid="like"], [data-testid="unlike"]');
    return {
      id,
      mine,
      myRetweet: !mine && !!article.querySelector('[data-testid="unretweet"]'),
      likes: likeButton ? likesFromLabel(likeButton.getAttribute('aria-label')) : undefined,
    };
  }

  // The older page has the exact like count only in the like button's label:
  // "12 Likes. Like" -> 12, "1,234 Likes. Like" -> 1234, "Like" (no number) -> 0.
  // Short forms such as "1.2K" or "12K" are not exact and give null, so the tweet is kept.
  function likesFromLabel(label) {
    const text = (label ?? '').trim();
    if (!text) return null;
    const [first, second = ''] = text.split(' ');
    if (/^(?:\d+|\d{1,3}(?:[.,\u00a0\u202f]\d{3})+)$/.test(first) && !/^\d/.test(second)) {
      return Number(first.replace(/\D/g, ''));
    }
    return /\d/.test(text) ? null : 0;
  }

  const readTweet = (article, me) => readFields(article, me.userId) ?? readLegacyDom(article, me.handle);

  // Quoted tweets, and the original inside a retweet, are articles nested in the outer one.
  const topLevelArticles = () => [...document.querySelectorAll('article')]
    .filter((a) => !a.parentElement?.closest('article'));

  // The script deletes through X's API, so X's page is not told and keeps showing deleted tweets
  // until it is reloaded. Fade them, so it is clear they are done.
  const fade = (article) => { article.style.opacity = '0.3'; };

  // ============================ TIMELINE MODE ============================
  async function timelineMode() {
    resetFilters();
    const myHandle = location.pathname.split('/')[1]?.toLowerCase();
    if (!myHandle || ['home', 'search', 'explore', 'notifications', 'i'].includes(myHandle)) {
      alert(say.openOwnProfile);
      return;
    }
    // Never run on someone else's profile: there the retweet markers would still match posts YOU
    // reposted. Older X marks the sidebar's Profile link with the logged-in account; the current page
    // has no such marker but only shows the "Edit profile" button on your own profile.
    const loggedIn = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')
      ?.getAttribute('href')?.split('/')[1]?.toLowerCase();
    if (loggedIn && loggedIn !== myHandle) {
      alert(say.otherProfile(myHandle, loggedIn));
      return;
    }
    if (!loggedIn && !document.querySelector('a[href="/settings/profile"]')) {
      alert(say.notOwnProfile(myHandle));
      return;
    }
    const me = { handle: myHandle, userId: userIdFromCookie() };
    if (!me.userId) {
      alert(say.noTwid);
      return;
    }
    const chosen = askMinLikes();
    if (chosen === undefined) { console.log(say.cancelled); return; }
    FILTERS.minLikes = chosen;
    console.log(!anyFilter() ? say.startAll(myHandle) : say.startFiltered(myHandle, FILTERS.minLikes));
    if (DRY_RUN) console.log(say.dryRunBanner);
    console.log(say.howToStop);

    const MAX_ATTEMPTS = 3;
    const processed = new Set(); // ids that are done (deleted, gone, not ours, or given up on)
    const done = new Set();      // ids deleted or undone in this run (faded on the page)
    const attempts = new Map();  // id -> failed attempts, so transient errors are retried
    let idleScrolls = 0;
    let actions = 0; // for progress logging
    let passes = 0;
    let readAny = false; // whether any tweet on this tab could be read at all
    let sawYours = false; // whether any of them was your tweet or your retweet
    let warned = false;

    while (idleScrolls < MAX_IDLE_SCROLLS && !window.STOP_DELETE) {
      const articles = topLevelArticles();
      let sawNew = false;

      for (const article of articles) {
        if (window.STOP_DELETE) break;
        const tweet = readTweet(article, me);
        if (!tweet) continue;
        readAny = true;
        if (done.has(tweet.id) && !DRY_RUN) fade(article); // X may have drawn it again
        if (processed.has(tweet.id)) continue;
        // The like filter needs the count; on the older page it appears with the action bar.
        if (FILTERS.minLikes !== null && tweet.mine && tweet.likes === undefined) continue;
        processed.add(tweet.id);
        sawNew = true;

        // Your own tweet you also retweeted counts as yours: deleting it removes the retweet too.
        if (!tweet.mine && !tweet.myRetweet) continue; // someone else's tweet (reply context): skip
        sawYours = true;
        if (anyFilter()) {
          if (!tweet.mine) { stats.skippedRetweets++; continue; } // filters leave retweets alone
          if (tweet.likes === null || tweet.likes >= FILTERS.minLikes) {
            if (tweet.likes === null) stats.unreadable++;
            else stats.kept++;
            logDecision(tweet.likes, false, tweet.id);
            continue;
          }
          logDecision(tweet.likes, true, tweet.id);
        }

        const r = tweet.myRetweet ? await deleteRetweet(tweet.id) : await deleteTweet(tweet.id);
        if (r.failed) {
          const n = (attempts.get(tweet.id) ?? 0) + 1;
          attempts.set(tweet.id, n);
          if (n < MAX_ATTEMPTS) {
            processed.delete(tweet.id);
            await sleep(adaptiveDelay);
            continue;
          }
        }
        if (!handleResult(r, tweet.myRetweet ? 'rt' : 'tweet') && (r.fatal || r.stopped)) {
          logStats();
          return;
        }
        if (r.ok || r.gone) {
          done.add(tweet.id);
          // In dry run no delete was actually sent, so leaving the article at
          // full opacity keeps the page's "deleted" cue honest.
          if (!DRY_RUN) fade(article);
        }
        // Log the first result right away (so you know it started), then every 10 items.
        if (++actions === 1 || actions % 10 === 0) logStats();
        await sleep(adaptiveDelay);
      }

      if (++passes >= 3 && !readAny && articles.length && !warned) {
        warned = true;
        console.warn(say.unreadablePage);
      }
      idleScrolls = sawNew ? 0 : idleScrolls + 1;
      // Scroll less than one screen at a time. X's timeline is virtualized and only renders
      // tweets near the viewport, so jumping straight to the bottom skips everything in between.
      window.scrollBy(0, Math.round(window.innerHeight * 0.8));
      // Only the end of the list needs X to fetch more tweets; mid-list they are already loaded
      // and just need a moment to render.
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 100;
      await sleep(atBottom ? SCROLL_DELAY_MS : 300);
    }

    if (readAny && !sawYours) console.warn(say.noneYours);
    console.log(window.STOP_DELETE ? say.stopped : say.tabDone);
    logStats();

    // Say what is still on the page and why, so leftovers aren't mistaken for missed tweets.
    const left = { deleted: 0, kept: 0, unreadableLikes: 0, retweets: 0, others: 0, pending: 0, unreadable: 0 };
    for (const article of topLevelArticles()) {
      const tweet = readTweet(article, me);
      if (!tweet) left.unreadable++;
      else if (done.has(tweet.id)) left.deleted++;
      else if (!tweet.mine && !tweet.myRetweet) left.others++;
      else if (anyFilter() && !tweet.mine) left.retweets++;
      else if (anyFilter() && tweet.likes === null) left.unreadableLikes++;
      else if (FILTERS.minLikes !== null && tweet.likes >= FILTERS.minLikes) left.kept++;
      else left.pending++;
    }
    if (Object.values(left).some(Boolean)) console.log(say.pageSummary(left, FILTERS.minLikes));
    console.log(!anyFilter() ? say.hintAll : say.hintFiltered);
  }

  // ============================ START ============================
  const useArchive = confirm(say.chooseMode);
  if (useArchive) await archiveMode();
  else await timelineMode();
})();
