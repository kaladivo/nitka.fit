"""Build the standalone Nitka skill with Python 3's standard library."""

from pathlib import Path
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parent
output = root / "dist" / "nitka.zip"
output.parent.mkdir(exist_ok=True)

entry = ZipInfo("nitka/SKILL.md")
entry.create_system = 3
entry.external_attr = 0o100644 << 16
source = (root / entry.filename).read_bytes()

with ZipFile(output, "w") as archive:
    archive.writestr(entry, source)

with ZipFile(output) as archive:
    if archive.namelist() != [entry.filename] or archive.read(entry.filename) != source:
        raise ValueError("The packaged skill does not match the source.")

print(output)
