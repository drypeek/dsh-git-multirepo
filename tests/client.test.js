import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const VIEW_MODE_STORAGE_KEY = 'dsh-git-multirepo:view-mode:v1'
const HISTORY_LAYOUT_STORAGE_KEY = 'dsh-git-multirepo:history-layout:v1'
const TAB_PARAMS_STORAGE_KEY = 'dsh-git-multirepo:tab-params:v1'

function sameDeps(left, right) {
  if (left === undefined || right === undefined) return false
  if (left.length !== right.length) return false
  return left.every((value, index) => Object.is(value, right[index]))
}

class HookRenderer {
  constructor(component, props) {
    this.component = component
    this.props = props
    this.hooks = []
    this.hookIndex = 0
    this.pendingEffects = []
    this.needsRender = false
    this.tree = null
  }

  useState(initial) {
    const index = this.hookIndex++
    if (!(index in this.hooks)) this.hooks[index] = typeof initial === 'function' ? initial() : initial
    const setState = (value) => {
      const next = typeof value === 'function' ? value(this.hooks[index]) : value
      if (Object.is(next, this.hooks[index])) return
      this.hooks[index] = next
      this.needsRender = true
    }
    return [this.hooks[index], setState]
  }

  useRef(initial) {
    const index = this.hookIndex++
    if (!(index in this.hooks)) this.hooks[index] = { current: initial }
    return this.hooks[index]
  }

  useMemo(factory, deps) {
    const index = this.hookIndex++
    const previous = this.hooks[index]
    if (previous !== undefined && sameDeps(previous.deps, deps)) return previous.value
    const value = factory()
    this.hooks[index] = { deps, value }
    return value
  }

  useCallback(callback, deps) {
    return this.useMemo(() => callback, deps)
  }

  useEffect(effect, deps) {
    const index = this.hookIndex++
    const previous = this.hooks[index]
    const changed = previous === undefined || !sameDeps(previous.deps, deps)
    this.hooks[index] = { deps, cleanup: previous?.cleanup }
    if (changed) this.pendingEffects.push({ index, effect })
  }

  render() {
    this.hookIndex = 0
    this.pendingEffects = []
    HookRenderer.current = this
    this.tree = this.component(this.props)
    HookRenderer.current = null
    for (const { index, effect } of this.pendingEffects) {
      const previous = this.hooks[index]
      previous.cleanup?.()
      previous.cleanup = effect()
    }
    return this.tree
  }

  async flush() {
    for (let index = 0; index < 20; index += 1) {
      await Promise.resolve()
      await Promise.resolve()
      if (!this.needsRender) continue
      this.needsRender = false
      this.render()
    }
    assert.equal(this.needsRender, false, 'hook renderer did not settle')
    return this.tree
  }

  unmount() {
    for (const hook of this.hooks) hook?.cleanup?.()
  }
}

function fakeReact(options = {}) {
  const documentStub = options.document ?? null
  const React = {
    createElement(type, props, ...children) {
      const element = {
        type,
        props: props ?? {},
        children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false),
      }
      // 模拟 React 的 ref 挂载：对象 ref 的 current 指向元素本身。
      const ref = element.props.ref
      if (ref !== null && ref !== undefined && typeof ref === 'object') ref.current = element
      element.focus = () => {
        if (documentStub !== null) documentStub.activeElement = element
      }
      element.querySelectorAll = () => {
        const found = []
        const walk = (node) => {
          for (const child of node.children ?? []) {
            if (child !== null && child !== undefined && child.type === 'button') found.push(child)
            if (child !== null && child !== undefined && child.children !== undefined) walk(child)
          }
        }
        walk(element)
        return found
      }
      return element
    },
    useState(initial) {
      return HookRenderer.current.useState(initial)
    },
    useRef(initial) {
      return HookRenderer.current.useRef(initial)
    },
    useMemo(factory, deps) {
      return HookRenderer.current.useMemo(factory, deps)
    },
    useCallback(callback, deps) {
      return HookRenderer.current.useCallback(callback, deps)
    },
    useEffect(effect, deps) {
      return HookRenderer.current.useEffect(effect, deps)
    },
  }
  return React
}

/** 最小 DOM 桩：只提供对话框焦点陷阱、滚动锁和焦点恢复所需的接口。 */
function fakeDocument() {
  const listeners = new Map()
  const documentStub = {
    activeElement: null,
    body: { style: { overflow: '' } },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(handler)
    },
    removeEventListener(type, handler) {
      listeners.get(type)?.delete(handler)
    },
    dispatch(type, event) {
      for (const handler of [...(listeners.get(type) ?? [])]) handler(event)
    },
    listenerCount(type) {
      return (listeners.get(type) ?? new Set()).size
    },
  }
  return documentStub
}

/** 可控的假定时器：记录回调和延迟，便于断言自动关闭与清理。 */
function fakeTimers() {
  let nextId = 1
  const timers = new Map()
  return {
    setTimeout(callback, delay) {
      const id = nextId
      nextId += 1
      timers.set(id, { callback, delay })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
    pendingCount() {
      return timers.size
    },
    delays() {
      return [...timers.values()].map((timer) => timer.delay)
    },
    runAll() {
      while (timers.size > 0) {
        const [id, timer] = timers.entries().next().value
        timers.delete(id)
        timer.callback()
      }
    },
  }
}

/** 可控时钟：Date.now() 与 new Date() 都使用可变时间。 */
function fakeClock(start = 1_700_000_000_000) {
  let now = start
  class FakeDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(now)
      else super(...args)
    }

    static now() {
      return now
    }
  }
  return {
    Date: FakeDate,
    advance(ms) {
      now += ms
    },
  }
}

function textContent(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return (node.children ?? []).map(textContent).join('')
}

function findAll(node, predicate, result = []) {
  if (node === null || node === undefined || typeof node === 'string' || typeof node === 'number') return result
  if (predicate(node)) result.push(node)
  for (const child of node.children ?? []) findAll(child, predicate, result)
  return result
}

function findOne(node, predicate) {
  return findAll(node, predicate)[0]
}

function response(value, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(value), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  )
}

function stateValue(root, subject, hash, repoOverrides = {}) {
  return {
    root,
    scannedAt: new Date().toISOString(),
    repos: [{ name: 'repo', path: `${root}/repo`, branch: 'main', dirty: false, upstream: null, error: null, ...repoOverrides }],
    commits: [{
      repo: 'repo',
      hash,
      short: hash.slice(0, 8),
      author: 'Tester',
      date: '2026-01-01T00:00:00Z',
      subject,
      refs: 'HEAD -> main',
      source: '',
      committerDate: '2026-01-01T00:00:00Z',
      parentCount: 1,
      remoteOnly: false,
    }],
    total: 1,
    truncated: false,
    reposTruncated: false,
    reposSkipped: 0,
  }
}

function detailValue(hash, subject = 'DETAIL') {
  return {
    hash,
    short: hash.slice(0, 8),
    author: { name: 'Tester', email: 'test@example.invalid', date: '2026-01-01T00:00:00Z' },
    committer: { name: 'Tester', email: 'test@example.invalid', date: '2026-01-01T00:00:00Z' },
    parents: [],
    merge: null,
    refs: '',
    subject,
    body: '',
    files: [],
    filesTruncated: false,
    stat: { files: 0, insertions: 0, deletions: 0 },
  }
}

function loadClient(fetchImpl, localStorage = new Map(), options = {}) {
  const React = fakeReact({ document: options.document })
  const registrations = new Map()
  const openedTabs = []
  const dictionaries = new Map()
  const rules = []
  const injected = []
  const logs = { warn: [], error: [] }
  const testConsole = {
    log: (...args) => console.log(...args),
    warn: (...args) => logs.warn.push(args.map((value) => String(value)).join(' ')),
    error: (...args) => logs.error.push(args.map((value) => String(value)).join(' ')),
  }
  /** uiConversation 服务桩：正常路径由 ctx.get 取得，延迟路径由 ctx.inject 回调取得。 */
  const uiConversation = {
    userText: {
      register: (rule) => {
        rules.push(rule)
        return () => {}
      },
    },
  }
  const storage = {
    getItem(key) {
      return localStorage.has(key) ? localStorage.get(key) : null
    },
    setItem(key, value) {
      localStorage.set(key, String(value))
    },
  }
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(module) {
          const loaded = module.factory((name) => {
            if (name === 'react') return React
            throw new Error(`unexpected module: ${name}`)
          })
          sandbox.client = loaded
        },
      },
    },
    console: testConsole,
    fetch: fetchImpl,
    localStorage: storage,
    Response,
    URL,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    getComputedStyle: () => ({ overflowY: 'visible' }),
  }
  if (options.document !== undefined) sandbox.document = options.document
  if (options.setTimeout !== undefined) sandbox.setTimeout = options.setTimeout
  if (options.clearTimeout !== undefined) sandbox.clearTimeout = options.clearTimeout
  if (options.Date !== undefined) sandbox.Date = options.Date
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  const translate = options.translate ?? ((key) => key)
  const ctx = {
    get(name) {
      return ctx[name]
    },
    inject(deps, callback) {
      injected.push({ deps, callback })
      return () => {}
    },
    effect(start) {
      return start()
    },
    locale: {
      bind: () => translate,
      register: (namespace, value) => {
        dictionaries.set(namespace, value)
        return undefined
      },
    },
    sidebarRightTabs: { register: () => undefined },
    sidebarRight: {
      openTab: (kind, payload) => {
        openedTabs.push({ kind, payload })
      },
    },
    slots: {
      inject(_name, start) {
        return start()
      },
      register(meta, component) {
        registrations.set(meta.name, component)
        return undefined
      },
    },
  }
  if (options.workspaces !== undefined) ctx.workspaces = options.workspaces
  if (options.uiConversation !== 'deferred') ctx.uiConversation = uiConversation
  sandbox.client.apply(ctx)
  return {
    view: registrations.get('conversation.view'),
    title: registrations.get('sidebar.right.pane.tab.title'),
    diff: registrations.get('sidebar.right.pane.tab'),
    storage,
    openedTabs,
    dictionaries,
    rules,
    injected,
    logs,
    uiConversation,
    registrations,
  }
}

function deferredRequest(requests, kind, root) {
  const request = requests.find((entry) => entry.kind === kind && entry.root === root && !entry.settled)
  assert.ok(request, `missing ${kind} request for ${root}`)
  return request
}

function requestFetch(requests) {
  return (url, options = {}) => {
    const parsed = new URL(url, 'http://localhost')
    const pathname = parsed.pathname
    const kind = pathname.endsWith('/state')
      ? 'state'
      : pathname.endsWith('/commit')
        ? 'commit'
        : pathname.endsWith('/fetch')
          ? 'fetch'
          : pathname.endsWith('/worktree-diff')
            ? 'worktree-diff'
            : pathname.endsWith('/worktree')
              ? 'worktree'
              : 'other'
    const root = parsed.searchParams.get('root') ?? parsed.searchParams.get('repo') ?? ''
    const request = { kind, root, options, url: parsed, settled: false }
    requests.push(request)
    return new Promise((resolve, reject) => {
      request.resolve = (value) => {
        request.settled = true
        resolve(response(value))
      }
      request.respond = (value, status = 200) => {
        request.settled = true
        resolve(response(value, status))
      }
      request.reject = (error) => {
        request.settled = true
        reject(error)
      }
    })
  }
}

function viewProps(renderer) {
  return {
    sessionId: 'session',
    useSessions: (select) => select({ byId: { session: { cwd: renderer.cwd } } }),
  }
}

function clickMode(renderer, mode) {
  const button = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.['data-gm-mode'] === mode)
  assert.ok(button, `missing ${mode} mode button`)
  button.props.onClick()
  return button
}

/** 构造一个符合 host /worktree 契约的仓库条目。 */
function worktreeRepo(root, overrides = {}) {
  return {
    name: 'repo',
    path: `${root}/repo`,
    branch: 'main',
    upstream: null,
    unborn: false,
    error: null,
    staged: [],
    unstaged: [],
    untracked: [],
    conflicted: [],
    totals: { insertions: 0, deletions: 0 },
    filesTruncated: false,
    ...overrides,
  }
}

/** 构造一个符合 host /worktree 契约的工作区改动响应。 */
function worktreeValue(root, repos) {
  const scopes = ['conflicted', 'staged', 'unstaged', 'untracked']
  const fileCount = (repo) =>
    scopes.reduce((sum, scope) => sum + (Array.isArray(repo[scope]) ? repo[scope].length : 0), 0)
  let totalFiles = 0
  let dirtyRepos = 0
  let cleanRepos = 0
  for (const repo of repos) {
    const files = fileCount(repo)
    totalFiles += files
    if (typeof repo.error === 'string' && repo.error !== '') continue
    if (files > 0) dirtyRepos += 1
    else cleanRepos += 1
  }
  return {
    root,
    scannedAt: '2026-01-01T00:00:00Z',
    totalRepos: repos.length,
    dirtyRepos,
    cleanRepos,
    totalFiles,
    truncated: false,
    reposTruncated: false,
    reposSkipped: 0,
    repos,
  }
}

test('workspace changes drop old state and late detail responses', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const hashA = 'a'.repeat(40)
  const hashB = 'b'.repeat(40)
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/workspace-a'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'OLD', hashA))
  await renderer.flush()
  assert.match(textContent(renderer.tree), /OLD/)

  renderer.cwd = 'C:/workspace-b'
  renderer.props = viewProps(renderer)
  renderer.render()
  assert.doesNotMatch(textContent(renderer.tree), /OLD/)
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'NEW', hashB))
  await renderer.flush()
  assert.match(textContent(renderer.tree), /NEW/)

  const row = findOne(renderer.tree, (node) => node.props?.['data-gm-head'] === 'true')
  assert.ok(row, 'HEAD row should be marked for direct navigation')
  row.props.onClick()
  await renderer.flush()
  const detail = deferredRequest(requests, 'commit', `${renderer.cwd}/repo`)
  renderer.cwd = 'C:/workspace-c'
  renderer.props = viewProps(renderer)
  renderer.render()
  detail.resolve(detailValue(hashB, 'STALE DETAIL'))
  await renderer.flush()
  assert.doesNotMatch(textContent(renderer.tree), /STALE DETAIL/)
  renderer.unmount()
})

test('late Fetch completion cannot finish a newer Fetch', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/workspace-b'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'CURRENT', 'c'.repeat(40)))
  await renderer.flush()

  const fetchButton = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint'))
  assert.ok(fetchButton)
  fetchButton.props.onClick()
  await renderer.flush()
  const confirm = findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes')
  assert.ok(confirm)
  confirm.props.onClick()
  await renderer.flush()
  const oldFetch = deferredRequest(requests, 'fetch', renderer.cwd)

  const allBranches = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title === 'branch.allHint')
  allBranches.props.onClick()
  await renderer.flush()
  assert.equal(oldFetch.options.signal.aborted, false, 'changing branch view must not cancel a workspace Fetch')
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'ALL BRANCHES', 'c'.repeat(40)))
  await renderer.flush()

  renderer.cwd = 'C:/workspace-c'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'NEXT', 'd'.repeat(40)))
  await renderer.flush()
  const nextFetchButton = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint'))
  nextFetchButton.props.onClick()
  await renderer.flush()
  // 确认按工作区记忆：换了工作区必须重新询问，而不是沿用旧工作区的确认。
  assert.ok(
    findOne(renderer.tree, (node) => node.props?.role === 'dialog'),
    'a different workspace should ask for confirmation again',
  )
  const confirmNext = findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes')
  assert.ok(confirmNext)
  confirmNext.props.onClick()
  await renderer.flush()
  const newFetch = deferredRequest(requests, 'fetch', renderer.cwd)
  oldFetch.resolve({ failed: 0, results: [] })
  await renderer.flush()
  const activeFetchButton = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint'))
  assert.equal(activeFetchButton.props.disabled, true, 'old finally must not end the new Fetch')
  newFetch.resolve({ failed: 0, results: [] })
  await renderer.flush()
  renderer.unmount()
})

test('fetch confirmation is a blocking dialog with explicit start and cancel', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/dialog-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'DIALOG', 'f'.repeat(40)))
  await renderer.flush()

  const openDialog = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint'))
  openDialog().props.onClick()
  await renderer.flush()

  const dialog = findOne(renderer.tree, (node) => node.props?.role === 'dialog')
  assert.ok(dialog, 'fetch must open a modal confirmation dialog')
  assert.equal(dialog.props['aria-modal'], 'true')
  const dialogText = textContent(dialog)
  assert.ok(dialogText.includes('fetch.confirmTitle'), 'dialog needs a title')
  assert.ok(dialogText.includes('fetch.confirmYes'), 'dialog needs an explicit start action')
  assert.ok(dialogText.includes('fetch.confirmNo'), 'dialog needs a cancel action')

  const cancel = findOne(dialog, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmNo')
  cancel.props.onClick()
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.role === 'dialog'), undefined, 'cancel closes the dialog')
  assert.equal(
    requests.filter((entry) => entry.kind === 'fetch').length,
    0,
    'cancel must not start a fetch',
  )

  openDialog().props.onClick()
  await renderer.flush()
  const confirm = findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes')
  confirm.props.onClick()
  await renderer.flush()
  assert.equal(
    findOne(renderer.tree, (node) => node.props?.role === 'dialog'),
    undefined,
    'dialog closes once the fetch starts',
  )
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()
  renderer.unmount()
})

test('fetch result is shown in a prominent, dismissible status banner', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/toast-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'TOAST', 'a'.repeat(40)))
  await renderer.flush()

  const startFetch = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  const confirmFetch = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()

  startFetch()
  await renderer.flush()
  confirmFetch()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()

  const banner = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'ok')
  assert.ok(banner, 'successful fetch must show a result banner')
  assert.equal(banner.props.role, 'status')
  const bannerText = textContent(banner)
  assert.ok(bannerText.includes('fetch.doneTitle'), 'banner needs a result title')
  assert.ok(bannerText.includes('fetch.ok'), 'banner needs the result detail')
  const dismiss = findOne(banner, (node) => node.type === 'button' && node.props?.['aria-label'] === 'fetch.dismiss')
  assert.ok(dismiss, 'banner must be dismissible')
  dismiss.props.onClick()
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report']), undefined)

  // 拉取完成后会触发一次刷新，先让它结束再发起第二次拉取。
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'TOAST', 'a'.repeat(40)))
  await renderer.flush()

  startFetch()
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.role === 'dialog'), undefined)
  deferredRequest(requests, 'fetch', renderer.cwd).reject(new Error('network down'))
  await renderer.flush()
  const failure = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'error')
  assert.ok(failure, 'failed fetch must show an error banner')
  assert.equal(failure.props.role, 'alert')
  assert.ok(textContent(failure).includes('fetch.errorTitle'), 'failure banner needs an error title')
  renderer.unmount()
})

test('fetch confirmations are reused for a short while after one confirmation', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/remember-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'REMEMBER', 'b'.repeat(40)))
  await renderer.flush()

  const clickFetch = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()

  clickFetch()
  await renderer.flush()
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'REMEMBER', 'b'.repeat(40)))
  await renderer.flush()

  // 10 分钟窗口内再次拉取：不再弹确认框，直接开始。
  clickFetch()
  await renderer.flush()
  assert.equal(
    findOne(renderer.tree, (node) => node.props?.role === 'dialog'),
    undefined,
    'a recent confirmation should be reused instead of asking again',
  )
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [] })
  await renderer.flush()
  renderer.unmount()
})

test('fetch timeouts are reported as timeouts, never as success', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/timeout-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'TIMEOUT', 'a'.repeat(40)))
  await renderer.flush()

  const start = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  start()
  await renderer.flush()
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ timedOut: true, failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()

  const banner = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'timeout')
  assert.ok(banner, 'a timed out fetch must be reported as a timeout')
  assert.equal(banner.props.role, 'alert')
  assert.match(banner.props.className, /gm-fetch-toast-timeout/)
  assert.doesNotMatch(banner.props.className, /gm-fetch-toast-ok/, 'timeout must not be styled as success')
  assert.ok(textContent(banner).includes('fetch.timeoutTitle'), 'timeout banner needs the timeout title')
  assert.ok(textContent(banner).includes('fetch.timedOut'), 'timeout banner needs the timeout explanation')

  start()
  await renderer.flush()
  assert.ok(
    findOne(renderer.tree, (node) => node.props?.role === 'dialog'),
    'a timed out fetch must not skip the next confirmation',
  )
  renderer.unmount()
})

test('timeout and failure banners expose per-repository details and skipped roots', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/detail-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'DETAILS', 'c'.repeat(40)))
  await renderer.flush()

  const start = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  start()
  await renderer.flush()
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({
    timedOut: true,
    failed: 1,
    results: [
      { name: 'repo-a', ok: true },
      { name: 'repo-b', ok: false, message: 'fatal: could not read from remote' },
    ],
  })
  await renderer.flush()

  let banner = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'timeout')
  assert.ok(banner, 'timeout with failures must keep the timeout state')
  assert.ok(textContent(banner).includes('fetch.timeoutWithFailures'), 'timeout detail must mention failed repositories')
  const toggle = findOne(banner, (node) => node.type === 'button' && node.props?.className === 'gm-fetch-toast-more')
  assert.ok(toggle, 'failure banner needs an expandable details control')
  assert.equal(toggle.props['aria-expanded'], 'false')
  toggle.props.onClick()
  await renderer.flush()

  banner = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'timeout')
  assert.ok(banner)
  const details = findOne(banner, (node) => node.props?.className === 'gm-fetch-toast-details')
  assert.ok(details, 'expanded failure banner must render details')
  const detailsText = textContent(details)
  assert.ok(detailsText.includes('repo-b'), 'details must name the failed repository')
  assert.ok(detailsText.includes('fatal: could not read from remote'), 'details must show the failure message')
  assert.ok(detailsText.includes('fetch.untriedNote'), 'timeout details must explain the untried repositories')

  // 扫描时跳过的非仓库目录是信息，不是失败：整体仍算成功，并在详情里单独标注。
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'DETAILS', 'c'.repeat(40)))
  await renderer.flush()
  start()
  await renderer.flush()
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({
    failed: 0,
    timedOut: false,
    results: [
      { name: 'repo', ok: true },
      { name: 'not-a-repo', ok: false, message: 'not-a-repository-root' },
    ],
  })
  await renderer.flush()

  banner = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'ok')
  assert.ok(banner, 'skipped non-repository roots must not turn a successful fetch into a failure')
  assert.equal(banner.props.role, 'status')
  assert.ok(textContent(banner).includes('fetch.ok'))
  findOne(banner, (node) => node.type === 'button' && node.props?.className === 'gm-fetch-toast-more').props.onClick()
  await renderer.flush()
  banner = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'ok')
  const skippedText = textContent(findOne(banner, (node) => node.props?.className === 'gm-fetch-toast-details'))
  assert.ok(skippedText.includes('not-a-repo'))
  assert.ok(skippedText.includes('fetch.skippedRoot'))
  renderer.unmount()
})

test('successful fetch banners auto-dismiss while failures persist and timers are cleaned', async () => {
  const requests = []
  const timers = fakeTimers()
  const client = loadClient(requestFetch(requests), new Map(), {
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  })
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/timers-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'TIMERS', 'd'.repeat(40)))
  await renderer.flush()

  const start = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  start()
  await renderer.flush()
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'ok'))
  assert.equal(timers.pendingCount(), 1, 'success banner must schedule one dismissal timer')
  assert.deepEqual(timers.delays(), [3000])

  // 自动关闭：时间到后横幅消失。
  timers.runAll()
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report']), undefined)

  // 新的 fetch 开始时清理上一个横幅的定时器。
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'TIMERS', 'd'.repeat(40)))
  await renderer.flush()
  start()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()
  assert.equal(timers.pendingCount(), 1)
  start()
  await renderer.flush()
  assert.equal(timers.pendingCount(), 0, 'starting a new fetch must clear the old banner timer')
  deferredRequest(requests, 'fetch', renderer.cwd).reject(new Error('network down'))
  await renderer.flush()
  const failure = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'error')
  assert.ok(failure, 'failed fetch must show an error banner')
  assert.equal(timers.pendingCount(), 0, 'failure banners must not auto-dismiss')
  timers.runAll()
  await renderer.flush()
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'error'), 'failure banner persists')
  const dismiss = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.['aria-label'] === 'fetch.dismiss')
  dismiss.props.onClick()
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report']), undefined)
  renderer.unmount()
})

test('fetch feedback follows the mode switch into the changes view', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/mode-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'MODE', 'e'.repeat(40)))
  await renderer.flush()

  findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  await renderer.flush()
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()

  clickMode(renderer, 'changes')
  await renderer.flush()
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-mode'] === 'changes'))

  const fetchRequest = deferredRequest(requests, 'fetch', renderer.cwd)
  fetchRequest.resolve({ failed: 1, results: [{ name: 'repo', ok: false, message: 'boom' }] })
  await renderer.flush()
  const banner = findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'partial')
  assert.ok(banner, 'the result banner must stay visible after switching to the changes view')
  assert.ok(textContent(banner).includes('fetch.partialTitle'))
  findOne(banner, (node) => node.type === 'button' && node.props?.['aria-label'] === 'fetch.dismiss').props.onClick()
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report']), undefined)
  renderer.unmount()
})

test('fetch confirmation is remembered per workspace for ten minutes in the page session', async () => {
  const clock = fakeClock()
  const requests = []
  const client = loadClient(requestFetch(requests), new Map(), { Date: clock.Date })
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/ttl-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'TTL', 'f'.repeat(40)))
  await renderer.flush()

  const start = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  const dialogOpen = () => findOne(renderer.tree, (node) => node.props?.role === 'dialog') !== undefined

  start()
  await renderer.flush()
  assert.ok(dialogOpen(), 'first fetch in a workspace must ask for confirmation')
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()

  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'TTL', 'f'.repeat(40)))
  await renderer.flush()
  clock.advance(9 * 60 * 1000)
  start()
  await renderer.flush()
  assert.equal(dialogOpen(), false, 'a confirmed workspace must not ask again within ten minutes')
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [{ name: 'repo', ok: true }] })
  await renderer.flush()

  clock.advance(2 * 60 * 1000)
  start()
  await renderer.flush()
  assert.ok(dialogOpen(), 'the confirmation window must expire after ten minutes')
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmNo').props.onClick()
  await renderer.flush()

  // 换一个工作区：确认按 cwd 隔离。
  renderer.cwd = 'C:/ttl-other'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'OTHER', 'a'.repeat(40)))
  await renderer.flush()
  start()
  await renderer.flush()
  assert.ok(dialogOpen(), 'a different workspace must ask for confirmation again')
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmNo').props.onClick()
  await renderer.flush()
  renderer.unmount()

  // 刷新页面 = 新的模块实例：内存里的确认记录不应跨页面会话保留。
  const reloadRequests = []
  const reloaded = loadClient(requestFetch(reloadRequests), new Map(), { Date: clock.Date })
  const reloadedRenderer = new HookRenderer(reloaded.view, null)
  reloadedRenderer.cwd = 'C:/ttl-workspace'
  reloadedRenderer.props = viewProps(reloadedRenderer)
  reloadedRenderer.render()
  deferredRequest(reloadRequests, 'state', reloadedRenderer.cwd).resolve(stateValue(reloadedRenderer.cwd, 'TTL', 'f'.repeat(40)))
  await reloadedRenderer.flush()
  findOne(reloadedRenderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  await reloadedRenderer.flush()
  assert.ok(
    findOne(reloadedRenderer.tree, (node) => node.props?.role === 'dialog'),
    'a page reload must ask for confirmation again',
  )
  reloadedRenderer.unmount()
})

test('failed or empty fetches do not skip the next confirmation', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/not-remembered'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'FAIL', 'b'.repeat(40)))
  await renderer.flush()

  const start = () =>
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  const dialogOpen = () => findOne(renderer.tree, (node) => node.props?.role === 'dialog') !== undefined

  start()
  await renderer.flush()
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmYes').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'fetch', renderer.cwd).reject(new Error('network down'))
  await renderer.flush()
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-fetch-report'] === 'error'))
  start()
  await renderer.flush()
  assert.ok(dialogOpen(), 'a failed fetch must not be remembered as a confirmation')
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmNo').props.onClick()
  await renderer.flush()

  // 空仓库列表不弹确认，也不记录确认状态；凑够仓库后仍需确认。
  const emptyValue = stateValue(renderer.cwd, 'EMPTY', 'b'.repeat(40))
  emptyValue.repos = []
  emptyValue.total = 0
  findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title === 'branch.allHint').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'state', renderer.cwd).resolve(emptyValue)
  await renderer.flush()
  start()
  await renderer.flush()
  assert.equal(dialogOpen(), false, 'an empty repository list fetches without a confirmation')
  deferredRequest(requests, 'fetch', renderer.cwd).resolve({ failed: 0, results: [] })
  await renderer.flush()

  findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title === 'branch.currentHint').props.onClick()
  await renderer.flush()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'REFILLED', 'b'.repeat(40)))
  await renderer.flush()
  start()
  await renderer.flush()
  assert.ok(dialogOpen(), 'an empty fetch must not be remembered as a confirmation')
  findOne(renderer.tree, (node) => node.type === 'button' && textContent(node) === 'fetch.confirmNo').props.onClick()
  await renderer.flush()
  renderer.unmount()
})

test('fetch confirmation traps focus, locks scrolling and restores focus', async () => {
  const documentStub = fakeDocument()
  const requests = []
  const client = loadClient(requestFetch(requests), new Map(), { document: documentStub })
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/a11y-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'A11Y', '9'.repeat(40)))
  await renderer.flush()

  let previousFocusCount = 0
  const previousFocus = {
    focus() {
      previousFocusCount += 1
      documentStub.activeElement = this
    },
  }
  documentStub.activeElement = previousFocus
  findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  await renderer.flush()

  const dialog = findOne(renderer.tree, (node) => node.props?.role === 'dialog')
  assert.ok(dialog)
  assert.equal(documentStub.body.style.overflow, 'hidden', 'the page behind the modal must not scroll')
  assert.equal(documentStub.listenerCount('keydown'), 1)
  assert.ok(dialog.props['aria-describedby'].includes('gm-fetch-confirm-note'), 'the retention note must be announced')
  assert.ok(findOne(dialog, (node) => node.props?.id === 'gm-fetch-confirm-note'), 'the retention note needs the referenced id')

  const focusables = dialog.querySelectorAll()
  assert.ok(focusables.length >= 2, 'the dialog must expose its buttons to the focus trap')
  documentStub.activeElement = focusables[focusables.length - 1]
  let prevented = false
  documentStub.dispatch('keydown', {
    key: 'Tab',
    shiftKey: false,
    preventDefault() {
      prevented = true
    },
  })
  assert.equal(prevented, true, 'Tab at the end of the dialog must be intercepted')
  assert.equal(documentStub.activeElement, focusables[0], 'Tab must wrap to the first dialog control')

  documentStub.dispatch('keydown', { key: 'Escape', shiftKey: false, preventDefault() {} })
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.role === 'dialog'), undefined)
  assert.equal(documentStub.body.style.overflow, '', 'closing the dialog must restore scrolling')
  assert.equal(documentStub.listenerCount('keydown'), 0, 'the dialog key listener must be removed')
  assert.equal(previousFocusCount, 1, 'focus must return to the element that opened the dialog')

  // 卸载时同样清理监听与滚动锁。
  findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')).props.onClick()
  await renderer.flush()
  assert.equal(documentStub.listenerCount('keydown'), 1)
  renderer.unmount()
  assert.equal(documentStub.listenerCount('keydown'), 0)
  assert.equal(documentStub.body.style.overflow, '')
})

test('restored diff tab title and body recover absent or empty navigation parameters', async () => {
  const storage = new Map([[
    'dsh-git-multirepo:tab-params:v1',
    JSON.stringify({ tab1: { repo: 'C:/workspace/repo', hash: 'a'.repeat(40), file: 'src/restored.js' } }),
  ]])
  for (const navigation of [{}, { params: {} }]) {
    const requests = []
    const client = loadClient(requestFetch(requests), storage)
    const props = { useTabInfo: () => ({ tab: { contentId: 'tab1', navigation } }) }
    assert.equal(textContent(client.title(props)), 'restored.js')
    const renderer = new HookRenderer(client.diff, props)
    renderer.render()
    const patch = deferredRequest(requests, 'other', 'C:/workspace/repo')
    patch.resolve({ file: 'src/restored.js', additions: 0, deletions: 0, hunks: [], binary: false })
    await renderer.flush()
    assert.match(textContent(renderer.tree), /src\/restored.js/)
    assert.doesNotMatch(textContent(renderer.tree), /diff.missingParams/)
    renderer.unmount()
  }
})

test('Go to HEAD selects the actual detached HEAD row before the local section', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/head-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const value = stateValue(renderer.cwd, 'DETACHED', 'e'.repeat(40))
  value.commits[0].refs = 'HEAD'
  deferredRequest(requests, 'state', renderer.cwd).resolve(value)
  await renderer.flush()
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-head'] === 'true'))
  const list = findOne(renderer.tree, (node) => node.props?.className === 'gm-list')
  const selectors = []
  let scrolled = false
  list.props.ref.current = { querySelector(selector) {
    selectors.push(selector)
    assert.equal(selector, '[data-gm-head="true"]')
    return { scrollIntoView(options) { assert.equal(options.block, 'start'); scrolled = true } }
  } }
  const button = findOne(renderer.tree, (node) => node.type === 'button' && node.props.title === 'action.gotoHead')
  button.props.onClick()
  assert.equal(scrolled, true)
  assert.equal(selectors.length, 1)
  renderer.unmount()
})

test('repository status errors do not render as all clean', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/workspace-failed'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(
    stateValue(renderer.cwd, 'FAILED', 'e'.repeat(40), { dirty: null, error: 'status failed' }),
  )
  await renderer.flush()
  assert.match(textContent(renderer.tree), /summary\.unknown/)
  assert.doesNotMatch(textContent(renderer.tree), /summary\.clean/)
  renderer.unmount()
})

test('git log view hides the conversation composer while mounted', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/workspace-composer'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'ONE', 'f'.repeat(40)))
  await renderer.flush()
  const style = findOne(renderer.tree, (node) => node.type === 'style')
  assert.ok(style, 'the view should ship its stylesheet')
  assert.match(textContent(style), /\[data-composer-seat\]\{display:none/)
  renderer.unmount()
})

test('truncated state is surfaced in the header', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/workspace-truncated'
  renderer.props = viewProps(renderer)
  renderer.render()
  const value = stateValue(renderer.cwd, 'ONE', 'f'.repeat(40))
  value.truncated = true
  deferredRequest(requests, 'state', renderer.cwd).resolve(value)
  await renderer.flush()
  assert.match(textContent(renderer.tree), /state\.truncated/)
  renderer.unmount()
})

test('workspace changes mode loads worktree data and renders grouped files', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  const cwd = 'C:/workspace-changes'
  renderer.cwd = cwd
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', cwd).resolve(stateValue(cwd, 'ONE', 'a'.repeat(40), { dirty: true }))
  await renderer.flush()

  const dirtyLink = findOne(renderer.tree, (node) => node.props?.['data-gm-dirty-link'] === 'true')
  assert.ok(dirtyLink, 'history summary should link dirty repositories to changes mode')
  dirtyLink.props.onClick()
  await renderer.flush()

  const worktree = deferredRequest(requests, 'worktree', cwd)
  assert.equal(worktree.url.pathname, '/api/git-multirepo/worktree')
  assert.equal(worktree.url.searchParams.get('root'), cwd)
  assert.equal(client.storage.getItem(VIEW_MODE_STORAGE_KEY), 'changes')

  worktree.resolve(worktreeValue(cwd, [worktreeRepo(cwd, {
    upstream: { ahead: 2, behind: 1 },
    staged: [{ path: 'src/staged.js', status: 'M', insertions: 3, deletions: 1, binary: false }],
    unstaged: [{ path: 'src/live.js', status: 'M', insertions: 5, deletions: 2, binary: false }],
    untracked: [{ path: 'docs/new.md', status: '?', directory: false }],
    conflicted: [{ path: 'src/conflict.js', status: 'U' }],
    totals: { insertions: 8, deletions: 3 },
  })]))
  await renderer.flush()

  const root = findOne(renderer.tree, (node) => node.props?.className === 'gm-root')
  assert.ok(root)
  assert.equal(root.props['data-gm-mode'], 'changes')
  assert.equal(root.props['data-gm-status'], 'ready')
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-wt-repo'] === 'repo'))

  const text = textContent(renderer.tree)
  const groupOrder = ['changes.conflicted', 'changes.staged', 'changes.unstaged', 'changes.untracked']
    .map((key) => text.indexOf(key))
  assert.ok(groupOrder.every((index) => index >= 0), 'all four change groups should render')
  assert.deepEqual(
    [...groupOrder].sort((left, right) => left - right),
    groupOrder,
    'groups should render conflicts, staged, unstaged, then untracked',
  )
  assert.match(text, /↑2/)
  assert.match(text, /↓1/)
  assert.match(text, /changes\.summary/)
  assert.match(text, /changes\.repoSummary/)

  const badge = findOne(renderer.tree, (node) => node.props?.className === 'gm-mode-badge')
  assert.ok(badge, 'changes mode should show a changed-file badge')
  assert.equal(textContent(badge), '4')

  const search = findOne(renderer.tree, (node) => node.type === 'input')
  assert.equal(search.props.placeholder, 'changes.filterPlaceholder')

  assert.equal(
    findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title?.startsWith('action.fetchHint')),
    undefined,
    'history-only fetch tool should be hidden in changes mode',
  )
  renderer.unmount()
})

test('workspace changes request failures surface an error status', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  const cwd = 'C:/workspace-changes-error'
  renderer.cwd = cwd
  renderer.props = viewProps(renderer)
  renderer.render()
  clickMode(renderer, 'changes')
  await renderer.flush()

  deferredRequest(requests, 'worktree', cwd).respond({ error: 'request-failed' }, 500)
  await renderer.flush()

  assert.match(textContent(renderer.tree), /changes\.error/)
  const root = findOne(renderer.tree, (node) => node.props?.className === 'gm-root')
  assert.equal(root.props['data-gm-status'], 'error')
  renderer.unmount()
})

test('workspace change rows open scoped diffs and disable unsupported rows', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  const cwd = 'C:/workspace-change-rows'
  renderer.cwd = cwd
  renderer.props = viewProps(renderer)
  renderer.render()
  clickMode(renderer, 'changes')
  await renderer.flush()

  deferredRequest(requests, 'worktree', cwd).resolve(worktreeValue(cwd, [worktreeRepo(cwd, {
    unstaged: [{ path: 'src/live.js', status: 'M', insertions: 5, deletions: 2, binary: false }],
    untracked: [{ path: 'docs/', status: '?', directory: true }],
    conflicted: [{ path: 'src/conflict.js', status: 'U' }],
  })]))
  await renderer.flush()

  const row = findOne(
    renderer.tree,
    (node) => node.props?.['data-gm-wt-file'] === 'src/live.js' && node.props?.['data-gm-wt-scope'] === 'unstaged',
  )
  assert.ok(row, 'unstaged file row should render')
  assert.equal(row.props.role, 'button')
  row.props.onClick()
  const opened = client.openedTabs[client.openedTabs.length - 1]
  assert.equal(opened.kind, 'git-diff')
  assert.equal(opened.payload.params.repo, `${cwd}/repo`)
  assert.equal(opened.payload.params.scope, 'unstaged')
  assert.equal(opened.payload.params.file, 'src/live.js')
  assert.deepEqual(Object.keys(opened.payload.params).sort(), ['file', 'repo', 'scope'])
  row.props.onKeyDown({ key: 'Enter', preventDefault: () => undefined })
  assert.equal(client.openedTabs.length, 2, 'file rows should also open with the keyboard')

  const conflict = findOne(
    renderer.tree,
    (node) => node.props?.['data-gm-wt-file'] === 'src/conflict.js' && node.props?.['data-gm-wt-scope'] === 'conflicted',
  )
  assert.ok(conflict)
  assert.equal(conflict.props['aria-disabled'], true)
  assert.equal(conflict.props.onClick, undefined)

  const directory = findOne(renderer.tree, (node) => node.props?.['data-gm-wt-file'] === 'docs/')
  assert.ok(directory)
  assert.equal(directory.props['aria-disabled'], true)
  assert.equal(directory.props.onClick, undefined)
  assert.equal(directory.props.title, 'changes.directory')
  renderer.unmount()
})

test('restored worktree diff tabs use the worktree diff route and scope badge', async () => {
  for (const scenario of [
    { scope: 'unstaged', deletions: 2, expectDeletions: true },
    { scope: 'untracked', deletions: 4, expectDeletions: false },
  ]) {
    const storage = new Map([[TAB_PARAMS_STORAGE_KEY, JSON.stringify({
      tab1: { repo: 'C:/workspace/repo', scope: scenario.scope, file: 'src/live.js' },
    })]])
    const requests = []
    const client = loadClient(requestFetch(requests), storage)
    const props = { useTabInfo: () => ({ tab: { contentId: 'tab1', navigation: {} } }) }
    assert.equal(textContent(client.title(props)), 'live.js')
    const renderer = new HookRenderer(client.diff, props)
    renderer.render()

    const diffRequest = deferredRequest(requests, 'worktree-diff', 'C:/workspace/repo')
    assert.equal(diffRequest.url.pathname, '/api/git-multirepo/worktree-diff')
    assert.equal(diffRequest.url.searchParams.get('repo'), 'C:/workspace/repo')
    assert.equal(diffRequest.url.searchParams.get('scope'), scenario.scope)
    assert.equal(diffRequest.url.searchParams.get('file'), 'src/live.js')
    assert.equal(diffRequest.url.searchParams.get('hash'), null)
    diffRequest.resolve({
      file: 'src/live.js',
      additions: 4,
      deletions: scenario.deletions,
      hunks: [{
        header: '@@ -1,2 +1,3 @@',
        lines: [
          { type: 'context', text: ' same line' },
          { type: 'add', text: '+added line' },
          { type: 'del', text: '-removed line' },
        ],
      }],
      binary: false,
    })
    await renderer.flush()

    const text = textContent(renderer.tree)
    assert.match(text, /@@ -1,2 \+1,3 @@/)
    assert.match(text, /\+added line/)
    assert.match(text, new RegExp(`changes\\.${scenario.scope}`))
    assert.equal(
      findOne(renderer.tree, (node) => node.props?.className === 'gd-del') !== undefined,
      scenario.expectDeletions,
    )
    assert.doesNotMatch(text, /diff\.missingParams/)
    renderer.unmount()
  }

  const oldStorage = new Map([[TAB_PARAMS_STORAGE_KEY, JSON.stringify({
    tab2: { repo: 'C:/workspace/repo', hash: 'a'.repeat(40), file: 'src/old.js' },
  })]])
  const oldRequests = []
  const oldClient = loadClient(requestFetch(oldRequests), oldStorage)
  const oldProps = { useTabInfo: () => ({ tab: { contentId: 'tab2', navigation: {} } }) }
  const oldRenderer = new HookRenderer(oldClient.diff, oldProps)
  oldRenderer.render()
  const patch = deferredRequest(oldRequests, 'other', 'C:/workspace/repo')
  assert.equal(patch.url.pathname, '/api/git-multirepo/patch')
  assert.equal(patch.url.searchParams.get('hash'), 'a'.repeat(40))
  assert.equal(patch.url.searchParams.get('scope'), null)
  patch.resolve({ file: 'src/old.js', additions: 1, deletions: 1, hunks: [], binary: false })
  await oldRenderer.flush()
  assert.doesNotMatch(textContent(oldRenderer.tree), /diff\.missingParams/)
  oldRenderer.unmount()
})

test('worktree diff notices cover binary, too large and symbolic link payloads', async () => {
  for (const scenario of [
    { payload: { binary: true }, notice: 'changes\\.binary' },
    { payload: { tooLarge: true }, notice: 'changes\\.tooLarge' },
    { payload: { symbolicLink: true }, notice: 'changes\\.symbolicLink' },
  ]) {
    const storage = new Map([[TAB_PARAMS_STORAGE_KEY, JSON.stringify({
      tab1: { repo: 'C:/workspace/repo', scope: 'staged', file: 'bin.dat' },
    })]])
    const requests = []
    const client = loadClient(requestFetch(requests), storage)
    const props = { useTabInfo: () => ({ tab: { contentId: 'tab1', navigation: {} } }) }
    const renderer = new HookRenderer(client.diff, props)
    renderer.render()
    deferredRequest(requests, 'worktree-diff', 'C:/workspace/repo').resolve({
      file: 'bin.dat',
      additions: 0,
      deletions: 0,
      hunks: [],
      binary: false,
      ...scenario.payload,
    })
    await renderer.flush()
    assert.match(textContent(renderer.tree), new RegExp(scenario.notice))
    renderer.unmount()
  }
})

test('changing workspace drops in-flight workspace changes responses', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/changes-a'
  renderer.props = viewProps(renderer)
  renderer.render()
  clickMode(renderer, 'changes')
  await renderer.flush()
  const oldRequest = deferredRequest(requests, 'worktree', 'C:/changes-a')

  renderer.cwd = 'C:/changes-b'
  renderer.props = viewProps(renderer)
  renderer.render()
  await renderer.flush()
  assert.equal(
    oldRequest.options.signal.aborted,
    true,
    'changing workspace must abort the previous workspace changes request',
  )
  const newRequest = deferredRequest(requests, 'worktree', 'C:/changes-b')

  oldRequest.resolve(worktreeValue('C:/changes-a', [worktreeRepo('C:/changes-a', {
    unstaged: [{ path: 'OLD.js', status: 'M', insertions: 1, deletions: 0, binary: false }],
  })]))
  await renderer.flush()
  assert.doesNotMatch(textContent(renderer.tree), /OLD\.js/)

  newRequest.resolve(worktreeValue('C:/changes-b', [worktreeRepo('C:/changes-b', {
    unstaged: [{ path: 'NEW.js', status: 'M', insertions: 1, deletions: 0, binary: false }],
  })]))
  await renderer.flush()
  assert.match(textContent(renderer.tree), /NEW\.js/)
  renderer.unmount()
})

test('view mode restores from local storage with invalid values falling back to history', async () => {
  for (const [stored, expected] of [['bogus', 'history'], ['changes', 'changes']]) {
    const requests = []
    const client = loadClient(requestFetch(requests), new Map([[VIEW_MODE_STORAGE_KEY, stored]]))
    const renderer = new HookRenderer(client.view, null)
    renderer.cwd = `C:/mode-${expected}`
    renderer.props = viewProps(renderer)
    renderer.render()
    const root = findOne(renderer.tree, (node) => node.props?.className === 'gm-root')
    assert.equal(root.props['data-gm-mode'], expected)
    if (expected === 'changes') {
      deferredRequest(requests, 'worktree', renderer.cwd).resolve(worktreeValue(renderer.cwd, []))
      await renderer.flush()
      assert.match(textContent(renderer.tree), /changes\.empty/)
    } else {
      deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'ONE', 'b'.repeat(40)))
      await renderer.flush()
    }
    renderer.unmount()
  }
})

test('zh and en dictionaries expose identical keys', () => {
  const client = loadClient(requestFetch([]))
  const dictionaries = [...client.dictionaries.values()][0]
  assert.ok(dictionaries, 'the client should register its dictionaries')
  const zhKeys = Object.keys(dictionaries.zh).sort()
  const enKeys = Object.keys(dictionaries.en).sort()
  assert.deepEqual(zhKeys, enKeys, 'zh and en dictionaries must have the same keys')
  for (const key of zhKeys) {
    assert.equal(typeof dictionaries.zh[key], 'string', `zh.${key} should be a string`)
    assert.equal(typeof dictionaries.en[key], 'string', `en.${key} should be a string`)
    assert.notEqual(dictionaries.zh[key].trim(), '', `zh.${key} should not be empty`)
    assert.notEqual(dictionaries.en[key].trim(), '', `en.${key} should not be empty`)
  }
  const required = [
    'mode.history',
    'mode.changes',
    'changes.filterPlaceholder',
    'changes.empty',
    'changes.cleanCount',
    'changes.staged',
    'changes.unstaged',
    'changes.untracked',
    'changes.conflicted',
    'changes.binary',
    'changes.tooLarge',
    'changes.symbolicLink',
    'changes.directory',
    'changes.conflictUnsupported',
    'changes.loading',
    'changes.error',
    'changes.truncated',
    'changes.summary',
    'changes.repoSummary',
    'changes.openDiff',
    'changes.noMatch',
    'changes.refreshHint',
    'chat.add',
    'chat.addHint',
    'chat.menuHint',
    'chat.menuLabel',
  ]
  for (const key of required) assert.ok(zhKeys.includes(key), `missing i18n key: ${key}`)
})

test('commit context menu inserts the commit into the chat input without a layout notice', async () => {
  const requests = []
  const inserted = []
  const focusCalls = []
  const inputActions = {
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: (text) => {
      inserted.push(text)
      return true
    },
  }
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/chat-workspace'
  renderer.props = { ...viewProps(renderer), inputActions }
  renderer.render()
  const hash = 'b'.repeat(40)
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'CHAT ME', hash))
  await renderer.flush()

  const trigger = {
    focus: () => focusCalls.push('focus'),
    getBoundingClientRect: () => ({ left: 10, bottom: 40 }),
  }
  const openMenu = async () => {
    const row = findOne(
      renderer.tree,
      (node) => typeof node.props?.onContextMenu === 'function' && node.props?.['data-gm-repo'] === 'repo',
    )
    assert.ok(row, 'commit row should expose a context menu')
    assert.equal(row.props['aria-haspopup'], 'menu', 'commit row announces its popup menu')
    row.props.onContextMenu({ preventDefault() {}, stopPropagation() {}, currentTarget: trigger, clientX: 20, clientY: 30 })
    await renderer.flush()
    const menu = findOne(renderer.tree, (node) => node.props?.role === 'menu')
    assert.ok(menu, 'right-click should open the commit menu')
    const rowAfter = findOne(
      renderer.tree,
      (node) => typeof node.props?.onContextMenu === 'function' && node.props?.['data-gm-repo'] === 'repo',
    )
    assert.equal(rowAfter.props['aria-expanded'], true, 'the open menu is announced on the row')
    assert.equal(rowAfter.props['aria-controls'], menu.props.id, 'the row points at the open menu')
    const item = findOne(menu, (node) => node.type === 'button' && node.props?.role === 'menuitem')
    assert.ok(item, 'menu should offer an add-to-chat item')
    assert.equal(item.props.title, 'chat.addHint', 'menu item explains what it does')
    return item
  }

  const item = await openMenu()
  item.props.onClick()
  await renderer.flush()
  assert.equal(
    requests.filter((entry) => entry.kind === 'commit' || entry.kind === 'chat').length,
    0,
    'adding a reference must not send or fetch anything',
  )
  assert.deepEqual(inserted, [`[commit:repo@${hash.slice(0, 8)}]\n`], 'only a compact commit marker is inserted')
  assert.deepEqual(focusCalls, ['focus'], 'focus returns to the commit row after closing the menu')
  assert.equal(
    findOne(renderer.tree, (node) => node.props?.['data-gm-notice'] !== undefined),
    undefined,
    'no notice line is added to the layout',
  )
  assert.equal(findOne(renderer.tree, (node) => node.props?.role === 'status'), undefined)

  // 输入框正忙时 insertText 返回 false：静默失败，不插入也不显示提示。
  inputActions.insertText = () => false
  const retry = await openMenu()
  retry.props.onClick()
  await renderer.flush()
  assert.equal(inserted.length, 1)
  assert.equal(
    findOne(renderer.tree, (node) => node.props?.['data-gm-notice'] !== undefined),
    undefined,
    'failures stay silent too',
  )
  renderer.unmount()
})

test('changing the session workspace closes the commit menu and inserts with the new state', async () => {
  const requests = []
  const inserted = []
  const inputActions = {
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: (text) => {
      inserted.push(text)
      return true
    },
  }
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/chat-workspace'
  renderer.props = { ...viewProps(renderer), inputActions }
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'OLD', 'c'.repeat(40)))
  await renderer.flush()

  const row = findOne(renderer.tree, (node) => typeof node.props?.onContextMenu === 'function')
  row.props.onContextMenu({ preventDefault() {}, stopPropagation() {}, clientX: 5, clientY: 5 })
  await renderer.flush()
  assert.ok(findOne(renderer.tree, (node) => node.props?.role === 'menu'), 'menu opens for the old cwd')

  renderer.cwd = 'C:/chat-workspace-2'
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'NEW', 'd'.repeat(40)))
  await renderer.flush()
  assert.equal(findOne(renderer.tree, (node) => node.props?.role === 'menu'), undefined, 'cwd change closes the menu')

  const nextRow = findOne(renderer.tree, (node) => typeof node.props?.onContextMenu === 'function')
  nextRow.props.onContextMenu({ preventDefault() {}, stopPropagation() {}, clientX: 8, clientY: 8 })
  await renderer.flush()
  const item = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.role === 'menuitem')
  item.props.onClick()
  await renderer.flush()
  assert.equal(inserted.length, 1)
  assert.match(inserted[0], /d{8}/, 'the marker comes from the current workspace state')
  renderer.unmount()
})

test('commit reference rule defers registration when uiConversation is not ready', () => {
  const client = loadClient(requestFetch([]), new Map(), { uiConversation: 'deferred' })
  assert.equal(client.rules.length, 0, 'the rule must not be silently dropped without a trace')
  assert.ok(
    client.logs.warn.some((line) => line.includes('uiConversation')),
    'a deferred registration must be logged',
  )
  assert.equal(client.injected.length, 1)
  assert.equal(client.injected[0].deps.length, 1)
  assert.equal(client.injected[0].deps[0], 'uiConversation')
  client.injected[0].callback({
    get: (name) => (name === 'uiConversation' ? client.uiConversation : undefined),
    effect: (start) => start(),
  })
  assert.equal(client.rules.length, 1, 'the rule registers once the service becomes available')
  assert.equal(client.rules[0].id, 'git-commit')
})

test('commit reference markers are matched and rendered as inline chips', () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const rule = client.rules.find((item) => item.id === 'git-commit')
  assert.ok(rule, 'the user-text rule should be registered')

  const text = '看看 [commit:dsh-git-multirepo@abcdef123] 这个提交\n'
  const match = rule.match(text, 0)
  assert.ok(match)
  assert.equal(match.id, 'git-commit')
  assert.equal(match.start, text.indexOf('['))
  assert.equal(match.end, text.indexOf(']') + 1)
  assert.equal(text.slice(match.start, match.end), '[commit:dsh-git-multirepo@abcdef123]')
  assert.equal(match.data.repo, 'dsh-git-multirepo')
  assert.equal(match.data.hash, 'abcdef123')
  assert.equal(rule.match('plain text without a marker', 0), undefined)
  assert.equal(rule.match('[commit:repo@xyz]', 0), undefined, 'invalid hash must not match')
  const abbreviated = rule.match('[commit:repo@abcd]', 0)
  assert.ok(abbreviated, 'git can abbreviate a hash to four characters')
  assert.equal(abbreviated.data.hash, 'abcd')
  const encoded = rule.match('x [commit:my%20repo@abcdef123] y', 0)
  assert.ok(encoded, 'URL-encoded repository names should match')
  assert.equal(encoded.data.repo, 'my repo')

  const chip = client.registrations.get('conversation.user.text.node')
  assert.ok(chip, 'the inline chip renderer should be registered')
  const raw = text.slice(match.start, match.end)
  const tree = chip({ node: { data: match.data }, raw })
  const content = textContent(tree)
  assert.ok(content.includes('dsh-git-multirepo'))
  assert.ok(content.includes('abcdef1'))
  assert.equal(tree.props.title, raw)
})

test('commit detail expands only after its data is ready', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/expand-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const hash = 'd'.repeat(40)
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'EXPAND', hash))
  await renderer.flush()

  const row = findOne(renderer.tree, (node) => node.props?.['data-gm-head'] === 'true')
  assert.ok(row, 'HEAD row should exist')
  row.props.onClick()
  await renderer.flush()

  assert.doesNotMatch(textContent(renderer.tree), /detail\.loading/, 'no placeholder panel before data arrives')
  const pendingRow = findOne(renderer.tree, (node) => node.props?.['data-gm-head'] === 'true')
  assert.equal(pendingRow.props['aria-busy'], 'true')
  assert.ok(findOne(renderer.tree, (node) => node.props?.className === 'gm-row-busy'), 'row shows inline loading')

  deferredRequest(requests, 'commit', 'C:/expand-workspace/repo').resolve(detailValue(hash, 'READY DETAIL'))
  await renderer.flush()
  assert.match(textContent(renderer.tree), /READY DETAIL/)
  assert.equal(findOne(renderer.tree, (node) => node.props?.className === 'gm-row-busy'), undefined)
  const expandedRow = findOne(renderer.tree, (node) => node.props?.['data-gm-head'] === 'true')
  assert.equal(expandedRow.props['aria-expanded'], true)

  expandedRow.props.onClick()
  await renderer.flush()
  assert.doesNotMatch(textContent(renderer.tree), /READY DETAIL/, 'second click collapses the detail')
  renderer.unmount()
})

test('reopening a cancelled commit detail starts a fresh request', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/retry-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const hash = 'e'.repeat(40)
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'RETRY', hash))
  await renderer.flush()

  const openRow = () => findOne(renderer.tree, (node) => node.props?.['data-gm-head'] === 'true').props.onClick()
  openRow()
  await renderer.flush()
  assert.equal(requests.filter((entry) => entry.kind === 'commit').length, 1)

  // Cancel the pending row, then open it again. The aborted request must not
  // leave the detail stuck in loading.
  openRow()
  await renderer.flush()
  openRow()
  await renderer.flush()
  const commitRequests = requests.filter((entry) => entry.kind === 'commit')
  assert.equal(commitRequests.length, 2, 'a cancelled pending detail should retry')
  commitRequests.at(-1).resolve(detailValue(hash, 'RESTARTED DETAIL'))
  await renderer.flush()
  assert.match(textContent(renderer.tree), /RESTARTED DETAIL/)
  renderer.unmount()
})

function commitValue(repo, hash, subject, parents = []) {
  return {
    repo,
    hash,
    short: hash.slice(0, 8),
    author: 'Tester',
    date: '2026-01-01T00:00:00Z',
    subject,
    refs: '',
    source: '',
    committerDate: '2026-01-01T00:00:00Z',
    parentCount: parents.length,
    parents,
    remoteOnly: false,
  }
}

function stateFor(root, repos, commits) {
  return {
    root,
    scannedAt: new Date().toISOString(),
    repos,
    commits,
    total: commits.length,
    truncated: false,
    reposTruncated: false,
    reposSkipped: 0,
  }
}

function searchInput(tree) {
  return findOne(tree, (node) => node.props?.type === 'search')
}

test('history bar keeps the search box on the right and the filter count beside it', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/layout-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'LAYOUT SUBJECT', '1'.repeat(40)))
  await renderer.flush()

  const bar = findOne(renderer.tree, (node) => node.props?.className === 'gm-bar')
  assert.ok(bar)
  const barChildren = bar.children.filter(Boolean)
  assert.equal(barChildren.at(-1).props.className, 'gm-bar-right', 'the search cluster is the last bar item')
  const summary = findOne(barChildren[0], (node) => node.props?.className === 'gm-meta gm-summary')
  const before = textContent(summary)
  const search = searchInput(barChildren.at(-1))
  assert.ok(search, 'search input lives in the right cluster')
  assert.equal(barChildren.at(-1).children.filter(Boolean).at(-1).props.className, 'gm-search')

  search.props.onChange({ currentTarget: { value: 'LAYOUT' } })
  await renderer.flush()
  const nextBar = findOne(renderer.tree, (node) => node.props?.className === 'gm-bar')
  const nextLeft = findOne(nextBar.children[0], (node) => node.props?.className === 'gm-meta gm-summary')
  assert.equal(textContent(nextLeft), before, 'query typing must not change the left summary text')
  const right = nextBar.children.filter(Boolean).at(-1)
  assert.equal(right.props.className, 'gm-bar-right')
  const filtered = findOne(right, (node) => node.props?.className === 'gm-meta gm-summary-filtered')
  assert.ok(filtered, 'shown count is inside the right cluster')
  assert.equal(right.children.filter(Boolean).at(-1).props.className, 'gm-search')
  assert.equal(
    findAll(renderer.tree, (node) => node.props?.className === 'gm-graph').length,
    0,
    'a single repository without parent data stays a flat list',
  )
  renderer.unmount()
})

test('commit search also matches changed file names', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/file-search-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const value = stateValue(renderer.cwd, 'FILE SUBJECT', '2'.repeat(40))
  value.commits[0].files = ['src/unique-file-name.ts']
  deferredRequest(requests, 'state', renderer.cwd).resolve(value)
  await renderer.flush()

  const input = searchInput(renderer.tree)
  input.props.onChange({ currentTarget: { value: 'unique-file-name' } })
  await renderer.flush()
  assert.match(textContent(renderer.tree), /FILE SUBJECT/, 'a changed file name keeps the commit visible')

  input.props.onChange({ currentTarget: { value: 'no-such-file-name' } })
  await renderer.flush()
  assert.doesNotMatch(textContent(renderer.tree), /FILE SUBJECT/, 'non-matching file queries filter the commit out')
  renderer.unmount()
})

test('single-repository history renders a commit graph and keeps its gutter while filtering', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/graph-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const root = renderer.cwd
  const [hashA, hashB, hashC] = ['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40)]
  deferredRequest(requests, 'state', root).resolve(
    stateFor(
      root,
      [{ name: 'repo', path: `${root}/repo`, branch: 'main', dirty: false, upstream: null, error: null }],
      [
        commitValue('repo', hashA, 'GRAPH A', [hashB]),
        commitValue('repo', hashB, 'GRAPH B', [hashC]),
        commitValue('repo', hashC, 'GRAPH C', []),
      ],
    ),
  )
  await renderer.flush()

  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-graph').length, 3)
  const graphRows = findAll(renderer.tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('gm-row-graph'))
  assert.equal(graphRows.length, 3)
  assert.equal(findAll(renderer.tree, (node) => node.type === 'svg' && node.props?.['aria-hidden'] === 'true').length, 3)

  const input = searchInput(renderer.tree)
  input.props.onChange({ currentTarget: { value: 'GRAPH A' } })
  await renderer.flush()
  const gutter = findAll(renderer.tree, (node) => node.props?.className === 'gm-graph')
  assert.equal(gutter.length, 1, 'filtered row keeps the graph gutter')
  assert.equal(findAll(gutter[0], (node) => node.type === 'svg').length, 0, 'graph lines are hidden while filtering')

  input.props.onChange({ currentTarget: { value: '' } })
  await renderer.flush()
  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-graph').length, 3)
  renderer.unmount()
})

test('multi-repository history renders per-repo commit trees and switches to flat timeline', async () => {
  const requests = []
  const storage = new Map()
  const client = loadClient(requestFetch(requests), storage)
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/multi-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const root = renderer.cwd
  deferredRequest(requests, 'state', root).resolve(
    stateFor(
      root,
      [
        { name: 'one', path: `${root}/one`, branch: 'main', dirty: false, upstream: null, error: null },
        { name: 'two', path: `${root}/two`, branch: 'dev', dirty: true, upstream: null, error: null },
      ],
      [
        commitValue('one', 'd'.repeat(40), 'ONE SUBJECT', []),
        commitValue('two', 'e'.repeat(40), 'TWO SUBJECT', []),
      ],
    ),
  )
  await renderer.flush()

  // 默认处于提交树模式：每个仓库各自渲染分组卡片与独立的提交树。
  const rootNode = findOne(renderer.tree, (node) => node.props?.className === 'gm-root')
  assert.equal(rootNode.props['data-gm-history-layout'], 'tree')
  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-tree-repo').length, 2)
  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-graph').length, 2)
  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-repo').length, 0)

  // 点击工具栏「时间线」切到平铺时间线模式，去掉提交树与分组卡片。
  const timelineBtn = findOne(
    renderer.tree,
    (node) => node.type === 'button' && node.props?.['data-gm-history-layout'] === 'timeline',
  )
  assert.ok(timelineBtn)
  timelineBtn.props.onClick()
  await renderer.flush()

  const nextRoot = findOne(renderer.tree, (node) => node.props?.className === 'gm-root')
  assert.equal(nextRoot.props['data-gm-history-layout'], 'timeline')
  assert.equal(storage.get(HISTORY_LAYOUT_STORAGE_KEY), 'timeline')
  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-tree-repo').length, 0)
  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-graph').length, 0)
  assert.equal(findAll(renderer.tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('gm-row-graph')).length, 0)
  assert.equal(findAll(renderer.tree, (node) => node.props?.className === 'gm-repo').length, 2)
  renderer.unmount()
})

test('history layout restores from local storage with invalid values falling back to tree', async () => {
  for (const [stored, expected] of [['bogus', 'tree'], ['timeline', 'timeline']]) {
    const requests = []
    const client = loadClient(requestFetch(requests), new Map([[HISTORY_LAYOUT_STORAGE_KEY, stored]]))
    const renderer = new HookRenderer(client.view, null)
    renderer.cwd = `C:/layout-${expected}`
    renderer.props = viewProps(renderer)
    renderer.render()
    deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'ONE', 'a'.repeat(40)))
    await renderer.flush()
    const root = findOne(renderer.tree, (node) => node.props?.className === 'gm-root')
    assert.equal(root.props['data-gm-history-layout'], expected)
    renderer.unmount()
  }
})

test('commit graph repairs inverted topology, draws merge/convergence curves cleanly and keeps detail continuity', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/topo-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const root = renderer.cwd

  const hashM = '1'.repeat(40)
  const hashP1 = '2'.repeat(40)
  const hashB1 = '3'.repeat(40)
  const hashBase = '4'.repeat(40)
  const hashMissing = '5'.repeat(40)

  // 故意把公共祖先 hashBase 放到子提交 hashB1 前面（模拟时间戳倒挂）
  deferredRequest(requests, 'state', root).resolve(
    stateFor(
      root,
      [{ name: 'repo', path: `${root}/repo`, branch: 'main', dirty: false, upstream: null, error: null }],
      [
        commitValue('repo', hashM, 'MERGE M', [hashP1, hashB1]),
        commitValue('repo', hashP1, 'MAIN P1', [hashBase]),
        commitValue('repo', hashBase, 'BASE COMMIT', [hashMissing]),
        commitValue('repo', hashB1, 'BRANCH B1', [hashBase]),
      ],
    ),
  )
  await renderer.flush()

  // 1) 拓扑保序：BASE COMMIT 必须排在 MAIN P1 和 BRANCH B1 之后
  const rows = findAll(renderer.tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('gm-row'))
  const subjects = rows.map((row) => textContent(findOne(row, (n) => n.props?.className === 'gm-subject')))
  assert.deepEqual(subjects, ['MERGE M', 'MAIN P1', 'BRANCH B1', 'BASE COMMIT'])

  // 2) MERGE M：第二父提交 B1 应只画分叉曲线（out-curve-*），不出现多出来的垂直毛刺线
  const mergeSvg = findOne(rows[0], (node) => node.type === 'svg' && node.props?.className === 'gm-graph-core')
  const mergePaths = findAll(mergeSvg, (node) => node.type === 'path')
  assert.ok(mergePaths.some((p) => String(p.props.key).startsWith('out-curve-')))
  assert.equal(mergePaths.filter((p) => String(p.props.key).startsWith('pass-')).length, 0)

  // 3) BRANCH B1：分支底端优雅弯回主干泳道（out-curve-*），不占着多余列向下拖尾
  const branchSvg = findOne(rows[2], (node) => node.type === 'svg' && node.props?.className === 'gm-graph-core')
  const branchPaths = findAll(branchSvg, (node) => node.type === 'path')
  assert.ok(branchPaths.some((p) => String(p.props.key).startsWith('out-curve-')), 'branch closes cleanly back into main lane')

  // 4) BASE COMMIT：窗口外父提交应画虚线收尾
  const baseSvg = findOne(rows[3], (node) => node.type === 'svg' && node.props?.className === 'gm-graph-core')
  const basePaths = findAll(baseSvg, (node) => node.type === 'path')
  assert.ok(basePaths.some((p) => p.props.strokeDasharray === '2.5 2.5'), 'missing parent draws dashed truncated line')

  // 5) 展开 MAIN P1 详情：左侧应渲染 .gm-graph-continuation 贯穿轨道，保证提交树不断裂
  rows[1].props.onClick()
  await renderer.flush()
  const commitReq = requests.find((entry) => entry.kind === 'commit')
  assert.ok(commitReq)
  commitReq.resolve(detailValue(hashP1, 'MAIN P1'))
  await renderer.flush()

  const detailWrap = findOne(renderer.tree, (node) => node.props?.className === 'gm-detail-row gm-detail-row-graph')
  assert.ok(detailWrap, 'expanded detail renders inside a graph-aligned flex wrapper')
  const continuation = findOne(detailWrap, (node) => node.props?.className === 'gm-graph-continuation')
  assert.ok(continuation, 'expanded detail keeps graph continuation gutter')
  assert.ok(findAll(continuation, (node) => node.props?.className === 'gm-graph-track').length >= 2, 'both continuing lanes run along expanded detail')

  renderer.unmount()
})

test('commit history loads more on scroll and reports when everything is loaded', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/load-more-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const root = renderer.cwd
  const repos = [{ name: 'repo', path: `${root}/repo`, branch: 'main', dirty: false, upstream: null, error: null }]
  const hash = 'f'.repeat(40)
  const initial = stateFor(root, repos, [commitValue('repo', hash, 'FIRST PAGE', [])])
  initial.total = 40
  deferredRequest(requests, 'state', root).resolve(initial)
  await renderer.flush()

  const list = findOne(renderer.tree, (node) => node.props?.className === 'gm-list')
  assert.equal(typeof list.props.onScroll, 'function')
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-load-more'] === 'true'))

  list.props.onScroll({ currentTarget: { scrollTop: 760, clientHeight: 320, scrollHeight: 1100 } })
  await renderer.flush()
  const firstMore = requests.find((entry) => entry.kind === 'state' && !entry.settled)
  assert.ok(firstMore, 'scrolling to the bottom requests the next page')
  assert.equal(firstMore.url.searchParams.get('limit'), '120')

  const page = stateFor(root, repos, [commitValue('repo', hash, 'FIRST PAGE', [])])
  page.total = 120
  firstMore.resolve(page)
  await renderer.flush()
  const button = findOne(renderer.tree, (node) => node.props?.['data-gm-load-more'] === 'true')
  assert.ok(button, 'the next page has another page available')
  button.props.onClick()
  await renderer.flush()
  const secondMore = requests.find((entry) => entry.kind === 'state' && !entry.settled)
  assert.ok(secondMore)
  assert.equal(secondMore.url.searchParams.get('limit'), '200')

  const final = stateFor(root, repos, [commitValue('repo', hash, 'FIRST PAGE', [])])
  final.total = 120
  secondMore.resolve(final)
  await renderer.flush()
  const done = findOne(renderer.tree, (node) => node.props?.className === 'gm-load-more')
  assert.match(textContent(done), /list\.allLoaded/, 'a page without growth marks the end')
  renderer.unmount()
})

test('history search matches full commit hashes and counts only commits without section headers', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests), new Map([[HISTORY_LAYOUT_STORAGE_KEY, 'timeline']]), {
    translate: (key) => (key === 'summary.filtered' ? 'filtered:{count}' : key),
  })
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/search-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const fullHash = '0123456789abcdef0123456789abcdef01234567'
  deferredRequest(requests, 'state', renderer.cwd).resolve(stateValue(renderer.cwd, 'SEARCHABLE', fullHash))
  await renderer.flush()

  const search = findOne(renderer.tree, (node) => node.type === 'input')
  search.props.onChange({ currentTarget: { value: fullHash } })
  await renderer.flush()

  assert.match(textContent(renderer.tree), /SEARCHABLE/, 'full commit hash should match')
  assert.match(textContent(renderer.tree), /filtered:1/, 'filtered count must exclude section headers')

  const localSection = findOne(renderer.tree, (node) => node.props?.className === 'gm-section gm-section-local')
  localSection.props.onClick()
  await renderer.flush()
  assert.match(textContent(renderer.tree), /filtered:1/, 'filtered count must stay stable when collapsed')
  renderer.unmount()
})

test('changes mode skips history fetch, disables refresh while loading and renders repo errors without empty state', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests), new Map([[VIEW_MODE_STORAGE_KEY, 'changes']]))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/changes-only-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  await renderer.flush()

  assert.equal(
    requests.filter((entry) => entry.kind === 'state').length,
    0,
    'mounting in changes mode must not trigger a history state request',
  )
  const refreshLoading = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title === 'changes.refreshHint')
  assert.equal(refreshLoading.props.disabled, true, 'refresh button should be disabled while changes are loading')

  deferredRequest(requests, 'worktree', renderer.cwd).resolve(worktreeValue(renderer.cwd, [worktreeRepo(renderer.cwd, {
    error: 'unsafe-config',
  })]))
  await renderer.flush()

  const refreshReady = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title === 'changes.refreshHint')
  assert.equal(refreshReady.props.disabled, false, 'refresh button should re-enable after changes load')

  const errorCard = findOne(renderer.tree, (node) => node.props?.['data-gm-wt-repo'] === 'repo')
  assert.equal(errorCard.props.className, 'gm-wt-repo gm-wt-error')
  assert.match(textContent(errorCard), /unsafe-config/)
  assert.doesNotMatch(textContent(errorCard), /changes\.empty/)
  renderer.unmount()
})

test('time range cutoff recomputes across midnight after refresh', async () => {
  const dayOne = new Date(2026, 5, 10, 14, 0, 0)
  const clock = fakeClock(dayOne.getTime())
  const requests = []
  const client = loadClient(requestFetch(requests), new Map(), { Date: clock.Date })
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/midnight-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()

  const makePayload = () => {
    const payload = stateValue(renderer.cwd, 'DAY ONE COMMIT', 'a'.repeat(40))
    payload.scannedAt = new clock.Date().toISOString()
    payload.commits[0].date = dayOne.toISOString()
    payload.commits[0].committerDate = dayOne.toISOString()
    return payload
  }

  deferredRequest(requests, 'state', renderer.cwd).resolve(makePayload())
  await renderer.flush()

  const select = findOne(renderer.tree, (node) => node.type === 'select')
  select.props.onChange({ currentTarget: { value: 'today' } })
  await renderer.flush()
  assert.match(textContent(renderer.tree), /DAY ONE COMMIT/)

  clock.advance(24 * 60 * 60 * 1000)
  const refreshButton = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title === 'action.refresh')
  refreshButton.props.onClick()
  await renderer.flush()
  requests.filter((entry) => entry.kind === 'state').at(-1).resolve(makePayload())
  await renderer.flush()

  assert.doesNotMatch(textContent(renderer.tree), /DAY ONE COMMIT/, 'yesterday commit should be filtered out after midnight refresh')
  renderer.unmount()
})

test('switching branch scope resets pagination exhaustion and commit tree omits no-match under repo error', async () => {
  const requests = []
  const client = loadClient(requestFetch(requests))
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/pagination-reset-workspace'
  renderer.props = viewProps(renderer)
  renderer.render()
  const root = renderer.cwd
  const repos = [
    { name: 'ok', path: `${root}/ok`, branch: 'main', dirty: false, upstream: null, error: null },
    { name: 'broken', path: `${root}/broken`, branch: '', dirty: null, upstream: null, error: 'unsafe-config' },
  ]
  const hash = 'a'.repeat(40)
  const first = stateFor(root, repos, [commitValue('ok', hash, 'HEAD COMMIT', [])])
  first.total = 40
  deferredRequest(requests, 'state', root).resolve(first)
  await renderer.flush()

  const brokenCard = findOne(renderer.tree, (node) => node.props?.['data-gm-tree-repo'] === 'broken')
  assert.ok(brokenCard)
  assert.match(textContent(brokenCard), /unsafe-config/)
  assert.doesNotMatch(textContent(brokenCard), /state\.noMatch/)

  // Load more until exhausted on current branch.
  findOne(renderer.tree, (node) => node.props?.['data-gm-load-more'] === 'true').props.onClick()
  await renderer.flush()
  const moreReq = requests.find((entry) => entry.kind === 'state' && !entry.settled)
  const same = stateFor(root, repos, [commitValue('ok', hash, 'HEAD COMMIT', [])])
  same.total = 40
  moreReq.resolve(same)
  await renderer.flush()
  assert.match(textContent(findOne(renderer.tree, (node) => node.props?.className === 'gm-load-more')), /list\.allLoaded/)

  // Switching to All branches should reset limit & exhaustion.
  const allBranchesBtn = findOne(renderer.tree, (node) => node.type === 'button' && node.props?.title === 'branch.allHint')
  allBranchesBtn.props.onClick()
  await renderer.flush()
  const allReq = requests.find((entry) => entry.kind === 'state' && !entry.settled)
  assert.equal(allReq.url.searchParams.get('all'), '1')
  assert.equal(allReq.url.searchParams.get('limit'), '40')
  const allPage = stateFor(root, repos, [commitValue('ok', hash, 'ALL COMMIT', [])])
  allPage.total = 40
  allReq.resolve(allPage)
  await renderer.flush()
  assert.ok(findOne(renderer.tree, (node) => node.props?.['data-gm-load-more'] === 'true'), 'load more should be available again on all branches')
  renderer.unmount()
})

test('DSH 0.4.0 multi-folder workspace sends all environment folders and reacts to environment updates', async () => {
  const requests = []
  let environments = [
    {
      environmentId: 'env-1',
      resources: [
        { kind: 'dir', path: 'C:/multi/web' },
        { kind: 'dir', path: 'C:/multi/api' },
      ],
    },
  ]
  const envListeners = new Set()
  const workspacesService = {
    environments: {
      getSnapshot: () => environments,
      subscribe: (listener) => {
        envListeners.add(listener)
        return () => envListeners.delete(listener)
      },
    },
  }
  const workspacesSnapshot = {
    items: [
      {
        workspaceId: 'ws-1',
        defaultEnvironmentId: 'env-1',
        sessionIds: ['session'],
      },
    ],
  }
  const client = loadClient(requestFetch(requests), new Map(), { workspaces: workspacesService })
  const renderer = new HookRenderer(client.view, null)
  renderer.cwd = 'C:/multi/web'
  renderer.props = {
    ...viewProps(renderer),
    useWorkspaces: (selector) => selector(workspacesSnapshot),
  }
  renderer.render()

  const firstState = requests.find((entry) => entry.kind === 'state')
  assert.ok(firstState, 'initial history request should be issued')
  assert.deepEqual(firstState.url.searchParams.getAll('root'), ['C:/multi/web', 'C:/multi/api'])
  firstState.resolve(stateValue('C:/multi/web', 'MULTI INIT', 'a'.repeat(40)))
  await renderer.flush()

  // Style should sit above DSH 0.4.0 width handles (z-index: 0).
  const styleNode = findOne(renderer.tree, (node) => node.type === 'style')
  assert.match(textContent(styleNode), /\.gm-root\{[^}]*z-index:1/)

  // Switching to changes mode also sends every folder in the environment.
  const changesTab = findOne(renderer.tree, (node) => node.props?.role === 'tab' && node.props?.['aria-selected'] === false)
  changesTab.props.onClick()
  await renderer.flush()
  const wtReq = requests.find((entry) => entry.kind === 'worktree')
  assert.ok(wtReq)
  assert.deepEqual(wtReq.url.searchParams.getAll('root'), ['C:/multi/web', 'C:/multi/api'])
  wtReq.resolve(worktreeValue('C:/multi/web', []))
  await renderer.flush()

  // Updating the DSH 0.4.0 environment to add a third folder triggers a fresh request with all three roots.
  environments = [
    {
      environmentId: 'env-1',
      resources: [
        { kind: 'dir', path: 'C:/multi/web' },
        { kind: 'dir', path: 'C:/multi/api' },
        { kind: 'dir', path: 'C:/multi/shared' },
      ],
    },
  ]
  for (const listener of envListeners) listener()
  await renderer.flush()
  const updatedWt = requests.filter((entry) => entry.kind === 'worktree').at(-1)
  assert.deepEqual(updatedWt.url.searchParams.getAll('root'), ['C:/multi/web', 'C:/multi/api', 'C:/multi/shared'])
  renderer.unmount()
  assert.equal(envListeners.size, 0, 'unmounting should unsubscribe from workspaces.environments')
})
