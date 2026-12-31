/*jshint node:true */

// Takes the place of layout_beautifier.js in bundles for browsers: see "browser" in
// package.json. The layout engine is experimental, large, and newer JavaScript than the
// rest of the beautifier.

'use strict';

module.exports.beautify = function() {
  throw new Error('The layout engine is not in the browser build');
};
