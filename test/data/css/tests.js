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

exports.test_data = {
  default_options: [
    { name: "indent_size", value: "4" },
    { name: "indent_char", value: "' '" },
    { name: "selector_separator_newline", value: "true" },
    { name: "brace_style", value: "'collapse'" },
    { name: "end_with_newline", value: "false" },
    { name: "newline_between_rules", value: "false" },
    { name: "space_around_combinator", value: "false" },
    { name: "preserve_newlines", value: "false" },
    // deprecated
    { name: "space_around_selector_separator", value: "false" }
  ],
  groups: [{
      name: "Preserve line breaks inside CSS function values",
      options: [
        { name: "preserve_newlines", value: "true" },
        { name: "brace_style", value: "'expand'" }
      ],
      tests: [{
        input: [
          ':root',
          '{',
          '    --size: calc(',
          '        max(var(--foo),',
          '            var(--bar)',
          '        ) + var(--padding) * 2);',
          '}'
        ],
        output: [
          ':root',
          '{',
          '    --size: calc(',
          '            max(var(--foo),',
          '                var(--bar)',
          '            ) + var(--padding) * 2);',
          '}'
        ]
      }, {
        input: ':root { --size: calc(max(var(--foo), var(--bar))); }',
        output: [
          ':root',
          '{',
          '    --size: calc(max(var(--foo), var(--bar)));',
          '}'
        ]
      }]
    }, {
      name: "Preserve line breaks inside parentheses",
      options: [
        { name: "preserve_newlines", value: "true" },
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [{
        comment: "@include and other mixin calls",
        unchanged: [
          '.a {',
          '    color: red;',
          '}',
          '',
          '.b {',
          '    @include button(',
          '        $bg: red,',
          '        $fg: map-get($a, b)',
          '    );',
          '',
          '    @include mq(',
          '        $from: mobile,',
          '        $until: tablet',
          '    ) {',
          '        color: red;',
          '    }',
          '',
          '    .mixin(',
          '        #fff;',
          '        10px',
          '    );',
          '}',
          '',
          '@mixin button(',
          '    $bg,',
          '    $fg: red',
          ') {',
          '    color: $fg;',
          '}'
        ]
      }, {
        comment: "@media conditions",
        unchanged: [
          '@media (',
          '    min-width: 100px',
          ') and (max-width: 200px) {',
          '    a {',
          '        color: red;',
          '    }',
          '}',
          '',
          '@supports (',
          '    display: grid',
          ') and (not (display: inline-grid)) {',
          '    a {',
          '        float: none;',
          '    }',
          '}'
        ]
      }, {
        comment: "selectors like :is()",
        unchanged: [
          'a {',
          '    color: red;',
          '}',
          '',
          'b,',
          ':is(',
          '    h1,',
          '    h2',
          ') a,',
          'i:not(',
          '    .c,',
          '    .d',
          '):hover {',
          '    color: red;',
          '}'
        ]
      }, {
        comment: "nested SCSS maps",
        unchanged: [
          '$map: (',
          '    key1: value1,',
          '    key2: (',
          '        inner1: a,',
          '        inner2: (',
          '            deep: b',
          '        )',
          '    ),',
          '    key3: value3',
          ');'
        ]
      }, {
        comment: "} followed by ) on a new line",
        unchanged: [
          '.a {',
          '    .detached({',
          '        color: red;',
          '    }',
          '    );',
          '    color: blue;',
          '}'
        ]
      }, {
        comment: "no line breaks are added or moved",
        input: [
          '.a{@include mq($from: b){color:red}}:is(h1, h2) a{color:red}'
        ],
        output: [
          '.a {',
          '    @include mq($from: b) {',
          '        color: red',
          '    }',
          '}',
          '',
          ':is(h1, h2) a {',
          '    color: red',
          '}'
        ]
      }]
    }, {
      name: "End With Newline",
      description: "",
      matrix: [{
        options: [
          { name: "end_with_newline", value: "true" }
        ],
        eof: '\\n'
      }, {
        options: [
          { name: "end_with_newline", value: "false" }
        ],
        eof: ''
      }],
      tests: [
        { fragment: true, input: '', output: '{{eof}}' },
        // a lone at-sign at end of input must not crash (gh: Python IndexError)
        { fragment: true, input: '@', output: '@{{eof}}' },
        { fragment: true, input: '   .tabs{}', output: '   .tabs {}{{eof}}' },
        { fragment: true, input: '   \n\n.tabs{}\n\n\n\n', output: '   .tabs {}{{eof}}' },
        { fragment: true, input: '\n', output: '{{eof}}' }
      ]
    }, {
      name: "Support Indent Level Options and Base Indent Autodetection",
      description: "If user specifies indent level, use it. If not, autodetect indent level from starting whitespace.",
      matrix: [{
        options: [
          { name: "indent_size", value: "4" },
          { name: "indent_char", value: "' '" },
          { name: "indent_with_tabs", value: "false" }
        ],
        input_start_indent: '   ',
        output_start_of_base: '   ',
        i: '    '
      }, {
        options: [
          { name: "indent_size", value: "4" },
          { name: "indent_char", value: "' '" },
          { name: "indent_with_tabs", value: "false" },
          { name: "indent_level", value: "0" }
        ],
        input_start_indent: '   ',
        output_start_of_base: '   ',
        i: '    '
      }, {
        options: [
          { name: "indent_size", value: "4" },
          { name: "indent_char", value: "' '" },
          { name: "indent_with_tabs", value: "false" },
          { name: "indent_level", value: "1" }
        ],
        input_start_indent: '   ',
        output_start_of_base: '    ',
        i: '    '
      }, {
        options: [
          { name: "indent_size", value: "4" },
          { name: "indent_char", value: "' '" },
          { name: "indent_with_tabs", value: "false" },
          { name: "indent_level", value: "2" }
        ],
        input_start_indent: '',
        output_start_of_base: '        ',
        i: '    '
      }, {
        options: [
          { name: "indent_size", value: "4" },
          { name: "indent_char", value: "' '" },
          { name: "indent_with_tabs", value: "true" },
          { name: "indent_level", value: "2" }
        ],
        input_start_indent: '',
        output_start_of_base: '\t\t',
        i: '\t'
      }, {
        options: [
          { name: "indent_size", value: "4" },
          { name: "indent_char", value: "' '" },
          { name: "indent_with_tabs", value: "false" },
          { name: "indent_level", value: "0" }
        ],
        input_start_indent: '\t   ',
        output_start_of_base: '\t   ',
        i: '    '
      }],
      tests: [
        { fragment: true, input: '{{input_start_indent}}a', output: '{{output_start_of_base}}a' },
        {
          fragment: true,
          input: [
            '{{input_start_indent}}.a {',
            '  text-align: right;',
            '}'
          ],
          output: [
            '{{output_start_of_base}}.a {',
            '{{output_start_of_base}}{{i}}text-align: right;',
            '{{output_start_of_base}}}'
          ]
        }, {
          fragment: true,
          input: [
            '{{input_start_indent}}// This is a random comment',
            '.a {',
            '  text-align: right;',
            '}'
          ],
          output: [
            '{{output_start_of_base}}// This is a random comment',
            '{{output_start_of_base}}.a {',
            '{{output_start_of_base}}{{i}}text-align: right;',
            '{{output_start_of_base}}}'
          ]
        }
      ]
    }, {
      name: "Empty braces",
      description: "",
      tests: [
        { input: '.tabs{}', output: '.tabs {}' },
        { input: '.tabs { }', output: '.tabs {}' },
        { input: '.tabs    {    }', output: '.tabs {}' },
        // When we support preserving newlines this will need to change
        { input: '.tabs    \n{\n    \n  }', output: '.tabs {}' }
      ]
    }, {
      name: "",
      description: "",
      tests: [{
        input: '#cboxOverlay {\n    background: url(images/overlay.png) repeat 0 0;\n    opacity: 0.9;\n    filter: alpha(opacity = 90);\n}',
        output: '#cboxOverlay {\n    background: url(images/overlay.png) repeat 0 0;\n    opacity: 0.9;\n    filter: alpha(opacity=90);\n}'
      }, {
        comment: 'simple data uri base64 test',
        input: 'a { background: url(data:image/gif;base64,R0lGODlhCwALAJEAAAAAAP///xUVFf///yH5BAEAAAMALAAAAAALAAsAAAIPnI+py+0/hJzz0IruwjsVADs=); }',
        output: 'a {\n    background: url(data:image/gif;base64,R0lGODlhCwALAJEAAAAAAP///xUVFf///yH5BAEAAAMALAAAAAALAAsAAAIPnI+py+0/hJzz0IruwjsVADs=);\n}'
      }, {
        comment: 'non-base64 data',
        input: 'a { background: url(data:text/html,%3Ch1%3EHello%2C%20World!%3C%2Fh1%3E); }',
        output: 'a {\n    background: url(data:text/html,%3Ch1%3EHello%2C%20World!%3C%2Fh1%3E);\n}'
      }, {
        comment: 'Beautifier does not fix or mitigate bad data uri',
        input: 'a { background: url(data:  image/gif   base64,R0lGODlhCwALAJEAAAAAAP///xUVFf///yH5BAEAAAMALAAAAAALAAsAAAIPnI+py+0/hJzz0IruwjsVADs=); }',
        output: 'a {\n    background: url(data:  image/gif   base64,R0lGODlhCwALAJEAAAAAAP///xUVFf///yH5BAEAAAMALAAAAAALAAsAAAIPnI+py+0/hJzz0IruwjsVADs=);\n}'
      }]
    }, {
      name: "Support simple language specific option inheritance/overriding",
      description: "Support simple language specific option inheritance/overriding",
      matrix: [{
          options: [
            { name: "indent_char", value: "' '" },
            { name: "indent_size", value: "4" },
            { name: "js", value: "{ 'indent_size': 3 }" },
            { name: "css", value: "{ 'indent_size': 5 }" }
          ],
          c: '     '
        },
        {
          options: [
            { name: "indent_char", value: "' '" },
            { name: "indent_size", value: "4" },
            { name: "html", value: "{ 'js': { 'indent_size': 3 }, 'css': { 'indent_size': 5 } }" }
          ],
          c: '    '
        },
        {
          options: [
            { name: "indent_char", value: "' '" },
            { name: "indent_size", value: "9" },
            { name: "html", value: "{ 'js': { 'indent_size': 3 }, 'css': { 'indent_size': 8 }, 'indent_size': 2}" },
            { name: "js", value: "{ 'indent_size': 5 }" },
            { name: "css", value: "{ 'indent_size': 3 }" }
          ],
          c: '   '
        }
      ],
      tests: [{
        unchanged: [
          '.selector {',
          '{{c}}font-size: 12px;',
          '}'
        ]
      }]
    }, {
      name: "Space Around Combinator",
      description: "",
      matrix: [{
        options: [{ name: "space_around_combinator", value: "true" }],
        space: ' '
      }, {
        options: [{ name: "space_around_combinator", value: "false" }],
        space: ''
      }, {
        // space_around_selector_separator is deprecated, but needs to keep working for now.
        options: [{ name: "space_around_selector_separator", value: "true" }],
        space: ' '
      }],
      tests: [
        { input: 'a>b{}', output: 'a{{space}}>{{space}}b {}' },
        { input: 'a~b{}', output: 'a{{space}}~{{space}}b {}' },
        { input: 'a+b{}', output: 'a{{space}}+{{space}}b {}' },
        { input: 'a+b>c{}', output: 'a{{space}}+{{space}}b{{space}}>{{space}}c {}' },
        { input: 'a > b{}', output: 'a{{space}}>{{space}}b {}' },
        { input: 'a ~ b{}', output: 'a{{space}}~{{space}}b {}' },
        { input: 'a + b{}', output: 'a{{space}}+{{space}}b {}' },
        { input: 'a + b > c{}', output: 'a{{space}}+{{space}}b{{space}}>{{space}}c {}' },
        {
          input: 'a > b{width: calc(100% + 45px);}',
          output: [
            'a{{space}}>{{space}}b {',
            '    width: calc(100% + 45px);',
            '}'
          ]
        },
        {
          input: 'a ~ b{width: calc(100% + 45px);}',
          output: [
            'a{{space}}~{{space}}b {',
            '    width: calc(100% + 45px);',
            '}'
          ]
        },
        {
          input: 'a + b{width: calc(100% + 45px);}',
          output: [
            'a{{space}}+{{space}}b {',
            '    width: calc(100% + 45px);',
            '}'
          ]
        },
        {
          input: 'a + b > c{width: calc(100% + 45px);}',
          output: [
            'a{{space}}+{{space}}b{{space}}>{{space}}c {',
            '    width: calc(100% + 45px);',
            '}'
          ]
        },
        {
          comment: "Issue #2052 -- '~=' in an attribute selector is not a combinator",
          unchanged: 'a[class~="b"] {}'
        },
        { input: 'a[class ~= "b"]{}', output: 'a[class~="b"] {}' },
        { input: 'a[class~=b]~c[class~="d" i]>e{}', output: 'a[class~=b]{{space}}~{{space}}c[class~="d" i]{{space}}>{{space}}e {}' },
        {
          comment: "'>=' is not a combinator",
          unchanged: 'a >= b {}'
        },
        { unchanged: 'a>=b {}' },
        { unchanged: '@if $a >= 2 {}' },
        { unchanged: '@if $a>=2 {}' },
        { unchanged: '@else if $a >= 2 {}' },
        { unchanged: '@while $i >= 0 {}' },
        { unchanged: '@media width >= 600px {}' },
        {
          comment: 'No space around attribute selector operators',
          input: 'a[class ~="b"]{}',
          output: 'a[class~="b"] {}'
        },
        { input: 'a[class~= "b"]{}', output: 'a[class~="b"] {}' },
        { input: 'a[class ~= "b"]{}', output: 'a[class~="b"] {}' },
        { input: 'a[class |="b"]{}', output: 'a[class|="b"] {}' },
        { input: 'a[class|= "b"]{}', output: 'a[class|="b"] {}' },
        { input: 'a[class |= "b"]{}', output: 'a[class|="b"] {}' },
        { input: 'a[class ^="b"]{}', output: 'a[class^="b"] {}' },
        { input: 'a[class^= "b"]{}', output: 'a[class^="b"] {}' },
        { input: 'a[class ^= "b"]{}', output: 'a[class^="b"] {}' },
        { input: 'a[class $="b"]{}', output: 'a[class$="b"] {}' },
        { input: 'a[class$= "b"]{}', output: 'a[class$="b"] {}' },
        { input: 'a[class $= "b"]{}', output: 'a[class$="b"] {}' },
        { input: 'a[class *="b"]{}', output: 'a[class*="b"] {}' },
        { input: 'a[class*= "b"]{}', output: 'a[class*="b"] {}' },
        { input: 'a[class *= "b"]{}', output: 'a[class*="b"] {}' },
        { input: ':not([class |= "b" i]){}', output: ':not([class|="b" i]) {}' },
        {
          comment: "'*=' in an attribute selector next to SCSS math",
          input: 'a[class *= "b"]{width:$a * 2}',
          output: [
            'a[class*="b"] {',
            '    width: $a * 2',
            '}'
          ]
        }
      ]
    }, {
      name: "Issue 1373 -- Correct spacing around [attribute~=value]",
      description: "",
      tests: [{
        unchanged: 'header>div[class~="div-all"]'
      }]
    }, {
      name: 'Selector Separator',
      description: '',
      matrix: [{
        options: [
          { name: 'selector_separator_newline', value: 'false' },
          { name: 'selector_separator', value: '" "' },
          { name: "newline_between_rules", value: "true" }
        ],
        separator: ' ',
        separator1: ' ',
        curly_separator: ' ',
        curly_separator2: ' ',
        new_rule: '\n'
      }, {
        options: [
          { name: 'selector_separator_newline', value: 'false' },
          { name: 'selector_separator', value: '" "' },
          { name: "newline_between_rules", value: "false" }
        ],
        separator: ' ',
        separator1: ' ',
        curly_separator: ' ',
        curly_separator2: ' ',
        new_rule: ''
      }, {
        options: [
          { name: 'selector_separator_newline', value: 'false' },
          { name: 'selector_separator', value: '"  "' },
          { name: "newline_between_rules", value: "false" }
        ],
        // BUG: #713
        separator: ' ',
        separator1: ' ',
        curly_separator: ' ',
        curly_separator2: ' ',
        new_rule: ''
      }, {
        options: [
          { name: 'selector_separator_newline', value: 'true' },
          { name: 'selector_separator', value: '" "' },
          { name: "newline_between_rules", value: "true" }
        ],
        separator: '\\n',
        separator1: '\\n\    ',
        curly_separator: ' ',
        curly_separator2: ' ',
        new_rule: '\n'
      }, {
        options: [
          { name: 'selector_separator_newline', value: 'true' },
          { name: 'selector_separator', value: '" "' },
          { name: "newline_between_rules", value: "false" }
        ],
        separator: '\\n',
        separator1: '\\n\    ',
        curly_separator: ' ',
        curly_separator2: ' ',
        new_rule: ''
      }, {
        options: [
          { name: 'selector_separator_newline', value: 'true' },
          { name: 'selector_separator', value: '"  "' },
          { name: "newline_between_rules", value: "false" }
        ],
        separator: '\\n',
        separator1: '\\n\    ',
        curly_separator: ' ',
        curly_separator2: ' ',
        new_rule: '',
        new_rule_bug: ''
      }, {
        options: [
          { name: 'selector_separator_newline', value: 'true' },
          { name: 'selector_separator', value: '"  "' },
          { name: 'brace_style', value: '"expand"' },
          { name: 'newline_between_rules', value: 'false' }
        ],
        separator: '\\n',
        separator1: '\\n\    ',
        curly_separator: '\\n',
        curly_separator2: '\\n    ',
        new_rule: '',
        new_rule_bug: ''
      }],
      tests: [{
          input: '#bla, #foo{color:green}',
          output: '#bla,{{separator}}#foo{{curly_separator}}{\n    color: green\n}'
        },
        {
          input: '#bla, #foo{color:green}\n#bla, #foo{color:green}',
          output: [
            '#bla,{{separator}}#foo{{curly_separator}}{',
            '    color: green',
            '}{{new_rule}}',
            '#bla,{{separator}}#foo{{curly_separator}}{',
            '    color: green',
            '}'
          ]
        },
        {
          input: '@media print {.tab{}}',
          output: '@media print{{curly_separator}}{\n    .tab{{curly_separator2}}{}\n}'
        },
        {
          comment: 'Media query range operators should preserve spaces on both sides',
          unchanged: '@media (width >= 90rem){{curly_separator}}{\n    .foo{{curly_separator2}}{}\n}'
        },
        {
          comment: 'Media query range operators should preserve spaces on both sides',
          unchanged: '@media (width <= 90rem){{curly_separator}}{\n    .foo{{curly_separator2}}{}\n}'
        },
        {
          comment: 'Media query range operators - minified input should have spaces enforced around operator',
          input: '@media (width>=90rem){.foo{}}',
          output: '@media (width >= 90rem){{curly_separator}}{\n    .foo{{curly_separator2}}{}\n}'
        },
        {
          comment: 'Media query range operators - minified input should have spaces enforced around operator',
          input: '@media (width<=90rem){.foo{}}',
          output: '@media (width <= 90rem){{curly_separator}}{\n    .foo{{curly_separator2}}{}\n}'
        },
        {
          comment: 'Media query range operators - both operators in one range',
          input: '@media (400px<=width<=700px){.foo{}}',
          output: '@media (400px <= width <= 700px){{curly_separator}}{\n    .foo{{curly_separator2}}{}\n}'
        },
        {
          comment: 'Media query range operators - already spaced range stays unchanged',
          unchanged: '@media (400px <= width <= 700px){{curly_separator}}{\n    .foo{{curly_separator2}}{}\n}'
        },
        {
          comment: 'Range operator inside parentheses in a Less guard',
          input: '.a when (@x>=1){.b{}}',
          output: '.a when (@x >= 1){{curly_separator}}{\n    .b{{curly_separator2}}{}\n}'
        },
        {
          input: '@media print {.tab,.bat{}}',
          output: '@media print{{curly_separator}}{\n    .tab,{{separator1}}.bat{{curly_separator2}}{}\n}'
        },
        {
          input: '@media print {// comment\n//comment 2\n.bat{}}',
          output: [
            '@media print{{curly_separator}}{',
            '    // comment',
            '    //comment 2',
            '    .bat{{curly_separator2}}{}',
            '}'
          ]
        },
        {
          input: '#bla, #foo{color:black}',
          output: '#bla,{{separator}}#foo{{curly_separator}}{\n    color: black\n}'
        },
        {
          input: 'a:first-child,a:first-child{color:red;div:first-child,div:hover{color:black;}}\na:first-child,a:first-child{color:red;div:first-child,div:hover{color:black;}}',
          output: [
            'a:first-child,{{separator}}a:first-child{{curly_separator}}{',
            '    color: red;{{new_rule}}',
            '    div:first-child,{{separator1}}div:hover{{curly_separator2}}{',
            '        color: black;',
            '    }',
            '}',
            '{{new_rule}}a:first-child,{{separator}}a:first-child{{curly_separator}}{',
            '    color: red;{{new_rule}}',
            '    div:first-child,{{separator1}}div:hover{{curly_separator2}}{',
            '        color: black;',
            '    }',
            '}'
          ]
        }
      ]
    }, {
      name: "First rule in a block",
      description: "A selector list or comment that opens a block has no empty line above it (#1489)",
      matrix: [{
        options: [
          { name: "newline_between_rules", value: "true" }
        ],
        new_rule: '\n'
      }, {
        options: [
          { name: "newline_between_rules", value: "false" }
        ],
        new_rule: ''
      }],
      tests: [{
        input: 'div { a,p {} }',
        output: 'div {\n    a,\n    p {}\n}'
      }, {
        input: 'div { /* c */ a {} }',
        output: 'div {\n    /* c */\n    a {}\n}'
      }, {
        input: '@media print { a,p { b,i {} } }',
        output: '@media print {\n    a,\n    p {\n        b,\n        i {}\n    }\n}'
      }, {
        comment: 'A selector list after a declaration still gets an empty line',
        input: 'div { b:c; a,p {} }',
        output: 'div {\n    b: c;{{new_rule}}\n    a,\n    p {}\n}'
      }]
    }, {
      name: "First rule in a block - empty line written after the brace",
      description: "",
      options: [
        { name: "newline_between_rules", value: "true" },
        { name: "preserve_newlines", value: "true" }
      ],
      tests: [
        { unchanged: 'div {\n\n    a,\n    p {}\n}' },
        { unchanged: 'div {\n\n    /* c */\n    a {}\n}' }
      ]
    }, {
      name: "First rule in a block - brace_style expand",
      description: "",
      options: [
        { name: "newline_between_rules", value: "true" },
        { name: "brace_style", value: "'expand'" }
      ],
      tests: [{
        input: 'div { a,p {} }',
        output: 'div\n{\n    a,\n    p\n    {}\n}'
      }, {
        input: 'div { /* c */ a {} }',
        output: 'div\n{\n    /* c */\n    a\n    {}\n}'
      }, {
        input: 'div { b:c; a,p {} }',
        output: 'div\n{\n    b: c;\n\n    a,\n    p\n    {}\n}'
      }]
    }, {
      name: "Preserve Newlines",
      description: "",
      matrix: [{
        options: [
          { name: "preserve_newlines", value: "true" }
        ],
        separator_input: '\\n\\n',
        separator_output: '\\n\\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "false" }
        ],
        separator_input: '\\n\\n',
        separator_output: '\\n'
      }],
      tests: [
        { input: '.div {}{{separator_input}}.span {}', output: '.div {}{{separator_output}}.span {}' },
        { input: '#bla, #foo{\n    color:black;{{separator_input}}    font-size: 12px;\n}', output: '#bla,\n#foo {\n    color: black;{{separator_output}}    font-size: 12px;\n}' }
      ]
    },
    {
      name: "Preserve Newlines and newline_between_rules",
      description: "",
      options: [
        { name: "preserve_newlines", value: "true" },
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [
        { input: '.div {}.span {}', output: '.div {}\n\n.span {}' },
        { input: '#bla, #foo{\n    color:black;\n    font-size: 12px;\n}', output: '#bla,\n#foo {\n    color: black;\n    font-size: 12px;\n}' },
        { input: '#bla, #foo{\n    color:black;\n\n\n    font-size: 12px;\n}', output: '#bla,\n#foo {\n    color: black;\n\n\n    font-size: 12px;\n}' },
        { unchanged: '#bla,\n\n#foo {\n    color: black;\n    font-size: 12px;\n}' },
        { unchanged: 'a {\n    b: c;\n\n\n    d: {\n        e: f;\n    }\n}' },
        { unchanged: '.div {}\n\n.span {}' },
        { unchanged: 'html {}\n\n/*this is a comment*/' },
        { unchanged: '.div {\n    a: 1;\n\n\n    b: 2;\n}\n\n\n\n.span {\n    a: 1;\n}' },
        { unchanged: '.div {\n\n\n    a: 1;\n\n\n    b: 2;\n}\n\n\n\n.span {\n    a: 1;\n}' },
        { unchanged: '@media screen {\n    .div {\n        a: 1;\n\n\n        b: 2;\n    }\n\n\n\n    .span {\n        a: 1;\n    }\n}\n\n.div {}\n\n.span {}' }
      ]
    }, {
      name: "Preserve Newlines and add tabs",
      options: [{ name: "preserve_newlines", value: "true" }],
      description: "",
      tests: [{
        input: '.tool-tip {\n    position: relative;\n\n        \n    .tool-tip-content {\n        &>* {\n            margin-top: 0;\n        }\n        \n\n        .mixin-box-shadow(.2rem .2rem .5rem rgba(0, 0, 0, .15));\n        padding: 1rem;\n        position: absolute;\n        z-index: 10;\n    }\n}',
        output: '.tool-tip {\n    position: relative;\n\n\n    .tool-tip-content {\n        &>* {\n            margin-top: 0;\n        }\n\\n\\n        .mixin-box-shadow(.2rem .2rem .5rem rgba(0, 0, 0, .15));\n        padding: 1rem;\n        position: absolute;\n        z-index: 10;\n    }\n}'
      }]
    }, {
      name: "Issue #1338 -- Preserve Newlines within CSS rules",
      options: [{ name: "preserve_newlines", value: "true" }],
      description: "",
      tests: [{
        unchanged: 'body {\n    grid-template-areas:\n        "header header"\n        "main   sidebar"\n        "footer footer";\n}'
      }]
    }, {
      name: "Newline Between Rules",
      description: "",
      matrix: [{
        options: [
          { name: "newline_between_rules", value: "true" }
        ],
        new_rule: '\n'
      }, {
        options: [
          { name: "newline_between_rules", value: "false" }
        ],
        new_rule: ''
      }],
      tests: [
        { input: '.div {}\n.span {}', output: '.div {}\n{{new_rule}}.span {}' },
        { input: '.div{}\n   \n.span{}', output: '.div {}\n{{new_rule}}.span {}' },
        { input: '.div {}    \n  \n.span { } \n', output: '.div {}\n{{new_rule}}.span {}' },
        { input: '.div {\n    \n} \n  .span {\n }  ', output: '.div {}\n{{new_rule}}.span {}' },
        {
          input: '.selector1 {\n    margin: 0; /* This is a comment including an url http://domain.com/path/to/file.ext */\n}\n.div{height:15px;}',
          output: '.selector1 {\n    margin: 0;\n    /* This is a comment including an url http://domain.com/path/to/file.ext */\n}\n{{new_rule}}.div {\n    height: 15px;\n}'
        },
        { input: '.tabs{width:10px;//end of line comment\nheight:10px;//another\n}\n.div{height:15px;}', output: '.tabs {\n    width: 10px; //end of line comment\n    height: 10px; //another\n}\n{{new_rule}}.div {\n    height: 15px;\n}' },
        { input: '#foo {\n    background-image: url(foo@2x.png);\n    @font-face {\n        font-family: "Bitstream Vera Serif Bold";\n        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");\n    }\n}\n.div{height:15px;}', output: '#foo {\n    background-image: url(foo@2x.png);\n{{new_rule}}    @font-face {\n        font-family: "Bitstream Vera Serif Bold";\n        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");\n    }\n}\n{{new_rule}}.div {\n    height: 15px;\n}' },
        { input: '@media screen {\n    #foo:hover {\n        background-image: url(foo@2x.png);\n    }\n    @font-face {\n        font-family: "Bitstream Vera Serif Bold";\n        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");\n    }\n}\n.div{height:15px;}', output: '@media screen {\n    #foo:hover {\n        background-image: url(foo@2x.png);\n    }\n{{new_rule}}    @font-face {\n        font-family: "Bitstream Vera Serif Bold";\n        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");\n    }\n}\n{{new_rule}}.div {\n    height: 15px;\n}' },
        { input: '@font-face {\n    font-family: "Bitstream Vera Serif Bold";\n    src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");\n}\n@media screen {\n    #foo:hover {\n        background-image: url(foo.png);\n    }\n    @media screen and (min-device-pixel-ratio: 2) {\n        @font-face {\n            font-family: "Helvetica Neue"\n        }\n        #foo:hover {\n            background-image: url(foo@2x.png);\n        }\n    }\n}', output: '@font-face {\n    font-family: "Bitstream Vera Serif Bold";\n    src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");\n}\n{{new_rule}}@media screen {\n    #foo:hover {\n        background-image: url(foo.png);\n    }\n{{new_rule}}    @media screen and (min-device-pixel-ratio: 2) {\n        @font-face {\n            font-family: "Helvetica Neue"\n        }\n{{new_rule}}        #foo:hover {\n            background-image: url(foo@2x.png);\n        }\n    }\n}' },
        { input: 'a:first-child{color:red;div:first-child{color:black;}}\n.div{height:15px;}', output: 'a:first-child {\n    color: red;\n{{new_rule}}    div:first-child {\n        color: black;\n    }\n}\n{{new_rule}}.div {\n    height: 15px;\n}' },
        { input: 'a:first-child{color:red;div:not(.peq){color:black;}}\n.div{height:15px;}', output: 'a:first-child {\n    color: red;\n{{new_rule}}    div:not(.peq) {\n        color: black;\n    }\n}\n{{new_rule}}.div {\n    height: 15px;\n}' },
        {
          input_: [
            '.list-group {',
            '    .list-group-item {',
            '    }',
            '',
            '    .list-group-icon {',
            '    }',
            '}',
            '',
            '.list-group-condensed {',
            '}'
          ],
          output: [
            '.list-group {',
            '    .list-group-item {}',
            '{{new_rule}}    .list-group-icon {}',
            '}',
            '{{new_rule}}.list-group-condensed {}'
          ]
        },
        {
          input_: [
            '.list-group {',
            '    .list-group-item {',
            '        a:1',
            '    }',
            '    .list-group-item {',
            '        a:1',
            '    }',
            '    .list-group-icon {',
            '    }',
            '    .list-group-icon {',
            '    }',
            '}',
            '.list-group-condensed {',
            '}'
          ],
          output: [
            '.list-group {',
            '    .list-group-item {',
            '        a: 1',
            '    }',
            '{{new_rule}}    .list-group-item {',
            '        a: 1',
            '    }',
            '{{new_rule}}    .list-group-icon {}',
            '{{new_rule}}    .list-group-icon {}',
            '}',
            '{{new_rule}}.list-group-condensed {}'
          ]
        },
        {
          input_: [
            '.list-group {',
            '    .list-group-item {',
            '        a:1',
            '    }',
            '    //this is my pre-comment',
            '    .list-group-item {',
            '        a:1',
            '    }',
            '    //this is a comment',
            '    .list-group-icon {',
            '    }',
            '    //this is also a comment',
            '    .list-group-icon {',
            '    }',
            '}',
            '.list-group-condensed {',
            '}'
          ],
          output: [
            '.list-group {',
            '    .list-group-item {',
            '        a: 1',
            '    }',
            '{{new_rule}}    //this is my pre-comment',
            '    .list-group-item {',
            '        a: 1',
            '    }',
            '{{new_rule}}    //this is a comment',
            '    .list-group-icon {}',
            '{{new_rule}}    //this is also a comment',
            '    .list-group-icon {}',
            '}',
            '{{new_rule}}.list-group-condensed {}'
          ]
        },
        {
          input_: [
            '.list-group {',
            '    color: #38a0e5;',
            '    .list-group-item {',
            '        a:1',
            '    }',
            '    color: #38a0e5;',
            '    .list-group-item {',
            '        a:1',
            '    }',
            'color: #38a0e5;',
            '    .list-group-icon {',
            '    }',
            '    color: #38a0e5;',
            '    .list-group-icon {',
            '    }',
            '}',
            'color: #38a0e5;',
            '.list-group-condensed {',
            '}'
          ],
          output: [
            '.list-group {',
            '    color: #38a0e5;',
            '{{new_rule}}    .list-group-item {',
            '        a: 1',
            '    }',
            '{{new_rule}}    color: #38a0e5;',
            '{{new_rule}}    .list-group-item {',
            '        a: 1',
            '    }',
            '{{new_rule}}    color: #38a0e5;',
            '{{new_rule}}    .list-group-icon {}',
            '{{new_rule}}    color: #38a0e5;',
            '{{new_rule}}    .list-group-icon {}',
            '}',
            '{{new_rule}}color: #38a0e5;',
            '{{new_rule}}.list-group-condensed {}'
          ]
        },
        {
          input_: [
            '@media only screen and (max-width: 40em) {',
            'header {',
            '    margin: 0 auto;',
            '    padding: 10px;',
            '    background: red;',
            '    }',
            'main {',
            '    margin: 20px auto;',
            '    padding: 4px;',
            '    background: blue;',
            '    }',
            '}'
          ],
          output: [
            '@media only screen and (max-width: 40em) {',
            '    header {',
            '        margin: 0 auto;',
            '        padding: 10px;',
            '        background: red;',
            '    }',
            '{{new_rule}}    main {',
            '        margin: 20px auto;',
            '        padding: 4px;',
            '        background: blue;',
            '    }',
            '}'
          ]
        },
        {
          input_: [
            '.preloader {',
            '    height: 20px;',
            '    .line {',
            '        width: 1px;',
            '        height: 12px;',
            '        background: #38a0e5;',
            '        margin: 0 1px;',
            '        display: inline-block;',
            '        &.line-1 {',
            '            animation-delay: 800ms;',
            '        }',
            '        &.line-2 {',
            '            animation-delay: 600ms;',
            '        }',
            '    }',
            '    div {',
            '        color: #38a0e5;',
            '        font-family: "Arial", sans-serif;',
            '        font-size: 10px;',
            '        margin: 5px 0;',
            '    }',
            '}'
          ],
          output: [
            '.preloader {',
            '    height: 20px;',
            '{{new_rule}}    .line {',
            '        width: 1px;',
            '        height: 12px;',
            '        background: #38a0e5;',
            '        margin: 0 1px;',
            '        display: inline-block;',
            '{{new_rule}}        &.line-1 {',
            '            animation-delay: 800ms;',
            '        }',
            '{{new_rule}}        &.line-2 {',
            '            animation-delay: 600ms;',
            '        }',
            '    }',
            '{{new_rule}}    div {',
            '        color: #38a0e5;',
            '        font-family: "Arial", sans-serif;',
            '        font-size: 10px;',
            '        margin: 5px 0;',
            '    }',
            '}'
          ]
        }
      ]
    }, {
      name: "Functions braces",
      description: "",
      tests: [
        { input: '.tabs(){}', output: '.tabs() {}' },
        { input: '.tabs (){}', output: '.tabs () {}' },
        { input: '.tabs (pa, pa(1,2)), .cols { }', output: '.tabs (pa, pa(1, 2)),\n.cols {}' },
        { input: '.tabs(pa, pa(1,2)), .cols { }', output: '.tabs(pa, pa(1, 2)),\n.cols {}' },
        { input: '.tabs (   )   {    }', output: '.tabs () {}' },
        { input: '.tabs(   )   {    }', output: '.tabs() {}' },
        { input: '.tabs  (t, t2)  \n{\n  key: val(p1  ,p2);  \n  }', output: '.tabs (t, t2) {\n    key: val(p1, p2);\n}' },
        { unchanged: '.box-shadow(@shadow: 0 1px 3px rgba(0, 0, 0, .25)) {\n    -webkit-box-shadow: @shadow;\n    -moz-box-shadow: @shadow;\n    box-shadow: @shadow;\n}' }
      ]
    }, {
      name: "Beautify preserve formatting",
      description: "Allow beautifier to preserve sections",
      options: [
        { name: "indent_size", value: "4" },
        { name: "indent_char", value: "' '" },
        { name: "preserve_newlines", value: "true" }
      ],
      tests: [
        // Preserve not yet supported
        // { unchanged: "/* beautify preserve:start */\n/* beautify preserve:end */" },
        // { unchanged: "/* beautify preserve:start */\n   var a = 1;\n/* beautify preserve:end */" },
        // { unchanged: "var a = 1;\n/* beautify preserve:start */\n   var a = 1;\n/* beautify preserve:end */" },
        // { unchanged: "/* beautify preserve:start */     {asdklgh;y;;{}dd2d}/* beautify preserve:end */" },
        // {
        //   input_: "var a =  1;\n/* beautify preserve:start */\n   var a = 1;\n/* beautify preserve:end */",
        //   output: "var a = 1;\n/* beautify preserve:start */\n   var a = 1;\n/* beautify preserve:end */"
        // },
        // {
        //   input_: "var a = 1;\n /* beautify preserve:start */\n   var a = 1;\n/* beautify preserve:end */",
        //   output: "var a = 1;\n/* beautify preserve:start */\n   var a = 1;\n/* beautify preserve:end */"
        // },
        // {
        //   unchanged: [
        //     'var a = {',
        //     '    /* beautify preserve:start */',
        //     '    one   :  1',
        //     '    two   :  2,',
        //     '    three :  3,',
        //     '    ten   : 10',
        //     '    /* beautify preserve:end */',
        //     '};'
        //   ]
        // },
        // {
        //   input: [
        //     'var a = {',
        //     '/* beautify preserve:start */',
        //     '    one   :  1,',
        //     '    two   :  2,',
        //     '    three :  3,',
        //     '    ten   : 10',
        //     '/* beautify preserve:end */',
        //     '};'
        //   ],
        //   output: [
        //     'var a = {',
        //     '    /* beautify preserve:start */',
        //     '    one   :  1,',
        //     '    two   :  2,',
        //     '    three :  3,',
        //     '    ten   : 10',
        //     '/* beautify preserve:end */',
        //     '};'
        //   ]
        // },
        // {
        //   comment: 'one space before and after required, only single spaces inside.',
        //   input: [
        //     'var a = {',
        //     '/*  beautify preserve:start  */',
        //     '    one   :  1,',
        //     '    two   :  2,',
        //     '    three :  3,',
        //     '    ten   : 10',
        //     '};'
        //   ],
        //   output: [
        //     'var a = {',
        //     '    /*  beautify preserve:start  */',
        //     '    one: 1,',
        //     '    two: 2,',
        //     '    three: 3,',
        //     '    ten: 10',
        //     '};'
        //   ]
        // },
        // {
        //   input: [
        //     'var a = {',
        //     '/*beautify preserve:start*/',
        //     '    one   :  1,',
        //     '    two   :  2,',
        //     '    three :  3,',
        //     '    ten   : 10',
        //     '};'
        //   ],
        //   output: [
        //     'var a = {',
        //     '    /*beautify preserve:start*/',
        //     '    one: 1,',
        //     '    two: 2,',
        //     '    three: 3,',
        //     '    ten: 10',
        //     '};'
        //   ]
        // },
        // {
        //   input: [
        //     'var a = {',
        //     '/*beautify  preserve:start*/',
        //     '    one   :  1,',
        //     '    two   :  2,',
        //     '    three :  3,',
        //     '    ten   : 10',
        //     '};'
        //   ],
        //   output: [
        //     'var a = {',
        //     '    /*beautify  preserve:start*/',
        //     '    one: 1,',
        //     '    two: 2,',
        //     '    three: 3,',
        //     '    ten: 10',
        //     '};'
        //   ]
        // },

        {
          comment: 'Directive: ignore',
          unchanged: "/* beautify ignore:start */\n/* beautify ignore:end */"
        },
        { unchanged: "/* beautify ignore:start */\n   var a,,,{ 1;\n .div {}/* beautify ignore:end */" },
        { unchanged: ".div {}\n\n/* beautify ignore:start */\n   .div {}var a = 1;\n/* beautify ignore:end */" },
        {
          comment: 'ignore starts _after_ the start comment, ends after the end comment',
          unchanged: "/* beautify ignore:start */     {asdklgh;y;+++;dd2d}/* beautify ignore:end */"
        },
        { unchanged: "/* beautify ignore:start */  {asdklgh;y;+++;dd2d}    /* beautify ignore:end */" },
        {
          input_: ".div {}/* beautify ignore:start */\n   .div {}var a,,,{ 1;\n/*beautify ignore:end*/",
          output: ".div {}\n/* beautify ignore:start */\n   .div {}var a,,,{ 1;\n/*beautify ignore:end*/"
        },
        {
          input_: ".div {}\n  /* beautify ignore:start */\n   .div {}var a,,,{ 1;\n/* beautify ignore:end */",
          output: ".div {}\n/* beautify ignore:start */\n   .div {}var a,,,{ 1;\n/* beautify ignore:end */"
        },
        {
          unchanged: [
            '.div {',
            '    /* beautify ignore:start */',
            '    one   :  1',
            '    two   :  2,',
            '    three :  {',
            '    ten   : 10',
            '    /* beautify ignore:end */',
            '}'
          ]
        },
        {
          input: [
            '.div {',
            '/* beautify ignore:start */',
            '    one   :  1',
            '    two   :  2,',
            '    three :  {',
            '    ten   : 10',
            '/* beautify ignore:end */',
            '}'
          ],
          output: [
            '.div {',
            '    /* beautify ignore:start */',
            '    one   :  1',
            '    two   :  2,',
            '    three :  {',
            '    ten   : 10',
            '/* beautify ignore:end */',
            '}'
          ]
        },
        // {
        //   comment: 'Directives - multiple and interacting',
        //   input: [
        //     'var a = {',
        //     '/* beautify preserve:start */',
        //     '/* beautify preserve:start */',
        //     '    one   :  1,',
        //     '  /* beautify preserve:end */',
        //     '    two   :  2,',
        //     '    three :  3,',
        //     '/* beautify preserve:start */',
        //     '    ten   : 10',
        //     '/* beautify preserve:end */',
        //     '};'
        //   ],
        //   output: [
        //     'var a = {',
        //     '    /* beautify preserve:start */',
        //     '/* beautify preserve:start */',
        //     '    one   :  1,',
        //     '  /* beautify preserve:end */',
        //     '    two: 2,',
        //     '    three: 3,',
        //     '    /* beautify preserve:start */',
        //     '    ten   : 10',
        //     '/* beautify preserve:end */',
        //     '};'
        //   ]
        // },
        {
          input: [
            '.div {',
            '/* beautify ignore:start */',
            '    one   :  1',
            ' /* beautify ignore:end */',
            '    two   :  2,',
            '/* beautify ignore:start */',
            '    three :  {',
            '    ten   : 10',
            '/* beautify ignore:end */',
            '}'
          ],
          output: [
            '.div {',
            '    /* beautify ignore:start */',
            '    one   :  1',
            ' /* beautify ignore:end */',
            '    two : 2,',
            '    /* beautify ignore:start */',
            '    three :  {',
            '    ten   : 10',
            '/* beautify ignore:end */',
            '}'
          ]
        }
        // ,{
        //   comment: 'Starts can occur together, ignore:end must occur alone.',
        //   input: [
        //     '.div {',
        //     '/* beautify ignore:start */',
        //     '    one   :  1',
        //     '    NOTE: ignore end block does not support starting other directives',
        //     '    This does not match the ending the ignore...',
        //     ' /* beautify ignore:end preserve:start */',
        //     '    two   :  2,',
        //     '/* beautify ignore:start */',
        //     '    three :  {',
        //     '    ten   : 10',
        //     '    ==The next comment ends the starting ignore==',
        //     '/* beautify ignore:end */',
        //     '}'
        //   ],
        //   output: [
        //     '.div {',
        //     '    /* beautify ignore:start */',
        //     '    one   :  1',
        //     '    NOTE: ignore end block does not support starting other directives',
        //     '    This does not match the ending the ignore...',
        //     ' /* beautify ignore:end preserve:start */',
        //     '    two   :  2,',
        //     '/* beautify ignore:start */',
        //     '    three :  {',
        //     '    ten   : 10',
        //     '    ==The next comment ends the starting ignore==',
        //     '/* beautify ignore:end */',
        //     '}'
        //   ]
        // },
        // {
        //   input: [
        //     '.div {',
        //     '/* beautify ignore:start preserve:start */',
        //     '    one   :  {',
        //     ' /* beautify ignore:end */',
        //     '    two   :  2,',
        //     '  /* beautify ignore:start */',
        //     '    three :  {',
        //     '/* beautify ignore:end */',
        //     '    ten   : 10',
        //     '   // This is all preserved',
        //     '}'
        //   ],
        //   output: [
        //     '.div {',
        //     '    /* beautify ignore:start preserve:start */',
        //     '    one   :  {',
        //     ' /* beautify ignore:end */',
        //     '    two   :  2,',
        //     '  /* beautify ignore:start */',
        //     '    three :  {',
        //     '/* beautify ignore:end */',
        //     '    ten   : 10',
        //     '   // This is all preserved',
        //     '}'
        //   ]
        // },
        // {
        //   input: [
        //     'var a = {',
        //     '/* beautify ignore:start preserve:start */',
        //     '    one   :  {',
        //     ' /* beautify ignore:end */',
        //     '    two   :  2,',
        //     '  /* beautify ignore:start */',
        //     '    three :  {',
        //     '/* beautify ignore:end */',
        //     '    ten   : 10,',
        //     '/* beautify preserve:end */',
        //     '     eleven: 11',
        //     '};'
        //   ],
        //   output: [
        //     'var a = {',
        //     '    /* beautify ignore:start preserve:start */',
        //     '    one   :  {',
        //     ' /* beautify ignore:end */',
        //     '    two   :  2,',
        //     '  /* beautify ignore:start */',
        //     '    three :  {',
        //     '/* beautify ignore:end */',
        //     '    ten   : 10,',
        //     '/* beautify preserve:end */',
        //     '    eleven: 11',
        //     '};'
        //   ]
        // }
      ]
    },
    {
      name: "Comments",
      description: "With preserve newlines option on",
      template: "< >",
      matrix: [{
        options: [
          { name: "preserve_newlines", value: "false" },
          { name: "newline_between_rules", value: "false" }
        ],
        i: '',
        i1: '\n',
        o: '\n',
        new_rule: '\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "false" },
          { name: "newline_between_rules", value: "false" }
        ],
        i: '\n\n\n',
        i1: '\n\n\n',
        o: '\n',
        new_rule: '\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "false" },
          { name: "newline_between_rules", value: "false" }
        ],
        i: '\n        \n    \n',
        i1: '\n            \n   \n',
        o: '\n',
        new_rule: '\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "false" }
        ],
        i: '',
        i1: '\n',
        o: '\n',
        new_rule: '\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "false" }
        ],
        i: '\n',
        i1: '\n',
        o: '\n',
        new_rule: '\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "false" }
        ],
        i: '\n        \n    \n',
        i1: '\n            \n   \n',
        o: '\n\n\n',
        new_rule: '\n\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "false" }
        ],
        i: '\n\n\n',
        i1: '\n\n\n',
        o: '\n\n\n',
        new_rule: '\n\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "false" },
          { name: "newline_between_rules", value: "true" }
        ],
        i: '',
        i1: '\n',
        o: '\n',
        new_rule: '\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "false" },
          { name: "newline_between_rules", value: "true" }
        ],
        i: '\n\n\n',
        i1: '\n\n\n',
        o: '\n',
        new_rule: '\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "false" },
          { name: "newline_between_rules", value: "true" }
        ],
        i: '\n        \n    \n',
        i1: '\n            \n   \n',
        o: '\n',
        new_rule: '\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "true" }
        ],
        i: '',
        i1: '\n',
        o: '\n',
        new_rule: '\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "true" }
        ],
        i: '\n',
        i1: '\n',
        o: '\n',
        new_rule: '\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "true" }
        ],
        i: '\n\n\n',
        i1: '\n\n\n',
        o: '\n\n\n',
        new_rule: '\n\n\n'
      }, {
        options: [
          { name: "preserve_newlines", value: "true" },
          { name: "newline_between_rules", value: "true" }
        ],
        i: '\n        \n    \n',
        i1: '\n            \n   \n',
        o: '\n\n\n',
        new_rule: '\n\n\n'
      }],
      tests: [
        { unchanged: '/* header comment newlines on */' },
        {
          input: [
            '@import "custom.css";<i>.rule{}'
          ],
          output: [
            '@import "custom.css";<new_rule>.rule {}'
          ]
        },
        { input: '.tabs{<i>/* test */<i>}', output: '.tabs {<o>    /* test */<o>}' },
        {
          comment: '#1185',
          input: '/* header */<i>.tabs{}',
          output: '/* header */<o>.tabs {}'
        },
        { input: '.tabs {<i>/* non-header */<i>width:10px;<i>}', output: '.tabs {<o>    /* non-header */<o>    width: 10px;<o>}' },
        { unchanged: '/* header' },
        { unchanged: '// comment' },
        { unchanged: '/*' },
        { unchanged: '//' },
        {
          input: '.selector1 {<i>margin: 0;<i>/* This is a comment including an url http://domain.com/path/to/file.ext */<i>}',
          output: '.selector1 {<o>    margin: 0;<o>    /* This is a comment including an url http://domain.com/path/to/file.ext */<o>}'
        },

        {
          comment: "single line comment support (less/sass)",
          input: '.tabs{<i>// comment<i1>width:10px;<i>}',
          output: '.tabs {<o>    // comment<o>    width: 10px;<o>}'
        },
        { input: '.tabs{<i>// comment<i1>width:10px;<i>}', output: '.tabs {<o>    // comment<o>    width: 10px;<o>}' },
        { input: '//comment<i1>.tabs{<i>width:10px;<i>}', output: '//comment<o>.tabs {<o>    width: 10px;<o>}' },
        { input: '.tabs{<i>//comment<i1>//2nd single line comment<i1>width:10px;<i>}', output: '.tabs {<o>    //comment<o>    //2nd single line comment<o>    width: 10px;<o>}' },
        { input: '.tabs{<i>width:10px;//end of line comment<i1>}', output: '.tabs {<o>    width: 10px; //end of line comment<o>}' },
        { input: '.tabs{<i>width:10px;//end of line comment<i1>height:10px;<i>}', output: '.tabs {<o>    width: 10px; //end of line comment<o>    height: 10px;<o>}' },
        { input: '.tabs{<i>width:10px;//end of line comment<i1>height:10px;//another nl<i1>}', output: '.tabs {<o>    width: 10px; //end of line comment<o>    height: 10px; //another nl<o>}' },
        {
          input: '.tabs{<i>width: 10px;   // comment follows rule<i1>// another comment new line<i1>}',
          output: '.tabs {<o>    width: 10px; // comment follows rule<o>    // another comment new line<o>}'
        },
        {
          comment: '#1165',
          input: '.tabs{<i>width: 10px;<i1>        // comment follows rule<i1>// another comment new line<i1>}',
          output: '.tabs {<o>    width: 10px;<o>    // comment follows rule<o>    // another comment new line<o>}'
        },

        {
          comment: "#736",
          input: '/*\n * comment\n */<i>/* another comment */<i>body{}<i>',
          output: '/*\n * comment\n */<o>/* another comment */<o>body {}'
        },
        {
          comment: "#1348",
          input: '.demoa1 {<i>text-align:left; //demoa1 instructions for LESS note visibility only<i1>}<i>.demob {<i>text-align: right;<i>}',
          output: '.demoa1 {<o>    text-align: left; //demoa1 instructions for LESS note visibility only<o>}<new_rule>.demob {<o>    text-align: right;<o>}'
        },
        {
          comment: "#1440",
          input: [
            '#search-text {',
            '  width: 43%;',
            '  // height: 100%;',
            '  border: none;',
            '}'
          ],
          output: [
            '#search-text {',
            '    width: 43%;',
            '    // height: 100%;',
            '    border: none;',
            '}'
          ]
        },
        {
          input: '.demoa2 {<i>text-align:left;<i>}<i>//demob instructions for LESS note visibility only<i1>.demob {<i>text-align: right}',
          output: '.demoa2 {<o>    text-align: left;<o>}<new_rule>//demob instructions for LESS note visibility only<o>.demob {<o>    text-align: right\n}'
        },
        {
          comment: 'new lines between rules - #531 and #857',
          input: '.div{}<i1>.span {<i>}',
          output: '.div {}<new_rule>.span {}'
        },
        {
          input: '/**/<i>/**/<i>//<i1>/**/<i>.div{}<i>/**/<i>/**/<i>//<i1>/**/<i>.span {<i>}',
          output: '/**/<o>/**/<o>//<o>/**/<o>.div {}<new_rule>/**/<o>/**/<o>//<o>/**/<o>.span {}'
        },
        {
          input: '//<i1>.div{}<i>//<i1>.span {<i>}',
          output: '//<o>.div {}<new_rule>//<o>.span {}'
        },
        {
          input: '.selector1 {<i>margin: 0; <i>/* This is a comment including an url http://domain.com/path/to/file.ext */<i>}<i1>.div{<i>height:15px;<i>}',
          output: '.selector1 {<o>    margin: 0;<o>    /* This is a comment including an url http://domain.com/path/to/file.ext */<o>}<new_rule>.div {<o>    height: 15px;<o>}'
        },
        {
          input: '.tabs{<i>width:10px;//end of line comment<i1>height:10px;//another<i1>}<i>.div{<i>height:15px;<i>}',
          output: '.tabs {<o>    width: 10px; //end of line comment<o>    height: 10px; //another<o>}<new_rule>.div {<o>    height: 15px;<o>}'
        },
        {
          input: '#foo {<i>background-image: url(foo@2x.png);<i>    @font-face {<i>        font-family: "Bitstream Vera Serif Bold";<i>        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");<i>    }<i>}<i>.div{<i>height:15px;<i>}',
          output: '#foo {<o>    background-image: url(foo@2x.png);<new_rule>    @font-face {<o>        font-family: "Bitstream Vera Serif Bold";<o>        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");<o>    }<o>}<new_rule>.div {<o>    height: 15px;<o>}'
        },
        {
          input: '@media screen {<i>    #foo:hover {<i>        background-image: url(foo@2x.png);<i>    }<i>    @font-face {<i>        font-family: "Bitstream Vera Serif Bold";<i>        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");<i>    }<i>}<i>.div{<i>height:15px;<i>}',
          output: '@media screen {<o>    #foo:hover {<o>        background-image: url(foo@2x.png);<o>    }<new_rule>    @font-face {<o>        font-family: "Bitstream Vera Serif Bold";<o>        src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");<o>    }<o>}<new_rule>.div {<o>    height: 15px;<o>}'
        },
        {
          input: '@font-face {<i>    font-family: "Bitstream Vera Serif Bold";<i>    src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");<i>}<i1>@media screen {<i>    #foo:hover {<i>        background-image: url(foo.png);<i>    }<i>    @media screen and (min-device-pixel-ratio: 2) {<i>        @font-face {<i>            font-family: "Helvetica Neue";<i>        }<i>        #foo:hover {<i>            background-image: url(foo@2x.png);<i>        }<i>    }<i>}',
          output: '@font-face {<o>    font-family: "Bitstream Vera Serif Bold";<o>    src: url("http://developer.mozilla.org/@api/deki/files/2934/=VeraSeBd.ttf");<o>}<new_rule>@media screen {<o>    #foo:hover {<o>        background-image: url(foo.png);<o>    }<new_rule>    @media screen and (min-device-pixel-ratio: 2) {<o>        @font-face {<o>            font-family: "Helvetica Neue";<o>        }<new_rule>        #foo:hover {<o>            background-image: url(foo@2x.png);<o>        }<o>    }<o>}'
        },
        {
          input: 'a:first-child{<i>color:red;<i>div:first-child{<i>color:black;<i>}<i>}<i>.div{<i>height:15px;<i>}',
          output: 'a:first-child {<o>    color: red;<new_rule>    div:first-child {<o>        color: black;<o>    }<o>}<new_rule>.div {<o>    height: 15px;<o>}'
        },
        {
          input: 'a:first-child{<i>color:red;<i>div:not(.peq){<i>color:black;<i>}<i>}<i>.div{<i>height:15px;<i>}',
          output: 'a:first-child {<o>    color: red;<new_rule>    div:not(.peq) {<o>        color: black;<o>    }<o>}<new_rule>.div {<o>    height: 15px;<o>}'
        }
      ]
    },
    {
      name: "Handle LESS property name interpolation",
      description: "",
      tests: [
        { unchanged: 'tag {\n    @{prop}: none;\n}' },
        { input: 'tag{@{prop}:none;}', output: 'tag {\n    @{prop}: none;\n}' },
        { input: 'tag{ @{prop}: none;}', output: 'tag {\n    @{prop}: none;\n}' },
        {
          comment: "can also be part of property name",
          unchanged: 'tag {\n    dynamic-@{prop}: none;\n}'
        },
        { input: 'tag{dynamic-@{prop}:none;}', output: 'tag {\n    dynamic-@{prop}: none;\n}' },
        { input: 'tag{ dynamic-@{prop}: none;}', output: 'tag {\n    dynamic-@{prop}: none;\n}' }
      ]
    }, {
      name: "Handle LESS property name interpolation, test #631",
      description: "",
      tests: [
        { unchanged: '.generate-columns(@n, @i: 1) when (@i =< @n) {\n    .column-@{i} {\n        width: (@i * 100% / @n);\n    }\n    .generate-columns(@n, (@i + 1));\n}' },
        {
          input: '.generate-columns(@n,@i:1) when (@i =< @n){.column-@{i}{width:(@i * 100% / @n);}.generate-columns(@n,(@i + 1));}',
          output: '.generate-columns(@n, @i: 1) when (@i =< @n) {\n    .column-@{i} {\n        width: (@i * 100% / @n);\n    }\n    .generate-columns(@n, (@i + 1));\n}'
        }
      ]
    }, {
      name: "Handle LESS function parameters",
      description: "",
      tests: [
        { input: 'div{.px2rem(width,12);}', output: 'div {\n    .px2rem(width, 12);\n}' },
        //mixin next to 'background: url("...")' should not add a linebreak after the comma
        { unchanged: 'div {\n    background: url("//test.com/dummy.png");\n    .px2rem(width, 12);\n}' }
      ]
    }, {
      name: "Psuedo-classes vs Variables",
      description: "",
      tests: [
        { unchanged: '@page :first {}' }, {
          comment: "Assume the colon goes with the @name. If we're in LESS, this is required regardless of the at-string.",
          input: '@page:first {}',
          output: '@page: first {}'
        },
        { unchanged: '@page: first {}' }
      ]
    }, {
      name: "Issue 1411 -- LESS Variable Assignment Spacing",
      description: "",
      tests: [{
          unchanged: [
            '@set: {',
            '    one: blue;',
            '    two: green;',
            '    three: red;',
            '}',
            '.set {',
            '    each(@set, {',
            '        @{key}-@{index}: @value;',
            '    });',
            '}'
          ]
        },
        { unchanged: '@light-blue: @nice-blue + #111;' }
      ]
    }, {
      name: "SASS/SCSS",
      description: "",
      tests: [{
          comment: "Basic Interpolation",
          unchanged: 'p {\n    $font-size: 12px;\n    $line-height: 30px;\n    font: #{$font-size}/#{$line-height};\n}'
        },
        { unchanged: 'p.#{$name} {}' }, {
          unchanged: [
            '@mixin itemPropertiesCoverItem($items, $margin) {',
            '    width: calc((100% - ((#{$items} - 1) * #{$margin}rem)) / #{$items});',
            '    margin: 1.6rem #{$margin}rem 1.6rem 0;',
            '}'
          ]
        },
        {
          comment: "Multiple filed issues in LESS due to not(:blah)",
          unchanged: '&:first-of-type:not(:last-child) {}'
        },
        {
          comment: "#1236 - maps standard",
          unchanged: [
            '$theme-colors: (',
            '    primary: $blue,',
            '    secondary: "gray-600"',
            ');'
          ]
        },
        {
          comment: "#1236 - maps single line",
          input: '$theme-colors:(primary: $blue,     secondary: "$gray-600");',
          output: [
            '$theme-colors: (',
            '    primary: $blue,',
            '    secondary: "$gray-600"',
            ');'
          ]
        },
        {
          comment: "#1236 - maps with functions",
          input: [
            '$maps:(x: 80px,     y: "something",    ',
            'z: calc(10 + 10)',
            ');'
          ],
          output: [
            '$maps: (',
            '    x: 80px,',
            '    y: "something",',
            '    z: calc(10 + 10)',
            ');'
          ]
        },
        {
          comment: "#2341 - a map must not outdent subsequent declarations",
          unchanged: [
            '.theme {',
            '    $colors: (',
            '        light: red,',
            '        dark: blue',
            '    );',
            '    color: red;',
            '}'
          ]
        },
        {
          comment: "#2341 - a map with !default ends before the next function",
          unchanged: [
            '.theme {',
            '    $colors: (',
            '        $light: (red, orange),',
            '        dark: rgb(1, 2, 3)',
            '    ) !default;',
            '    grid-template-columns: repeat(2, 60px);',
            '}'
          ]
        },
        {
          unchanged: [
            'div {',
            '    &:not(:first-of-type) {',
            '        background: red;',
            '    }',
            '}'
          ]
        }

      ]
    }, {
      name: "Proper handling of colon in selectors",
      description: "Space before a colon in a selector must be preserved, as it means pseudoclass/pseudoelement on any child",
      options: [{ name: "selector_separator_newline", value: "false" }],
      tests: [
        { unchanged: 'a :b {}' },
        { unchanged: 'a ::b {}' },
        { unchanged: 'a:b {}' },
        { unchanged: 'a::b {}' },
        {
          comment: "Issue #2563: newline or tab before a colon is still a descendant combinator",
          input: 'a\n:hover { color: red }',
          output: [
            'a :hover {',
            '    color: red',
            '}'
          ]
        },
        {
          input: 'ul\n\t::marker { color: red }',
          output: [
            'ul ::marker {',
            '    color: red',
            '}'
          ]
        },
        {
          input: 'h1\t:any-link { color: red }',
          output: [
            'h1 :any-link {',
            '    color: red',
            '}'
          ]
        },
        {
          input: 'a {}, a::b {}, a   ::b {}, a:b {}, a   :b {}',
          output: 'a {}\n, a::b {}\n, a ::b {}\n, a:b {}\n, a :b {}'
        },
        {
          unchanged: [
            '.card-blue ::-webkit-input-placeholder {',
            '    color: #87D1FF;',
            '}'
          ]
        },
        {
          unchanged: [
            'div [attr] :not(.class) {',
            '    color: red;',
            '}'
          ]
        },
        {
          comment: "Issue #1233",
          unchanged: [
            '.one {',
            '    color: #FFF;',
            '    // pseudo-element',
            '    span:not(*::selection) {',
            '        margin-top: 0;',
            '    }',
            '}',
            '.two {',
            '    color: #000;',
            '    // pseudo-class',
            '    span:not(*:active) {',
            '        margin-top: 0;',
            '    }',
            '}'
          ]
        }
      ]
    }, {
      name: "Colon in media features - (#1737)",
      description: "There is no space before the colon of a feature, but a space before a pseudo-class is kept",
      tests: [{
          comment: 'Issue #1737',
          input: '@media only screen and (max-width        :      1024px) {}',
          output: '@media only screen and (max-width: 1024px) {}'
        },
        {
          input: '@media (min-width : 1px) and (max-width\n: 2px) {\n    a :hover {}\n}',
          output: '@media (min-width: 1px) and (max-width: 2px) {\n    a :hover {}\n}'
        },
        {
          input: '@supports (display : grid) and (not (display : inline-grid)) {}',
          output: '@supports (display: grid) and (not (display: inline-grid)) {}'
        },
        {
          comment: 'SCSS and Less',
          input: '@media ($feature : 1px) and (max-#{$b} : $c) and (@d : @e) {}',
          output: '@media ($feature: 1px) and (max-#{$b}: $c) and (@d: @e) {}'
        },
        {
          comment: 'selectors',
          unchanged: [
            '@supports selector(a :focus-visible) {}',
            '@supports not (selector(a :is(b :hover))) {}',
            '@scope (a :hover) to (b :hover) {}',
            'a:not(b :hover) {}'
          ]
        }
      ]
    }, {
      name: "Regresssion Tests",
      description: "General Regression tests for known issues",
      options: [{ name: "selector_separator_newline", value: "false" }],
      tests: [{
        unchanged: [
          '@media(min-width:768px) {',
          '    .selector::after {',
          '        /* property: value */',
          '    }',
          '    .other-selector {',
          '        /* property: value */',
          '    }',
          '}'
        ]
      }, {
        comment: "#1236 - SCSS/SASS Maps with selector_separator_newline = false",
        unchanged: '$font-weights: ("regular": 400, "medium": 500, "bold": 700);'
      }, {
        unchanged: [
          '.fa-rotate-270 {',
          '    filter: progid:DXImageTransform.Microsoft.BasicImage(rotation=3);',
          '}'
        ]
      }, {
        comment: "#2056 - Extra space before !important added",
        unchanged: [
          '.x {',
          '    $d: a !default;',
          '}'
        ]
      }, {
        unchanged: [
          '.x {',
          '    $d: a !default;',
          '    @if $x !=0 {',
          '        color: $var !important;',
          '    }',
          '}'
        ]
      }, {
        comment: "#2223 - Do not remove space after scss comparison operators",
        unchanged: [
          '@if $positions == 10 {',
          '    .a {',
          '        left: $i * if($i != $positions, 10%, 15%);',
          '        top: if($a >= $b, 1px, 2px);',
          '        bottom: if($a <= $b, 1px, 2px);',
          '    }',
          '}'
        ]
      }, {
        input: [
          '@if $x ==10 {',
          '    a[data-x = "y"] {',
          '        color: red;',
          '    }',
          '}'
        ],
        output: [
          '@if $x ==10 {',
          '    a[data-x="y"] {',
          '        color: red;',
          '    }',
          '}'
        ]
      }, {
        comment: "#2051 - css format removes space after quoted value",
        unchanged: [
          'q {',
          '    quotes: \\\'"\\\' \\\'"\\\' "\\\'" "\\\'";',
          '    quotes: "some" \\\'thing\\\' "different";',
          '    quotes: \\\'some\\\' "thing" \\\'different\\\';',
          '}'
        ]
      }]
    }, {
      name: "Regression tests - with default options",
      description: "",
      tests: [{
        comment: "Issue #1798 - space after strings in preserved",
        unchanged: '@use "variables" as *;'
      }, {
        comment: "Issue #1976 - support the new @forwards syntax",
        input: [
          '@forwards "a" with (',
          '   $a: 2',
          ');'
        ],
        output: '@forwards "a" with ($a: 2);'
      }]
    }, {
      name: "Issue #1817",
      description: "",
      tests: [{
        comment: "ensure that properties that are expected to have multiline values persist new lines",
        unchanged: [
          '.grid {',
          '    grid-template:',
          '        "top-bar top-bar" 100px',
          '        "left-bar center" 100px;',
          '}'
        ]
      }, {
        comment: "property values that have string followed by other identifiers should persist spacing",
        input: [
          '.grid {grid-template: "top-bar" 100px;}'
        ],
        output: [
          '.grid {',
          '    grid-template: "top-bar" 100px;',
          '}'
        ]
      }, {
        input: [
          'div {',
          'grid-template-areas: "a"',
          ' "b" ',
          '                    "c";',
          '}'
        ],
        output: [
          'div {',
          '    grid-template-areas: "a"',
          '        "b"',
          '        "c";',
          '}'
        ]
      }, {
        input: [
          'div {',
          'grid-template: "a a a" 20%',
          ' [main-top] "b b b" 1fr',
          '                    "b b b" auto;',
          '}'
        ],
        output: [
          'div {',
          '    grid-template: "a a a" 20%',
          '        [main-top] "b b b" 1fr',
          '        "b b b" auto;',
          '}'
        ]
      }]
    }, {
      name: "Issue #2214",
      description: "",
      tests: [{
        comment: "the grid shorthand keeps multiline values",
        unchanged: [
          'body {',
          '    grid:',
          '        "header" auto',
          '        "main" 1fr',
          '        "footer" auto;',
          '}'
        ]
      }, {
        comment: "rows can end with a bracket",
        unchanged: [
          'a {',
          '    grid: [top] "header" 1fr [middle]',
          '        [middle] "main" 2fr [bottom];',
          '}'
        ]
      }, {
        comment: "rows can end with a parenthesis",
        unchanged: [
          'a {',
          '    grid-template:',
          '        "a" minmax(10px, 1fr)',
          '        "b" repeat(2, 1fr)',
          '        / auto 1fr;',
          '}'
        ]
      }, {
        comment: "rows ending with a bracket, !important and comments",
        unchanged: [
          'a {',
          '    grid:',
          '        "a" 1fr [x] // one',
          '        "b" minmax(1px, 2px)',
          '        /* two */',
          '        "c" auto [y]',
          '        !important;',
          '}'
        ]
      }, {
        comment: "line breaks inside parentheses don't end a row",
        input: [
          'a {',
          '    grid: repeat(2, minmax(1px, 1fr)',
          '        10px) / auto;',
          '}'
        ],
        output: [
          'a {',
          '    grid: repeat(2, minmax(1px, 1fr) 10px) / auto;',
          '}'
        ]
      }, {
        comment: "function arguments and SCSS maps don't change",
        input: [
          'a {',
          '    grid: f(a, [b]',
          '        [c]);',
          '    $m: (',
          '        grid: minmax(1px, 2px)',
          '        [b]',
          '    );',
          '}'
        ],
        output: [
          'a {',
          '    grid: f(a, [b] [c]);',
          '    $m: (',
          '        grid: minmax(1px, 2px) [b]',
          '    );',
          '}'
        ]
      }, {
        comment: "properties that are not listed don't change",
        input: [
          'a {',
          '    grid-template-columns: [start] minmax(1em, 1fr)',
          '        [end];',
          '}'
        ],
        output: [
          'a {',
          '    grid-template-columns: [start] minmax(1em, 1fr) [end];',
          '}'
        ]
      }, {
        comment: "a selector that ends in grid is not the grid property",
        input: [
          '.grid:hover .a',
          '.b {',
          '    margin: 0',
          '        auto;',
          '}'
        ],
        output: [
          '.grid:hover .a .b {',
          '    margin: 0 auto;',
          '}'
        ]
      }, {
        comment: "the last declaration in a block may not have a semicolon",
        input: [
          'a {',
          '    grid: auto-flow / 1fr',
          '}',
          '.b',
          '.c {',
          '    color: red;',
          '}'
        ],
        output: [
          'a {',
          '    grid: auto-flow / 1fr',
          '}',
          '.b .c {',
          '    color: red;',
          '}'
        ]
      }, {
        comment: "a \"/\" can start its own line, and empty lines between rows are removed",
        input: [
          'a {',
          '    grid:',
          '        [a] "x" 1fr [b]',
          '',
          '        [c] "y" 1fr [d]',
          '        / auto 1fr;',
          '}'
        ],
        output: [
          'a {',
          '    grid:',
          '        [a] "x" 1fr [b]',
          '        [c] "y" 1fr [d]',
          '        / auto 1fr;',
          '}'
        ]
      }]
    }, {
      name: "Issue #2214 with newline_between_rules",
      description: "",
      options: [
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [{
        comment: "a row that starts with \"/\" is not a comment above the next rule",
        input: [
          'a {',
          '    grid: "x"',
          '        / 1fr;',
          '    &:hover {',
          '        color: red;',
          '    }',
          '}'
        ],
        output: [
          'a {',
          '    grid: "x"',
          '        / 1fr;',
          '',
          '    &:hover {',
          '        color: red;',
          '    }',
          '}'
        ]
      }]
    }, {
      name: "Issue #2214 with brace_style expand",
      description: "",
      options: [
        { name: "brace_style", value: "'expand'" }
      ],
      tests: [{
        unchanged: [
          'a',
          '{',
          '    grid: [top] "header" 1fr [middle]',
          '        [middle] "main" 2fr [bottom];',
          '}'
        ]
      }]
    }, {
      name: "Issue #645, #1233",
      description: "",
      options: [
        { name: "selector_separator_newline", value: "true" },
        { name: "preserve_newlines", value: "true" },
        { name: "newline_between_rules", value: "true" }

      ],
      tests: [{
          unchanged: [
            '/* Comment above first rule */',
            '',
            'body {',
            '    display: none;',
            '}',
            '',
            '/* Comment between rules */',
            '',
            'ul,',
            '',
            '/* Comment between selectors */',
            '',
            'li {',
            '    display: none;',
            '}',
            '',
            '/* Comment after last rule */'
          ]
        },
        {
          input: [
            '.one  {',
            '    color: #FFF;',
            '    // pseudo-element',
            '    span:not(*::selection) {',
            '        margin-top: 0;',
            '    }',
            '}',
            '.two {',
            '    color: #000;',
            '    // pseudo-class',
            '    span:not(*:active) {',
            '        margin-top: 0;',
            '    }',
            '}'
          ],
          output: [
            '.one {',
            '    color: #FFF;',
            '',
            '    // pseudo-element',
            '    span:not(*::selection) {',
            '        margin-top: 0;',
            '    }',
            '}',
            '',
            '.two {',
            '    color: #000;',
            '',
            '    // pseudo-class',
            '    span:not(*:active) {',
            '        margin-top: 0;',
            '    }',
            '}'
          ]
        }
      ]
    }, {
      name: "Extend Tests",
      description: "Test for '@extend'",
      options: [],
      tests: [{
        unchanged: [
          '.btn-group-radios {',
          '    .btn:hover {',
          '        &:hover,',
          '        &:focus {',
          '            @extend .btn-blue:hover;',
          '        }',
          '    }',
          '}'
        ]
      }, {
        unchanged: [
          '.item-warning {',
          '    @extend btn-warning:hover;',
          '}',
          '.item-warning-wrong {',
          '    @extend btn-warning: hover;',
          '}'
        ]
      }, {
        unchanged: [
          '.item-warning {',
          '    @extend .color1, .hover2;',
          '}'
        ]
      }]
    }, {
      name: "Import Tests",
      description: "Test for '@import'",
      options: [],
      tests: [{
        input: [
          '@import "custom.css";.rule{}',
          'a, p {}'
        ],
        output: [
          '@import "custom.css";',
          '.rule {}',
          'a,',
          'p {}'
        ]
      }, {
        input: [
          '@import url("bluish.css") projection,tv;.rule{}',
          'a, p {}'
        ],
        output: [
          '@import url("bluish.css") projection, tv;',
          '.rule {}',
          'a,',
          'p {}'
        ]
      }]
    }, {
      name: "Important",
      description: "Spacing of !important",
      options: [],
      tests: [{
        input: 'a {\n    color: blue  !important;\n}',
        output: 'a {\n    color: blue !important;\n}'
      }, {
        input: 'a {\n    color: blue!important;\n}',
        output: 'a {\n    color: blue !important;\n}'
      }, {
        unchanged: 'a {\n    color: blue !important;\n}'
      }, {
        unchanged: '.blue\\\\! {\n    color: blue !important;\n}'
      }]
    }, {
      name: "Escape",
      description: "",
      options: [],
      tests: [{
        unchanged: 'a:not(.color\\\\:blue) {\n    color: blue !important;\n}'
      }, {
        unchanged: '.blue\\\\:very {\n    color: blue !important;\n}'
      }, {
        fragment: true,
        unchanged: 'a:not(.color\\\\'
      }, {
        fragment: true,
        unchanged: 'a:not\\\\'
      }]
    }, {
      name: "indent_empty_lines true",
      description: "",
      options: [
        { name: "indent_empty_lines", value: "true" },
        //Necessary to test
        { name: "preserve_newlines", value: "true" }
      ],
      tests: [{
        fragment: true,
        input: [
          'a {',
          '',
          'width: auto;',
          '',
          'height: auto;',
          '',
          '}'
        ],
        output: [
          'a {',
          '    ',
          '    width: auto;',
          '    ',
          '    height: auto;',
          '    ',
          '}'
        ]
      }]
    }, {
      name: "indent_empty_lines false",
      description: "",
      options: [
        { name: "indent_empty_lines", value: "false" },
        //Necessary to test
        { name: "preserve_newlines", value: "true" }
      ],
      tests: [{
        fragment: true,
        unchanged: [
          'a {',
          '',
          '    width: auto;',
          '',
          '    height: auto;',
          '',
          '}'
        ]
      }]
    }, {
      name: "brace_style = expand",
      description: "",
      matrix: [{
        options: [
          { name: "brace_style", value: "'expand'" },
          { name: "selector_separator_newline", value: "false" },
          { name: "newline_between_rules", value: "true" }
        ],
        empty_line_indent: '',
        newline: '\n'
      }, {
        options: [
          { name: "brace_style", value: "'expand'" },
          { name: "indent_empty_lines", value: "true" },
          { name: "selector_separator_newline", value: "false" },
          { name: "preserve_newlines", value: "true" }
        ],
        empty_line_indent: '    \\n',
        newline: ''
      }, {
        options: [
          { name: "brace_style", value: "'expand'" },
          { name: "indent_empty_lines", value: "false" },
          { name: "selector_separator_newline", value: "false" },
          { name: "preserve_newlines", value: "true" }
        ],
        empty_line_indent: '\\n',
        newline: ''
      }],

      tests: [{
        input: [
          'a, b, .c {',
          '    width: auto;',
          '  ',
          '    height: auto;',
          '}'
        ],
        output: [
          'a, b, .c',
          '{',
          '    width: auto;',
          '{{empty_line_indent}}    height: auto;',
          '}'
        ]
      }, {
        comment: 'edge case - empty line after { should not be indented without indent_empty_lines',
        input: [
          'a, b, .c {',
          '',
          '    width: auto;',
          '}'
        ],
        output: [
          'a, b, .c',
          '{',
          '{{empty_line_indent}}    width: auto;',
          '}'
        ]
      }, {
        comment: 'mixins call with object notation, and brace_style="expand"',
        input: [
          '.example({',
          '    color:red;',
          '});'
        ],
        output: [
          '.example(',
          '    {',
          '        color:red;',
          '    }',
          ');'
        ]
      }, {
        comment: 'integration test of newline_between_rules, imports, and brace_style="expand"',
        input: '.a{} @import "custom.css";.rule{}',
        output: [
          '.a',
          '{}',
          '{{newline}}@import "custom.css";',
          '{{newline}}.rule',
          '{}'
        ]
      }]
    }, {
      name: "LESS mixins",
      description: "",
      tests: [{
        unchanged: [
          '.btn {',
          '    .generate-animation(@mykeyframes, 1.4s, .5s, 1, ease-out);',
          '}',
          '.mymixin(@color: #ccc; @border-width: 1px) {',
          '    border: @border-width solid @color;',
          '}',
          'strong {',
          '    &:extend(a:hover);',
          '}'
        ]
      }, {
        unchanged: [
          '.test {',
          '    .example({',
          '        color:red;',
          '    });',
          '}'
        ]
      }, {
        unchanged: [
          '.example2({',
          '    display:none;',
          '});'
        ]
      }, {
        unchanged: [
          '.aa {',
          '    .mq-medium(a, {',
          '        background: red;',
          '    });',
          '}'
        ]
      }, {
        unchanged: [
          '@selectors: blue, green, red;',
          'each(@selectors, {',
          '    .sel-@{value} {',
          '        a: b;',
          '    }',
          '});'
        ]
      }, {
        comment: 'Ensure simple closing parens do not break behavior',
        unchanged: [
          'strong {',
          '    &:extend(a:hover));',
          '}',
          '.btn {',
          '    .generate-animation(@mykeyframes, 1.4s, .5s, 1, ease-out);',
          '}',
          '.mymixin(@color: #ccc; @border-width: 1px) {',
          '    border: @border-width solid @color;',
          '}',
          'strong {',
          '    &:extend(a:hover);',
          '}'
        ]
      }, {
        comment: 'indent multi-line parens',
        unchanged: [
          '.btn {',
          '    .generate-animation(@mykeyframes, 1.4s,',
          '        .5s, 1, ease-out);',
          '}',
          '.mymixin(@color: #ccc;',
          '    @border-width: 1px) {',
          '    border: @border-width solid @color;',
          '}'
        ]
      }, {
        comment: 'format inside mixin parens',
        input: [
          '.btn {',
          '    .generate-animation(@mykeyframes,1.4s,.5s,1,ease-out);',
          '}',
          '.mymixin(@color:#ccc;@border-width:1px) {',
          '    border:@border-width solid @color;',
          '}'
        ],
        output: [
          '.btn {',
          '    .generate-animation(@mykeyframes, 1.4s, .5s, 1, ease-out);',
          '}',
          '.mymixin(@color: #ccc; @border-width: 1px) {',
          '    border: @border-width solid @color;',
          '}'
        ]
      }, {
        comment: 'Issue #2380 - each() mixin should not break indentation of subsequent rules',
        unchanged: [
          '.my-function(@iterator) {',
          '    each(@iterator, {',
          '        color: red;',
          '    });',
          '    .correct-indentation {',
          '        color: blue;',
          '    }',
          '}'
        ]
      }, {
        comment: 'nested calls',
        input: '.a { each(@x, { each(@y, { c: d; }); }); e { f: g } }',
        output: [
          '.a {',
          '    each(@x, {',
          '        each(@y, {',
          '            c: d;',
          '        });',
          '    });',
          '    e {',
          '        f: g',
          '    }',
          '}'
        ]
      }, {
        comment: 'a call at the top level followed by a rule',
        input: [
          'each(@selectors, { a: b; });',
          '.c { d: e }'
        ],
        output: [
          'each(@selectors, {',
          '    a: b;',
          '});',
          '.c {',
          '    d: e',
          '}'
        ]
      }, {
        input: '.a { each(range(4), { b: c; }); d { e: f } }',
        output: [
          '.a {',
          '    each(range(4), {',
          '        b: c;',
          '    });',
          '    d {',
          '        e: f',
          '    }',
          '}'
        ]
      }, {
        comment: 'the block does not start the argument, so it is indented',
        input: '.a { .m(@r: { b: c }); d { e: f } }',
        output: [
          '.a {',
          '    .m(@r: {',
          '            b: c',
          '        });',
          '    d {',
          '        e: f',
          '    }',
          '}'
        ]
      }, {
        input: '.a { .m(#fff; { b: c }); d { e: f } }',
        output: [
          '.a {',
          '    .m(#fff; {',
          '            b: c',
          '        });',
          '    d {',
          '        e: f',
          '    }',
          '}'
        ]
      }, {
        comment: 'detached ruleset',
        input: '.a { @d: { b: c } d { e: f } }',
        output: [
          '.a {',
          '    @d: {',
          '        b: c',
          '    }',
          '    d {',
          '        e: f',
          '    }',
          '}'
        ]
      }, {
        comment: 'SCSS map with nested parentheses',
        input: '.a { $m: (k: (b: c, d: (e: f))); g { h: i } }',
        output: [
          '.a {',
          '    $m: (',
          '        k: (b: c, d: (e: f))',
          '    );',
          '    g {',
          '        h: i',
          '    }',
          '}'
        ]
      }, {
        input: '.a { @include x($b, { }); c { d: e } }',
        output: [
          '.a {',
          '    @include x($b, {});',
          '    c {',
          '        d: e',
          '    }',
          '}'
        ]
      }, {
        comment: 'more than one block in a call',
        input: '.a { .m({ b: c }, { d: e }); f { g: h } }',
        output: [
          '.a {',
          '    .m({',
          '        b: c',
          '    }, {',
          '        d: e',
          '    });',
          '    f {',
          '        g: h',
          '    }',
          '}'
        ]
      }, {
        comment: 'arguments after a block',
        input: '.a { .m(@x, { b: c }, 1, { d: e }); f { g: h } }',
        output: [
          '.a {',
          '    .m(@x, {',
          '        b: c',
          '    }, 1, {',
          '        d: e',
          '    });',
          '    f {',
          '        g: h',
          '    }',
          '}'
        ]
      }, {
        input: '.a { .m({}, {}); b { c: d } }',
        output: [
          '.a {',
          '    .m({}, {});',
          '    b {',
          '        c: d',
          '    }',
          '}'
        ]
      }, {
        comment: 'the rule after a selector list that ends with "," is not indented',
        input: [
          'a, { b: c }',
          'd { e: f }'
        ],
        output: [
          'a,',
          '{',
          'b: c',
          '}',
          'd {',
          '    e: f',
          '}'
        ]
      }, {
        input: [
          'x { a, { b: c } d { e: f } }',
          'y { z: w }'
        ],
        output: [
          'x {',
          '    a,',
          '    {',
          '    b: c',
          '}',
          '    d {',
          '        e: f',
          '    }',
          '}',
          'y {',
          '    z: w',
          '}'
        ]
      }, {
        comment: 'unbalanced braces',
        input: '.a { .m({ b: c }); } } d { e: f }',
        output: [
          '.a {',
          '    .m({',
          '        b: c',
          '    });',
          '}',
          '}',
          'd {',
          '    e: f',
          '}'
        ]
      }, {
        comment: 'unbalanced parentheses',
        input: '.a { .m(, { b: c; } d { e: f } }',
        output: [
          '.a {',
          '    .m(, {',
          '        b: c;',
          '    }',
          '        d {',
          '            e: f',
          '        }',
          '    }'
        ]
      }]
    }, {
      name: 'Blocks passed to functions and mixins, newline_between_rules',
      description: "",
      options: [
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [{
        input: '.a { each(@x, { b: c; }); d { e: f } }',
        output: [
          '.a {',
          '    each(@x, {',
          '        b: c;',
          '    });',
          '',
          '    d {',
          '        e: f',
          '    }',
          '}'
        ]
      }, {
        input: '.a { .m({ b: c }, { d: e }); f { g: h } }',
        output: [
          '.a {',
          '    .m({',
          '        b: c',
          '    }, {',
          '        d: e',
          '    });',
          '',
          '    f {',
          '        g: h',
          '    }',
          '}'
        ]
      }, {
        comment: 'no empty line before the "{" that follows a block',
        input: '.a { @include x({ b: c }) { d: e } }',
        output: [
          '.a {',
          '    @include x({',
          '        b: c',
          '    }) {',
          '        d: e',
          '    }',
          '}'
        ]
      }]
    }, {
      name: 'Blocks passed to functions and mixins, brace_style expand',
      description: "",
      options: [
        { name: "brace_style", value: "'expand'" },
        { name: "newline_between_rules", value: "true" },
        { name: "selector_separator_newline", value: "false" }
      ],
      tests: [{
        input: '.a { each(@x, { b: c; }); d { e: f } }',
        output: [
          '.a',
          '{',
          '    each(@x,',
          '        {',
          '            b: c;',
          '        }',
          '    );',
          '',
          '    d',
          '    {',
          '        e: f',
          '    }',
          '}'
        ]
      }, {
        input: '.a { .m({ b: c }, { d: e }); f { g: h } }',
        output: [
          '.a',
          '{',
          '    .m(',
          '        {',
          '            b: c',
          '        },',
          '        {',
          '            d: e',
          '        }',
          '    );',
          '',
          '    f',
          '    {',
          '        g: h',
          '    }',
          '}'
        ]
      }, {
        input: '.a { .m(@x, { b: c }, 1, { d: e }); f { g: h } }',
        output: [
          '.a',
          '{',
          '    .m(@x,',
          '        {',
          '            b: c',
          '        }, 1,',
          '        {',
          '            d: e',
          '        }',
          '    );',
          '',
          '    f',
          '    {',
          '        g: h',
          '    }',
          '}'
        ]
      }, {
        input: '.a { .m({}, {}); b { c: d } }',
        output: [
          '.a',
          '{',
          '    .m(',
          '        {},',
          '        {}',
          '    );',
          '',
          '    b',
          '    {',
          '        c: d',
          '    }',
          '}'
        ]
      }]
    }, {
      name: "Preserve Newlines and max number of new lines",
      options: [
        { name: "preserve_newlines", value: "true" },
        { name: "max_preserve_newlines", value: "2" }
      ],
      description: "",
      tests: [{
        input: 'p {\n\n\n\n    color: blue;\n}',
        output: 'p {\n\n    color: blue;\n}'
      }, {
        unchanged: 'p {\n\n    color: blue;\n}'
      }, {
        unchanged: 'p {\n    color: blue;\n}'
      }]
    }, {
      name: "Issue #2012, #2147",
      description: "Avoid whitespace between first colon and next character in non nested at-rules",
      options: [],
      tests: [{
        unchanged: '@extend .btn-blue:hover;'
      }, {
        unchanged: '@import url("chrome://communicator/skin/");'
      }, {
        unchanged: '@apply w-4 lg:w-10 space-y-3 lg:space-x-12;'
      }, {
        unchanged: [
          'h3 {',
          '    @apply flex flex-col lg:flex-row space-y-3 lg:space-x-12 items-start;',
          '}'
        ]
      }, {
        unchanged: [
          '.btn {',
          '    @apply relative [transition:box-shadow_120ms_ease,transform_120ms_ease] font-bold;',
          '}'
        ]
      }, {
        comment: 'Tailwind arbitrary value without whitespace after the comma stays unchanged',
        unchanged: [
          '.btn {',
          '    @apply [mask-image:linear-gradient(to_right,transparent,black)] [&_p]:mt-4;',
          '}'
        ]
      }, {
        comment: 'SCSS bracketed list keeps the space after commas',
        unchanged: '$grid: [a, b, c];'
      }, {
        comment: 'CSS grid line names keep the space after commas',
        unchanged: [
          '.a {',
          '    grid-template-columns: [full-start, main-start] 1fr [main-end, full-end];',
          '}'
        ]
      }, {
        comment: 'Nested brackets: whitespace after a comma is kept or omitted as in the source',
        unchanged: '$list: [[a, b],[c,d], e];'
      }, {
        comment: 'A newline after a comma inside brackets is kept',
        input: '$grid: [a,\n b,\n c];',
        output: '$grid: [a,\n    b,\n    c];'
      }, {
        comment: 'Multi-line CSS grid line names keep their line break',
        unchanged: [
          '.a {',
          '    grid-template-columns: [full-start,',
          '        main-start] 1fr [main-end, full-end];',
          '}'
        ]
      }, {
        comment: 'Multi-line SCSS list keeps one item per line',
        input: '$breakpoints: [\n    small,\n    medium,\n    large\n];',
        output: '$breakpoints: [ small,\n    medium,\n    large];'
      }, {
        comment: 'Only the commas followed by a newline break the line',
        input: '$list: [a, b,\nc,d,\ne, f];',
        output: '$list: [a, b,\n    c,d,\n    e, f];'
      }, {
        comment: 'Newlines after commas inside nested brackets are kept',
        input: '$list: [[a,\nb], [c,d],\n[e, f]];',
        output: '$list: [[a,\n    b], [c,d],\n    [e, f]];'
      }, {
        comment: 'A comment after a comma inside brackets stays on its own line',
        input: '$list: [a, // one\nb,\n/* two */\nc];',
        output: '$list: [a, // one\n    b,\n    /* two */\n    c];'
      }, {
        comment: 'Tailwind arbitrary transition list stays unchanged',
        unchanged: [
          '.btn {',
          '    @apply [transition:a_1s,b_1s];',
          '}'
        ]
      }, {
        comment: 'An unclosed bracket does not affect the rest of the file',
        input: '.a{$x: [a,b;}\n.b,.c{margin:0 auto}\n.d{$y: [p, q];color:red}',
        output: '.a {\n    $x: [a,b;\n}\n.b,\n.c {\n    margin: 0 auto\n}\n.d {\n    $y: [p, q];\n    color: red\n}'
      }, {
        comment: 'Attribute selectors still break after the comma',
        input: 'a[b="1,2"],c{color:red}',
        output: 'a[b="1,2"],\nc {\n    color: red\n}'
      }, {
        comment: 'Attribute selectors with unquoted values still break after the comma',
        input: 'a[b=x],c[d],e{color:red}',
        output: 'a[b=x],\nc[d],\ne {\n    color: red\n}'
      }]
    }, {
      name: "Interpolations",
      description: "",
      options: [
        { name: "preserve_newlines", value: "true" },
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [{
        comment: 'They end at their own closing brace',
        input: 'a{b:#{"}"};c:d}',
        output: 'a {\n    b: #{"}"};\n    c: d\n}'
      }, {
        input: 'a{b:#{f(#{$c})};c:d}',
        output: 'a {\n    b: #{f(#{$c})};\n    c: d\n}'
      }, {
        comment: 'They are kept as they are if they have more than one line',
        input: 'a{b:#{f(\n  $c\n)};c:d}',
        output: 'a {\n    b: #{f(\n  $c\n)};\n    c: d\n}'
      }]
    }, {
      name: "Braces and semicolons that are only text",
      description: "",
      options: [
        { name: "preserve_newlines", value: "true" },
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [{
        comment: 'They do not turn a property into a selector',
        input: 'a{b:"{";c:d}',
        output: 'a {\n    b: "{";\n    c: d\n}'
      }, {
        input: 'a{b:#{$c}px;d:e}',
        output: 'a {\n    b: #{$c}px;\n    d: e\n}'
      }, {
        input: 'a{b:/* { */ c}',
        output: 'a {\n    b:\n        /* { */\n        c\n}'
      }, {
        input: 'a{b:c(#{$d}), e(f);}',
        output: 'a {\n    b: c(#{$d}), e(f);\n}'
      }, {
        unchanged: 'a {\n    b: ~"c(@{d})";\n}'
      }, {
        comment: 'They do not turn a selector into a property',
        input: 'a{b:not([c=";"]){d:e}}',
        output: 'a {\n    b:not([c=";"]) {\n        d: e\n    }\n}'
      }, {
        comment: 'They count in an ignored region',
        input: 'a{b:c /* beautify ignore:start */ { /* beautify ignore:end */ d}',
        output: 'a {\n    b:c\n    /* beautify ignore:start */ { /* beautify ignore:end */\n    d\n}'
      }, {
        comment: 'A directive can come after other text in its comment',
        unchanged: '/* a /* beautify ignore:start */ a{b:c} /* beautify ignore:end */'
      }]
    }, {
      name: "Declarations after a nested block",
      description: "They are formatted like the declarations before it",
      options: [
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [{
        input: 'a{&:hover{b:c}d:e;f:g h,i j;k:l}',
        output: 'a {\n    &:hover {\n        b: c\n    }\n\n    d: e;\n    f: g h, i j;\n    k: l\n}'
      }, {
        comment: 'After a nested at-rule',
        input: 'a{@media print{b:c}d:e,f}',
        output: 'a {\n    @media print {\n        b: c\n    }\n\n    d: e, f\n}'
      }, {
        comment: 'Inside a conditional group, after more than one level of nesting',
        input: '@media print{a{b{c{d:e}f:g}h:i,j}}',
        output: '@media print {\n    a {\n        b {\n            c {\n                d: e\n            }\n\n            f: g\n        }\n\n        h: i, j\n    }\n}'
      }, {
        comment: 'Selectors after a nested block are still selectors',
        input: 'a{b{c:d}e:hover,f:not(.g){h:i}}k:hover,l{m:n}',
        output: 'a {\n    b {\n        c: d\n    }\n\n    e:hover,\n    f:not(.g) {\n        h: i\n    }\n}\n\nk:hover,\nl {\n    m: n\n}'
      }]
    }, {
      name: "Names that only end in a known name",
      description: "",
      tests: [{
        comment: 'Not a url',
        input: 'a{b:curl($c,$d)}',
        output: 'a {\n    b: curl($c, $d)\n}'
      }, {
        comment: 'Not the scss keyword "with"',
        input: 'a{b:starts-with($c)}',
        output: 'a {\n    b: starts-with($c)\n}'
      }, {
        input: '@use "a" with($b: 1);',
        output: '@use "a" with ($b: 1);'
      }]
    }, {
      name: "At-rules",
      description: "",
      tests: [{
        comment: 'The properties of javascript objects are not known at-rules',
        input: '@toString a{b:c}',
        output: '@toString a {\n    b: c\n}'
      }, {
        comment: 'An unquoted url does not change how the block is formatted',
        input: '@document url(http://a){b{c:d}}',
        output: '@document url(http://a) {\n    b {\n        c: d\n    }\n}'
      }]
    }, {
      name: "Urls",
      description: "",
      tests: [{
        comment: 'Whitespace around the content is removed, whether quoted or not',
        input: 'a{b:url(  c  )}',
        output: 'a {\n    b: url(c)\n}'
      }, {
        input: 'a{b:url(  "c"  )}',
        output: 'a {\n    b: url("c")\n}'
      }, {
        input: 'a{b:url(c\n  )}',
        output: 'a {\n    b: url(c)\n}'
      }, {
        comment: 'The content is not changed',
        input: 'a{b:url(data:c/d;e,f//g{  h)}',
        output: 'a {\n    b: url(data:c/d;e,f//g{  h)\n}'
      }]
    }, {
      name: "Urls at the end of the source",
      description: "",
      options: [
        { name: "indent_empty_lines", value: "true" },
        { name: "end_with_newline", value: "true" }
      ],
      tests: [
        { fragment: true, input: 'url(a)', output: 'url(a)\n' }
      ]
    }, {
      name: "Dollar and at signs without a name",
      description: "",
      tests: [
        { unchanged: '@:/' },
        { unchanged: '$' },
        { input: 'a{b:c($ )}', output: 'a {\n    b: c($)\n}' }
      ]
    }, {
      name: "Escaped characters are not punctuation or whitespace",
      description: "",
      tests: [{
        input: '.a\\\\ :hover{b:c}',
        output: '.a\\\\ :hover {\n    b: c\n}'
      }, {
        input: 'a{$b\\\\  c}',
        output: 'a {\n    $b\\\\  c\n}'
      }, {
        input: 'a{b\\\\&:c}',
        output: 'a {\n    b\\\\&: c\n}'
      }, {
        input: 'a{b:c\\\\\\\\!important}',
        output: 'a {\n    b: c\\\\\\\\ !important\n}'
      }, {
        unchanged: 'url(\\\\)a,b)'
      }]
    }, {
      name: "Unicode whitespace",
      description: "",
      tests: [{
        comment: 'The same characters are whitespace in every language',
        input: '\\ufeffa\\u00a0b\\u3000{c:d}',
        output: 'a b {\n    c: d\n}'
      }, {
        input: 'a\\u0085b\\u001c{c:d}',
        output: 'a\\u0085b\\u001c {\n    c: d\n}'
      }]
    }, {
      name: "A slash after a semicolon starts a new line, unless it starts a comment",
      description: "",
      options: [
        { name: "newline_between_rules", value: "true" }
      ],
      tests: [{
        input: 'a{b:c;/deep/ d{e:f}}',
        output: 'a {\n    b: c;\n\n    /deep/ d {\n        e: f\n    }\n}'
      }, {
        input: 'a{b:c;// d\n}',
        output: 'a {\n    b: c; // d\n}'
      }]
    }, {
      name: "Source that is cut off",
      description: "",
      options: [
        { name: "preserve_newlines", value: "true" }
      ],
      tests: [{
        comment: 'No text is added after a backslash at the end',
        input: 'a{b:"c\\\\',
        output: 'a {\n    b: "c\\\\'
      }, {
        unchanged: '#{\\\\'
      }, {
        comment: 'The line after an unclosed string is indented, and no empty line is added',
        input: 'a{b:"c\n}',
        output: 'a {\n    b: "c\n}'
      }, {
        input: 'a{b:"c\nd}',
        output: 'a {\n    b: "c\n        d\n}'
      }, {
        comment: 'An unclosed url is treated like any other unclosed parenthesis',
        input: 'a{b:c(d\ne}',
        output: 'a {\n    b: c(d e\n    }'
      }, {
        input: 'a{b:url(d\ne}',
        output: 'a {\n    b: url(d e\n    }'
      }]
    }, {
      // These describe what the beautifier does now, not what it should do. When one of these is
      // fixed, change its test. See also the comments marked QUIRK in the beautifiers.
      name: "Kept quirks",
      description: "",
      options: [
        { name: "preserve_newlines", value: "true" }
      ],
      tests: [{
        comment: 'At-rules without a space after the name are not nested',
        input: '@media (a){b:c}',
        output: '@media (a) {\n    b:c\n}'
      }, {
        input: '@media(a){b:c}',
        output: '@media(a) {\n    b: c\n}'
      }, {
        comment: 'A space is added after a string',
        input: 'a{b:"c"+d}',
        output: 'a {\n    b: "c" +d\n}'
      }, {
        comment: 'A space after "!" is kept',
        input: 'a{b:c ! important}',
        output: 'a {\n    b: c ! important\n}'
      }, {
        comment: 'Any property that ends in grid-template is formatted as a grid',
        input: 'a{my-grid-template:b\nc}',
        output: 'a {\n    my-grid-template: b\n        c\n}'
      }, {
        comment: 'A grid row ending in a space before a line break keeps the line break',
        input: 'a{grid-template-areas:$a \n"b c"}',
        output: 'a {\n    grid-template-areas: $a\n        "b c"\n}'
      }, {
        comment: 'Lines after "[" and before "]" are joined',
        input: '$a: [\nb,\nc\n];',
        output: '$a: [ b,\n    c];'
      }]
    }, {
      name: "Kept quirks - names that are followed by other characters are not formatted",
      description: "",
      options: [
        { name: "space_around_combinator", value: "true" }
      ],
      tests: [
        { unchanged: '@if $a>$b {}' }
      ]
    }, {
      name: "Issue #1862 -- selector_separator space adds a space between selectors",
      description: "",
      options: [{ name: "selector_separator", value: "'space'" }],
      tests: [{
        input: '#main,#section,a {\n    color: blue;\n}',
        output: '#main, #section, a {\n    color: blue;\n}'
      }]
    }, {
      name: "Issue #1862 -- selector_separator newline adds a newline between selectors",
      description: "",
      options: [{ name: "selector_separator", value: "'newline'" }],
      tests: [{
        input: '#main,#section,a {\n    color: blue;\n}',
        output: '#main,\n#section,\na {\n    color: blue;\n}'
      }]
    }, {
      name: "Issue #1862 -- selector_separator none removes the whitespace between selectors",
      description: "",
      options: [{ name: "selector_separator", value: "'none'" }],
      tests: [{
        unchanged: '#main,#section,a {\n    color: blue;\n}'
      }, {
        input: '#main , #section,\n\n    a {\n    color: blue;\n}',
        output: '#main,#section,a {\n    color: blue;\n}'
      }, {
        comment: 'the space before a pseudo-class only comes from the comma',
        input: 'a, :hover, ::before {}',
        output: 'a,:hover,::before {}'
      }, {
        unchanged: '.a,.b .c,.d>.e,.f:hover,.g::after,&:focus,[data-x="1, 2"],#{$h},@{i} {}'
      }, {
        comment: 'keyframe selectors are a selector list too',
        input: '@keyframes x {\n    0%, 50% {}\n}',
        output: '@keyframes x {\n    0%,50% {}\n}'
      }]
    }, {
      name: "selector_separator only changes the commas of selector lists",
      description: "",
      matrix: [{
          options: [
            { name: 'selector_separator', value: "'default'" },
            { name: 'selector_separator_newline', value: 'true' }
          ],
          separator: '\\n',
          nested: '\\n    ',
          kept: '\\n',
          other: '\\n',
          map_open: '\\n    ',
          map_separator: '\\n    ',
          map_close: '\\n'
        },
        {
          options: [
            { name: 'selector_separator', value: "'default'" },
            { name: 'selector_separator_newline', value: 'false' }
          ],
          separator: ' ',
          nested: ' ',
          kept: '\\n',
          other: ' ',
          map_open: '',
          map_separator: ' ',
          map_close: ''
        },
        {
          options: [
            { name: 'selector_separator', value: 'null' },
            { name: 'selector_separator_newline', value: 'true' }
          ],
          separator: '\\n',
          nested: '\\n    ',
          kept: '\\n',
          other: '\\n',
          map_open: '\\n    ',
          map_separator: '\\n    ',
          map_close: '\\n'
        },
        {
          options: [
            { name: 'selector_separator', value: 'null' },
            { name: 'selector_separator_newline', value: 'false' }
          ],
          separator: ' ',
          nested: ' ',
          kept: '\\n',
          other: ' ',
          map_open: '',
          map_separator: ' ',
          map_close: ''
        },
        {
          options: [
            { name: 'selector_separator', value: '""' },
            { name: 'selector_separator_newline', value: 'true' }
          ],
          separator: '\\n',
          nested: '\\n    ',
          kept: '\\n',
          other: '\\n',
          map_open: '\\n    ',
          map_separator: '\\n    ',
          map_close: '\\n'
        },
        {
          options: [
            { name: 'selector_separator', value: '""' },
            { name: 'selector_separator_newline', value: 'false' }
          ],
          separator: ' ',
          nested: ' ',
          kept: '\\n',
          other: ' ',
          map_open: '',
          map_separator: ' ',
          map_close: ''
        },
        {
          options: [
            { name: 'selector_separator', value: "'newline'" },
            { name: 'selector_separator_newline', value: 'true' }
          ],
          separator: '\\n',
          nested: '\\n    ',
          kept: '\\n',
          other: '\\n',
          map_open: '\\n    ',
          map_separator: '\\n    ',
          map_close: '\\n'
        },
        {
          options: [
            { name: 'selector_separator', value: "'newline'" },
            { name: 'selector_separator_newline', value: 'false' }
          ],
          separator: '\\n',
          nested: '\\n    ',
          kept: '\\n',
          other: ' ',
          map_open: '',
          map_separator: ' ',
          map_close: ''
        },
        {
          options: [
            { name: 'selector_separator', value: "'space'" },
            { name: 'selector_separator_newline', value: 'true' }
          ],
          separator: ' ',
          nested: ' ',
          kept: ' ',
          other: '\\n',
          map_open: '\\n    ',
          map_separator: '\\n    ',
          map_close: '\\n'
        },
        {
          options: [
            { name: 'selector_separator', value: "'space'" },
            { name: 'selector_separator_newline', value: 'false' }
          ],
          separator: ' ',
          nested: ' ',
          kept: ' ',
          other: ' ',
          map_open: '',
          map_separator: ' ',
          map_close: ''
        },
        {
          options: [
            { name: 'selector_separator', value: "'none'" },
            { name: 'selector_separator_newline', value: 'true' }
          ],
          separator: '',
          nested: '',
          kept: '',
          other: '\\n',
          map_open: '\\n    ',
          map_separator: '\\n    ',
          map_close: '\\n'
        },
        {
          options: [
            { name: 'selector_separator', value: "'none'" },
            { name: 'selector_separator_newline', value: 'false' }
          ],
          separator: '',
          nested: '',
          kept: '',
          other: ' ',
          map_open: '',
          map_separator: ' ',
          map_close: ''
        }
      ],
      tests: [{
        input: '#main,#section, a{color:red}',
        output: '#main,{{separator}}#section,{{separator}}a {\n    color: red\n}'
      }, {
        input: 'a,\nb {}',
        output: 'a,{{kept}}b {}'
      }, {
        comment: 'nested rules',
        input: 'a{b,c{d:e}}',
        output: 'a {\n    b,{{nested}}c {\n        d: e\n    }\n}'
      }, {
        comment: '@media lists are not selector lists',
        input: '@media screen,print{a,b{}}',
        output: '@media screen,{{other}}print {\n    a,{{nested}}b {}\n}'
      }, {
        comment: 'other at-rules',
        input: '@import url(a.css) screen,print;\n@page :first,:left {}',
        output: '@import url(a.css) screen, print;\n@page :first,{{other}}:left {}'
      }, {
        comment: 'property values',
        input: 'a{b:c,d;e:rgba(0,0,0,.5)}',
        output: 'a {\n    b: c, d;\n    e: rgba(0, 0, 0, .5)\n}'
      }, {
        comment: 'a declaration without a rule',
        input: 'a: b, c;',
        output: 'a: b,{{other}}c;'
      }, {
        comment: 'arguments of pseudo-classes',
        input: 'a:not(.b,.c),d{}',
        output: 'a:not(.b, .c),{{separator}}d {}'
      }, {
        comment: 'SCSS maps',
        input: '$map: (key: value, other: value);',
        output: '$map: ({{map_open}}key: value,{{map_separator}}other: value{{map_close}});'
      }, {
        comment: 'LESS mixin calls',
        input: 'a{.mixin(@b,@c);}',
        output: 'a {\n    .mixin(@b, @c);\n}'
      }, {
        comment: 'LESS guards',
        input: '.m(@a) when (default()),(@a>0){}',
        output: '.m(@a) when (default()),{{other}}(@a>0) {}'
      }, {
        comment: 'a block comment after a comma',
        input: 'a, /* c */ b {}',
        output: 'a,\n/* c */\nb {}'
      }, {
        comment: 'a line comment keeps its line',
        unchanged: 'a,\n// c\nb {}'
      }]
    }, {
      name: "selector_separator with brace_style expand",
      description: "",
      options: [
        { name: "selector_separator", value: "'none'" },
        { name: "brace_style", value: "'expand'" }
      ],
      tests: [{
        input: 'a, b {\n    c: d, e;\n}',
        output: 'a,b\n{\n    c: d, e;\n}'
      }]
    }, {
      name: "selector_separator with newline_between_rules",
      description: "",
      matrix: [{
        options: [
          { name: "selector_separator", value: "'none'" },
          { name: "newline_between_rules", value: "true" }
        ],
        separator: ''
      }, {
        options: [
          { name: "selector_separator", value: "'space'" },
          { name: "newline_between_rules", value: "true" }
        ],
        separator: ' '
      }, {
        options: [
          { name: "selector_separator", value: "'newline'" },
          { name: "newline_between_rules", value: "true" }
        ],
        separator: '\\n'
      }],
      tests: [{
        input: 'a,b{}c,d{e:f}',
        output: 'a,{{separator}}b {}\n\nc,{{separator}}d {\n    e: f\n}'
      }]
    }, {

    }
  ]
};
