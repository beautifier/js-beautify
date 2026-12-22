const {
  test, expect, openPage, editor, editorText, editorMode, setEditorText, clickBeautify,
  selectedOptions, expected, tokenSelector
} = require('./fixtures');

const UGLY_JS = "var a=1;function foo(x,y){if(x){return y}else{while(y<10){y++}return [1,2,3].map(function(v){return v*2})}}";
const UGLY_CSS = 'a{color:red;background:blue}.b,.c>d{margin:0 auto;padding:1px}';
const UGLY_HTML = '<div><p class="x" id="y">Hello <b>world</b></p><ul><li>one</li><li>two</li></ul>' +
  '<script>var a=1;if(a){a++}</script></div>';

test.describe('beautify', () => {
  test('beautify button formats JavaScript like the library', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_JS);
    await clickBeautify(page);
    const out = await editorText(page);
    expect(out).toBe(expected('js', UGLY_JS, await selectedOptions(page)));
    expect(out).toBe(expected('js', UGLY_JS, { indent_size: 4 }));
    expect(out).toContain('function foo(x, y) {\n    if (x) {\n        return y\n    } else {');
    // The "report a problem" prompt is shown (via jQuery .show()) after
    // beautifying. Its container is hidden by CSS, so check its own display.
    await expect.poll(() => page.$eval('#open-issue', (el) => getComputedStyle(el).display))
      .not.toBe('none');
  });

  test('ctrl/cmd+enter beautifies', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_JS);
    await page.keyboard.press('Control+Enter');
    await expect.poll(() => editorText(page)).toBe(expected('js', UGLY_JS, { indent_size: 4 }));
  });

  test('ctrl/cmd+enter in the editor is not handled by the editor itself', async ({ page }) => {
    await openPage(page);
    const src = 'a();\nb();';
    await setEditorText(page, src);
    // Put the cursor at the end of the first line, then record the editor
    // content seen by beautify(): CodeMirror's default Mod-Enter binding
    // (insert blank line) must not run first.
    await page.keyboard.press('ControlOrMeta+Home');
    await page.keyboard.press('End');
    await page.evaluate(() => {
      var original = window.beautify;
      window.seenByBeautify = [];
      window.beautify = function() {
        window.seenByBeautify.push(the.editor.getValue());
        return original.apply(this, arguments);
      };
    });
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect.poll(() => page.evaluate(() => window.seenByBeautify)).toEqual([src]);
    expect(await editorText(page)).toBe('a();\nb();');
  });

  test('beautifying can be undone in the editor', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_JS);
    await clickBeautify(page);
    expect(await editorText(page)).toBe(expected('js', UGLY_JS, { indent_size: 4 }));
    await page.locator('.cm-content').focus();
    await page.keyboard.press('ControlOrMeta+Z');
    await expect.poll(() => editorText(page)).toBe(UGLY_JS);
  });

  test('cmd(meta)+enter beautifies', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_JS);
    await page.keyboard.press('Meta+Enter');
    await expect.poll(() => editorText(page)).toBe(expected('js', UGLY_JS, { indent_size: 4 }));
  });

  test('beautifying the sample text', async ({ page }) => {
    await openPage(page);
    await clickBeautify(page);
    const out = await editorText(page);
    expect(out).toContain("if ('this_is' == /an_example/) {\n    of_beautifier();\n} else {");
  });

  test('the selected options box reflects the UI controls', async ({ page }) => {
    await openPage(page);
    await clickBeautify(page);
    const opts = await selectedOptions(page);
    expect(opts).toMatchObject({
      indent_size: '4',
      indent_char: ' ',
      max_preserve_newlines: '5',
      preserve_newlines: true,
      keep_array_indentation: false,
      break_chained_methods: false,
      indent_scripts: 'normal',
      wrap_attributes: 'auto',
      brace_style: 'collapse',
      space_before_conditional: true,
      unescape_strings: false,
      jslint_happy: false,
      end_with_newline: false,
      wrap_line_length: '0',
      indent_inner_html: false,
      comma_first: false,
      e4x: false,
      indent_empty_lines: false
    });
  });
});

test.describe('options', () => {
  test('changing indent size re-beautifies with that indent', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_JS);
    // Changing any <select> triggers a beautify by itself.
    await page.locator('#tabsize').selectOption('2');
    await expect.poll(() => editorText(page)).toBe(expected('js', UGLY_JS, { indent_size: 2 }));
    expect(await editorText(page)).toContain('\n  if (x) {\n    return y\n');
    expect((await selectedOptions(page)).indent_size).toBe('2');

    await page.locator('#tabsize').selectOption('1');
    await expect.poll(() => editorText(page)).toContain('\n\tif (x) {\n\t\treturn y\n');
    expect(await editorText(page)).toBe(expected('js', UGLY_JS, await selectedOptions(page)));
    expect((await selectedOptions(page)).indent_char).toBe('\t');
  });

  test('changing brace style re-beautifies', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_JS);
    await page.locator('#brace-style').selectOption('expand');
    await expect.poll(() => editorText(page)).toContain('function foo(x, y)\n{\n    if (x)\n    {');
    const opts = await selectedOptions(page);
    expect(opts.brace_style).toBe('expand');
    expect(await editorText(page)).toBe(expected('js', UGLY_JS, opts));
  });

  test('preserve inline braces checkbox appends to brace_style', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, 'if(a){b()}');
    await page.locator('#brace-preserve-inline').check();
    await expect.poll(async () => (await selectedOptions(page).catch(() => ({}))).brace_style)
      .toBe('collapse,preserve-inline');
  });

  test('checkboxes re-beautify (space before conditional, jslint happy)', async ({ page }) => {
    await openPage(page);
    const src = 'if(x){y()}var f=function(){};';
    await setEditorText(page, src);
    await page.locator('#space-before-conditional').uncheck();
    await expect.poll(() => editorText(page)).toContain('if(x) {');

    await page.locator('#jslint-happy').check();
    await expect.poll(() => editorText(page)).toContain('function () {}');
    const opts = await selectedOptions(page);
    expect(opts).toMatchObject({ space_before_conditional: false, jslint_happy: true });
    expect(await editorText(page)).toBe(expected('js', src, opts));
  });

  test('wrap line length select wraps output', async ({ page }) => {
    await openPage(page);
    const src = 'var x = [aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeee, ffffffffff, gggggggggg];';
    await setEditorText(page, src);
    await page.locator('#wrap-line-length').selectOption('40');
    await expect.poll(async () => (await editorText(page)).split('\n').length).toBeGreaterThan(1);
    expect(await editorText(page)).toBe(expected('js', src, await selectedOptions(page)));
  });

  test('additional JSON settings are applied', async ({ page }) => {
    await openPage(page);
    const src = 'foo(a,b);';
    await setEditorText(page, src);
    await page.locator('#additional-options').fill('{"space_in_paren": true}');
    await clickBeautify(page);
    expect(await editorText(page)).toBe('foo( a, b );');
    expect((await selectedOptions(page)).space_in_paren).toBe(true);
    await expect(page.locator('#additional-options-error')).toBeHidden();
  });

  test('editing additional JSON settings re-beautifies on change', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, 'foo(a,b);');
    await page.locator('#additional-options').fill('{"space_in_paren": true}');
    // The textarea's change event fires when it loses focus.
    await page.locator('#additional-options').press('Tab');
    await expect.poll(() => editorText(page)).toBe('foo( a, b );');
    expect((await selectedOptions(page)).space_in_paren).toBe(true);
  });

  test('invalid additional JSON shows an error', async ({ page }) => {
    await openPage(page);
    await page.locator('#additional-options').fill('{not json');
    await clickBeautify(page);
    await expect(page.locator('#additional-options-error')).toBeVisible();
    // Fixing it hides the error again.
    await page.locator('#additional-options').fill('{}');
    await clickBeautify(page);
    await expect(page.locator('#additional-options-error')).toBeHidden();
  });
});

test.describe('languages', () => {
  test('CSS: language selector switches beautifier and editor mode', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_CSS);
    await page.locator('#language').selectOption('css');
    await expect.poll(() => editorText(page)).toBe(expected('css', UGLY_CSS, { indent_size: 4 }));
    expect(await editorText(page)).toContain('a {\n    color: red;\n    background: blue\n}');
    expect(await editorMode(page)).toBe('css');
    await expect(editor(page).locator(tokenSelector('propertyName')).first()).toHaveText('color');
    // The `a` type selector is highlighted as a tag name.
    await expect(editor(page).locator(tokenSelector('tagName')).first()).toHaveText('a');

    await page.locator('#tabsize').selectOption('2');
    await expect.poll(() => editorText(page)).toContain('a {\n  color: red;');
    expect(await editorText(page)).toBe(expected('css', UGLY_CSS, await selectedOptions(page)));
  });

  test('HTML: language selector switches beautifier and editor mode', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_HTML);
    await page.locator('#language').selectOption('html');
    await expect.poll(() => editorText(page)).toBe(expected('html', UGLY_HTML, await selectedOptions(page)));
    expect(await editorText(page)).toContain('<div>\n    <p class="x" id="y">Hello <b>world</b></p>');
    expect(await editorMode(page)).toBe('htmlmixed');
    await expect(editor(page).locator(tokenSelector('tagName')).first()).toHaveText('div');
    await expect(editor(page).locator(tokenSelector('attributeName')).first()).toHaveText('class');
    // Embedded <script> content is highlighted as JavaScript.
    await expect(editor(page).locator(tokenSelector('keyword'))).toHaveText(['var', 'if']);
  });

  test('switching back to JavaScript restores the JavaScript mode', async ({ page }) => {
    await openPage(page);
    await page.locator('#language').selectOption('css');
    await expect.poll(() => editorMode(page)).toBe('css');
    await page.locator('#language').selectOption('js');
    await expect.poll(() => editorMode(page)).toBe('javascript');
    await setEditorText(page, 'var a = 1;');
    await expect(editor(page).locator(tokenSelector('keyword'))).toHaveText('var');
  });

  test('HTML: script indentation and attribute wrapping options', async ({ page }) => {
    await openPage(page);
    await setEditorText(page, UGLY_HTML);
    await page.locator('#language').selectOption('html');
    await page.locator('#wrap-attributes').selectOption('force');
    await expect.poll(async () => (await selectedOptions(page)).wrap_attributes).toBe('force');
    expect(await editorText(page)).toContain('<p class="x"\n');

    await page.locator('#indent-scripts').selectOption('keep');
    await expect.poll(async () => (await selectedOptions(page)).indent_scripts).toBe('keep');
    expect(await editorText(page)).toBe(expected('html', UGLY_HTML, await selectedOptions(page)));
  });

  test('JS: detect packers unpacks urlencoded input', async ({ page }) => {
    await openPage(page);
    await page.locator('#detect-packers').check();
    await setEditorText(page, 'var%20a%3D1%3Bif(a)%7Bb()%7D');
    await clickBeautify(page);
    expect(await editorText(page)).toBe('var a = 1;\nif (a) {\n    b()\n}');
  });
});
