"""Package the Nitka ChatGPT plugin and standalone skill."""

from json import loads
from pathlib import Path
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parent
dist = root / "dist"
dist.mkdir(exist_ok=True)


def package(filename, files):
    output = dist / filename
    with ZipFile(output, "w") as archive:
        for path, data in files.items():
            entry = ZipInfo(path)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data)

    with ZipFile(output) as archive:
        if archive.namelist() != list(files) or any(archive.read(k) != v for k, v in files.items()):
            raise ValueError(f"{filename} does not match the source.")
    print(output)


skill = (root / "nitka/SKILL.md").read_bytes()
package("nitka.zip", {"nitka/SKILL.md": skill})

plugin = {
    "plugin.json": (root / "plugin.json").read_bytes(),
    "mcp.json": (root / "mcp.json").read_bytes(),
    "skills/nitka/SKILL.md": skill,
    "assets/icon.png": (root.parent / "tracker/public/icon-192.png").read_bytes(),
}
interface = loads(plugin["plugin.json"])["extensions"]["com.openai"]["interface"]
for key in ("logo", "composerIcon"):
    if interface[key] != "./assets/icon.png":
        raise ValueError(f"The plugin {key} must point to the packaged icon.")
loads(plugin["mcp.json"])
package("nitka-plugin.zip", plugin)
