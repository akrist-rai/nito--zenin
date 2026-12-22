"""Build a small upload bundle from local source, including uncommitted fixes."""
import argparse
import json
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from utils.provenance import source_metadata


def package(output):
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    files = set(ROOT.glob('*.py')) | set(ROOT.glob('requirements*.txt'))
    files.add(ROOT / 'README.md')
    files.update(p for p in (ROOT / 'research/2026-12-17').glob('*')
                 if p.suffix in ('.md', '.json', '.csv'))
    for directory in ('dataset', 'model', 'utils', 'experiments', 'experiments/legacy', 'service', 'india', 'controllers', 'tests', 'scripts'):
        files.update((ROOT / directory).glob('*.py'))
    files.update((ROOT / 'notebooks').glob('*.ipynb'))
    files.add(ROOT / 'research/2026-12-14/experiment-plan.md')
    files.update(p for p in (ROOT / 'docs/learning').rglob('*')
                 if p.is_file() and p.suffix in ('.md', '.html', '.svg', '.dot'))
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(files):
            archive.write(file, 'nito-zenin/' + str(file.relative_to(ROOT)))
        archive.writestr('nito-zenin/source-manifest.json', json.dumps(source_metadata(), indent=2))
    print(f'{output.resolve()} ({output.stat().st_size:,} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', default='output/kaggle/nito-kaggle-source.zip')
    package(parser.parse_args().output)
