# Delete All Your Tweets on X (Twitter): Free Browser Script

**Bulk-delete all your tweets, replies, mentions, and retweets on X (formerly Twitter) for free.**
No app to install, no API key, no paid service: just one script you copy and paste into your browser's
developer console. It runs entirely in your browser using your own logged-in session, so nothing ever
leaves your machine.

> ⚠️ Deletion is **permanent and irreversible**. Download your archive first (see below) so you keep a backup.

## Features

- 🗑️ **Delete all tweets, replies, and retweets** in one run
- 🎯 **Target exactly what to remove** with archive filters: likes, retweets, mentions, text match, regex,
  reply/original, date range, links, media, quote tweets (combine any of them)
- 🧪 **Dry run** that logs what the script *would* delete without touching anything
- 🛡️ **Final preview + confirm** right before deletion starts, with a count and the active filter summary
- 🆓 **Completely free**: no subscription, no third-party service like TweetDelete or Circleboom
- 🔒 **Private**: no login/password required, nothing leaves your browser
- 📦 **Archive mode** to wipe your *entire* history, including tweets too old to load in the timeline
- 🌐 **Works in any interface language**: tweets are read from X's own page data, not from on-screen text
- ⏱️ **Smart rate-limit handling**: waits out X's limits automatically and resumes
- 🔁 **Safe to re-run**: already-deleted tweets are skipped

## How it works

The script authenticates with the `ct0` CSRF cookie already present in your logged-in session and calls
X's own GraphQL mutations, `DeleteTweet` and `DeleteRetweet`, the same endpoints the website uses.
This is much faster than clicking through the UI.

In timeline mode it finds your tweets in the data X's page already holds for each tweet: the tweet id, the
author's account id, the like count, and who retweeted it. None of that is on-screen text, so it reads the
same whether your X interface is in English, Turkish or any other language. On X's older page layout it
falls back to the page's `data-testid` markers.

It offers two modes:

| Mode | Pick | What it does |
|---|---|---|
| **Timeline** | Cancel | Deletes everything on the profile tab you're on: your tweets, replies or retweets. Only the like filter applies here; X's page data doesn't expose the fields the other filters need. Quick to start, but X only renders a limited number of tweets at a time, so refresh (F5) and re-run until the tab is empty. |
| **Archive** | OK | You select your data archive's `tweets.js` file and **every** tweet in it is deleted, oldest tweets included. All filters are available. This is the only way to guarantee a complete wipe, since the timeline never renders your full history. |

## Usage

1. Log in to **x.com** in your browser.
2. Open your profile and pick the tab you want to clean. In timeline mode the script deletes whatever that tab shows:
   - **Posts** → your tweets
   - **Replies** → your replies
   - **Reposts** → your retweets (unretweeted)
3. Open the DevTools console (macOS: `Cmd+Option+J`, Windows/Linux: `F12` → Console).
   Chrome may ask you to type `allow pasting` the first time.
4. Copy the entire contents of [`delete-tweets.js`](delete-tweets.js), paste into the console, press Enter.
5. Choose a mode in the dialog.
6. Answer the filter questions (see [Archive filters](#archive-filters) below). In archive mode they come
   right after you pick the file.
7. Review the final preview (`Proceed with deletion? This will delete N of M tweets matching: ...`) and
   press OK to start, or Cancel to abort.

Stop at any time by typing `STOP_DELETE = true` in the console. To clean another tab, switch to it and
run the script again.

In timeline mode, tweets the script deletes are faded on the page: the script deletes through X's API, so
X keeps showing them until you refresh. When a run ends, the console lists what is still on the page and
why (deleted, kept by the like filter, retweets left alone, other accounts' tweets, not deleted yet).

## Archive filters

After you pick the archive file, the script asks a series of filter questions. Each one is optional:
leave it empty (or press Cancel) to skip it. You can combine any of them: a tweet is deleted only if it
passes every active filter. Only the first question (likes) has a Cancel that **aborts the whole run**;
the rest treat Cancel as "no filter". **With any filter on, retweets of other people are left alone**; to
remove those, run again with every filter off, or do a timeline pass on the **Reposts** tab.

| Question | Answer | Effect |
|---|---|---|
| **Likes** | a number, e.g. `5` | Delete only your tweets and replies with fewer than 5 likes. Tweets with 5 or more likes stay. |
| **Retweets** | a number, e.g. `10` | Delete only tweets with fewer than 10 retweets. |
| **Mention** | OK | Delete only tweets that mention another user (`@handle`), from X's stored mention list, so things like email addresses don't count. |
| **Text contains** | some text, e.g. `linux` | Delete only tweets whose text contains that substring (case insensitive). |
| **Text excludes** | some text, e.g. `wedding` | Keep tweets whose text contains that substring (case insensitive). |
| **Regex** | a JS pattern | Delete only tweets whose text matches. Bare patterns are case insensitive; the literal form `/pattern/flags` is also accepted (`i` is added if you omit it). |
| **Reply** | `r` or `o` | `r`: delete only replies. `o`: delete only originals (standalone tweets). |
| **Date before** | `YYYY-MM-DD` | Delete only tweets dated before this day (UTC). |
| **Date after** | `YYYY-MM-DD` | Delete only tweets dated on or after this day (UTC). Set both to delete only tweets inside the range. |
| **Link** | OK | Delete only tweets with at least one link. |
| **Media** | OK | Delete only tweets with a photo, GIF or video. |
| **Quote** | OK | Delete only quote tweets (tweets that embed another tweet). |

Notes:

- The first 10 decisions are printed in the console (`🗑️ 2 likes, deleting …`, `💚 21852 likes, keeping …`),
  so you can check them and stop with `STOP_DELETE = true` if anything looks wrong.
- Archive filters use the data stored in your archive: like and retweet counts are from the day you
  downloaded it, and so are mentions, media, links, dates and the rest.
- A tweet whose relevant field can't be read (an unreadable like count, a missing `created_at`) is
  **kept**, never deleted. The final summary line says how many were kept for each reason.
- In **timeline mode**, only the like filter is available: X's live page data doesn't expose the rest.
  Timeline mode also can't reach very old tweets; for those use archive mode.

## Dry run

To preview what the script would delete without touching anything, set `DRY_RUN = true` in the `SETTINGS`
block at the top of [`delete-tweets.js`](delete-tweets.js) and run it as usual. The console shows the
same per-tweet lines and the same summary, but no delete request is sent. In timeline mode the page is
not faded either, so the "deleted" cue stays honest. The final preview/confirm is skipped in dry-run,
since nothing would be deleted anyway.

## Automatic mode (userscript)

Prefer a "set it and forget it" cleanup? Install [`tweetdelete.user.js`](tweetdelete.user.js) with
[Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey. Whenever you open your own profile on
x.com, it reads your tweet count and, once it crosses a threshold (default **1000**), asks whether to
delete your tweets, replies, and retweets. **It never deletes silently; you always confirm first.**

- Runs entirely in your browser session: no stored cookies, no API key, no server.
- It only runs while you have x.com open (there is no unattended/headless mode by design: that would
  require storing your login token, which is a security risk and trips X's bot detection).
- Configure `THRESHOLD`, `ONLY_HANDLES`, and pacing (`SMOOTH_PACING`, on by default) at the top of the file.

## Getting your archive (for Archive mode)

X → **Settings → Your account → Download an archive of your data**. It can take a few hours to prepare;
when the email arrives, download and unzip it, then select `data/tweets.js` when the script asks.

## Rate limits

X enforces deletion limits **server-side, per account**. They can't be bypassed by any client-side trick
(headers, session rotation, VPN, etc.), and manual deletion draws from the same quota. When the limit is
hit, the script reads X's `x-rate-limit-reset` header and waits exactly until the window resets, then
resumes on its own. Just leave the tab open.

Two pacing strategies are available via the `SMOOTH_PACING` flag in the script:

- **`true` (default)**: spread deletes evenly across each window (roughly one every few seconds) so you
  never see a `429`. Gentler on X's anti-abuse heuristics.
- **`false`**: delete at full speed, then sit idle until the window resets.

Both finish in the same total time, since X's per-window quota is the bottleneck either way.

## Configuration

All options live at the top of [`delete-tweets.js`](delete-tweets.js):

| Option | Default | Purpose |
|---|---|---|
| `DELETE_DELAY_MS` | `400` | Minimum delay between delete calls. |
| `SMOOTH_PACING` | `true` | Pace deletions evenly to avoid `429`s (see above). |
| `SCROLL_DELAY_MS` | `1500` | Wait at the end of the list for X to load more tweets (timeline mode). |
| `MAX_IDLE_SCROLLS` | `12` | Stop after this many scrolls with no new tweets. |
| `DRY_RUN` | `false` | `true`: log what would be deleted, send no API calls. |
| `X_CLIENT_TRANSACTION_ID` / `X_CLIENT_UUID` | `''` | Only needed if the API returns `404/403`; grab them from a request's headers in the Network tab. |

## Notes

- Re-running is safe: already-deleted tweets are detected and skipped.
- Retweets in the archive are stored under their own id and removed via `DeleteTweet`; if any remain,
  a single timeline-mode pass cleans them up.
- Removing your **likes** (unliking other people's tweets) is out of scope. The like filter only looks at
  how many likes your own tweets got.
- This relies on X's current internal API and page data. If X changes them, the query IDs, headers or the
  way tweets are read may need updating. If tweets are on the page but none can be read, the script says so
  in the console and deletes nothing.

## FAQ

**How do I delete all my tweets at once for free?**
Open your profile on x.com, paste [`delete-tweets.js`](delete-tweets.js) into the browser console, and pick
timeline or archive mode. In timeline mode, run it once on each tab (Posts, Replies, Reposts). No paid tool required.

**How do I delete only my tweets with few likes (or few retweets)?**
Use archive mode and answer the likes (or retweets) question with a number, for example 5: tweets with
fewer than 5 likes are deleted and the rest stay. Retweets of other people are left alone while any
filter is on.

**How do I delete only tweets mentioning someone, containing a word, or matching a pattern?**
Use archive mode. Answer the mention, text-contains, text-excludes, or regex question. They combine: a
tweet is deleted only if it passes every filter you set.

**How do I delete only replies, or only standalone tweets?**
Use archive mode and answer the reply question with `r` (replies only) or `o` (originals only).

**How do I delete only tweets from a given date range?**
Use archive mode and answer the "before" and/or "after" date questions with `YYYY-MM-DD`. Setting both
deletes only tweets inside the range.

**How do I delete only tweets with photos, links, or quote tweets?**
Use archive mode and answer OK on the link, media, or quote question (or any combination).

**Can I see what would be deleted before anything is actually deleted?**
Yes: set `DRY_RUN = true` at the top of the script. The script runs normally and logs every decision,
but sends no delete requests. Separately, right before the real run starts, the script shows a final
confirmation with the count of tweets that match and the active filters; Cancel there aborts without
touching anything.

**How do I delete old tweets that no longer show up?**
X's timeline only loads recent tweets. Use **archive mode** with your downloaded `tweets.js` file to
delete your complete history, including years-old tweets.

**Can I mass-delete retweets and replies too?**
Yes. Run timeline mode on the **Replies** tab for replies and on the **Reposts** tab for retweets, or use
archive mode to remove all of them in one run.

**Does it work if my X is not in English?**
Yes. Timeline mode reads tweet ids, like counts and retweet information from X's page data, which doesn't
change with the interface language.

**Is it safe / will I get banned?**
It uses X's own internal endpoints with your existing session and respects rate limits, so it behaves like
normal usage. It only ever touches your own account. Still, use at your own risk.

**Do I need the Twitter/X API or a developer account?**
No. The official `DELETE /2/tweets` endpoint is far more rate-limited; this script is faster and needs no
API key.

## Development

The scripts need no install. The tests run the real scripts in a simulated x.com page (jsdom) and check
which delete requests they send:

```
npm install
npm test
```

## Keywords

delete all tweets · mass delete tweets · bulk delete tweets · delete tweets free · how to delete all
tweets on X · delete old tweets · delete tweets with few likes · delete tweets by date · delete tweets
containing a word · delete tweets matching regex · delete replies only · delete quote tweets · delete
tweets with media · delete low engagement tweets · Twitter cleanup · X cleanup · unretweet all ·
delete retweets · delete replies · TweetDelete alternative · Circleboom alternative · browser console
tweet deleter

## Disclaimer

For managing **your own** account only. Use at your own risk; the author is not responsible for data loss.
