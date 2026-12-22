// Shared fixtures and helpers for the web page UI tests.
//
// All access to the code editor goes through the helpers in this file so that
// swapping the editor implementation only requires updating the selectors and
// the `editor*` helpers below, not every test.
//
// The page's editor is CodeMirror 6, wrapped by the small facade in
// web/src/editor.js (`window.BeautifierEditor`); `the.editor` is a facade
// instance and `the.editor.view` the CodeMirror EditorView.
const path = require('path');
const base = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..', '..');
// The same library build the page loads (js/lib/beautifier.min.js is built
// from the same source by the same webpack run).
const beautifier = require(path.join(ROOT, 'js', 'lib', 'beautifier.js'));

const DEFAULT_TEXT = "// This is just a sample script. Paste your real code (javascript or HTML) here.\n\n" +
  "if ('this_is'==/an_example/){of_beautifier();}else{var a=b?(c%d):e[f];}";

// Visible root element of the code editor.
const EDITOR_SELECTOR = '.cm-editor';
// Element inside the editor that receives keyboard input.
const EDITOR_INPUT_SELECTOR = '.cm-content';
// Line number gutter elements.
const LINE_NUMBER_SELECTOR = '.cm-lineNumbers .cm-gutterElement';
// Syntax highlighted tokens carry stable `tok-<highlight tag>` classes (from
// @lezer/highlight's classHighlighter), independent of the colour theme.
function tokenSelector(...tags) {
  return tags.map((tag) => '.tok-' + tag).join(', ');
}

// Third-party requests that are not part of the page under test.
const BLOCKED_HOSTS = [/google-analytics\.com/, /googletagmanager\.com/];
// The page loads jQuery, js-cookie, requirejs and a polyfill from cdnjs. Responses are cached per worker so each test does not re-download
// them; the first request in each worker still hits the real CDN, so SRI
// hashes and CORS headers in index.html are exercised for real.
const CDN_HOSTS = /^https:\/\/cdnjs\.cloudflare\.com\//;

const test = base.test.extend({
  // Playwright requires an object pattern as the first fixture argument.
  cdnCache: [async ({}, use) => { // jshint ignore:line
    await use(new Map());
  }, { scope: 'worker' }],

  // Records console errors and uncaught exceptions; every test fails if any
  // were seen, unless it opts out via `pageErrors.allow(regex)`.
  pageErrors: [async ({ page }, use) => {
    const errors = [];
    const allowed = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push('console.error: ' + msg.text());
      }
    });
    page.on('pageerror', (err) => {
      errors.push('uncaught: ' + (err.stack || err.message));
    });
    page.on('requestfailed', (req) => {
      if (!BLOCKED_HOSTS.some((re) => re.test(req.url()))) {
        errors.push('request failed: ' + req.url() + ' ' + (req.failure() || {}).errorText);
      }
    });
    await use({
      list: errors,
      allow: (re) => allowed.push(re)
    });
    const unexpected = errors.filter((e) => !allowed.some((re) => re.test(e)));
    base.expect(unexpected, 'console errors / uncaught exceptions on the page').toEqual([]);
  }, { auto: true }],

  page: async ({ page, cdnCache }, use) => {
    await page.route(CDN_HOSTS, async (route) => {
      const url = route.request().url();
      let cached = cdnCache.get(url);
      if (!cached) {
        const response = await route.fetch();
        cached = {
          status: response.status(),
          headers: response.headers(),
          body: await response.body()
        };
        if (cached.status === 200) {
          cdnCache.set(url, cached);
        }
      }
      await route.fulfill(cached);
    });
    for (const host of BLOCKED_HOSTS) {
      await page.route(host, (route) => route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: ''
      }));
    }
    await use(page);
  }
});

const expect = base.expect;

// Navigate to the page and wait until it is fully wired up: jQuery ready
// handler ran, the beautifier module was loaded via requirejs and the
// version number was fetched.
async function openPage(page, query) {
  await page.goto(query ? '/?' + query : '/');
  await page.waitForFunction(() => window.the && window.the.beautifier);
  await expect(page.locator('#version-number')).toHaveText(/^\(v\d+\.\d+\.\d+.*\)$/);
}

function editor(page) {
  return page.locator(EDITOR_SELECTOR);
}

// Returns the full text of the editor (or the plain textarea in
// ?without-codemirror mode).
function editorText(page) {
  return page.evaluate(() => {
    var ed = window.the && window.the.editor;
    if (ed) {
      return ed.view.state.doc.toString();
    }
    return document.getElementById('source').value;
  });
}

// Returns the currently selected text in the editor.
function editorSelection(page) {
  return page.evaluate(() => {
    var ed = window.the && window.the.editor;
    if (ed) {
      var state = ed.view.state;
      var sel = state.selection.main;
      return state.sliceDoc(sel.from, sel.to);
    }
    var ta = document.getElementById('source');
    return ta.value.substring(ta.selectionStart, ta.selectionEnd);
  });
}

// Returns the editor's syntax mode: 'javascript' | 'css' | 'htmlmixed'.
// Checks that the mode the facade reports is also the language CodeMirror
// actually uses for the document.
function editorMode(page) {
  return page.evaluate(() => {
    var ed = window.the && window.the.editor;
    if (!ed) {
      return null;
    }
    var languages = { javascript: 'javascript', css: 'css', htmlmixed: 'html' };
    var mode = ed.getMode();
    var actual = ed.view.state.facet(window.BeautifierEditor.language).name;
    if (languages[mode] !== actual) {
      throw new Error('editor mode ' + mode + ' but CodeMirror language is ' + actual);
    }
    return mode;
  });
}

// Whether the editor uses its dark theme, as reported by CodeMirror.
function editorIsDark(page) {
  return page.evaluate(() => window.the.editor.view.state.facet(window.BeautifierEditor.darkTheme));
}

// Replaces the editor content the way a user would: focus the editor, select
// all, then insert the text (as a paste/IME insertion would).
async function setEditorText(page, text) {
  const textarea = page.locator('#source');
  if (await editor(page).count()) {
    await editor(page).click();
    await page.locator(EDITOR_INPUT_SELECTOR).first().focus();
  } else {
    await textarea.click();
  }
  await page.keyboard.press('ControlOrMeta+A');
  if (text === '') {
    await page.keyboard.press('Delete');
  } else {
    await page.keyboard.insertText(text);
  }
  await expect.poll(() => editorText(page)).toBe(text);
}

// Click the "Beautify Code" button and wait for the handler to complete.
async function clickBeautify(page) {
  await page.locator('button.submit').click();
  await page.waitForFunction(() => !window.the.beautify_in_progress);
}

// The options object the page last passed to the beautifier, as displayed in
// the "Your Selected Options (JSON)" box.
async function selectedOptions(page) {
  const json = await page.locator('#options-selected').inputValue();
  return JSON.parse(json);
}

// Expected output computed by the library in node for the given language and
// the exact options the page used.
function expected(language, source, opts) {
  return beautifier[language](source, opts);
}

module.exports = {
  test,
  expect,
  beautifier,
  DEFAULT_TEXT,
  EDITOR_SELECTOR,
  EDITOR_INPUT_SELECTOR,
  LINE_NUMBER_SELECTOR,
  tokenSelector,
  openPage,
  editor,
  editorText,
  editorSelection,
  editorMode,
  editorIsDark,
  setEditorText,
  clickBeautify,
  selectedOptions,
  expected
};
