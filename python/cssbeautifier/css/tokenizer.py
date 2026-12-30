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

import re
from jsbeautifier.core.tokenizer import TokenTypes as BaseTokenTypes
from jsbeautifier.core.tokenizer import Tokenizer as BaseTokenizer
from jsbeautifier.core.tokenizer import TokenizerPatterns as BaseTokenizerPatterns
from jsbeautifier.core.directives import Directives
from jsbeautifier.core.pattern import Pattern

__all__ = ["TOKEN", "Tokenizer", "TokenTypes"]


class TokenTypes(BaseTokenTypes):
    BLOCK_OPEN = "TK_BLOCK_OPEN"  # {
    BLOCK_CLOSE = "TK_BLOCK_CLOSE"  # }
    PAREN_OPEN = "TK_PAREN_OPEN"  # (
    PAREN_CLOSE = "TK_PAREN_CLOSE"  # )
    BRACKET_OPEN = "TK_BRACKET_OPEN"  # [
    BRACKET_CLOSE = "TK_BRACKET_CLOSE"  # ]
    INTERPOLATION_OPEN = "TK_INTERPOLATION_OPEN"  # #{ in scss, @{ in less
    INTERPOLATION_CLOSE = "TK_INTERPOLATION_CLOSE"  # }
    COLON = "TK_COLON"
    SEMICOLON = "TK_SEMICOLON"
    COMMA = "TK_COMMA"
    EQUALS = "TK_EQUALS"
    EXCLAMATION = "TK_EXCLAMATION"
    PARENT_SELECTOR = "TK_PARENT_SELECTOR"  # &
    OPERATOR = "TK_OPERATOR"  # > < + ~ * / ^ | and a "$" that has no name, as in "$="
    VARIABLE = "TK_VARIABLE"  # $name
    AT_KEYWORD = "TK_AT_KEYWORD"  # @name: an at-rule or a less variable
    STRING = "TK_STRING"
    BLOCK_COMMENT = "TK_BLOCK_COMMENT"
    COMMENT = "TK_COMMENT"
    WORD = "TK_WORD"  # any other run of characters, and the content of an unquoted url
    UNKNOWN = "TK_UNKNOWN"  # a "@" that has no name

    def __init__(self):
        pass


TOKEN = TokenTypes()

directives_core = Directives(r"/\*", r"\*/")

punctuation = {
    "{": TOKEN.BLOCK_OPEN,
    "}": TOKEN.BLOCK_CLOSE,
    "(": TOKEN.PAREN_OPEN,
    ")": TOKEN.PAREN_CLOSE,
    "[": TOKEN.BRACKET_OPEN,
    "]": TOKEN.BRACKET_CLOSE,
    ":": TOKEN.COLON,
    ";": TOKEN.SEMICOLON,
    ",": TOKEN.COMMA,
    "=": TOKEN.EQUALS,
    "!": TOKEN.EXCLAMATION,
    "&": TOKEN.PARENT_SELECTOR,
    ">": TOKEN.OPERATOR,
    "<": TOKEN.OPERATOR,
    "+": TOKEN.OPERATOR,
    "~": TOKEN.OPERATOR,
    "*": TOKEN.OPERATOR,
    "/": TOKEN.OPERATOR,
    "^": TOKEN.OPERATOR,
    "|": TOKEN.OPERATOR,
}

# Everything matched by \s in javascript, except for the characters that the base pattern
# always includes. Python's \s is different, so it is not used here.
whitespace_chars = r"\v\f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
whitespace_char = re.compile(r"[\t\n\r " + whitespace_chars + "]")

# The other characters that end a word
word_end_chars = r"\t\n\r {}()\[\]:;,=!&><+~*/^|$@\"'#\\"

# The ascii characters that end a name, which is all except for letters, digits, "-" and "_"
name_end_chars = r"\x00-\x2c\x2e\x2f\x3a-\x40\x5b-\x5e\x60\x7b-\x7f"


class TokenizerPatterns(BaseTokenizerPatterns):
    def __init__(self, input_scanner):
        BaseTokenizerPatterns.__init__(self, input_scanner)

        self.whitespace = self.whitespace.matching(whitespace_chars, "")

        pattern = Pattern(input_scanner)

        # Except for comments, each pattern also stops at a backslash. See _read_escaped()
        self.comment = pattern.starting_with(r"//").until(r"[\n\r\u2028\u2029]")
        self.block_comment = pattern.starting_with(r"/\*").until_after(r"\*/")
        self.handlebars = pattern.matching(r"\{\{[^{}\r\n]+\}\}")
        # These must stop at the same whitespace as above, or whitespace could be read as an empty word
        self.word = pattern.until("[" + whitespace_chars + word_end_chars + "]")
        self.name = pattern.until("[" + whitespace_chars + name_end_chars + "]")
        # These also stop at newlines, so a missing delimiter only affects one line
        self.single_quote = pattern.until(r"['\n\\]")
        self.double_quote = pattern.until(r'["\n\\]')
        self.url = pattern.until(r"[)\n\\]")


# Splits css, scss and less source into tokens.
#
# Every character of the input is in exactly one token, as part of either its
# full_whitespace_before or its text. Comments are ordinary tokens in the stream.
# Line breaks in the input must already be normalized to "\n".
#
# Tokens are small, and how the input is split never depends on whether it is inside
# a selector, a value, or parentheses. Only the beautifier knows about those, so it
# combines tokens where it needs to, as for "::" or ">=".
class Tokenizer(BaseTokenizer):
    def __init__(self, input_string, options=None):
        BaseTokenizer.__init__(self, input_string, options)

        templating = getattr(options, "templating", ["auto"])
        self._handlebars = "auto" in templating or "handlebars" in templating
        self._patterns = TokenizerPatterns(self._input)

    def _is_opening(self, current_token):
        return (
            current_token.type == TOKEN.BLOCK_OPEN
            or current_token.type == TOKEN.PAREN_OPEN
            or current_token.type == TOKEN.BRACKET_OPEN
            or current_token.type == TOKEN.INTERPOLATION_OPEN
        )

    # Only the innermost open token can be closed. After an unclosed one, the tokens
    # around it are never closed.
    def _is_closing(self, current_token, open_token):
        return (
            (
                current_token.type == TOKEN.BLOCK_CLOSE
                and open_token.type == TOKEN.BLOCK_OPEN
            )
            or (
                current_token.type == TOKEN.PAREN_CLOSE
                and open_token.type == TOKEN.PAREN_OPEN
            )
            or (
                current_token.type == TOKEN.BRACKET_CLOSE
                and open_token.type == TOKEN.BRACKET_OPEN
            )
            or (
                current_token.type == TOKEN.INTERPOLATION_CLOSE
                and open_token.type == TOKEN.INTERPOLATION_OPEN
            )
        )

    def _reset(self):
        self.__whitespace = ""

    def _readWhitespace(self):
        self.__whitespace = BaseTokenizer._readWhitespace(self)
        return self.__whitespace

    def _create_token(self, token_type, text):
        token = BaseTokenizer._create_token(self, token_type, text)
        # All of the whitespace, while whitespace_before is only the part after the last newline
        token.full_whitespace_before = self.__whitespace
        return token

    def _get_next_token(self, previous_token, open_token):
        token = None
        self._readWhitespace()
        c = self._input.peek()

        if c is None:
            return self._create_token(TOKEN.EOF, "")

        token = token or self._read_url(c, previous_token)
        token = token or self._read_string(c)
        token = token or self._read_comment(c)
        token = token or self._read_interpolation(c, open_token)
        token = token or self._read_name(c)
        token = token or self._read_punctuation(c)
        token = token or self._read_word()

        return token

    # The content of an unquoted url is a single word, because characters such as
    # ";", "," and "//" have no special meaning in it
    def _read_url(self, c, previous_token):
        if (
            previous_token.type != TOKEN.PAREN_OPEN
            or previous_token.full_whitespace_before
            or previous_token.previous.type != TOKEN.WORD
            or previous_token.previous.text.lower() != "url"
            or c == ")"
            or c == '"'
            or c == "'"
        ):
            return None

        resulting_string = self._read_escaped(self._patterns.url)

        # Whitespace at the end is not part of the url, unless it is escaped
        end = len(resulting_string)
        while (
            whitespace_char.match(resulting_string[end - 1])
            and resulting_string[end - 2] != "\\"
        ):
            self._input.back()
            end -= 1
        return self._create_token(TOKEN.WORD, resulting_string[:end])

    def _read_string(self, c):
        if c != '"' and c != "'":
            return None

        resulting_string = self._input.next()
        resulting_string += self._read_escaped(
            self._patterns.double_quote if c == '"' else self._patterns.single_quote
        )
        # If the closing quote is missing, the string ends at the end of the line
        if self._input.peek() == c:
            resulting_string += self._input.next()

        return self._create_token(TOKEN.STRING, resulting_string)

    def _read_comment(self, c):
        token = None
        next = self._input.peek(1) if c == "/" else None
        if next == "*":
            comment = self._patterns.block_comment.read()
            directives = directives_core.get_directives(comment)
            if directives and directives.get("ignore") == "start":
                comment += directives_core.readIgnored(self._input)
            token = self._create_token(TOKEN.BLOCK_COMMENT, comment)
            token.directives = directives
        elif next == "/":
            token = self._create_token(TOKEN.COMMENT, self._patterns.comment.read())
        return token

    def _read_interpolation(self, c, open_token):
        if self._handlebars and c == "{" and self._input.peek(1) == "{":
            expression = self._patterns.handlebars.read()
            if expression:
                return self._create_token(TOKEN.WORD, expression)

        if (c == "#" or c == "@") and self._input.peek(1) == "{":
            return self._create_token(
                TOKEN.INTERPOLATION_OPEN, self._input.next() + self._input.next()
            )
        elif c == "}" and open_token and open_token.type == TOKEN.INTERPOLATION_OPEN:
            return self._create_token(TOKEN.INTERPOLATION_CLOSE, self._input.next())
        return None

    def _read_name(self, c):
        if c != "$" and c != "@":
            return None

        self._input.next()
        name = self._read_escaped(self._patterns.name)
        if c == "$":
            return self._create_token(
                TOKEN.VARIABLE if name else TOKEN.OPERATOR, c + name
            )
        return self._create_token(TOKEN.AT_KEYWORD if name else TOKEN.UNKNOWN, c + name)

    def _read_punctuation(self, c):
        type = punctuation.get(c)
        return self._create_token(type, self._input.next()) if type else None

    def _read_word(self):
        resulting_string = self._read_escaped(self._patterns.word)
        while self._input.peek() == "#" and self._input.peek(1) != "{":
            resulting_string += self._input.next()
            resulting_string += self._read_escaped(self._patterns.word)
        return self._create_token(TOKEN.WORD, resulting_string)

    # Reads until the pattern stops at something other than an escaped character
    def _read_escaped(self, pattern):
        resulting_string = pattern.read()
        while self._input.peek() == "\\":
            resulting_string += self._input.next()
            if self._input.hasNext():
                resulting_string += self._input.next() + pattern.read()
        return resulting_string
