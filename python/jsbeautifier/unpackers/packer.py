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


HEADER = re.compile(
    r"eval[ ]*\([ ]*function[ ]*\([ ]*p[ ]*,[ ]*a[ ]*,[ ]*c["
    r" ]*,[ ]*k[ ]*,[ ]*e[ ]*,[ ]*"
)


def detect(source):
    """Detects whether `source` is P.A.C.K.E.R. coded."""
    return HEADER.search(source) is not None


def unpack(source):
    """Unpacks every P.A.C.K.E.R. block in source, in order.

    Each block is replaced by its unpacked code; the code around the blocks
    is kept as it is.
    """
    block = _findblock(source)
    if block is None:
        raise UnpackingError(
            "Could not make sense of p.a.c.k.e.r data (unexpected code structure)"
        )
    parts = []
    while block is not None:
        start, end, args = block
        parts.append(source[:start])
        parts.append(_unpackblock(args))
        source = source[end:]
        block = _findblock(source)
    parts.append(source)
    return "".join(parts)


def _unpackblock(args):
    """Decodes the payload of a single packed block."""
    payload, symtab, radix, count = _decodeargs(args)

    if count != len(symtab):
        raise UnpackingError("Malformed p.a.c.k.e.r. symtab.")

    try:
        unbase = Unbaser(radix)
    except TypeError:
        raise UnpackingError("Unknown p.a.c.k.e.r. encoding.")

    def lookup(match):
        """Look up symbols in the synthetic symtab."""
        word = match.group(0)
        return symtab[unbase(word)] or word

    payload = payload.replace("\\\\", "\\").replace("\\'", "'")
    source = re.sub(r"\b\w+\b", lookup, payload, flags=re.ASCII)
    return _replacestrings(source)


def _findblock(source):
    """Finds the first packed block in source.

    Returns (start, end, args), where source[start:end] is the whole block
    and args are the groups needed by the decoder, or None if there is none.
    """
    juicers = [
        (
            r"}\('(.*?)', *(\d+|\[\]), *(\d+), *'(.*?)'\.split\('\|'\), *(\d+), *(.*?)\)\)"
        ),
        (r"}\('(.*?)', *(\d+|\[\]), *(\d+), *'(.*?)'\.split\('\|'\)(?:[^()]*\)\))?"),
    ]
    for juicer in juicers:
        match = re.search(juicer, source, re.DOTALL)
        if match:
            headers = [h.start() for h in HEADER.finditer(source, 0, match.start())]
            start = headers[-1] if headers else 0
            return start, match.end(), match.groups()
    return None


def _decodeargs(args):
    """Turns the groups of a packed block into payload, symtab, radix, count."""
    if args[1] == "[]":
        args = list(args)
        args[1] = 62
    try:
        return args[0], args[3].split("|"), int(args[1]), int(args[2])
    except ValueError:
        raise UnpackingError("Corrupted p.a.c.k.e.r. data.")


def _replacestrings(source):
    """Strip string lookup table (list) and replace values in source."""
    match = re.search(r'var *(_\w+)\=\["(.*?)"\];', source, re.DOTALL)

    if match:
        varname, strings = match.groups()
        startpoint = len(match.group(0))
        lookup = strings.split('","')
        variable = "%s[%%d]" % varname
        for index, value in enumerate(lookup):
            source = source.replace(variable % index, '"%s"' % value)
        return source[startpoint:]
    return source


class Unbaser:
    """Functor for a given base. Will efficiently convert
    strings to natural numbers."""

    ALPHABET = {
        62: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
        95: (
            " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ"
            "[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~"
        ),
    }

    def __init__(self, base):
        self.base = base

        # fill elements 37...61, if necessary
        if 36 < base < 62:
            if not hasattr(self.ALPHABET, self.ALPHABET[62][:base]):
                self.ALPHABET[base] = self.ALPHABET[62][:base]
        # attrs = self.ALPHABET
        # print ', '.join("%s: %s" % item for item in attrs.items())
        # If base can be handled by int() builtin, let it do it for us
        if 2 <= base <= 36:
            self.unbase = lambda string: int(string, base)
        else:
            # Build conversion dictionary cache
            try:
                self.dictionary = {
                    cipher: index for index, cipher in enumerate(self.ALPHABET[base])
                }
            except KeyError:
                raise TypeError("Unsupported base encoding.")

            self.unbase = self._dictunbaser

    def __call__(self, string):
        return self.unbase(string)

    def _dictunbaser(self, string):
        """Decodes a  value to an integer."""
        ret = 0
        for index, cipher in enumerate(string[::-1]):
            ret += (self.base**index) * self.dictionary[cipher]
        return ret
