"""Source identity for both Git checkouts and uploaded Kaggle source archives."""
import hashlib
import json
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]


def source_metadata(root=ROOT):
    root = Path(root)
    files = sorted({*root.glob('*.py'), *(p for directory in
        ('dataset', 'model', 'utils', 'experiments', 'experiments/legacy', 'service', 'india', 'controllers')
        for p in (root / directory).glob('*.py'))})
    hashes = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
    digest = hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()
    metadata = dict(source_revision=None, working_tree_changes=None,
                    source_sha256=digest, source_file_sha256=hashes)
    if (root / '.git').exists():
        metadata.update(
            source_revision=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
            working_tree_changes=bool(subprocess.check_output(
                ['git', 'status', '--porcelain'], cwd=root, text=True).strip()))
    elif (root / 'source-manifest.json').is_file():
        saved = json.loads((root / 'source-manifest.json').read_text())
        if saved['source_sha256'] != digest:
            raise ValueError('Source archive differs from source-manifest.json; rebuild the upload bundle')
        metadata.update(source_revision=saved.get('source_revision'),
                        working_tree_changes=saved.get('working_tree_changes'))
    return metadata
