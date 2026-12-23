'use strict';
// Runs a console script inside a fake x.com page (jsdom) and records what it does:
// which delete requests it sends, which dialogs it shows and what it logs.
// Development only; the scripts themselves need none of this.

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const SCRIPTS = ['delete-tweets.js']; // site/delete-tweets.js is an exact copy (test/site.test.js)
const DEFAULT_COOKIE = 'ct0=t; twid=u%3D3078924065';

async function run(script, {
  url = 'https://x.com/testuser',
  html = '<!doctype html><html><body></body></html>',
  cookie = DEFAULT_COOKIE,
  archive = false, // answer to the first dialog: true = archive mode, false = timeline mode
  answers = [], // answers to the like question, in order; null = Cancel
  filterConfirms = [], // booleans, answers to any filter confirm dialog after the mode one
  proceedConfirm = true, // answer to the final "Proceed with deletion?" confirm
  dryRun = false, // true: run the script with DRY_RUN = true (no API calls are sent)
  file = null, // text of the tweets.js file picked in archive mode
  setup = null, // (window) => void, runs before the script
  onScroll = null, // (window) => void, runs on every scroll the script makes
  failIds = [], // tweet ids whose delete requests fail with an HTTP 500
  after = null, // (window) => any, runs once the script is done; its result is returned as `after`
} = {}) {
  const calls = [];
  const alerts = [];
  const confirms = [];
  const prompts = [];
  const promptDefaults = [];
  const events = [];
  const logs = [];

  const virtualConsole = new VirtualConsole();
  for (const type of ['log', 'warn', 'error']) {
    virtualConsole.on(type, (...args) => logs.push({ type, text: args.map(String).join(' ') }));
  }
  const { window } = new JSDOM(html, { url, runScripts: 'outside-only', virtualConsole });

  for (const pair of cookie.split('; ').filter(Boolean)) window.document.cookie = pair;

  const queue = [...answers];
  const confirmQueue = [...filterConfirms];
  window.confirm = (message) => {
    const text = String(message);
    const isModeConfirm = confirms.length === 0;
    events.push('confirm');
    confirms.push(text);
    if (isModeConfirm) return archive;
    if (text.includes('Proceed with deletion')) return proceedConfirm;
    return confirmQueue.length ? confirmQueue.shift() : false;
  };
  window.prompt = (message, defaultValue) => {
    events.push('prompt');
    prompts.push(String(message));
    promptDefaults.push(defaultValue === undefined ? '' : String(defaultValue));
    return queue.length ? queue.shift() : null;
  };
  window.alert = (message) => alerts.push(String(message));
  window.fetch = async (url, options) => {
    const { variables } = JSON.parse(options.body);
    const id = variables.tweet_id ?? variables.source_tweet_id;
    calls.push({ op: String(url).split('/').pop(), id });
    if (failIds.includes(id)) {
      return {
        status: 500, ok: false, headers: { get: () => null },
        json: async () => ({ errors: [{ message: 'Internal error' }] }),
      };
    }
    return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({ data: {} }) };
  };
  window.scrollBy = () => onScroll?.(window);
  window.setTimeout = (fn) => setImmediate(fn); // no real waiting between deletes or scrolls
  window.HTMLInputElement.prototype.click = function click() {
    if (this.type !== 'file') return;
    events.push('file');
    Object.defineProperty(this, 'files', { value: [{ text: async () => file }] });
    this.onchange();
  };

  setup?.(window);

  let source = fs.readFileSync(path.join(ROOT, script), 'utf8');
  if (dryRun) {
    const sentinel = 'const DRY_RUN = false;';
    if (!source.includes(sentinel)) throw new Error(`${script}: DRY_RUN sentinel not found for patching`);
    source = source.replace(sentinel, 'const DRY_RUN = true;');
  }
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${script} did not finish within 10 s`)), 10000);
  });
  let afterResult;
  try {
    await Promise.race([window.eval(source), timeout]);
    afterResult = after?.(window);
  } finally {
    clearTimeout(timer);
    window.close();
  }
  return { calls, alerts, confirms, prompts, promptDefaults, events, logs, after: afterResult };
}

// "DeleteTweet:111"-style list of the requests a run sent, in order.
const sent = (result) => result.calls.map((c) => `${c.op}:${c.id}`);

module.exports = { run, sent, SCRIPTS };
