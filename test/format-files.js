/*jshint node:true, esversion:6 */

// Formats files for compare-js-and-python.py.
// Reads a list of [language, file, options] from stdin, and writes the list of outputs to stdout.

'use strict';

var fs = require('fs');
var beautify = require('../js/src');

var outputs = JSON.parse(fs.readFileSync(0, 'utf8')).map(function(job) {
  return beautify[job[0]](fs.readFileSync(job[1], 'utf8'), job[2]);
});

fs.writeFileSync(1, JSON.stringify(outputs));
