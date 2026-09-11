// Zips this project up, leaving out anything .gitignore'd (node_modules, build
// output, the local SQLite db, ...). Requires git and the `zip` CLI.
//
//   npm run zip                    submission archive, including your git history
//   npm run zip -- --handout       handout archive, with a fresh "Initial state" repo
//   npm run zip -- --name=foo      write foo.zip instead of ediphi-takehome.zip
//
// The file list always comes from git (`git ls-files --cached --others
// --exclude-standard`), so an archive is `git archive` plus any uncommitted work.
//
// Both modes stage the files in a temp directory named after the archive, so it
// always unpacks into `ediphi-takehome/` regardless of what the project folder is
// called locally. Both also ship a .git: a submission carries the candidate's own
// history, while a handout gets a fresh `git init` + a single "Initial state"
// commit, so everyone starts in a working repo with a clean tree.

import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_NAME = 'ediphi-takehome'

// Internal release tooling; never ships to candidates.
const INTERNAL_FILES = ['scripts/release.mjs']

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const args = process.argv.slice(2)
const handout = args.includes('--handout')
const name = args.find((arg) => arg.startsWith('--name='))?.slice('--name='.length) ?? DEFAULT_NAME
// The name becomes both a directory inside a temp dir we later delete and the zip's
// output path, so anything but a plain basename could escape either one.
if (name !== basename(name) || name === '' || name === '.' || name === '..') {
  console.error(`Invalid --name=${name}: must be a plain file name, without path separators.`)
  process.exit(1)
}
const outFile = join(root, `${name}.zip`)
// A handout gets a fresh repo; a submission ships the one it already has — unless
// .git is a pointer file (linked worktree, submodule), which is meaningless once
// unzipped somewhere else.
const hasHistory =
  handout || (existsSync(join(root, '.git')) && statSync(join(root, '.git')).isDirectory())

const run = (cmd, cmdArgs, cwd) =>
  execFileSync(cmd, cmdArgs, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })

/** Tracked + untracked-but-not-ignored files: exactly what git would archive. */
function listFiles() {
  try {
    const out = run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], root)
    // --cached still lists tracked files deleted from the working tree; drop them
    // so a `rm` that hasn't been staged doesn't make `zip` bail on a missing name.
    return out.split('\0').filter((file) => file && existsSync(join(root, file)))
  } catch {
    console.error(
      `Could not list files with git in ${root}.\n` +
        'This script needs git and a git repository. If you no longer have one, run\n' +
        '`git init && git add -A && git commit -m "My work"` and try again.',
    )
    process.exit(1)
  }
}

/**
 * Copies the file list into a temp dir named after the archive, so the zip always
 * unpacks into `<name>/` no matter what the project folder happens to be called.
 * Handout archives also get a one-commit git history.
 */
function stage(files) {
  const dir = join(mkdtempSync(join(tmpdir(), 'takehome-zip-')), name)
  for (const file of files) {
    mkdirSync(join(dir, dirname(file)), { recursive: true })
    cpSync(join(root, file), join(dir, file))
  }

  // A submission carries the candidate's own history along with it; a handout gets
  // a fresh one below.
  if (!handout) {
    if (hasHistory) cpSync(join(root, '.git'), join(dir, '.git'), { recursive: true })
    return dir
  }

  // The release script doesn't ship (see INTERNAL_FILES), so drop its package.json
  // entry too rather than leave it dangling.
  const pkgPath = join(dir, 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  delete pkg.scripts.release
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')

  run('git', ['init', '-q', '-b', 'main'], dir)
  run('git', ['add', '-A'], dir)
  run(
    'git',
    [
      '-c',
      'user.name=Ediphi',
      '-c',
      'user.email=engineering@ediphi.com',
      // Don't inherit signing config from whoever is cutting the handout.
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-q',
      '-m',
      'Initial state',
    ],
    dir,
  )
  // Sample hooks are dead weight in the archive.
  rmSync(join(dir, '.git/hooks'), { recursive: true, force: true })

  return dir
}

const files = listFiles().filter((file) => !(handout && INTERNAL_FILES.includes(file)))
if (files.length === 0) {
  console.error('No files to archive.')
  process.exit(1)
}

// zip the staged folder from its parent, so the archive unpacks into one
// directory instead of spilling into the cwd.
const staged = stage(files)

rmSync(outFile, { force: true })
execFileSync('zip', ['-q', '-r', '-X', outFile, name], {
  cwd: dirname(staged),
  stdio: ['ignore', 'inherit', 'inherit'],
})
rmSync(dirname(staged), { recursive: true, force: true })

const { size } = statSync(outFile)
console.log(
  `Wrote ${relative(process.cwd(), outFile)}` +
    ` (${files.length} files${hasHistory ? ' + git history' : ''}, ${(size / 1024).toFixed(0)} KB)`,
)
