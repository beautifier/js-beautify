#
# Unpacker for Dean Edward's p.a.c.k.e.r, a part of javascript beautifier
# by Einar Lielmanis <einar@beautifier.io>
#
#     written by Stefano Sanfilippo <a.little.coder@gmail.com>
#
# usage:
#
# if detect(some_string):
#     unpacked = unpack(some_string)
#

"""Unpacker for Dean Edward's p.a.c.k.e.r"""

import re
import string
import sys
from jsbeautifier.unpackers import UnpackingError

PRIORITY = 1


# This follows js/src/unpackers/p_a_c_k_e_r_unpacker.js, and looks for the parts
# of a block one at a time, because one pattern for a whole block backtracks
# badly on hostile input.


def _jsregex(pattern):
    """Compiles pattern, with "\\s" matching what it does in JavaScript."""
    space = r"[\t\n\v\f\r \xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]"
    return re.compile(pattern.replace(r"\s", space), re.ASCII)


HEADER = _jsregex(
    r"eval\s*\((?:\s*\()?\s*function\s*\(p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e"
)
SPLIT = _jsregex(r"""\.split\(['"]\|['"]\)""")

# For each kind of quote: the start of the arguments, the radix and count between
# the payload and the symbol table, and the end of the symbol table.
JUICERS = [
    (
        _jsregex(r"}\s*\(" + quote),
        _jsregex(r"(?=(%s,\s*(\d+|\[\]),\s*(\d+),\s*%s))" % (quote, quote)),
        _jsregex(quote + SPLIT.pattern),
    )
    for quote in ("'", '"')
]

# A block ends with the first "))" after its .split, or "))" and one more ")".
CHUNK_END = _jsregex(r"\)\s*\)(?:\s*\))?")

STRING_TABLE = _jsregex(r'var\s+(_\w+)\s*=\s*\["')

ALPHABET_62 = string.digits + string.ascii_lowercase + string.ascii_uppercase
ALPHABET_95 = "".join(map(chr, range(32, 127)))


def detect(source):
    """Detects whether `source` is P.A.C.K.E.R. coded."""
    return HEADER.search(source) is not None


def unpack(source):
    """Unpacks every P.A.C.K.E.R. block in source.

    Each block is replaced by its unpacked code. The code around the blocks, and
    any block that can't be unpacked, is kept as it is. Raises UnpackingError if
    no block can be unpacked.
    """
    parts = []
    pos = 0
    error = UnpackingError(
        "Could not make sense of p.a.c.k.e.r data (unexpected code structure)"
    )
    for start, end in _findchunks(source):
        try:
            code = _unpackchunk(source[start:end])
        except UnpackingError as e:
            error = e
            continue
        parts += [source[pos:start], code]
        pos = end
    if not parts:
        raise error
    return "".join(parts) + source[pos:]


def _findchunks(source):
    """Finds the (start, end) of each packed block, in a single pass."""
    heads = list(HEADER.finditer(source))
    chunks = []
    pos = 0
    split = None
    for i, head in enumerate(heads):
        if head.start() < pos:
            continue
        # The first .split('|') after this header.
        if split is None or split.start() < head.end():
            split = SPLIT.search(source, head.end())
            if split is None:
                break
        # A header whose .split('|') belongs to a later header is malformed.
        if i + 1 < len(heads) and heads[i + 1].start() < split.start():
            continue
        end = CHUNK_END.search(source, split.end())
        if end is None:
            break
        pos = end.end()
        chunks.append((head.start(), pos))
    return chunks


def _filterargs(chunk):
    """Juice from a block the four args needed by decoder."""
    for start, separator, tail in JUICERS:
        # If this fails at the first "}(" it would fail at every later one too.
        head = start.search(chunk)
        if not head:
            continue
        # The symbol table ends at the last .split, and the payload ends at the
        # last separator before that.
        tails = list(tail.finditer(chunk, head.end()))
        if not tails:
            continue
        end = tails[-1].start()
        separators = list(separator.finditer(chunk, head.end(), end))
        if not separators:
            continue
        match = separators[-1]
        payload = chunk[head.end() : match.start()]
        symtab = chunk[match.end(1) : end].split("|")
        try:
            radix = 62 if match.group(2) == "[]" else int(match.group(2))
            return payload, symtab, radix, int(match.group(3))
        except ValueError:
            raise UnpackingError("Corrupted p.a.c.k.e.r. data.")

    # could not find a satisfying regex
    raise UnpackingError(
        "Could not make sense of p.a.c.k.e.r data (unexpected code structure)"
    )


def _unpackchunk(chunk):
    """Decodes the payload of a single packed block."""
    payload, symtab, radix, count = _filterargs(chunk)

    if count != len(symtab):
        raise UnpackingError("Malformed p.a.c.k.e.r. symtab.")

    if 2 <= radix <= 62:
        alphabet = ALPHABET_62[:radix]
    elif radix == 95:
        alphabet = ALPHABET_95
    else:
        raise UnpackingError("Unknown p.a.c.k.e.r. encoding.")
    digits = {cipher: value for value, cipher in enumerate(alphabet)}

    def lookup(match):
        """Look up symbols in the synthetic symtab."""
        word = match.group(0)
        index = 0
        for cipher in word:
            index = index * radix + digits.get(cipher, count)
            if index >= count:
                # not a number in this base, or not in the symtab
                return word
        return symtab[index] or word

    payload = re.sub(r"""\\([\\'"])""", r"\1", payload)
    source = re.sub(r"\b\w+\b", lookup, payload, flags=re.ASCII)
    return _replacestrings(source)


def _replacestrings(source):
    """Strip string lookup table (list) and replace values in source."""
    match = STRING_TABLE.search(source)
    end = source.find('"];', match.end()) if match else -1
    if end < 0:
        return source

    varname = match.group(1)
    lookup = source[match.end() : end].split('","')

    def replace(reference):
        index = int(reference.group(1))
        if index < len(lookup):
            return '"%s"' % lookup[index]
        return reference.group(0)

    # Remove only the table, and keep the code on both sides of it.
    source = source[: match.start()] + source[end + len('"];') :]
    reference = r"%s\[(0|[1-9][0-9]{0,8})\]" % varname
    return re.sub(reference, replace, source)
