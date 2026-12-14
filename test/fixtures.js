'use strict';
// Builders for fake x.com pages and archive files used by the tests.
// The current-page builders mirror what a real profile showed in December 2026: no data-testid
// markers, no <time> in status links, quoted tweets and retweeted originals as nested <article>s,
// and each tweet's data in React props named `fields`.

const ME = { handle: 'testuser', id: '3078924065' };
const OTHER_ID = '1939900882155671552';

// A tweets.js file as X's archive ships it: a JS assignment of [{ tweet: {...} }, ...].
const archiveFile = (tweets) =>
  `window.YTD.tweets.part0 = ${JSON.stringify(tweets.map((tweet) => ({ tweet })), null, 2)}`;

// ---------- current X page ----------

const attr = (name, value, labels) => (labels ? ` ${name}="${value}"` : '');

function actionBar(id, handle, likes, labels) {
  return `
    <div role="group"${attr('aria-label', `${likes} likes, 101 views`, labels)}>
      <button${attr('aria-label', '0 Replies. Reply', labels)}></button>
      <button${attr('aria-label', '0 reposts. Repost', labels)}></button>
      <button${attr('aria-label', `${likes} Likes. Like`, labels)}>${likes || ''}</button>
      <button${attr('aria-label', 'Bookmark', labels)}></button>
      <button${attr('aria-label', 'Share', labels)}></button>
      <a href="/${handle}/status/${id}/analytics">101</a>
    </div>`;
}

function newPage(articles, { ownProfile = true } = {}) {
  return `<!doctype html><html><body>
    <nav><a href="/home">Home</a><a href="/${ME.handle}">Profile</a></nav>
    <main>
      ${ownProfile ? '<a href="/settings/profile">Edit profile</a>' : '<button>Follow</button>'}
      ${articles.join('\n')}
    </main>
  </body></html>`;
}

// One of your tweets (or someone else's, with `handle`), with its own link and action bar.
function newTweet({ key, id, handle = ME.handle, likes = 0, labels = true }) {
  return `
  <article data-fx="${key}">
    <a href="/${handle}">Name</a>
    <a href="/${handle}/status/${id}">6s</a>
    <div>text</div>
    ${actionBar(id, handle, likes, labels)}
  </article>`;
}

// Your quote tweet: the quoted tweet sits inside it as a second article.
function newQuote({ key, id, quotedId, quotedHandle, likes = 0, labels = true }) {
  return `
  <article data-fx="${key}">
    <a href="/${ME.handle}">Name</a>
    <a href="/${ME.handle}/status/${id}">6s</a>
    <article>
      <a href="/${quotedHandle}">Other</a>
      <a href="/${quotedHandle}/status/${quotedId}"></a>
      <a href="/${quotedHandle}/status/${quotedId}">Dec 12</a>
      <a href="/${quotedHandle}/status/${quotedId}/photo/1"></a>
    </article>
    ${actionBar(id, ME.handle, likes, labels)}
  </article>`;
}

// Your retweet: the outer article only says "you reposted"; the original tweet, with its link
// and action bar, is a second article inside it.
function newRetweet({ key, id, handle, likes = 0, labels = true }) {
  return `
  <article data-fx="${key}">
    <a href="/${ME.handle}">You reposted</a>
    <article>
      <a href="/${handle}">Other</a>
      <a href="/${handle}/status/${id}">Dec 12</a>
      <div>text</div>
      ${actionBar(id, handle, likes, labels)}
    </article>
  </article>`;
}

// The `fields` X keeps for a tweet, with the keys seen on the real page.
function tweetFields({ id, authorId = ME.id, likes = 0, retweetedBy = null }) {
  const fields = {
    item_type: 0,
    id,
    author_id: authorId,
    is_viewer_follows_tweet_author: false,
    is_tweet_author_follows_viewer: false,
    is_viewer_super_following_tweet_author: false,
    is_viewer_super_followed_by_tweet_author: false,
    is_tweet_author_super_followable: false,
    engagement_metrics: { reply_count: 0, retweet_count: 0, favorite_count: likes, quote_count: 0, view_count: 101 },
  };
  if (retweetedBy) {
    fields.retweeting_tweet_id = `9${id}`;
    fields.retweet_author_id = retweetedBy;
  }
  return fields;
}

// Hangs fake React data on the article marked data-fx="key", a few component levels up, the way
// React keeps it on real DOM nodes.
function attachFields(window, key, fields) {
  const article = window.document.querySelector(`article[data-fx="${key}"]`);
  article['__reactFiber$fx'] = {
    memoizedProps: { className: 'css-175oi2r' },
    return: {
      memoizedProps: 'text',
      return: { memoizedProps: { children: [] }, return: { memoizedProps: { fields }, return: null } },
    },
  };
}

// ---------- older X page (data-testid markers, <time> in the permalink) ----------

function oldPage(articles) {
  return `<!doctype html><html><body>
    <nav><a data-testid="AppTabBar_Profile_Link" href="/${ME.handle}">Profile</a></nav>
    <main>${articles.join('\n')}</main>
  </body></html>`;
}

function oldTweet({ id, handle = ME.handle, likeLabel = 'Like', liked = false, retweeted = false }) {
  return `
  <article data-testid="tweet">
    <a href="/${handle}"><span>Name</span></a>
    <a href="/${handle}/status/${id}"><time datetime="2024-01-01T00:00:00.000Z">Jan 1</time></a>
    <div data-testid="tweetText">text</div>
    <div role="group">
      <button data-testid="reply" aria-label="Reply"></button>
      <button data-testid="${retweeted ? 'unretweet' : 'retweet'}" aria-label="Repost"></button>
      <button data-testid="${liked ? 'unlike' : 'like'}" aria-label="${likeLabel}"></button>
    </div>
  </article>`;
}

module.exports = {
  ME, OTHER_ID, archiveFile,
  newPage, newTweet, newQuote, newRetweet, tweetFields, attachFields,
  oldPage, oldTweet,
};
