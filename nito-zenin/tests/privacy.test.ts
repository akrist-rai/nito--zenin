// A whole-tree privacy check: no tracked file (except the decision log, see below) may name the private collector repository
// or carry a machine path. The needles are built at run time so this file is not a hit itself.
//
// decision.md is excluded on purpose: D29 names the repository and only the owner may reword it. The site never ships it as written: the build
// redacts it (tests/content.test.ts, tests/generated.test.ts) and its generated copy is git-ignored.
import {describe, expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {repo} from './helpers';

const NEEDLES = {
  'the private repository name': ['nito', 'zenin', 'collector'].join('-'),
  'a local media path': '/' + ['run', 'media'].join('/'),
  'a local home path': '/' + ['home', ['ak', 'rist'].join('')].join('/'),
};

// Files that must hold a needle to do their job: the redaction rule, and the tests that feed it or assert its output.
// Each is still scanned: an entry here is allowed one kind of hit and the test fails if the entry no longer has any.
const ALLOWED = new Set([
  'nito-zenin/src/lib/generated.ts',
  'nito-zenin/tests/generated.test.ts',
  'nito-zenin/tests/essays.test.ts',
  'nito-zenin/tests/traffic.test.ts',
]);

const git = Bun.spawnSync(['git', 'ls-files', '-z'], {cwd: repo, stdout: 'pipe', stderr: 'pipe'});
const tracked = git.exitCode === 0 ? new TextDecoder().decode(git.stdout).split('\0').filter((f) => f && f !== 'decision.md') : [];

function hits(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of tracked) {
    let buf: Buffer;
    try { buf = readFileSync(resolve(repo, file)); } catch { continue; } // deleted in the working tree
    if (buf.includes(0)) continue; // binary
    const text = buf.toString('utf8');
    const names = Object.entries(NEEDLES).filter(([, needle]) => text.includes(needle)).map(([name]) => name);
    if (names.length) found.set(file, names);
  }
  return found;
}

describe('whole-tree privacy', () => {
  test('this runs in a git checkout and sees the tree', () => {
    expect(git.exitCode, 'git ls-files failed: is the repository a git checkout?').toBe(0);
    expect(tracked.length).toBeGreaterThan(100);
    expect(tracked).toContain('nito-zenin/package.json');
    expect(tracked).not.toContain('decision.md');
  });

  test('no tracked file except decision.md names the private repository or a local path', () => {
    const offenders = [...hits()].filter(([file]) => !ALLOWED.has(file)).map(([file, names]) => `${file}: ${names.join(', ')}`);
    expect(offenders).toEqual([]);
  });

  test('the generated copy of the decision log is not tracked', () => {
    expect(tracked).not.toContain('nito-zenin/content/generated/decision.md');
  });

  test('the exemption list stays honest: every allowed file still needs it', () => {
    const found = hits();
    for (const file of ALLOWED) expect(found.has(file), `${file} no longer holds a needle; remove it from ALLOWED`).toBe(true);
  });

  test('the needles do match what they are meant to find', () => {
    expect(NEEDLES['the private repository name']).toBe('nito-zenin' + '-collector');
    expect('see ' + NEEDLES['a local media path'] + '/x').toContain('/run/' + 'media/x');
  });
});
