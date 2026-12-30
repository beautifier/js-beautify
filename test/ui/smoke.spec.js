const {
  test, expect, DEFAULT_TEXT, LINE_NUMBER_SELECTOR, tokenSelector, openPage, editor, editorText,
  editorMode, setEditorText
} = require('./fixtures');

test.describe('page load', () => {
  test('loads without console errors or uncaught exceptions', async ({ page, pageErrors }) => {
    await openPage(page);
    await expect(page).toHaveTitle('Online JavaScript beautifier');
    // Third-party libraries loaded from the CDN.
    expect(await page.evaluate(() => typeof window.jQuery)).toBe('function');
    // jQuery registers itself as an AMD module when a loader is present, but
    // must still expose the `$` global the page scripts use.
    expect(await page.evaluate(() => window.$ === window.jQuery)).toBe(true);
    expect(await page.evaluate(() => typeof window.Cookies)).toBe('object');
    // Code editor bundle built from web/src/editor.js.
    expect(await page.evaluate(() => typeof window.BeautifierEditor.fromTextArea)).toBe('function');
    // Unpackers loaded from js/lib/unpackers.
    expect(await page.evaluate(() => [typeof P_A_C_K_E_R, typeof Urlencoded,
      typeof JavascriptObfuscator, typeof MyObfuscate
    ])).toEqual(['object', 'object', 'object', 'object']);
    // Beautifier module exposes the three beautifiers.
    expect(await page.evaluate(() => [typeof the.beautifier.js, typeof the.beautifier.css,
      typeof the.beautifier.html
    ])).toEqual(['function', 'function', 'function']);
    expect(pageErrors.list).toEqual([]);
  });

  test('shows the version from package.json', async ({ page }) => {
    await openPage(page);
    const version = require('../../package.json').version;
    await expect(page.locator('#version-number')).toHaveText('(v' + version + ')');
  });

  test('defaults: language js, 4 space indent, collapse braces', async ({ page }) => {
    await openPage(page);
    await expect(page.locator('#language')).toHaveValue('js');
    await expect(page.locator('#tabsize')).toHaveValue('4');
    await expect(page.locator('#brace-style')).toHaveValue('collapse');
    await expect(page.locator('#max-preserve-newlines')).toHaveValue('5');
    await expect(page.locator('#wrap-line-length')).toHaveValue('0');
    await expect(page.locator('#indent-scripts')).toHaveValue('normal');
    await expect(page.locator('#wrap-attributes')).toHaveValue('auto');
    await expect(page.locator('#space-before-conditional')).toBeChecked();
    await expect(page.locator('#e4x')).not.toBeChecked();
    await expect(page.locator('#additional-options')).toHaveValue('{}');
  });
});

test.describe('code editor', () => {
  test('is rendered in place of the textarea and holds the sample text', async ({ page }) => {
    await openPage(page);
    await expect(editor(page)).toBeVisible();
    await expect(editor(page)).toHaveCount(1);
    await expect(page.locator('#source')).toBeHidden();
    expect(await editorText(page)).toBe(DEFAULT_TEXT);
    expect(await editorMode(page)).toBe('javascript');
    // Line numbers are enabled.
    await expect(page.locator(LINE_NUMBER_SELECTOR).filter({ hasText: /^3$/ }).first()).toBeVisible();
  });

  test('clicking the editor clears the sample text', async ({ page }) => {
    await openPage(page);
    await editor(page).click();
    await expect.poll(() => editorText(page)).toBe('');
  });

  test('is editable by typing', async ({ page }) => {
    await openPage(page);
    await editor(page).click();
    await page.keyboard.type('var answer = 42;');
    await expect.poll(() => editorText(page)).toBe('var answer = 42;');
    // Syntax highlighting is applied to typed code.
    await expect(editor(page).locator(tokenSelector('keyword'))).toHaveText('var');
    await expect(editor(page).locator(tokenSelector('number'))).toHaveText('42');
  });

  test('is editable by pasting / inserting text', async ({ page }) => {
    await openPage(page);
    const text = 'function f(){return 1}\nf();';
    await setEditorText(page, text);
    expect(await editorText(page)).toBe(text);
  });
});
