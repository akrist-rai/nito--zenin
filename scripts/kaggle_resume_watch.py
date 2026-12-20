"""Import private India CPU snapshots by default. Use --mode legacy for LA training.

Use --launch for a private India CPU job or --mode local for direct collection.
Only legacy mode chains LA checkpoints with a limit of three sessions per cycle.
The India watcher stops after one observation unless --cycles is specified.
"""
import argparse
from copy import copy
import csv
import fcntl
import json
import logging
import math
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
KAGGLE = str(ROOT/'.venv/bin/kaggle') if (ROOT/'.venv/bin/kaggle').is_file() else 'kaggle'
OWNER = 'akristrai12'
KERNEL = f'{OWNER}/notebookde8b031935'
CHECKPOINT_DATASET = f'{OWNER}/nito-zenin-resume'
ACCELERATOR = 'NvidiaTeslaT4'
SESSION_TIMEOUT_SECONDS = 12 * 60 * 60
POLL_SECONDS = 300
SESSIONS_PER_CYCLE = 3
CYCLE_SECONDS = 7 * 24 * 60 * 60
INDIA_CITIES = ("bengaluru", "delhi", "mumbai", "hyderabad", "chennai")


def run(command, cwd, capture=False):
    logging.info('Running: %s', ' '.join(map(str, command)))
    result = subprocess.run(command, cwd=cwd, check=True, text=True,
                            stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.STDOUT if capture else None)
    if capture:
        return result.stdout
    return ''


def status(cwd):
    output = run([KAGGLE, 'kernels', 'status', KERNEL], cwd, capture=True)
    logging.info('Kaggle status: %s', output.strip())
    if 'KernelWorkerStatus.COMPLETE' in output:
        return 'COMPLETE'
    if 'KernelWorkerStatus.RUNNING' in output or 'KernelWorkerStatus.QUEUED' in output:
        return 'ACTIVE'
    return 'FAILED_OR_UNKNOWN'


def wait_for_finish(cwd, poll_seconds=POLL_SECONDS):
    while True:
        state = status(cwd)
        if state == 'COMPLETE':
            return
        if state != 'ACTIVE':
            raise RuntimeError('Kaggle run failed or returned an unknown state; stopping for inspection.')
        time.sleep(poll_seconds)


def run_folder(state_dir):
    name = json.loads((state_dir / 'run-summary.json').read_text())['run']
    if not name or Path(name).name != name or name in ('.', '..'):
        raise ValueError('Invalid run name')
    return state_dir / 'runs' / name


def training_status(folder):
    """Works with legacy CSV-only runs too, without importing torch on the watcher."""
    cfg = json.loads((folder / 'config.json').read_text())
    with (folder / 'log.csv').open(newline='') as handle:
        log = list(csv.DictReader(handle))
    if not log or [int(r['epoch']) for r in log] != list(range(len(log))):
        raise ValueError('Missing or discontinuous training history')
    errors = [float(r['val_mae']) for r in log]
    if not all(map(math.isfinite, errors)):
        raise ValueError('Invalid validation metrics')
    stale = len(log) - 1 - errors.index(min(errors))
    progress = folder / 'progress.json'
    if progress.exists():
        info = json.loads(progress.read_text())
        if info['epochs_completed'] != len(log):
            raise ValueError('Checkpoint progress differs from log')
        stopped = info['early_stopped']
    else:
        stopped = stale >= cfg['patience']
    reason = 'early stopping' if stopped else 'epoch cap' if len(log) >= cfg['epochs'] else None
    return len(log), reason


def collect_output(work):
    # Never delete an earlier successful snapshot before verifying the next one.
    output = work / f'downloaded-{time.time_ns()}'
    output.mkdir()
    run([KAGGLE, 'kernels', 'output', KERNEL, '-p', str(output)], work)
    candidates = list(output.rglob('nito-output/run-summary.json'))
    if len(candidates) != 1:
        raise RuntimeError(f'Expected one completed nito-output; found {len(candidates)}')
    state_dir = candidates[0].parent
    folder = run_folder(state_dir)
    required = [state_dir / 'traffic.npz'] + [folder / f for f in
                ('last.pt', 'best.pt', 'config.json', 'log.csv')]
    missing = [str(p) for p in required if not p.is_file()]
    if missing:
        raise RuntimeError('Completed run is missing required resume state: ' + ', '.join(missing))
    summary = json.loads(candidates[0].read_text())
    if summary.get('data_kind') != 'real':
        raise RuntimeError('Refusing to continue from a non-real dataset checkpoint.')
    return state_dir


def sync_checkpoint_dataset(state_dir, work, created):
    dataset_dir = work / f'checkpoint-{time.time_ns()}'
    dataset_dir.mkdir(parents=True)
    shutil.copy2(state_dir / 'traffic.npz', dataset_dir / 'traffic.npz')
    run_dir = run_folder(state_dir)
    for name in ('best.pt', 'last.pt', 'config.json', 'log.csv',
                 'val-metrics.json', 'val-references.json', 'test-metrics.json',
                 'test-references.json', 'console.log', 'progress.json'):
        if (run_dir / name).is_file():
            shutil.copy2(run_dir / name, dataset_dir / name)
    for name in ('run-summary.json', 'data-provenance.json', 'source-manifest.json', 'environment.txt'):
        if (state_dir / name).is_file():
            shutil.copy2(state_dir / name, dataset_dir / name)
    metadata = {'title': 'Nito Zenin resumable training state', 'id': CHECKPOINT_DATASET,
                'licenses': [{'name': 'CC0-1.0'}],
                'description': 'Private checkpoint, optimizer state, and exact prepared data for resuming Nito Zenin METR-LA training.'}
    (dataset_dir / 'dataset-metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
    if created:
        run([KAGGLE, 'datasets', 'version', '-p', str(dataset_dir),
             '-m', 'Update training checkpoint'], work)
    else:
        run([KAGGLE, 'datasets', 'create', '-p', str(dataset_dir)], work)
    return True


def checkpoint_dataset_exists(work):
    result = subprocess.run([KAGGLE, 'datasets', 'files', CHECKPOINT_DATASET],
                            cwd=work, text=True, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, check=False)
    return result.returncode == 0


def prepare_next_kernel(source, work):
    notebook = next(source.glob('*.ipynb'))
    notebook_data = json.loads(notebook.read_text())
    config_cell = notebook_data['cells'][1]
    code = ''.join(config_cell['source'])
    if 'PREPARED_DATA =' not in code or 'RESUME_OUTPUT =' not in code:
        raise RuntimeError('Use the current notebook with explicit flat checkpoint support.')
    code += """
# Watcher resumes exactly one matching flat checkpoint, never a fresh run.
matches = [p.parent for p in Path('/kaggle/input').rglob('last.pt')
           if (p.parent / 'traffic.npz').is_file() and (p.parent / 'config.json').is_file()
           and json.loads((p.parent / 'config.json').read_text()).get('name') == NAME]
if len(matches) != 1:
    raise ValueError(f'Expected one matching checkpoint for {NAME}, found {len(matches)}')
RESUME_OUTPUT = str(matches[0])
PREPARED_DATA = ''
"""
    config_cell['source'] = code.splitlines(True)
    for cell in notebook_data['cells']:
        if cell['cell_type'] == 'code':
            compile(''.join(cell['source']), notebook.name, 'exec')
    (work / notebook.name).write_text(json.dumps(notebook_data, indent=1) + '\n')
    metadata_path = source / 'kernel-metadata.json'
    metadata = json.loads(metadata_path.read_text())
    if CHECKPOINT_DATASET not in metadata['dataset_sources']:
        metadata['dataset_sources'].append(CHECKPOINT_DATASET)
    metadata['code_file'] = notebook.name
    (work / 'kernel-metadata.json').write_text(json.dumps(metadata, indent=2) + '\n')
    push = work / f'push-{time.time_ns()}'
    push.mkdir(exist_ok=True)
    for filename in (notebook.name, 'kernel-metadata.json'):
        shutil.copy2(work / filename, push / filename)
    run([KAGGLE, 'kernels', 'push', '-p', str(push), '--accelerator', ACCELERATOR,
         '-t', str(SESSION_TIMEOUT_SECONDS)], work)


def india_cycle(args, work):
    import uuid

    from india.observe import collect
    from india.pipeline import archive, read, verify
    from scripts.india_kaggle import KERNEL as kernel
    from scripts.india_kaggle import build

    output = Path(args.output).resolve()
    layer = Path(args.map).resolve() if args.map else output/f'{args.city}-osm.json'
    if not layer.exists() and not args.map:
        layer = None
    if args.mode == 'local':
        return archive(collect(args.city, read(layer) if layer else None), output, mamba_epochs=args.mamba_epochs)
    job = None
    if args.launch:
        job = uuid.uuid4().hex
        push = work/f'india-push-{job}'
        build(push, args.city, layer, job)
        run([KAGGLE, 'kernels', 'push', '-p', str(push), '-t', '900'], work)
    deadline = time.monotonic()+1800
    while time.monotonic() < deadline:
        response = run([KAGGLE, 'kernels', 'status', kernel], work, capture=True)
        logging.info('%s', response.strip())
        if 'KernelWorkerStatus.COMPLETE' in response:
            target = work/f'india-download-{time.time_ns()}'
            target.mkdir()
            run([KAGGLE, 'kernels', 'output', kernel, '-p', str(target)], work)
            matches = list(target.rglob('receipt.json'))
            if len(matches) != 1:
                raise ValueError('Expected one completed India snapshot')
            folder = matches[0].parent
            if not job or read(matches[0])['job'] == job:
                return archive(verify(folder, args.city, job), output, mamba_epochs=args.mamba_epochs)
            logging.info('Kaggle is still returning output from an earlier job.')
        elif not any('KernelWorkerStatus.'+s in response for s in ('RUNNING', 'QUEUED')):
            raise RuntimeError('Kaggle job failed or state unknown. Check the version log.')
        time.sleep(args.poll_seconds)
    raise TimeoutError('India job exceeded 30 minutes')


def progress(output, city):
    root = Path(output) / city
    path = root / 'summary.json'
    if not path.exists():
        return dict(city=city, status='empty')
    report = json.loads(path.read_text())
    forecast = report['next_hour']
    audit = forecast.get('audit', {})
    return dict(city=city, as_of=report['as_of'], policy=forecast['policy'],
                pairs=forecast['pairs'], pairs_needed=max(0, 72 - forecast['pairs']),
                coverage=forecast['coverage'], links=report['rows'],
                events=audit.get('events', {}).get('reason', 'awaiting validation'),
                mamba_epochs=audit.get('mamba_epochs'), realised=report.get('realised'))


def sleep_until(deadline, now=time.time, sleep=time.sleep, slice_s=30.0):
    # time.monotonic() and time.sleep() stop during system suspend, so wait on the wall clock in short slices.
    while (remaining := deadline - now()) > 0:
        sleep(min(slice_s, remaining))


def run_cities(args, cities, work):
    import requests

    for cycle in range(args.cycles):
        start = time.time()
        failures = []
        for city in cities:
            job = copy(args)
            job.city = city
            try:
                result = india_cycle(job, work)
                logging.info('%s', json.dumps(dict(progress(args.output, city),
                                                   status=result.get('status', 'collected'))))
            except (requests.RequestException, ValueError, KeyError, TypeError, OSError,
                    subprocess.CalledProcessError, RuntimeError):
                logging.exception('Failed to update %s in cycle %d', city, cycle + 1)
                failures.append(city)
        if cycle + 1 < args.cycles:
            sleep_until(start + args.interval)
    if failures:
        raise SystemExit('Final cycle failed for ' + ', '.join(failures))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode', choices=['india', 'local', 'legacy'], default='india')
    parser.add_argument('--city', default='bengaluru')
    parser.add_argument('--status', action='store_true', help='Read saved progress without collecting')
    parser.add_argument('--mamba-epochs', type=int, default=18, help='Hourly temporal expert budget')
    parser.add_argument('--launch', action='store_true', help='Push and execute a private India CPU notebook')
    parser.add_argument('--cycles', type=int, default=1)
    parser.add_argument('--interval', type=int, default=4200, help='Minimum seconds between cycle starts')
    parser.add_argument('--map')
    parser.add_argument('--output', default=str(ROOT/'output/india'))
    parser.add_argument('--weeks', type=int, default=4, help='How many seven-day quota cycles to automate.')
    parser.add_argument('--workdir', default=str(Path.home() / '.local/share/nito-kaggle-resume'))
    parser.add_argument('--poll-seconds', type=int, default=POLL_SECONDS)
    args = parser.parse_args()
    if not 1 <= args.cycles <= 168 or args.interval < 3600:
        parser.error('Use 1–168 cycles, each at least an hour apart')
    if args.mode != 'india' and args.launch:
        parser.error('--launch is only for the India notebook')
    if args.cycles > 1 and not (args.launch or args.mode == 'local'):
        parser.error('Multiple cycles require --launch or --mode local')
    if not 1 <= args.weeks <= 8 or args.poll_seconds < (60 if args.mode == 'legacy' else 15):
        parser.error('--weeks must be 1–8 and --poll-seconds at least 15 (60 for legacy)')
    if args.mamba_epochs < 1:
        parser.error('Use a positive Mamba epoch budget')
    if args.mode != 'legacy':
        cities = list(INDIA_CITIES) if args.city == 'all' else [args.city]
        if any(city not in INDIA_CITIES for city in cities):
            parser.error(f'Choose a city from {list(INDIA_CITIES)} or all')
        if args.status:
            print(json.dumps([progress(args.output, city) for city in cities], indent=2))
            return
        if args.city == 'all' and (args.mode != 'local' or args.map):
            parser.error('Use --city all with --mode local and per-city cached maps')
    elif args.status:
        parser.error('Status is for India archives')
    work = Path(args.workdir).expanduser().resolve()
    work.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=work / 'watcher.log', level=logging.INFO,
                        format='%(asctime)s %(levelname)s %(message)s')
    logging.getLogger().addHandler(logging.StreamHandler(sys.stdout))
    lock = (work / 'watcher.lock').open('w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        logging.info('Another watcher already owns this workspace; exiting.')
        return
    if args.mode != 'legacy':
        run_cities(args, cities, work)
        return
    source = work / 'kernel-source'
    if source.exists():
        shutil.rmtree(source)
    source.mkdir()
    run([KAGGLE, 'kernels', 'pull', KERNEL, '-p', str(source), '-m'], work)
    created = None
    last_epoch = 0
    sessions = 0
    cycle_started = time.time()
    logging.info('Watching %s. First run is already in progress.', KERNEL)
    while sessions < args.weeks * SESSIONS_PER_CYCLE:
        wait_for_finish(work, args.poll_seconds)
        state_dir = collect_output(work)
        epoch, reason = training_status(run_folder(state_dir))
        if reason or epoch <= last_epoch:
            logging.info('Stopping at epoch %d (%s). Saved output at %s.', epoch,
                         reason or 'no training progress', state_dir)
            return
        last_epoch = epoch
        if created is None:
            created = checkpoint_dataset_exists(work)
        created = sync_checkpoint_dataset(state_dir, work, created)
        sessions += 1
        logging.info('Saved checkpoint after run %s.', sessions)
        if sessions >= args.weeks * SESSIONS_PER_CYCLE:
            break
        if sessions % SESSIONS_PER_CYCLE == 0:
            remaining = max(0, CYCLE_SECONDS - (time.time() - cycle_started))
            if remaining:
                logging.info('Weekly safety pause: %.1f days. Computer must stay awake.', remaining / 86400)
                time.sleep(remaining)
            cycle_started = time.time()
        prepare_next_kernel(source, work)
        logging.info('Pushed next resumable version; waiting for completion.')
    logging.info('Requested quota cycles completed. Final status: %s', status(work))


if __name__ == '__main__':
    main()
