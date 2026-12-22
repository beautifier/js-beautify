/*jshint node:true */
/*

  The MIT License (MIT)

  Copyright (c) 2007-2018 Einar Lielmanis, Liam Newman, and contributors.

  Permission is hereby granted, free of charge, to any person
  obtaining a copy of this software and associated documentation files
  (the "Software"), to deal in the Software without restriction,
  including without limitation the rights to use, copy, modify, merge,
  publish, distribute, sublicense, and/or sell copies of the Software,
  and to permit persons to whom the Software is furnished to do so,
  subject to the following conditions:

  The above copyright notice and this permission notice shall be
  included in all copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
  EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
  MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
  NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
  BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
  ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
  CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
*/

'use strict';

var js_beautify = require('./javascript/index');
var css_beautify = require('./css/index');
var html_beautify = require('./html/index');
var BaseOptions = require('./core/options').Options;

function style_html(html_source, options, js, css) {
  js = js || js_beautify;
  css = css || css_beautify;
  return html_beautify(html_source, options, js, css);
}
style_html.defaultOptions = html_beautify.defaultOptions;

function defaultOptions() {
  var base = new BaseOptions();
  var result = {};
  var baseKeys = Object.keys(base);

  baseKeys.forEach(function(key) {
    if (key !== 'raw_options') {
      result[key] = base[key];
    }
  });

  function ownOptions(childBeautify) {
    var opts = childBeautify.defaultOptions();
    var own = {};
    Object.keys(opts).forEach(function(key) {
      if (baseKeys.indexOf(key) === -1) {
        own[key] = opts[key];
      }
    });
    return own;
  }

  result.js = ownOptions(js_beautify);
  result.css = ownOptions(css_beautify);
  result.html = ownOptions(style_html);

  return result;
}

module.exports.js = js_beautify;
module.exports.css = css_beautify;
module.exports.html = style_html;
module.exports.defaultOptions = defaultOptions;
