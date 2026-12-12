import { execFile } from 'node:child_process'
import { lstat, realpath } from 'node:fs/promises'
import { join, parse, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const windows = process.platform === 'win32'
const pathError = '로컬 디스크에서 .git 폴더가 있는 저장소의 전체 경로를 입력하세요.'
const layoutError = '일반적인 로컬 저장소만 지원합니다. 링크, 다른 저장소 참조, 외부 필터, 추가 설정 파일은 지원하지 않습니다.'

function localPath(path) {
  if (typeof path !== 'string' || path.length > 1024 || /[\x00-\x1f]/.test(path)) return false
  if (windows) return /^[A-Za-z]:[\\/]/.test(path) && !/[:*?"<>|]/.test(path.slice(2))
  return /^\/[^/]/.test(path)
}

async function checkRoot(path) {
  if (!localPath(path)) throw Error(pathError)
  const root = resolve(path)
  let current = parse(root).root
  if (root === current) throw Error(pathError)
  // Refuse junctions and links on the way to the selected working tree.
  for (const part of root.slice(current.length).split(sep)) {
    current = join(current, part)
    if (!(await lstat(current)).isDirectory()) throw Error(pathError)
  }
  if (!localPath(await realpath(root))) throw Error(pathError)
  const dir = join(root, '.git')
  for (const name of ['', 'objects', 'refs']) {
    if (!(await lstat(join(dir, name))).isDirectory()) throw Error(layoutError)
  }
  for (const name of ['config', 'HEAD']) {
    if (!(await lstat(join(dir, name))).isFile()) throw Error(layoutError)
  }
  for (const name of ['index', 'packed-refs', 'objects/info', 'objects/pack', 'refs/heads', 'commondir',
    'config.worktree', 'objects/info/alternates', 'objects/info/http-alternates']) {
    const info = await lstat(join(dir, name)).catch(e => { if (e.code !== 'ENOENT') throw e })
    if (info && (info.isSymbolicLink() || /commondir|config\.worktree|alternates/.test(name))) throw Error(layoutError)
  }
  return root
}

// Keep the executable lookup in the host process's working directory. Never spawn in the input path.
const settings = [
  '--no-pager', '--no-optional-locks', '--no-replace-objects',
  '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null',
  '-c', 'core.excludesFile=/dev/null', '-c', 'core.attributesFile=/dev/null',
  '-c', 'submodule.recurse=false', '-c', 'log.showSignature=false',
  '-c', 'maintenance.auto=false', '-c', 'gc.auto=0'
]

async function git(...args) {
  const { stdout } = await execute(windows ? 'git.exe' : 'git', [...settings, ...args], {
    windowsHide: true, shell: false, timeout: 6000, maxBuffer: 1024 * 1024,
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, LC_ALL: 'C',
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_ATTR_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1'
    }
  })
  return stdout
}

const clean = text => text.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 180)

export async function readGit(path) {
  let root
  try { root = await checkRoot(path) }
  catch (e) { throw Error(e.message === layoutError ? layoutError : pathError) }
  try {
    // Inspect only key names, without resolving includes or exposing remotes to the client.
    const names = await git('config', '--no-includes', '--file', join(root, '.git', 'config'), '--list', '--name-only', '-z')
    if (names.split('\0').some(name => /^(include(if)?\.|filter\.|hook\.|core\.(worktree|alternaterefscommand)$|extensions\.worktreeconfig$)/i.test(name))) {
      throw Error(layoutError)
    }
    const opts = ['-C', root, '--git-dir=.git', '--work-tree=.']
    const status = await git(...opts, 'status', '--porcelain=v2', '-z', '--branch', '--no-ahead-behind',
      '--no-renames', '--untracked-files=no', '--ignore-submodules=all')
    const changes = { total: 0, staged: 0, unstaged: 0, conflicts: 0 }
    let branch = '', oid = ''
    for (const record of status.split('\0')) {
      if (record.startsWith('# branch.head ')) branch = clean(record.slice(14))
      else if (record.startsWith('# branch.oid ')) oid = record.slice(13)
      else if (record.startsWith('u ')) { changes.conflicts++; changes.total++ }
      else if (record.startsWith('1 ')) {
        changes.total++
        if (record[2] !== '.') changes.staged++
        if (record[3] !== '.') changes.unstaged++
      }
    }
    const commits = []
    if (/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(oid)) {
      const result = await git(...opts, 'log', '--max-count=6', '--no-patch', '--no-ext-diff', '--no-textconv',
        '--no-notes', '--no-show-signature', '--no-decorate', '--no-color', '--format=%H%x00%cs%x00%s', '-z', oid, '--')
      const entries = result.split('\0')
      for (let i = 0; i + 2 < entries.length && commits.length < 6; i += 3) {
        commits.push({ hash: entries[i].slice(0, 8), date: entries[i + 1], subject: clean(entries[i + 2]) })
      }
    }
    return { branch, commits, changes }
  } catch (error) {
    if (error.message === layoutError) throw error
    if (error.code === 'ENOENT') throw Error('Git CLI를 찾을 수 없습니다. 설치와 PATH를 확인하세요.')
    if (error.killed || error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw Error('저장소 조회 시간 또는 출력 한도를 넘었습니다.')
    throw Error('Git에서 이 저장소를 읽지 못했습니다. 경로와 소유권을 확인하세요.')
  }
}
