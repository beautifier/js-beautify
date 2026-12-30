import unittest
from cssbeautifier.css.tokenizer import Tokenizer
from cssbeautifier.css.tokenizer import TOKEN

# The tests of the css output are in test/data/css/tests.js. These basic ones are for what the
# output can't show. js/test/core/test_css_tokenizer.js has the same tests.


def tokenize(input):
    return list(Tokenizer(input).tokenize())


def texts(input):
    return [token.text for token in tokenize(input)]


def text_of(token):
    return token and token.text


class TestCSSTokenizer(unittest.TestCase):
    def test_should_return_only_EOF_for_empty_input(self):
        tokens = tokenize("")
        self.assertEqual(len(tokens), 1)
        self.assertEqual(tokens[0].type, TOKEN.EOF)

    def test_should_have_a_type_for_each_kind_of_token(self):
        tokens = tokenize('@a &.b#{$c}[d="e"] > f, g { h: i(j) !k; } /* l */ // m\n@')
        self.assertEqual(
            [(token.type, token.text) for token in tokens],
            [
                (TOKEN.AT_KEYWORD, "@a"),
                (TOKEN.PARENT_SELECTOR, "&"),
                (TOKEN.WORD, ".b"),
                (TOKEN.INTERPOLATION_OPEN, "#{"),
                (TOKEN.VARIABLE, "$c"),
                (TOKEN.INTERPOLATION_CLOSE, "}"),
                (TOKEN.BRACKET_OPEN, "["),
                (TOKEN.WORD, "d"),
                (TOKEN.EQUALS, "="),
                (TOKEN.STRING, '"e"'),
                (TOKEN.BRACKET_CLOSE, "]"),
                (TOKEN.OPERATOR, ">"),
                (TOKEN.WORD, "f"),
                (TOKEN.COMMA, ","),
                (TOKEN.WORD, "g"),
                (TOKEN.BLOCK_OPEN, "{"),
                (TOKEN.WORD, "h"),
                (TOKEN.COLON, ":"),
                (TOKEN.WORD, "i"),
                (TOKEN.PAREN_OPEN, "("),
                (TOKEN.WORD, "j"),
                (TOKEN.PAREN_CLOSE, ")"),
                (TOKEN.EXCLAMATION, "!"),
                (TOKEN.WORD, "k"),
                (TOKEN.SEMICOLON, ";"),
                (TOKEN.BLOCK_CLOSE, "}"),
                (TOKEN.BLOCK_COMMENT, "/* l */"),
                (TOKEN.COMMENT, "// m"),
                (TOKEN.UNKNOWN, "@"),
                (TOKEN.EOF, ""),
            ],
        )

    def test_should_split_names_from_operators(self):
        self.assertEqual(texts("$a>$b"), ["$a", ">", "$b", ""])
        self.assertEqual(texts("@media(@b-c"), ["@media", "(", "@b-c", ""])
        self.assertEqual(
            texts("a$=~*=^|+/<"),
            ["a", "$", "=", "~", "*", "=", "^", "|", "+", "/", "<", ""],
        )
        self.assertEqual(tokenize("a$=")[1].type, TOKEN.OPERATOR)

    def test_should_reproduce_the_input_exactly(self):
        for input in [
            " \n\ta  \n\n  b\t\n",
            "a{b:c}/* d */// e\n\n@media (min-width: 1px) { f { g: h } }\n",
            "a\u00a0b\u2028c\fd\v\ufeff",
            '#{$a + "}"} @{b} url( "c" ) url( d e ) URL(f',
            '/* beautify ignore:start */ {{{ " /* beautify ignore:end */ a',
            'a::b{c:"d\\"e\nf\'g',
            "$\u00e9\U0001f600\\\U0001f600 \ud83d",
            '"\\',
            "url(\\",
            "$a\\: \\",
            "\\",
            "/",
            "/*",
            "//",
            "#",
            "@",
            "$",
            "@{",
            "#{",
            '"',
        ]:
            self.assertEqual(
                "".join(
                    token.full_whitespace_before + token.text
                    for token in tokenize(input)
                ),
                input,
            )

    def test_should_keep_all_whitespace_and_only_count_newlines(self):
        token = tokenize("a \n\u00a0\u2028\n  b")[1]
        self.assertEqual(token.full_whitespace_before, " \n\u00a0\u2028\n  ")
        self.assertEqual(token.whitespace_before, "  ")
        self.assertEqual(token.newlines, 2)

    def test_should_end_strings_at_the_quote_the_end_of_the_line_or_the_end_of_the_input(
        self,
    ):
        self.assertEqual(texts('"a\\"\'b"\'"\''), ['"a\\"\'b"', "'\"'", ""])
        self.assertEqual(texts('"a\\\nb\nc'), ['"a\\\nb', "c", ""])
        self.assertEqual(texts('"a\\'), ['"a\\', ""])

    def test_should_read_the_content_of_an_unquoted_url_as_one_word(self):
        self.assertEqual(
            texts("URL( a:b;c,d//e{\\) )f"),
            ["URL", "(", "a:b;c,d//e{\\)", ")", "f", ""],
        )
        self.assertEqual(texts("url(a \n;b"), ["url", "(", "a", ";", "b", ""])
        self.assertEqual(texts("url(a\\  )"), ["url", "(", "a\\ ", ")", ""])
        self.assertEqual(tokenize('url("a")')[2].type, TOKEN.STRING)
        self.assertEqual(texts("url (a;b)"), ["url", "(", "a", ";", "b", ")", ""])

    def test_should_link_open_and_close_tokens(self):
        tokens = tokenize("a{b(#{c}[d])}")
        # Position of each open token and its close token
        for start, end in [(1, 11), (3, 10), (4, 6), (7, 9)]:
            self.assertIs(tokens[start].closed, tokens[end])
            self.assertIs(tokens[end].opened, tokens[start])
        self.assertEqual(
            [text_of(token.parent) for token in tokens],
            [None, None, "{", "{", "(", "#{", "(", "(", "[", "(", "{", None, None],
        )

    def test_should_only_close_the_innermost_open_token(self):
        tokens = tokenize("){(a}[b]")
        self.assertEqual(
            [text_of(token.closed) for token in tokens],
            [None, None, None, None, None, "]", None, None, None],
        )
        self.assertEqual(
            [text_of(token.parent) for token in tokens],
            [None, None, "{", "(", "(", "(", "[", "(", "("],
        )


if __name__ == "__main__":
    unittest.main()
