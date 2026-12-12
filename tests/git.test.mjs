import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readGit } from '../lib/git.mjs'

const execute = promisify(execFile)
async function repository(t) {
  const dir = await mkdtemp(join(tmpdir(), 'axon-git 테스트-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }))
  async function git(...args) {
    return execute('git', ['-C', dir, '-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Test Author',
      '-c', 'user.email=test@example.invalid', '-c', 'core.autocrlf=false', ...args],
    { windowsHide: true, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
  }
  try { await git('init', '-b', 'feature/로컬') }
  catch (err) {
    if (err.code === 'ENOENT') { t.skip('Git CLI unavailable'); return }
    throw err
  }
  return { dir, git }
}

test('git viewer requires explicit local disk paths', async () => {
  for (const path of [null, 0, '', 'repo', '../a', 'https://github.com/example/a', 'file:///tmp/a', '\\\\server\\repo', '//server/repo']) {
    await assert.rejects(readGit(path), /로컬 디스크/)
  }
})

test('git viewer reads local branches and tracked counts without disclosing paths, identities, or changing the index', async t => {
  const temp = await repository(t)
  if (!temp) return
  const { dir, git } = temp
  const initial = await readGit(dir)
  assert.equal(initial.branch, 'feature/로컬')
  assert.deepEqual(initial.commits, [])
  await writeFile(join(dir, 'private-name.txt'), 'one')
  await git('add', 'private-name.txt')
  await git('commit', '-m', '첫 커밋')
  await git('commit', '--allow-empty', '-m', '둘째 커밋')
  await writeFile(join(dir, 'private-name.txt'), 'two lines\nhere')
  await git('add', 'private-name.txt')
  await writeFile(join(dir, 'private-name.txt'), 'more unstaged changes')
  await writeFile(join(dir, 'untracked.txt'), 'ignored')
  const index = join(dir, '.git', 'index')
  const previous = await readFile(index)
  const info = await readGit(dir)
  assert.equal(info.branch, 'feature/로컬')
  assert.deepEqual(info.commits.map(i => i.subject), ['둘째 커밋', '첫 커밋'])
  assert.match(info.commits[0].hash, /^[a-f0-9]{8}$/)
  assert.match(info.commits[0].date, /^\d{4}-\d\d-\d\d$/)
  assert.deepEqual(info.changes, { total: 1, staged: 1, unstaged: 1, conflicts: 0 })
  assert.doesNotMatch(JSON.stringify(info), /Test Author|test@example|private-name|untracked/)
  assert.deepEqual(await readFile(index), previous)
})

test('git viewer declines custom filters and alternate config without following includes', async t => {
  const temp = await repository(t)
  if (!temp) return
  const { dir, git } = temp
  await git('config', '--local', 'filter.example.clean', 'false')
  await assert.rejects(readGit(dir), /외부 필터/)
  await git('config', '--local', '--unset', 'filter.example.clean')
  await git('config', '--local', 'include.path', '../example')
  await assert.rejects(readGit(dir), /추가 설정/)
})
