import unittest
from ...javascript.options import BeautifierOptions
from ...javascript.tokenizer import Tokenizer
from ...javascript.tokenizer import TOKEN

# The tests of the javascript output are in test/data/javascript/tests.js. These basic ones are for what
# the output can't show. js/test/core/test_javascript_tokenizer.js has the same tests.


def tokenize(input):
    return list(Tokenizer(input, BeautifierOptions()).tokenize())


def types_and_texts(input):
    return [(token.type, token.text) for token in tokenize(input)]


class TestJavaScriptTokenizer(unittest.TestCase):
    def test_should_split_a_template_string_into_its_delimiters_and_text(self):
        self.assertEqual(
            types_and_texts("` a\r\n} $ \\` \\${ `"),
            [
                (TOKEN.START_TEMPLATE_STRING, "`"),
                (TOKEN.RAW, " a\n} $ \\` \\${ "),
                (TOKEN.END_TEMPLATE_STRING, "`"),
                (TOKEN.EOF, ""),
            ],
        )

    def test_should_read_the_inside_of_an_expression_as_code(self):
        self.assertEqual(
            types_and_texts('`a ${ {b: "}"} } c`'),
            [
                (TOKEN.START_TEMPLATE_STRING, "`"),
                (TOKEN.RAW, "a "),
                (TOKEN.START_BLOCK, "${"),
                (TOKEN.START_BLOCK, "{"),
                (TOKEN.WORD, "b"),
                (TOKEN.OPERATOR, ":"),
                (TOKEN.STRING, '"}"'),
                (TOKEN.END_BLOCK, "}"),
                (TOKEN.END_BLOCK, "}"),
                (TOKEN.RAW, " c"),
                (TOKEN.END_TEMPLATE_STRING, "`"),
                (TOKEN.EOF, ""),
            ],
        )

    def test_should_keep_all_whitespace_next_to_a_delimiter_in_the_text(self):
        self.assertEqual(
            types_and_texts("` \r\n  ${a} \n\t\n `"),
            [
                (TOKEN.START_TEMPLATE_STRING, "`"),
                (TOKEN.RAW, " \n  "),
                (TOKEN.START_BLOCK, "${"),
                (TOKEN.WORD, "a"),
                (TOKEN.END_BLOCK, "}"),
                (TOKEN.RAW, " \n\t\n "),
                (TOKEN.END_TEMPLATE_STRING, "`"),
                (TOKEN.EOF, ""),
            ],
        )

    def test_should_connect_the_start_and_end_of_nested_template_strings(self):
        tokens = tokenize("`${`a`}`")
        self.assertIs(tokens[0].closed, tokens[6])
        self.assertIs(tokens[1].closed, tokens[5])
        self.assertIs(tokens[2].closed, tokens[4])
        self.assertIs(tokens[6].opened, tokens[0])
        self.assertIs(tokens[3].parent, tokens[2])

    def test_should_not_close_an_unfinished_template_string(self):
        tokens = tokenize("`a ${b")
        self.assertEqual(len(tokens), 5)
        self.assertIsNone(tokens[0].closed)
        self.assertIsNone(tokens[2].closed)


if __name__ == "__main__":
    unittest.main()
