"""Checks that the JavaScript and Python beautifiers format the same files the same way.

The files come from the npm packages in package-lock.json, so every machine compares the
same files. Each file is formatted with one of the option sets.
"""

import json
import subprocess
import sys
from itertools import cycle, zip_longest
from pathlib import Path

import cssbeautifier
import jsbeautifier

ROOT = Path(__file__).resolve().parent.parent
MAX_FILE_SIZE = 100 * 1024
MAX_REPORTS = 20

BEAUTIFIERS = {"js": jsbeautifier, "css": cssbeautifier}
EXTENSIONS = {".js": "js", ".cjs": "js", ".mjs": "js", ".css": "css"}

OPTION_SETS = {
    "js": [
        {},
        {
            "brace_style": "collapse,preserve-inline",
            "wrap_line_length": 80,
            "break_chained_methods": True,
            "templating": ["django", "erb", "handlebars", "php"],
        },
        {
            "brace_style": "expand",
            "comma_first": True,
            "operator_position": "after-newline",
            "space_in_paren": True,
            "unescape_strings": True,
        },
        {
            "brace_style": "end-expand",
            "keep_array_indentation": True,
            "operator_position": "preserve-newline",
            "jslint_happy": True,
            "indent_with_tabs": True,
        },
        {
            "preserve_newlines": False,
            "space_before_conditional": False,
            "unindent_chained_methods": True,
            "end_with_newline": True,
            "eol": "\r\n",
        },
    ],
    "css": [
        {},
        {
            "brace_style": "expand",
            "newline_between_rules": False,
            "selector_separator_newline": False,
            "space_around_combinator": True,
        },
        {"indent_with_tabs": True, "end_with_newline": True, "eol": "\r\n"},
    ],
}


def find_files():
    # node_modules can also have packages that are not in the lock file
    lock_file = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    for package in sorted(filter(None, lock_file["packages"])):
        for path in sorted((ROOT / package).rglob("*")):
            if "node_modules" not in path.relative_to(ROOT / package).parts:
                yield path


def find_jobs():
    option_sets = {language: cycle(sets) for language, sets in OPTION_SETS.items()}
    for path in find_files():
        language = EXTENSIONS.get(path.suffix)
        if language and path.is_file() and path.stat().st_size <= MAX_FILE_SIZE:
            yield language, str(path), next(option_sets[language])


def format_with_js(jobs):
    result = subprocess.run(
        ["node", str(ROOT / "test" / "format-files.js")],
        input=json.dumps(jobs).encode("utf-8"),
        stdout=subprocess.PIPE,
        check=True,
    )
    return json.loads(result.stdout)


def format_with_python(language, path, options):
    # newline="" keeps the line endings, as reading a file in node does
    with open(path, encoding="utf-8", errors="replace", newline="") as file:
        text = file.read()
    beautifier = BEAUTIFIERS[language]
    beautifier_options = beautifier.default_options()
    for name, value in options.items():
        setattr(beautifier_options, name, value)
    return beautifier.beautify(text, beautifier_options)


def first_difference(js_output, python_output):
    lines = zip_longest(js_output.split("\n"), python_output.split("\n"))
    for number, (js_line, python_line) in enumerate(lines, 1):
        if js_line != python_line:
            return number, js_line, python_line


def main():
    jobs = list(find_jobs())
    found = {language for language, _, _ in jobs}
    if found != set(OPTION_SETS):
        sys.exit("Expected js and css files in node_modules, run npm install first")

    differences = 0
    for job, js_output in zip(jobs, format_with_js(jobs)):
        language, path, options = job
        python_output = format_with_python(language, path, options)
        if js_output == python_output:
            continue
        differences += 1
        if differences <= MAX_REPORTS:
            number, js_line, python_line = first_difference(js_output, python_output)
            print("{} with {}".format(Path(path).relative_to(ROOT), options))
            print("  JavaScript, line {}: {}".format(number, ascii(js_line)))
            print("  Python,     line {}: {}".format(number, ascii(python_line)))

    print("Compared {} files, {} differ.".format(len(jobs), differences))
    sys.exit(1 if differences else 0)


if __name__ == "__main__":
    main()
