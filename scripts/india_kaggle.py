"""Build a self-contained private CPU notebook from an explicit source allowlist."""

import argparse
import base64
import hashlib
import json
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KERNEL = "akristrai12/nito-india-traffic"


def notebook(city="bengaluru", layer=None, job="manual"):
    cells = []

    def cell(src, kind="code"):
        info = dict(cell_type=kind, metadata={}, source=src.splitlines(True), id=f"india-{len(cells)}")
        if kind == "code":
            compile(src, "<cell>", "exec")
            info.update(execution_count=None, outputs=[])
        cells.append(info)

    cell(
        """# Nito India Traffic
Private CPU run with internet. One measured rolling hour from [Reclaim](https://api.reclaim.city/docs/#traffic).
The optional ODbL point layer is derived from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
Review ranks test map coverage. They cannot establish an unmapped control or its state.
Download index.html to inspect the snapshot. The local watcher evaluates future hours across runs.
Regenerate this notebook from scripts/india_kaggle.py after editing the Python modules.""",
        "markdown",
    )
    cell(f"""from pathlib import Path
import base64, hashlib, json, subprocess, sys, tempfile, zlib
city = {city!r}
job = {job!r}
temp = tempfile.TemporaryDirectory()
root = Path(temp.name)
package = root / 'india'
package.mkdir()
output = Path.cwd() / 'nito-india'
""")
    for name in ("__init__", "maps", "observe", "models", "dashboard", "pipeline"):
        source = (ROOT / "india" / f"{name}.py").read_text()
        cell(f"# india/{name}.py\n(package / '{name}.py').write_text({source!r})\n")
    if layer:
        value = json.loads(Path(layer).read_text())
        if value["city"] != city or set(value) != {"city", "timestamp", "bbox", "license", "source", "nodes"}:
            raise ValueError("Expected an extracted city point layer")
        if not all(
            len(n) == 4
            and n[2] in ("signal", "bump")
            and isinstance(n[3], int)
            and all(isinstance(c, (int, float)) for c in n[:2])
            for n in value["nodes"]
        ):
            raise ValueError("Only coordinates, control types and OSM IDs may be embedded")
        raw = json.dumps(value, separators=(",", ":")).encode()
        payload = base64.b64encode(zlib.compress(raw, 9)).decode()
        cell(f"""# © OpenStreetMap contributors, ODbL. Compact local point data only.
layer = zlib.decompress(base64.b64decode({payload!r}))
if hashlib.sha256(layer).hexdigest() != '{hashlib.sha256(raw).hexdigest()}':
    raise ValueError('Map checksum mismatch')
(root / 'map.json').write_bytes(layer)
""")
    cell("""# Use a fresh interpreter so a rerun cannot reuse old modules.
runner = '''from pathlib import Path
import sys
from india.pipeline import read, cloud
path = Path("map.json")
cloud(sys.argv[1], read(path) if path.exists() else None, Path(sys.argv[2]), sys.argv[3])
'''
subprocess.run([sys.executable, '-c', runner, city, str(output), job], cwd=root, check=True)
print(json.dumps(json.loads((output / 'summary.json').read_text()), indent=2))
""")
    return dict(
        nbformat=4,
        nbformat_minor=5,
        cells=cells,
        metadata=dict(kernelspec=dict(display_name="Python 3", language="python", name="python3")),
    )


def build(path, city="bengaluru", layer=None, job="manual"):
    path.mkdir(parents=True, exist_ok=False)
    code = "kaggle_india.ipynb"
    (path / code).write_text(json.dumps(notebook(city, layer, job), indent=1) + "\n")
    metadata = dict(
        id=KERNEL,
        title="Nito India Traffic",
        code_file=code,
        language="python",
        kernel_type="notebook",
        is_private=True,
        enable_gpu=False,
        enable_internet=True,
        dataset_sources=[],
        competition_sources=[],
        kernel_sources=[],
    )
    (path / "kernel-metadata.json").write_text(json.dumps(metadata, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "notebooks/kaggle_india.ipynb")
    parser.add_argument("--city", default="bengaluru")
    parser.add_argument("--map", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(notebook(args.city, args.map), indent=1) + "\n")
