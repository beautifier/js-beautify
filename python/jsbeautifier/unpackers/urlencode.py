#
# Trivial bookmarklet/escaped script detector for the javascript beautifier
#     written by Einar Lielmanis <einar@beautifier.io>
#     rewritten in Python by Stefano Sanfilippo <a.little.coder@gmail.com>
#
# Will always return valid javascript: if `detect()` is false, `code` is
# returned, unmodified.
#
# usage:
#
# some_string = urlencode.unpack(some_string)
#

"""Bookmarklet/escaped script unpacker."""

# pylint: disable=F0401
# pylint: disable=E0611
import re
from urllib.parse import unquote_plus

PRIORITY = 0


def detect(code):
    """Detects if a scriptlet is urlencoded."""
    # the fact that script doesn't contain any whitespace, but has %20 instead
    # should be sufficient check for now.
    if re.search(r"\s", code.strip()):
        return False
    # %10 to %1F would be control characters, so this is a modulo like "a%17"
    if re.search(r"%1[0-9a-f]", code, re.IGNORECASE):
        return False
    return "%20" in code or len(re.findall(r"%[0-9a-f]{2}", code, re.IGNORECASE)) > 3


def unpack(code):
    """URL decode `code` source string."""
    return unquote_plus(code) if detect(code) else code
