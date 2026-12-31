"""Verify that Python source distributions contain the repository license."""

import sys
import tarfile
from pathlib import Path

if len(sys.argv) < 2:
    sys.exit("Expected at least one source distribution")

license_text = Path("LICENSE").read_bytes()

for filename in sys.argv[1:]:
    with tarfile.open(filename, "r:gz") as archive:
        license_path = f"{Path(filename).name.removesuffix('.tar.gz')}/LICENSE"
        try:
            content = archive.extractfile(license_path)
        except KeyError:
            sys.exit(f"{filename}: missing LICENSE")
        if content is None or content.read() != license_text:
            sys.exit(f"{filename}: LICENSE differs from repository LICENSE")
