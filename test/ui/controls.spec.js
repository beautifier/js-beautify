const fs = require('fs');
const {
  test, expect, DEFAULT_TEXT, EDITOR_SELECTOR, EDITOR_INPUT_SELECTOR, openPage, editor, editorText,
  editorSelection, editorIsDark, setEditorText, clickBeautify, expected, tokenSelector
} = require('./fixtures');

const LIGHT_BACKGROUND = 'rgb(255, 255, 255)';
const DARK_BACKGROUND = 'rgb(43, 43, 43)'; // #2b2b2b, as CodeMirror 5's darcula theme
const LIGHT_KEYWORD = 'rgb(119, 0, 136)'; // #708, as CodeMirror 5's default theme
const DARK_KEYWORD = 'rgb(204, 120, 50)'; // #cc7832, as CodeMirror 5's darcula theme

function cssProperty(locator, name) {
  return locator.evaluate((el, name) => getComputedStyle(el)[name], name);
}

async function expectEditorTheme(page, dark) {
  expect(await editorIsDark(page)).toBe(dark);
  await expect.poll(() => cssProperty(editor(page), 'backgroundColor'))
    .toBe(dark ? DARK_BACKGROUND : LIGHT_BACKGROUND);
}

test.describe('buttons', () => {
  test('Clear empties the editor', async ({ page }) => {
    await openPage(page);
    expect(await editorText(page)).toBe(DEFAULT_TEXT);
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect.poll(() => editorText(page)).toBe('');
  });

  test('Select All selects the whole editor content', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, 'a();\nb();\nc();');
    await page.keyboard.press('ArrowDown'); // collapse selection
    await page.getByRole('button', { name: 'Select All' }).click();
    await expect.poll(() => editorSelection(page)).toBe('a();\nb();\nc();');
  });

  test('Copy to Clipboard copies the editor content', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPage(page);
    await setEditorText(page, 'copy_me(1, 2);');
    await page.getByRole('button', { name: 'Copy to Clipboard' }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('copy_me(1, 2);');
    // The temporary textarea used for copying is removed again.
    await expect(page.locator('body > textarea')).toHaveCount(0);
  });

  test('Download saves the editor content with a language-specific name', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, 'a{color:red}');
    await page.locator('#language').selectOption('css');
    await expect.poll(() => editorText(page)).toBe('a {\n    color: red\n}');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('beautified.css');
    const file = await download.path();
    expect(fs.readFileSync(file, 'utf8')).toBe('a {\n    color: red\n}');
  });

  test('choosing a file loads it into the editor', async ({ page }) => {
    await openPage(page);
    const content = 'function fromFile(){return "ok"}';
    await page.locator('input[type=file]').setInputFiles({
      name: 'input.js',
      mimeType: 'text/javascript',
      buffer: Buffer.from(content)
    });
    await expect.poll(() => editorText(page)).toBe(content);
    await clickBeautify(page);
    expect(await editorText(page)).toBe(expected('js', content, { indent_size: 4 }));
  });

  // The "Report a problem" button lives in a container hidden by CSS, so the
  // handler is invoked directly.
  test('"Report a problem" opens a prefilled GitHub issue', async ({ page, context }) => {
    await context.route('https://github.com/**', (route) => route.fulfill({ status: 200, body: 'ok' }));
    await openPage(page);
    await setEditorText(page, 'if(a){b()}');
    await clickBeautify(page);
    const popupPromise = page.waitForEvent('popup');
    await page.evaluate(() => submitIssue());
    const popup = await popupPromise;
    const url = new URL(popup.url());
    expect(url.origin + url.pathname).toBe('https://github.com/beautifier/js-beautify/issues/new');
    const body = url.searchParams.get('body');
    expect(body).toContain('if(a){b()}');
    expect(body).toContain('if (a) {\n    b()\n}');
    expect(body).toContain('Beautify JavaScript');
    expect(body).toContain('"indent_size": "4"');
  });
});

test.describe('dark mode', () => {
  test('toggle switches editor theme, page style and logo', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openPage(page);
    const logo = page.locator('.logo img');
    await setEditorText(page, 'var a = 1;');
    const keyword = editor(page).locator(tokenSelector('keyword'));
    await expect(page.locator('body')).not.toHaveClass(/dark-mode/);
    await expectEditorTheme(page, false);
    expect(await cssProperty(keyword, 'color')).toBe(LIGHT_KEYWORD);
    await expect(logo).toHaveAttribute('src', 'web/banner-light.svg');

    await page.locator('#theme-toggle-label').click();
    await expect(page.locator('#theme-toggle-btn')).toBeChecked();
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    await expectEditorTheme(page, true);
    expect(await cssProperty(keyword, 'color')).toBe(DARK_KEYWORD);
    await expect(logo).toHaveAttribute('src', 'web/banner-dark.svg');

    await page.locator('#theme-toggle-label').click();
    await expect(page.locator('#theme-toggle-btn')).not.toBeChecked();
    await expect(page.locator('body')).not.toHaveClass(/dark-mode/);
    await expectEditorTheme(page, false);
    expect(await cssProperty(keyword, 'color')).toBe(LIGHT_KEYWORD);
    await expect(logo).toHaveAttribute('src', 'web/banner-light.svg');
    // Content is kept when switching themes.
    expect(await editorText(page)).toBe('var a = 1;');
  });

  test('switch is keyboard accessible, named "Dark Mode" and shows focus', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openPage(page);
    const toggle = page.getByRole('checkbox', { name: 'Dark Mode' });
    await expect(toggle).toHaveCount(1);
    await expect(toggle).not.toBeChecked();

    // Reachable with Tab. (The editor has focus on load and keeps Tab, so start from the top of the page.)
    await page.evaluate(() => document.activeElement.blur());
    for (let i = 0; i < 50 && !(await toggle.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(toggle).toBeFocused();

    // A visible outline is drawn around the slider on keyboard focus.
    const slider = page.locator('#theme-toggle-slider');
    await expect.poll(() => cssProperty(slider, 'outlineStyle')).toBe('solid');
    expect(parseFloat(await cssProperty(slider, 'outlineWidth'))).toBeGreaterThanOrEqual(2);

    // Space toggles the theme.
    await page.keyboard.press('Space');
    await expect(toggle).toBeChecked();
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    await expectEditorTheme(page, true);
    await expect(slider).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Space');
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('body')).not.toHaveClass(/dark-mode/);
  });

  test('follows prefers-color-scheme: dark on load', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPage(page);
    await expect(page.locator('#theme-toggle-btn')).toBeChecked();
    await expect(page.locator('body')).toHaveClass(/dark-mode/);
    await expectEditorTheme(page, true);
    await expect(page.locator('.logo img')).toHaveAttribute('src', 'web/banner-dark.svg');
  });
});

test.describe('editor search', () => {
  test('ctrl/cmd+f opens the search panel and finds matches', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, 'foo();\nbar();\nfoo(bar);');
    await page.keyboard.press('ControlOrMeta+f');
    const panel = editor(page).locator('.cm-search');
    await expect(panel).toBeVisible();
    const field = panel.locator('input[name=search]');
    await expect(field).toBeFocused();
    await field.pressSequentially('bar'); // the panel updates on keyup
    await expect(editor(page).locator('.cm-searchMatch')).toHaveCount(2);
    // Enter selects the next match.
    await field.press('Enter');
    await expect.poll(() => editorSelection(page)).toBe('bar');
    // Escape closes the panel and returns focus to the editor; the document
    // is not modified by searching.
    await field.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(page.locator(EDITOR_INPUT_SELECTOR)).toBeFocused();
    expect(await editorText(page)).toBe('foo();\nbar();\nfoo(bar);');
  });

  test('the search panel follows the dark theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPage(page);
    await setEditorText(page, 'foo();');
    await page.keyboard.press('ControlOrMeta+f');
    const panels = editor(page).locator('.cm-panels');
    await expect(panels).toBeVisible();
    expect(await cssProperty(panels, 'backgroundColor')).toBe('rgb(49, 51, 53)'); // #313335
  });
});

test.describe('settings persistence', () => {
  test('options are saved to cookies and restored on reload', async ({ page, context }) => {
    await openPage(page);
    await page.locator('#tabsize').selectOption('2');
    await page.locator('#brace-style').selectOption('end-expand');
    await page.locator('#max-preserve-newlines').selectOption('1');
    await page.locator('#wrap-line-length').selectOption('80');
    await page.locator('#language').selectOption('css');
    await page.locator('#comma-first').check();
    await page.locator('#space-before-conditional').uncheck();
    await page.locator('#additional-options').fill('{"indent_level": 0}');
    await clickBeautify(page);

    const cookies = Object.fromEntries((await context.cookies()).map((c) => [c.name, c.value]));
    expect(cookies).toMatchObject({
      'tabsize': '2',
      'brace-style': 'end-expand',
      'max-preserve-newlines': '1',
      'wrap-line-length': '80',
      'language': 'css',
      'comma-first': 'on',
      'space-before-conditional': 'off',
      'e4x': 'off'
    });
    expect(decodeURIComponent(cookies['additional-options'])).toBe('{"indent_level": 0}');

    await openPage(page);
    await expect(page.locator('#tabsize')).toHaveValue('2');
    await expect(page.locator('#brace-style')).toHaveValue('end-expand');
    await expect(page.locator('#max-preserve-newlines')).toHaveValue('1');
    await expect(page.locator('#wrap-line-length')).toHaveValue('80');
    await expect(page.locator('#language')).toHaveValue('css');
    await expect(page.locator('#comma-first')).toBeChecked();
    await expect(page.locator('#space-before-conditional')).not.toBeChecked();
    await expect(page.locator('#e4x')).not.toBeChecked();
    await expect(page.locator('#additional-options')).toHaveValue('{"indent_level": 0}');
  });
});

test.describe('plain textarea mode (?without-codemirror)', () => {
  test('uses a plain textarea that can beautify', async ({ page }) => {
    await openPage(page, 'without-codemirror');
    await expect(page.locator(EDITOR_SELECTOR)).toHaveCount(0);
    expect(await page.evaluate(() => the.editor)).toBeNull();
    const source = page.locator('#source');
    await expect(source).toBeVisible();
    await expect(source).toHaveValue(DEFAULT_TEXT);

    // Sample text is cleared on focus and restored on blur when left empty.
    await source.click();
    await expect(source).toHaveValue('');
    await page.locator('h2', { hasText: 'Options' }).click();
    await expect(source).toHaveValue(DEFAULT_TEXT);

    await source.fill('if(a){b()}');
    await clickBeautify(page);
    await expect(source).toHaveValue('if (a) {\n    b()\n}');
    expect(await editorText(page)).toBe('if (a) {\n    b()\n}');

    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(source).toHaveValue('');
  });

  test('keyboard focus clears the sample text and blur restores it', async ({ page }) => {
    await openPage(page, 'without-codemirror');
    const source = page.locator('#source');
    await expect(source).toHaveValue(DEFAULT_TEXT);
    await source.focus();
    await expect(source).toHaveValue('');
    await source.blur();
    await expect(source).toHaveValue(DEFAULT_TEXT);
    // Text the user typed is kept on blur.
    await source.focus();
    await page.keyboard.type('x=1');
    await source.blur();
    await expect(source).toHaveValue('x=1');
  });

  test('ctrl+enter beautifies the textarea', async ({ page }) => {
    await openPage(page, 'without-codemirror');
    const source = page.locator('#source');
    await source.fill('if(a){b()}');
    await source.press('Control+Enter');
    await expect(source).toHaveValue('if (a) {\n    b()\n}');
  });

  test('Select All, Copy and Clear work on the textarea', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPage(page, 'without-codemirror');
    const source = page.locator('#source');
    await source.fill('a();\nb();');
    await page.getByRole('button', { name: 'Select All' }).click();
    await expect.poll(() => editorSelection(page)).toBe('a();\nb();');

    await page.getByRole('button', { name: 'Copy to Clipboard' }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('a();\nb();');

    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(source).toHaveValue('');
    // Clear moves focus to the textarea without restoring the sample text.
    await expect(source).toBeFocused();
    await expect(source).toHaveValue('');
  });
});

test.describe('in-page test runner', () => {
  // The "Run the tests" link lives in a container hidden by CSS, so its
  // handler (which uses $.when/$.getScript) is invoked directly.
  test('run_tests() runs the library test suite in the browser', async ({ page }) => {
    test.slow();
    await openPage(page);
    await page.evaluate(() => run_tests());
    await expect.poll(() => page.$eval('#testresults', (el) => el.textContent), { timeout: 30000 })
      .toMatch(/(All\s\d+\stests\spassed|\d+\stests\sfailed)\.$/);
    expect(await page.$eval('#testresults', (el) => getComputedStyle(el).display)).not.toBe('none');
    const results = (await page.$eval('#testresults', (el) => el.textContent)).replace(/\u00a0/g, ' ');
    // Pre-existing failure on main, unrelated to the page: one
    // P_A_C_K_E_R.run_tests() case (non-ASCII packed string) fails in the
    // browser. That suite is not run by the node/python CI.
    const KNOWN_FAILURES = ['P_A_C_K_E_R.unpack'];
    const failed = [...results.matchAll(/==== (\S+) =+/g)].map((m) => m[1]);
    expect(failed.filter((name) => !KNOWN_FAILURES.includes(name))).toEqual([]);
  });
});
