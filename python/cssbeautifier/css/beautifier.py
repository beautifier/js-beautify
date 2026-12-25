import sys
import re
from .options import BeautifierOptions
from .tokenizer import Tokenizer
from .tokenizer import TOKEN
from jsbeautifier.core.output import Output
from cssbeautifier.__version__ import __version__

#
# The MIT License (MIT)

# Copyright (c) 2007-2018 Einar Lielmanis, Liam Newman, and contributors.

# Permission is hereby granted, free of charge, to any person
# obtaining a copy of this software and associated documentation files
# (the "Software"), to deal in the Software without restriction,
# including without limitation the rights to use, copy, modify, merge,
# publish, distribute, sublicense, and/or sell copies of the Software,
# and to permit persons to whom the Software is furnished to do so,
# subject to the following conditions:

# The above copyright notice and this permission notice shall be
# included in all copies or substantial portions of the Software.

# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
# EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
# MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
# NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
# BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
# ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
# CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.


lineBreak = re.compile(r"\r\n|[\r\n]")

# Comments marked QUIRK point out behavior that looks like a bug. It is kept for now
# because changing it changes the output.


def default_options():
    return BeautifierOptions()


def beautify(string, opts=default_options()):
    b = Beautifier(string, opts)
    return b.beautify()


def beautify_file(file_name, opts=default_options()):
    if file_name == "-":  # stdin
        stream = sys.stdin
    else:
        stream = open(file_name)
    content = "".join(stream.readlines())
    b = Beautifier(content, opts)
    return b.beautify()


def usage(stream=sys.stdout):
    print(
        "cssbeautifier.py@" + __version__ + """

CSS beautifier (https://beautifier.io/)

""",
        file=stream,
    )
    if stream == sys.stderr:
        return 1
    else:
        return 0


class Beautifier:
    def __init__(self, source_text, opts=default_options()):
        self._source_text = source_text or ""
        # Allow the setting of language/file-type specific options
        # with inheritance of overall settings
        self._options = BeautifierOptions(opts)
        self._output = None
        self._tokens = None

        # https://developer.mozilla.org/en-US/docs/Web/CSS/At-rule
        self.NESTED_AT_RULE = {
            "page",
            "font-face",
            "keyframes",
            # also in CONDITIONAL_GROUP_RULE below
            "media",
            "supports",
            "document",
        }
        self.CONDITIONAL_GROUP_RULE = {"media", "supports", "document"}
        self.NON_SEMICOLON_NEWLINE_PROPERTY = [
            "grid-template-areas",
            "grid-template",
            "grid",
        ]

    # Marks the whitespace before the next token as handled, so that it isn't
    # preserved as a space.
    # When preserve_newlines is true, outputs new lines for the newlines in it; if
    # the user has preserve_newlines off, only the first one will be output.
    def skip_whitespace(self, preserve_newlines):
        self._whitespace_handled = True
        if preserve_newlines:
            newlines = self._tokens.peek().newlines
            i = 0
            while i < newlines and (i == 0 or i < self._options.max_preserve_newlines):
                self._output.add_new_line(True)
                i += 1

    def print_string(self, output_string):
        self._output.set_indent(self._indentLevel)
        self._output.non_breaking_space = True
        self._output.add_token(output_string)

    def print_token(self, token):
        self.print_string(token.text)

    def preserve_single_space(self):
        if self._is_after_space:
            self._output.space_before_token = True

    def indent(self):
        self._indentLevel += 1

    def outdent(self):
        if self._indentLevel > 0:
            self._indentLevel -= 1

    # _____________________--------------------_____________________

    def beautify(self):
        if self._options.disabled:
            return self._source_text

        source_text = self._source_text
        eol = self._options.eol
        if eol == "auto":
            eol = "\n"
            if lineBreak.search(source_text):
                eol = lineBreak.search(source_text).group()

        # HACK: newline parsing inconsistent. This brute force normalizes the
        # input newlines.
        source_text = lineBreak.sub("\n", source_text)

        # reset
        baseIndentString = re.search("^[\t ]*", source_text).group(0)

        self._output = Output(self._options, baseIndentString)
        self._tokens = Tokenizer(source_text, self._options).tokenize()
        self.look_ahead()
        self._indentLevel = 0
        self._nestedLevel = 0
        self._parenLevel = 0
        # Tracks nested square brackets; reset at '{', '}' and ';'
        self._bracketLevel = 0

        self._insideRule = False
        # This is the value side of a property value pair (blue in the following ex)
        # label { content: blue }
        self._insidePropertyValue = False
        self._enteringConditionalGroup = False
        self._insideNonNestedAtRule = False
        self._insideScssMap = False
        self._insideNonSemiColonValues = False
        self._insideAtRulePrelude = False  # from an "@name" to the next "{", "}" or ";"

        self._whitespace_handled = False
        self._is_after_space = False
        # The token that was handled before this one. A handler can take more tokens than the one
        # it is called for, so this isn't always the token directly before this one.
        self._previous = self._tokens.peek().previous

        for token in self._tokens:
            self._is_after_space = (
                not self._whitespace_handled and token.full_whitespace_before != ""
            )
            self._whitespace_handled = False
            self.handle_token(token)
            self._previous = token

        return self._output.get_code(eol)

    # Goes through the tokens once, from the last to the first, to find things that
    # depend on the tokens after them. Doing it backwards keeps it linear.
    #
    # name_delimited: for a variable or at-rule, whether a space or a colon comes before
    # any other punctuation.
    # block_ahead: for a colon or comma, whether a block opens before the current declaration,
    # block, or parenthesis ends, which means the colon or comma is part of a selector.
    def look_ahead(self):
        token = None
        while self._tokens.hasNext():
            token = self._tokens.next()
        self._tokens.restart()

        name_delimited = False
        block_opens = False  # the next one of "{", "}" and ";" is "{"
        unmatched_parens = 0  # number of ")" before it that have no "("

        while token.type != TOKEN.START:
            structure = ""
            if token.type == TOKEN.VARIABLE or token.type == TOKEN.AT_KEYWORD:
                token.name_delimited = name_delimited
            elif token.type == TOKEN.UNKNOWN:
                token.name_delimited = False
            elif token.type == TOKEN.COLON:
                # "a:{" has nested properties
                token.block_ahead = (
                    block_opens
                    and unmatched_parens == 0
                    and not (
                        token.next.type == TOKEN.BLOCK_OPEN
                        and not token.next.full_whitespace_before
                    )
                )
                name_delimited = True
            elif token.type == TOKEN.COMMA:
                token.block_ahead = block_opens and unmatched_parens == 0
                name_delimited = False
            elif (
                token.type == TOKEN.BLOCK_OPEN
                or token.type == TOKEN.BLOCK_CLOSE
                or token.type == TOKEN.SEMICOLON
                or token.type == TOKEN.PAREN_OPEN
                or token.type == TOKEN.PAREN_CLOSE
            ):
                structure = token.text
                name_delimited = False
            elif token.type == TOKEN.BLOCK_COMMENT:
                if token.directives and token.directives.get("ignore") == "start":
                    # An ignored region is not a comment, blocks can open and close in it
                    structure = token.text
                name_delimited = False
            elif token.type == TOKEN.OPERATOR:
                if token.text == "/":
                    name_delimited = False
            elif (
                token.type != TOKEN.WORD
                and token.type != TOKEN.EXCLAMATION
                and token.type != TOKEN.PARENT_SELECTOR
            ):
                name_delimited = False

            for c in reversed(structure):
                if c == "{" or c == "}" or c == ";":
                    block_opens = c == "{"
                    unmatched_parens = 0
                elif c == ")":
                    unmatched_parens += 1
                elif c == "(" and unmatched_parens > 0:
                    unmatched_parens -= 1

            if " " in token.full_whitespace_before:
                name_delimited = True
            token = token.previous

    def handle_token(self, token):
        if token.type == TOKEN.BLOCK_COMMENT:
            self.handle_block_comment(token)
        elif token.type == TOKEN.COMMENT:
            self.handle_comment(token)
        elif token.type == TOKEN.VARIABLE:
            self.handle_variable(token)
        elif token.type == TOKEN.AT_KEYWORD or token.type == TOKEN.UNKNOWN:
            self.handle_at_keyword(token)
        elif token.type == TOKEN.INTERPOLATION_OPEN:
            self.handle_interpolation(token)
        elif token.type == TOKEN.BLOCK_OPEN:
            self.handle_block_open(token)
        elif token.type == TOKEN.BLOCK_CLOSE:
            self.handle_block_close(token)
        elif token.type == TOKEN.COLON:
            self.handle_colon(token)
        elif token.type == TOKEN.STRING:
            self.handle_string(token)
        elif token.type == TOKEN.SEMICOLON:
            self.handle_semicolon(token)
        elif token.type == TOKEN.PAREN_OPEN:
            self.handle_paren_open(token)
        elif token.type == TOKEN.PAREN_CLOSE:
            self.handle_paren_close(token)
        elif token.type == TOKEN.BRACKET_OPEN:
            # QUIRK: a newline after "[" becomes a space, and one before "]" is removed
            self.preserve_single_space()
            self.print_token(token)
            self._bracketLevel += 1
        elif token.type == TOKEN.BRACKET_CLOSE:
            self._bracketLevel = max(0, self._bracketLevel - 1)
            self.print_token(token)
            self.preserve_grid_row_after_group()
        elif token.type == TOKEN.COMMA:
            self.handle_comma(token)
        elif token.type == TOKEN.OPERATOR:
            self.handle_operator(token)
        elif token.type == TOKEN.EQUALS:
            self.handle_equals(token)
        elif token.type == TOKEN.EXCLAMATION:
            self.handle_exclamation(token)
        elif token.type == TOKEN.EOF:
            pass
        else:
            self.handle_word(token)

    # A comment after a semicolon belongs to what is before it if nothing else follows on its line.
    def is_end_of_line_comment(self, token):
        return (
            token.type == TOKEN.BLOCK_COMMENT
            and not token.directives
            and token.previous.type == TOKEN.SEMICOLON
            and self._parenLevel == 0
            and not token.newlines
            and not re.search(r"[\n\r]", token.text)
            and (
                token.next.newlines > 0
                or token.next.type == TOKEN.BLOCK_CLOSE
                or token.next.type == TOKEN.EOF
            )
        )

    def handle_block_comment(self, token):
        if self.is_end_of_line_comment(token):
            self._output.space_before_token = True
        else:
            # Start other block comments on a new line.
            # This handles scenarios where minified code is being beautified.
            self._output.add_new_line()
        self.print_token(token)

        # Ensures any new lines following the comment are preserved
        self.skip_whitespace(True)

        # Block comments are followed by a new line so they don't
        # share a line with other properties
        self._output.add_new_line()

    def handle_comment(self, token):
        # Preserves the space before a comment
        # on the same line as a rule
        self._output.space_before_token = True
        self.print_token(token)

        # Ensures any new lines following the comment are preserved
        self.skip_whitespace(True)

    # Prints everything from the token to the last token exactly as in the source
    def print_source(self, token, last):
        text = token.text
        while token != last:
            token = self._tokens.next()
            text += token.full_whitespace_before + token.text
        self.print_string(text)

    def handle_interpolation(self, token):
        self.preserve_single_space()
        self.print_source(token, token.closed or token)

    # Prints a variable or at-rule name, and returns the last token that was printed.
    def print_name(self, token):
        last = token
        self.preserve_single_space()
        if token.name_delimited:
            # QUIRK: everything before the space, newline or colon is printed like a part of the
            # name, so "$a>$b " and "$a+1 " are not formatted
            while (
                last.type != TOKEN.COLON
                and last.next.type != TOKEN.EOF
                and " " not in last.next.full_whitespace_before
                and "\n" not in last.next.full_whitespace_before
            ):
                last = last.next
            self.print_source(token, last)
            self._output.space_before_token = True
            self.preserve_grid_row()
        else:
            self.print_token(token)
            self.preserve_grid_row()
        return last

    def handle_variable(self, token):
        last = self.print_name(token)

        # might be sass variable
        if (
            not self._insideScssMap
            and self._parenLevel == 0
            and last.type == TOKEN.COLON
        ):
            self._insidePropertyValue = True
            self.indent()

    def handle_at_keyword(self, token):
        self._insideAtRulePrelude = True
        last = self.print_name(token)
        # QUIRK: the name is ignored if anything other than a space or colon follows it, so
        # "@media(" and "@font-face{" are treated as non-nested at-rules
        name = token.text[1:] if token.name_delimited and last == token else ""

        if self._parenLevel == 0 and last.type == TOKEN.COLON:
            # might be less variable
            self._insidePropertyValue = True
            self.indent()
        elif name in self.NESTED_AT_RULE:
            # might be a nesting at-rule
            self._nestedLevel += 1
            if name in self.CONDITIONAL_GROUP_RULE:
                self._enteringConditionalGroup = True
        elif self._parenLevel == 0 and not self._insidePropertyValue:
            # might be a non-nested at-rule
            self._insideNonNestedAtRule = True

    def handle_block_open(self, token):
        self._bracketLevel = 0
        token.inside_rule = self._insideRule
        self._insideAtRulePrelude = False
        if self._insidePropertyValue:
            self._insidePropertyValue = False
            self.outdent()

        # non nested at rule becomes nested
        self._insideNonNestedAtRule = False

        # when entering conditional groups, only rulesets are allowed
        if self._enteringConditionalGroup:
            self._enteringConditionalGroup = False
            self._insideRule = self._indentLevel >= self._nestedLevel
        else:
            # otherwise, declarations are also allowed
            self._insideRule = self._indentLevel >= self._nestedLevel - 1
        if self._options.newline_between_rules and self._insideRule:
            # no empty line if the "{" continues from a block, as in "}, {"
            line = self._output.current_line
            if self._output.just_added_newline():
                line = self._output.previous_line
            if line is None or line.is_empty() or line.item(0) not in ("{", "}"):
                # comments and the other selectors of the rule stay attached to it
                self._output.ensure_empty_line_above(re.compile(r"/[*/]"), ",")

        self._output.space_before_token = True

        # The difference in print_token and indent order is necessary to indent the '{' correctly
        if self._options.brace_style == "expand":
            self._output.add_new_line()
            self.print_token(token)
            self.indent()
            self._output.set_indent(self._indentLevel)
        else:
            # inside mixin and first param is object
            if token.previous.type == TOKEN.PAREN_OPEN:
                self._output.space_before_token = False
            if not self.skips_block_indent(token):
                self.indent()
            self.print_token(token)

        self.skip_whitespace(True)
        self._output.add_new_line()

    # A block that starts an argument isn't indented, the parenthesis around it already is.
    def skips_block_indent(self, block_open):
        return self._options.brace_style != "expand" and (
            block_open.previous.type == TOKEN.PAREN_OPEN
            or block_open.previous.type == TOKEN.COMMA
        )

    def handle_block_close(self, token):
        self._bracketLevel = 0
        self._insideAtRulePrelude = False
        self.outdent()
        self._output.add_new_line()
        if token.previous.type == TOKEN.BLOCK_OPEN:
            self._output.trim(True)

        if self._insidePropertyValue:
            self.outdent()
            self._insidePropertyValue = False
        self.print_token(token)
        if token.parent and token.opened and self.skips_block_indent(token.opened):
            # only the "}" is outdented, what follows is still inside whatever is around the block
            self.indent()
        # back to what is around the block, more declarations can follow in a rule
        self._insideRule = token.opened is not None and token.opened.inside_rule
        # the last declaration in a block may not have a ";"
        self._insideNonSemiColonValues = False
        if self._nestedLevel:
            self._nestedLevel -= 1

        self.skip_whitespace(True)
        self._output.add_new_line()

        next_type = self._tokens.peek().type
        # a "," after a block that is an argument stays on the line of the "}"
        next_argument = (
            next_type == TOKEN.COMMA
            and token.opened
            and token.parent is not None
            and token.parent.type == TOKEN.PAREN_OPEN
        )
        if (
            self._options.newline_between_rules
            and not self._output.just_added_blankline()
        ):
            if next_type != TOKEN.BLOCK_CLOSE:
                self._output.add_new_line(True)
        if next_type == TOKEN.PAREN_CLOSE or next_argument:
            self._output.trim(True)
            if self._options.brace_style == "expand" and not next_argument:
                self._output.add_new_line(True)

    # True for the colon in "@media (max-width : 1px)", but not in "@supports selector(a :hover)"
    def is_feature_colon(self, token):
        paren = token.parent
        return (
            self._enteringConditionalGroup
            and paren is not None
            and paren.type == TOKEN.PAREN_OPEN
            and (paren.previous.type != TOKEN.WORD or paren.full_whitespace_before)
        )

    def handle_colon(self, token):
        if not token.full_whitespace_before and not token.block_ahead:
            # QUIRK: this only looks at the end, so "my-grid-template" counts too
            property = token.previous.text.lower()
            for name in self.NON_SEMICOLON_NEWLINE_PROPERTY:
                if property.endswith(name):
                    self._insideNonSemiColonValues = True
                    break

        if (
            (self._insideRule or self._enteringConditionalGroup)
            and not self._insideNonNestedAtRule
            and self._parenLevel == 0
            and not token.block_ahead
            and not (
                token.previous.type == TOKEN.PARENT_SELECTOR
                and not token.full_whitespace_before
            )
        ):
            # 'property: value' delimiter
            # which could be in a conditional group query

            self.print_token(token)
            if not self._insidePropertyValue:
                self._insidePropertyValue = True
                self._output.space_before_token = True
                self.skip_whitespace(True)
                self.indent()
        else:
            # sass/less parent reference don't use a space
            # sass nested pseudo-class don't use a space

            # preserve space before pseudoclasses/pseudoelements, as it means "in any child"
            # QUIRK: a space counts here even if it was already skipped
            # A space after a comma is up to handle_comma
            if self.is_feature_colon(token):
                self._output.space_before_token = False
            elif token.previous.type != TOKEN.COMMA and (
                self._is_after_space or token.full_whitespace_before.endswith(" ")
            ):
                self._output.space_before_token = True

            # pseudo-class, or pseudo-element if there is a second colon
            self.print_token(token)
            next = self._tokens.peek()
            if next.type == TOKEN.COLON and not next.full_whitespace_before:
                self.print_token(self._tokens.next())

    def handle_string(self, token):
        self.add_space_after_string()
        self.preserve_single_space()
        self.print_token(token)
        self.skip_whitespace(True)

    # QUIRK: this adds a space even if there was none, so '"a"+b' becomes '"a" +b'
    def add_space_after_string(self):
        if self._previous.type == TOKEN.STRING:
            self._output.space_before_token = True

    def handle_semicolon(self, token):
        self._bracketLevel = 0
        self._insideAtRulePrelude = False
        self._insideNonSemiColonValues = False
        if self._parenLevel == 0:
            if self._insidePropertyValue:
                self.outdent()
                self._insidePropertyValue = False
            self._insideNonNestedAtRule = False
            self.print_token(token)
            self.skip_whitespace(True)

            # This maintains single line comments on the same line
            next_token = self._tokens.peek()
            if next_token.type != TOKEN.COMMENT and not self.is_end_of_line_comment(
                next_token
            ):
                self._output.add_new_line()
        else:
            self.print_token(token)
            self.skip_whitespace(True)
            self._output.space_before_token = True

    def handle_paren_open(self, token):
        self.preserve_single_space()
        if token.previous.type == TOKEN.WORD and token.previous.text.lower() == "with":
            self._output.space_before_token = True
        self.print_token(token)

        # handle scss/sass map
        if (
            not self._insideScssMap
            and self._insidePropertyValue
            and self._options.selector_separator_newline
            and self._previous.type == TOKEN.VARIABLE
            and self._previous.name_delimited
        ):
            self._output.add_new_line()
            self._insideScssMap = True
        else:
            self.skip_whitespace(False)
            self._parenLevel += 1
            self.indent()

    def handle_paren_close(self, token):
        if self._parenLevel:
            self._parenLevel -= 1
            self.outdent()
            self.print_token(token)
            self.preserve_grid_row_after_group()
        elif self._insideScssMap:
            self._insideScssMap = False
            # Align ')' with the variable, then let the semicolon or brace end the declaration.
            self.outdent()
            self._output.add_new_line()
            self.print_token(token)
            self.indent()
        else:
            self.print_token(token)

    # Whether the comma is between two selectors of a selector list
    def is_selector_comma(self, token, next):
        return (
            token.block_ahead
            and not self._insidePropertyValue
            and not self._insideNonNestedAtRule
            and not self._insideAtRulePrelude
            and self._parenLevel == 0
            and self._bracketLevel == 0
            # the commas of a LESS guard, "when (a), (b)" or "when (a), not (b)",
            # separate conditions
            and next.type != TOKEN.PAREN_OPEN
            and next.text != "not"
        )

    def handle_comma(self, token):
        next = self._tokens.peek()
        self.print_token(token)
        # selector_separator only applies to selector lists, everything else is "default"
        separator = (
            self._options.selector_separator
            if self.is_selector_comma(token, next)
            else "default"
        )
        if self._bracketLevel > 0 and not next.newlines:
            # Inside [...] (Tailwind arbitrary values, SCSS lists) with no newline after
            # the comma: keep one space if the source had whitespace, otherwise none.
            self.skip_whitespace(False)
            if next.full_whitespace_before:
                self._output.space_before_token = True
        else:
            # "space" and "none" also remove the newlines in the source, except before
            # a comment
            self.skip_whitespace(
                separator == "default"
                or separator == "newline"
                or next.type == TOKEN.COMMENT
                or next.type == TOKEN.BLOCK_COMMENT
            )
            if separator == "newline" or (
                separator == "default"
                and self._options.selector_separator_newline
                and (not self._insidePropertyValue or self._insideScssMap)
                and self._parenLevel == 0
                and not self._insideNonNestedAtRule
            ):
                self._output.add_new_line()
            else:
                self._output.space_before_token = separator != "none"

    def handle_operator(self, token):
        next = self._tokens.peek()
        if (
            self._parenLevel > 0
            and (token.text == ">" or token.text == "<")
            and next.type == TOKEN.EQUALS
            and not next.full_whitespace_before
        ):
            # Media query range operator: >= or <=
            # Ensure a single space before and after the operator
            self._output.space_before_token = True
            self.print_token(token)
            self.print_token(self._tokens.next())
            self.skip_whitespace(False)
            self._output.space_before_token = True
        elif (
            (token.text == ">" or token.text == "+" or token.text == "~")
            and not self._insidePropertyValue
            and self._parenLevel == 0
            # "~=" and ">=" are not combinators
            and not (next.type == TOKEN.EQUALS and not next.full_whitespace_before)
        ):
            # handle combinator spacing
            # QUIRK: ">" may also be a comparison, so "$a > 2" becomes "$a >2" without
            # space_around_combinator
            if self._options.space_around_combinator:
                self._output.space_before_token = True
                self.print_token(token)
                self._output.space_before_token = True
            else:
                self.print_token(token)
                # squash extra whitespace
                self.skip_whitespace(False)
        elif (
            self._bracketLevel > 0
            and token.text in "~|^$*"
            and next.type == TOKEN.EQUALS
            and not next.full_whitespace_before
        ):
            # attribute selector operator: no space before it, handle_equals removes the one after
            self._output.space_before_token = False
            self.print_token(token)
        else:
            self.handle_word(token)

    def handle_equals(self, token):
        # no whitespace before or after
        self.print_token(token)

        # scss comparison operators (==, !=, <=, >=) keep the space after them
        previous = token.previous
        if (
            previous.type != TOKEN.EQUALS
            and previous.type != TOKEN.EXCLAMATION
            and previous.text != "<"
            and previous.text != ">"
        ):
            self.skip_whitespace(False)

    def handle_exclamation(self, token):
        # !important
        # QUIRK: a space after it is kept, as in "! important"
        self._output.space_before_token = True
        self.print_token(token)

    def handle_word(self, token):
        self.add_space_after_string()
        self.preserve_single_space()
        self.print_token(token)
        self.preserve_grid_row()

    # Grid templates have one row on each line
    def preserve_grid_row(self):
        next = self._tokens.peek()
        if self._insideNonSemiColonValues and "\n" in next.full_whitespace_before:
            self._output.add_new_line()

    # A row can also end in "]" or ")". A line break inside brackets, parentheses or a SCSS map
    # doesn't end a row.
    def preserve_grid_row_after_group(self):
        if (
            self._insidePropertyValue
            and not self._insideScssMap
            and self._parenLevel == 0
            and self._bracketLevel == 0
        ):
            self.preserve_grid_row()
