// Code editor for the beautifier.io web page (index.html), built on
// CodeMirror 6.
//
// CodeMirror 6 is distributed as ES modules only, so this file is bundled by
// webpack (see webpack.config.js) into js/lib/web/editor.js. The bundle
// exposes one small global, `BeautifierEditor`, so that the page scripts in
// web/*.js (plain ES3-style scripts using jQuery) do not need a module loader.
//
//   var editor = BeautifierEditor.fromTextArea(textarea, options);
//     options: lineNumbers (default true), mode (default 'javascript'), dark
//   editor.getValue() / setValue(text) / getSelection()
//   editor.selectAll() / focus()
//   editor.setMode('javascript' | 'css' | 'htmlmixed') / getMode()
//   editor.setDark(bool) / isDark()
//   editor.getWrapperElement()  - the editor's root DOM element
//   editor.view                 - the underlying CodeMirror EditorView
//
// To keep the bundle small only the CodeMirror features the page used with
// CodeMirror 5 are included: line numbers, undo history, the default key
// bindings, search (Ctrl/Cmd-F) and JavaScript / CSS / HTML highlighting.
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  drawSelection,
  highlightSpecialChars
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting, indentOnInput, language as languageFacet } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { classHighlighter, tagHighlighter, tags as t } from '@lezer/highlight';
import { javascriptLanguage } from '@codemirror/lang-javascript';
import { cssLanguage } from '@codemirror/lang-css';
import { htmlLanguage } from '@codemirror/lang-html';

// Only the language definitions (parsing, highlighting, indentation) are
// used, not the full language support packages: the page has no
// autocompletion, and CodeMirror 5's htmlmixed mode did not auto-close tags.
// htmlLanguage highlights embedded <script> and <style> content.
var MODES = {
  javascript: javascriptLanguage,
  css: cssLanguage,
  htmlmixed: htmlLanguage
};

// Colours follow the CodeMirror 5 default theme the page used before.
var lightHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#708' },
  { tag: [t.atom, t.bool, t.null], color: '#219' },
  { tag: t.number, color: '#164' },
  { tag: [t.definition(t.variableName), t.function(t.definition(t.variableName))], color: '#00f' },
  { tag: [t.typeName, t.className], color: '#085' },
  { tag: t.comment, color: '#a50' },
  { tag: t.string, color: '#a11' },
  { tag: [t.regexp, t.special(t.string), t.escape], color: '#f50' },
  { tag: [t.meta, t.documentMeta], color: '#555' },
  { tag: t.labelName, color: '#30a' },
  // CodeMirror 5 styled a tag's angle brackets like the tag name.
  { tag: [t.tagName, t.angleBracket], color: '#170' },
  { tag: t.attributeName, color: '#00c' },
  { tag: [t.link, t.url], color: '#00c', textDecoration: 'underline' },
  { tag: t.heading, color: 'blue', fontWeight: 'bold' },
  { tag: t.invalid, color: '#f00' }
]);

// Colours follow the CodeMirror 5 "darcula" theme the page used before.
var darkHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#cc7832', fontWeight: 'bold' },
  { tag: [t.atom, t.bool, t.null], color: '#cc7832' },
  { tag: t.number, color: '#6897bb' },
  { tag: [t.definition(t.variableName), t.function(t.definition(t.variableName))], color: '#a9b7c6', fontStyle: 'italic' },
  { tag: [t.typeName, t.className], color: '#aabbcc', fontWeight: 'bold' },
  { tag: t.propertyName, color: '#ffc66d' },
  { tag: t.comment, color: '#61a151', fontStyle: 'italic' },
  { tag: [t.string, t.regexp, t.special(t.string)], color: '#6a8759' },
  { tag: [t.meta, t.documentMeta], color: '#bbb529' },
  { tag: [t.labelName, t.escape], color: '#ff9e59' },
  { tag: [t.tagName, t.angleBracket], color: '#629755', fontWeight: 'bold', fontStyle: 'italic', textDecoration: 'underline' },
  { tag: t.attributeName, color: '#6897bb' },
  { tag: [t.link, t.url], color: '#cc7832' },
  { tag: t.invalid, color: '#bc3f3c' }
]);

// Stable `tok-*` class names on highlighted tokens (e.g. tok-keyword),
// independent of the colour theme. classHighlighter has no classes for tag
// and attribute names, so add those.
var tokenClasses = [
  syntaxHighlighting(classHighlighter),
  syntaxHighlighting(tagHighlighter([
    { tag: t.tagName, class: 'tok-tagName' },
    { tag: t.attributeName, class: 'tok-attributeName' }
  ]))
];

var MONO_FONTS = 'Consolas, Menlo, Monaco, "Lucida Console", "Liberation Mono", "DejaVu Sans Mono", ' +
  '"Bitstream Vera Sans Mono", "Courier New", monospace, serif';

// Layout shared by both themes. The page stylesheet (web/common-style.css)
// sets the border, height and font size of .cm-editor.
var baseTheme = EditorView.theme({
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto', lineHeight: '1.25' },
  '.cm-content': { padding: '4px 0' },
  '.cm-line': { padding: '0 4px' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 3px 0 5px', minWidth: '20px', boxSizing: 'content-box' }
});

var lightTheme = [
  EditorView.theme({
    '&': { color: 'black', backgroundColor: 'white' },
    '.cm-scroller': { fontFamily: 'monospace' },
    '.cm-gutters': { backgroundColor: '#f7f7f7', color: '#999', borderRight: '1px solid #ddd' },
    '.cm-cursor': { borderLeftColor: 'black' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { backgroundColor: '#d7d4f0' },
    '.cm-selectionBackground': { backgroundColor: '#d9d9d9' }
  }, { dark: false }),
  syntaxHighlighting(lightHighlight)
];

var darkTheme = [
  EditorView.theme({
    '&': { color: '#a9b7c6', backgroundColor: '#2b2b2b' },
    '.cm-scroller': { fontFamily: MONO_FONTS },
    '.cm-gutters': { backgroundColor: '#313335', color: '#606366', borderRight: '1px solid #313335' },
    '.cm-cursor': { borderLeftColor: '#dddddd' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: '#214283'
    },
    '.cm-searchMatch': { backgroundColor: 'rgba(50, 89, 48, .7)', outline: 'none' },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: '#214283' },
    '.cm-panels': { backgroundColor: '#313335', color: '#a9b7c6' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid #4c4e52' },
    '.cm-panels.cm-panels-bottom': { borderTop: '1px solid #4c4e52' },
    '.cm-textfield': { backgroundColor: '#2b2b2b', color: '#a9b7c6', borderColor: '#4c4e52' }
  }, { dark: true }),
  syntaxHighlighting(darkHighlight)
];

// Ctrl/Cmd-Enter beautifies the code (handled by a keydown listener on the
// window in web/onload.js), so CodeMirror must not insert a blank line for it.
var editorKeymap = defaultKeymap.filter(function(binding) {
  return binding.key !== 'Mod-Enter';
});

function fromTextArea(textarea, options) {
  options = options || {};
  var mode = MODES[options.mode] ? options.mode : 'javascript';
  var dark = !!options.dark;
  var language = new Compartment();
  var theme = new Compartment();

  var extensions = [
    highlightSpecialChars(),
    history(),
    drawSelection(),
    indentOnInput(),
    search({ top: true }),
    keymap.of([].concat(editorKeymap, historyKeymap, searchKeymap, [indentWithTab])),
    baseTheme,
    theme.of(dark ? darkTheme : lightTheme),
    tokenClasses,
    language.of(MODES[mode])
  ];
  if (options.lineNumbers !== false) {
    extensions.push(lineNumbers());
  }

  var view = new EditorView({
    state: EditorState.create({ doc: textarea.value, extensions: extensions })
  });
  textarea.parentNode.insertBefore(view.dom, textarea.nextSibling);
  textarea.style.display = 'none';

  return {
    view: view,
    getWrapperElement: function() {
      return view.dom;
    },
    getValue: function() {
      return view.state.doc.toString();
    },
    // Replaces the whole document and puts the cursor at the start, like
    // CodeMirror 5's setValue. The change is its own undo step, so beautifying
    // can be undone separately from the edits before it.
    setValue: function(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: isolateHistory.of('full'),
        selection: { anchor: 0 },
        scrollIntoView: true
      });
    },
    getSelection: function() {
      var sel = view.state.selection.main;
      return view.state.sliceDoc(sel.from, sel.to);
    },
    selectAll: function() {
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    },
    focus: function() {
      view.focus();
    },
    getMode: function() {
      return mode;
    },
    setMode: function(newMode) {
      if (!MODES[newMode]) {
        throw new Error('Unknown editor mode: ' + newMode);
      }
      if (newMode !== mode) {
        mode = newMode;
        view.dispatch({ effects: language.reconfigure(MODES[mode]) });
      }
    },
    isDark: function() {
      return dark;
    },
    setDark: function(value) {
      value = !!value;
      if (value !== dark) {
        dark = value;
        view.dispatch({ effects: theme.reconfigure(dark ? darkTheme : lightTheme) });
      }
    }
  };
}

window.BeautifierEditor = {
  fromTextArea: fromTextArea,
  // CodeMirror facets, for inspecting an editor's state (used by the UI
  // tests): editor.view.state.facet(BeautifierEditor.language).name and
  // editor.view.state.facet(BeautifierEditor.darkTheme).
  language: languageFacet,
  darkTheme: EditorView.darkTheme
};
