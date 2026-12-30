import unittest

from ...core.token import Token
from ...core.tokenstream import TokenStream


class TestTokenStream(unittest.TestCase):
    def setUp(self):
        self.stream = TokenStream()
        self.first = Token("TK_WORD", "first")
        self.second = Token("TK_WORD", "second")

    def test_empty_stream(self):
        self.assertTrue(self.stream.isEmpty())
        self.assertFalse(self.stream.hasNext())
        self.assertIsNone(self.stream.peek())
        with self.assertRaises(StopIteration):
            self.stream.next()

    def test_next(self):
        self.stream.add(self.first)
        self.stream.add(self.second)

        self.assertTrue(self.stream.hasNext())
        self.assertIs(self.stream.next(), self.first)
        self.assertIs(self.stream.next(), self.second)
        self.assertFalse(self.stream.hasNext())
        self.assertFalse(self.stream.isEmpty())
        self.assertIsNone(self.stream.peek())
        self.assertIsNone(self.stream.peek(0))
        with self.assertRaises(StopIteration):
            self.stream.next()
        self.assertIs(self.stream.peek(-1), self.second)

    def test_add_after_consumption(self):
        third = Token("TK_WORD", "third")
        self.stream.add(self.first)
        self.assertIs(self.stream.next(), self.first)
        with self.assertRaises(StopIteration):
            self.stream.next()

        self.stream.add(self.second)
        self.assertTrue(self.stream.hasNext())
        self.stream.add(third)
        self.assertIs(self.stream.peek(), self.second)
        self.assertIs(self.stream.next(), self.second)
        self.assertIs(self.stream.next(), third)
        self.assertFalse(self.stream.hasNext())

    def test_peek(self):
        self.stream.add(self.first)
        self.stream.add(self.second)

        self.assertIsNone(self.stream.peek(-1))
        self.assertIs(self.stream.peek(), self.first)
        self.assertIs(self.stream.peek(1), self.second)
        self.assertIs(self.stream.next(), self.first)
        self.assertIs(self.stream.peek(-1), self.first)
        self.assertIs(self.stream.peek(), self.second)
        self.assertIs(self.stream.peek(0), self.second)
        self.assertIsNone(self.stream.peek(1))
        self.assertIs(self.stream.next(), self.second)

    def test_restart(self):
        self.stream.add(self.first)
        self.stream.add(self.second)
        self.stream.next()
        self.stream.next()

        self.stream.restart()

        self.assertIs(self.stream.next(), self.first)
        self.assertIs(self.stream.next(), self.second)
        self.assertFalse(self.stream.hasNext())

    def test_add_with_parent(self):
        parent = Token("TK_START_BLOCK", "{")
        child_stream = TokenStream(parent)
        child_stream.add(self.first)
        self.assertIs(self.first.parent, parent)

        self.stream.add(self.first)
        self.assertIs(self.first.parent, parent)
        self.stream.add(self.second)
        self.assertIsNone(self.second.parent)

    def test_iteration_restarts_stream(self):
        self.stream.add(self.first)
        self.stream.add(self.second)
        self.stream.next()

        self.assertEqual(list(self.stream), [self.first, self.second])
        self.assertFalse(self.stream.hasNext())
        self.assertEqual(list(self.stream), [self.first, self.second])


if __name__ == "__main__":
    unittest.main()
