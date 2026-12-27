window.__ModuleLoader__.load({
  id: 'dsh-git-multirepo',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** 视图标识，即 conversation.view 的注册 id。 */
    const VIEW_ID = 'git-multirepo'
    /** 本插件文案命名空间。 */
    const NS = 'gitMultirepo'
    /** 状态数据路由。 */
    const STATE_URL = '/api/git-multirepo/state'
    /** 单个提交详情路由。 */
    const COMMIT_URL = '/api/git-multirepo/commit'
    /** 远程拉取路由。 */
    const FETCH_URL = '/api/git-multirepo/fetch'
    /** 单个文件差异路由。 */
    const PATCH_URL = '/api/git-multirepo/patch'
    /** 工作区未提交改动路由。 */
    const WORKTREE_URL = '/api/git-multirepo/worktree'
    /** 工作区单文件差异路由。 */
    const WORKTREE_DIFF_URL = '/api/git-multirepo/worktree-diff'
    /** 工作区 diff 支持的改动范围。 */
    const WORKTREE_SCOPES = ['staged', 'unstaged', 'untracked']
    /** 改动范围到徽标文案键的映射。 */
    const WORKTREE_SCOPE_KEYS = {
      staged: 'changes.staged',
      unstaged: 'changes.unstaged',
      untracked: 'changes.untracked',
    }
    /** 视图模式（提交历史 / 工作区改动）的持久化键。 */
    const VIEW_MODE_KEY = 'dsh-git-multirepo:view-mode:v1'
    /** 提交历史展示模式（按仓库提交树 / 跨仓时间线）的持久化键。 */
    const HISTORY_LAYOUT_KEY = 'dsh-git-multirepo:history-layout:v1'
    /** 差异页签的实现标识。 */
    const DIFF_ID = 'git-multirepo-diff'
    /** 差异页签的 kind。 */
    const DIFF_KIND = 'git-diff'
    /** 每个仓库默认取的提交条数。 */
    const DEFAULT_LIMIT = 40
    /** 客户端最多请求的每仓库提交条数（Host 上限 500）。 */
    const MAX_CLIENT_LIMIT = 500
    /** 每次“加载更多”增加的每仓库提交条数。 */
    const LOAD_MORE_STEP = 80
    /** 仓库配色，按仓库出现顺序循环分配。 */
    const PALETTE = [
      '#5b8ff9', '#5ad8a6', '#f6bd16', '#e8684a', '#6dc8ec', '#9270ca',
      '#ff9d4d', '#269a99', '#ff99c3', '#5d7092', '#bd8fe8', '#4e9b5f',
      '#c15c5c', '#3a9bd9', '#b8a04a', '#8f6bc4',
    ]
    /** 提交树每列泳道的宽度（px）。 */
    const GRAPH_LANE_WIDTH = 14
    /** 提交树核心 SVG 行高（px）；节点与分叉/汇聚曲线在此区域居中绘制。 */
    const GRAPH_ROW_HEIGHT = 42
    /** 提交树最多渲染的泳道数，避免极端分支数挤压提交信息。 */
    const GRAPH_MAX_LANES = 20
    /** 确认拉取后的免确认窗口（毫秒）；fetch 只更新远程引用，不值得每次都打断。 */
    const FETCH_CONFIRM_TTL_MS = 10 * 60 * 1000
    /** 成功结果横幅的自动消失时间（毫秒）；失败结果保留到用户关闭或下一次拉取。 */
    const FETCH_TOAST_MS = 3000
    /**
     * 页面会话内各工作区最近一次成功拉取的时间：cwd -> timestamp。
     * 只保存在内存中，不写 localStorage，刷新页面后重新询问；失败或空仓库列表不记录。
     */
    const fetchConfirmedRoots = new Map()

    /** 中文文案。 */
    const zh = {
      'view.label': 'Git仓库',
      title: '多仓库 Git 提交日志',
      'action.refresh': '刷新',
      'action.fetch': '拉取',
      'action.fetching': '拉取中…',
      'action.fetchHint': '从所有仓库的远程拉取最新状态，不会合并代码或改动工作区文件',
      'fetch.ok': '已从远程更新 {count} 个仓库',
      'fetch.partial': '{count} 个仓库没拉取成功',
      'fetch.error': '拉取失败：{message}',
      'fetch.doneTitle': '拉取完成',
      'fetch.partialTitle': '部分仓库没拉取成功',
      'fetch.errorTitle': '拉取失败',
      'fetch.timeoutTitle': '拉取超时',
      'fetch.dismiss': '关闭',
      'fetch.details': '查看详情（{count}）',
      'fetch.hideDetails': '收起详情',
      'fetch.skippedRoot': '不是有效仓库根，已跳过',
      'fetch.untriedNote': '超时前尚未开始的仓库没有尝试拉取。',
      'fetch.unknownError': '未知错误',
      'fetch.timeoutWithFailures': '等待超时，超时前有 {count} 个仓库没拉取成功，剩下的仓库先跳过了',
      'chat.add': '添加到对话',
      'chat.addHint': '把该提交的引用插入对话输入框，再输入你的问题',
      'chat.menuLabel': '提交操作',
      'chat.menuHint': '右键添加到对话',
      'upstream.ahead': '领先远程 {count} 个提交（本地未推送）',
      'upstream.behind': '落后远程 {count} 个提交（需要拉取）',
      'branch.current': '当前分支',
      'branch.currentHint': '每个仓库只取当前检出分支的提交（git log）',
      'branch.all': '所有分支',
      'branch.allHint': '包含所有本地与远程跟踪分支（git log --branches --remotes）',
      'state.loading': '正在读取仓库…',
      'state.empty': '该目录下没有找到 git 仓库。',
      'state.noWorkspace': '当前会话还没有工作目录。',
      'state.error': '读取失败：{message}',
      'state.noMatch': '没有匹配的提交。',
      'filter.placeholder': '筛选提交信息 / 作者 / 仓库 / 哈希 / 文件名',
      'list.loadMore': '加载更多提交',
      'list.loadingMore': '正在加载更多…',
      'list.allLoaded': '已加载全部提交',
      'summary.repos': '{count} 个仓库',
      'summary.commits': '{count} 条提交',
      'summary.dirty': '{count} 个有未提交改动',
      'summary.clean': '全部干净',
      'summary.unknown': '{count} 个仓库状态未知',
      'summary.filtered': '筛出 {count} 条',
      'summary.hidden': '已隐藏 {count} 个',
      'chip.showAll': '全部显示',
      'repo.error': '读取失败',
      'detail.loading': '正在读取提交…',
      'detail.error': '提交详情读取失败：{message}',
      'detail.hash': '哈希',
      'detail.author': '作者',
      'detail.authorDate': '作者时间',
      'detail.commitDate': '提交时间',
      'detail.committer': '提交者',
      'detail.merge': '合并 {count} 个父提交',
      'detail.mergeIntroduced': '本次合并引入 {count} 个提交',
      'detail.mergeTruncated': '已截断',
      'detail.mergeNone': '没有引入额外提交',
      'range.all': '全部时间',
      'range.today': '今天',
      'range.3d': '近 3 天',
      'range.7d': '近 7 天',
      'range.label': '时间范围',
      'diff.title': '文件差异',
      'diff.loading': '正在读取差异…',
      'diff.error': '差异读取失败：{message}',
      'diff.binary': '二进制文件，无法预览差异。',
      'diff.empty': '该文件在此提交中没有可显示的差异。',
      'diff.truncated': '差异过长，已截断。',
      'diff.open': '在右侧栏打开差异',
      'diff.gap': '⋯ 省略 {count} 行未修改 ⋯',
      'badge.head': 'HEAD',
      'badge.headHint': '本地当前 HEAD 位置',
      'badge.remote': '远程未合并',
      'badge.remoteHint': '只在远程分支上，本地尚未同步',
      'layout.tree': '提交树',
      'layout.timeline': '时间线',
      'layout.hint': '切换提交历史展示模式',
      'layout.treeHint': '按仓库分组并显示分支拓扑提交树',
      'layout.timelineHint': '按时间混排所有仓库的提交',
      'tree.repoCommits': '{count} 条提交',
      'tree.dirty': '有改动',
      'tree.dirtyHint': '查看该仓库的未提交改动',
      'action.gotoHead': '回到 HEAD',
      'action.gotoTop': '回到顶部',
      'action.gotoHeadMissing': '当前列表中找不到本地 HEAD 行（请点刷新，或检查取数是否被截断）',
      'section.remote': '未合并的远程提交 · {count}',
      'section.local': '本地提交历史',
      'section.all': '所有分支提交',
      'detail.refs': '引用',
      'detail.parents': '父提交',
      'detail.stat': '统计',
      'detail.statValue': '{files} 个文件  +{insertions}  −{deletions}',
      'detail.files': '变更文件',
      'detail.noFiles': '没有文件变更',
      'detail.expand': '点击展开提交详情',
      'diff.missingParams': '差异页签缺少定位参数，请回到提交详情重新打开。',
      'diff.openFailed': '打开差异页签失败：{message}',
      'fetch.confirm': '会为 {count} 个仓库拉取最新的远程状态；不会合并代码，也不会改动你工作区里的文件。',
      'fetch.confirmTitle': '要同步远程更新吗？',
      'fetch.confirmNote': '仅在本页会话内：同一工作区确认后 10 分钟内不再询问，刷新页面后重新确认。',
      'fetch.confirmYes': '开始拉取',
      'fetch.confirmNo': '取消',
      'fetch.timedOut': '等待超时，剩下的仓库先跳过了',
      'state.reposTruncated': '仓库数量已达扫描上限，部分仓库未列出',
      'state.reposSkipped': '{count} 个目录不是有效仓库根，已跳过',
      'state.truncated': '结果已截断，仅显示部分提交',
      'error.busy': '请求过于频繁，请稍后再试',
      'detail.retry': '重试',
      'detail.filesTruncated': '文件列表过大，仅显示前 {count} 个',
      'error.http': '请求失败（HTTP {status}）',
      'error.outsideWorkspace': '该目录不在已注册的工作区内',
      'error.invalidRoot': '工作区目录无效',
      'error.invalidRepo': '不是有效的 git 仓库',
      'error.invalidHash': '提交哈希无效',
      'error.invalidFile': '文件路径无效',
      'error.fetchInProgress': '已有拉取任务在进行，请稍后再试',
      'error.commitNotFound': '找不到该提交',
      'error.patchNotFound': '找不到该文件的差异',
      'error.unsupportedObjectFormat': '该仓库使用了暂不支持的 Git 对象格式',
      'error.repositoryBoundary': '仓库元数据超出当前工作区边界',
      'error.unsafeConfig': '仓库配置无法安全读取',
      'error.offlineObjectMissing': '缺少对象；只读查看不会联网补取',
      'error.resourceLimit': '仓库规模超过本次读取上限',
      'error.unsupportedGitVersion': 'Git 版本过低，无法安全读取',
      'error.requestCancelled': '读取请求已取消',
      'error.requestFailed': '读取请求失败',
      'mode.history': '提交历史',
      'mode.changes': '工作区改动',
      'mode.hint': '在提交历史与工作区改动之间切换',
      'mode.historyHint': '按提交时间线查看各仓库历史',
      'mode.changesHint': '查看各仓库未提交的工作区改动',
      'changes.filterPlaceholder': '筛选文件路径 / 仓库名',
      'changes.empty': '所有仓库都没有未提交改动。',
      'changes.cleanCount': '{count} 个仓库无改动',
      'changes.staged': '暂存',
      'changes.unstaged': '未暂存',
      'changes.untracked': '未跟踪',
      'changes.conflicted': '冲突未解决',
      'changes.binary': '二进制文件，无法预览差异。',
      'changes.tooLarge': '差异过大，无法预览。',
      'changes.symbolicLink': '符号链接，无法预览差异。',
      'changes.directory': '目录：暂不展开逐个文件',
      'changes.conflictUnsupported': '冲突文件的差异暂不支持预览',
      'changes.loading': '正在读取工作区改动…',
      'changes.error': '工作区改动读取失败：{message}',
      'changes.truncated': '改动文件过多，仅显示部分结果',
      'changes.summary': '{repos} 个仓库有改动 · {files} 个文件 · +{insertions} −{deletions}',
      'changes.repoSummary': '{files} 个文件',
      'changes.openDiff': '在右侧栏打开差异',
      'changes.noMatch': '没有匹配的改动文件。',
      'changes.refreshHint': '重新读取工作区改动',
      'changes.unborn': '尚无提交',
      'changes.repoTruncated': '该仓库文件过多，仅显示部分文件',
      'changes.diffEmpty': '该文件没有可显示的差异。',
    }

    /** 英文文案。 */
    const en = {
      'view.label': 'Git repos',
      title: 'Multi-repo Git commit log',
      'action.refresh': 'Refresh',
      'action.fetch': 'Fetch',
      'action.fetching': 'Fetching…',
      'action.fetchHint': 'Fetch the latest remote state for every repository without merging or touching your working files',
      'fetch.ok': 'Updated {count} repositories from their remotes',
      'fetch.partial': '{count} repositories could not be fetched',
      'fetch.error': 'Fetch failed: {message}',
      'fetch.doneTitle': 'Fetch complete',
      'fetch.partialTitle': 'Some repositories could not be fetched',
      'fetch.errorTitle': 'Fetch failed',
      'fetch.timeoutTitle': 'Fetch timed out',
      'fetch.dismiss': 'Dismiss',
      'fetch.details': 'Show details ({count})',
      'fetch.hideDetails': 'Hide details',
      'fetch.skippedRoot': 'Not a repository root; skipped',
      'fetch.untriedNote': 'Repositories not reached before the timeout were not attempted.',
      'fetch.unknownError': 'Unknown error',
      'fetch.timeoutWithFailures': 'Timed out; {count} repositories had failed before the remaining ones were skipped',
      'chat.add': 'Add to chat',
      'chat.addHint': 'Insert a reference to this commit into the chat input, then write your question',
      'chat.menuLabel': 'Commit actions',
      'chat.menuHint': 'Right-click to add to chat',
      'upstream.ahead': '{count} commits ahead of upstream (not pushed)',
      'upstream.behind': '{count} commits behind upstream (needs fetch)',
      'branch.current': 'Current branch',
      'branch.currentHint': 'Only commits on each repository current branch (git log)',
      'branch.all': 'All branches',
      'branch.allHint': 'Include every local and remote-tracking branch (git log --branches --remotes)',
      'state.loading': 'Reading repositories…',
      'state.empty': 'No git repository found under this directory.',
      'state.noWorkspace': 'This session has no working directory.',
      'state.error': 'Read failed: {message}',
      'state.noMatch': 'No commit matches this filter.',
      'filter.placeholder': 'Filter message, author, repository, hash or file name',
      'list.loadMore': 'Load more commits',
      'list.loadingMore': 'Loading more…',
      'list.allLoaded': 'All commits loaded',
      'summary.repos': '{count} repos',
      'summary.commits': '{count} commits',
      'summary.dirty': '{count} with uncommitted changes',
      'summary.clean': 'All clean',
      'summary.unknown': '{count} repositories have unknown status',
      'summary.filtered': '{count} shown',
      'summary.hidden': '{count} hidden',
      'chip.showAll': 'Show all',
      'repo.error': 'Read failed',
      'detail.loading': 'Reading commit…',
      'detail.error': 'Commit detail failed: {message}',
      'detail.hash': 'Hash',
      'detail.author': 'Author',
      'detail.authorDate': 'Authored',
      'detail.commitDate': 'Committed',
      'detail.committer': 'Committer',
      'detail.merge': 'Merge of {count} parents',
      'detail.mergeIntroduced': 'This merge brought in {count} commits',
      'detail.mergeTruncated': 'truncated',
      'detail.mergeNone': 'No additional commits',
      'range.all': 'All time',
      'range.today': 'Today',
      'range.3d': 'Last 3 days',
      'range.7d': 'Last 7 days',
      'range.label': 'Time range',
      'diff.title': 'File diff',
      'diff.loading': 'Reading diff…',
      'diff.error': 'Diff failed: {message}',
      'diff.binary': 'Binary file, no diff preview available.',
      'diff.empty': 'This commit shows no diff for that file.',
      'diff.truncated': 'Diff truncated.',
      'diff.open': 'Open diff in the right sidebar',
      'diff.gap': '⋯ {count} unchanged lines ⋯',
      'badge.head': 'HEAD',
      'badge.headHint': 'Current local HEAD',
      'badge.remote': 'remote',
      'badge.remoteHint': 'Only on the remote branch; not synced locally yet',
      'layout.tree': 'Commit tree',
      'layout.timeline': 'Timeline',
      'layout.hint': 'Switch commit history layout',
      'layout.treeHint': 'Group commits by repository with a branch topology graph',
      'layout.timelineHint': 'Merge commits from all repositories into one chronological timeline',
      'tree.repoCommits': '{count} commits',
      'tree.dirty': 'dirty',
      'tree.dirtyHint': 'Inspect uncommitted changes in this repository',
      'action.gotoHead': 'Go to HEAD',
      'action.gotoTop': 'Back to top',
      'action.gotoHeadMissing': 'No local HEAD row in the current list (refresh or check truncation)',
      'section.remote': 'Unmerged remote commits · {count}',
      'section.local': 'Local commit history',
      'section.all': 'All branch commits',
      'detail.refs': 'Refs',
      'detail.parents': 'Parents',
      'detail.stat': 'Stat',
      'detail.statValue': '{files} files  +{insertions}  −{deletions}',
      'detail.files': 'Changed files',
      'detail.noFiles': 'No file changed',
      'detail.expand': 'Click to expand commit detail',
      'diff.missingParams': 'Diff tab is missing its target; reopen it from the commit detail.',
      'diff.openFailed': 'Cannot open the diff tab: {message}',
      'fetch.confirm': '{count} repositories will fetch their latest remote state. Nothing is merged, and your working files stay untouched.',
      'fetch.confirmTitle': 'Sync remote updates?',
      'fetch.confirmNote': 'For this page session only: the same workspace will not be asked again for 10 minutes, and a page reload asks again.',
      'fetch.confirmYes': 'Start fetch',
      'fetch.confirmNo': 'Cancel',
      'fetch.timedOut': 'Timed out; the remaining repositories were skipped',
      'state.reposTruncated': 'Repository scan hit its limit; some repositories are not listed',
      'state.reposSkipped': '{count} directories are not valid repository roots and were skipped',
      'state.truncated': 'Results were truncated; only part of the history is shown',
      'error.busy': 'Too many requests at once; try again in a moment',
      'detail.retry': 'Retry',
      'detail.filesTruncated': 'File list limited; showing the first {count}',
      'error.http': 'Request failed (HTTP {status})',
      'error.outsideWorkspace': 'This directory is outside the registered workspace',
      'error.invalidRoot': 'Invalid workspace directory',
      'error.invalidRepo': 'Not a valid git repository',
      'error.invalidHash': 'Invalid commit hash',
      'error.invalidFile': 'Invalid file path',
      'error.fetchInProgress': 'A fetch is already running; try again later',
      'error.commitNotFound': 'Commit not found',
      'error.patchNotFound': 'No diff found for this file',
      'error.unsupportedObjectFormat': 'This repository uses an unsupported Git object format',
      'error.repositoryBoundary': 'Repository metadata is outside the workspace boundary',
      'error.unsafeConfig': 'Repository configuration could not be read safely',
      'error.offlineObjectMissing': 'Object is missing; read-only viewing will not fetch it',
      'error.resourceLimit': 'Repository size exceeds the read limit',
      'error.unsupportedGitVersion': 'Git is too old for safe read-only access',
      'error.requestCancelled': 'The read request was cancelled',
      'error.requestFailed': 'The read request failed',
      'mode.history': 'Commit history',
      'mode.changes': 'Working tree',
      'mode.hint': 'Switch between commit history and working-tree changes',
      'mode.historyHint': 'Browse each repository history as a commit timeline',
      'mode.changesHint': 'Inspect uncommitted working-tree changes per repository',
      'changes.filterPlaceholder': 'Filter file path or repository',
      'changes.empty': 'No repository has uncommitted changes.',
      'changes.cleanCount': '{count} clean repositories',
      'changes.staged': 'Staged',
      'changes.unstaged': 'Unstaged',
      'changes.untracked': 'Untracked',
      'changes.conflicted': 'Unresolved conflicts',
      'changes.binary': 'Binary file, no diff preview available.',
      'changes.tooLarge': 'Diff too large to preview.',
      'changes.symbolicLink': 'Symbolic link, no diff preview available.',
      'changes.directory': 'Directory: expanding its files is not supported yet',
      'changes.conflictUnsupported': 'Diff preview for conflicted files is not supported yet',
      'changes.loading': 'Reading working-tree changes…',
      'changes.error': 'Working-tree changes failed: {message}',
      'changes.truncated': 'Too many changed files; only part of the result is shown',
      'changes.summary': '{repos} repos with changes · {files} files · +{insertions} −{deletions}',
      'changes.repoSummary': '{files} files',
      'changes.openDiff': 'Open diff in the right sidebar',
      'changes.noMatch': 'No changed file matches this filter.',
      'changes.refreshHint': 'Reload working-tree changes',
      'changes.unborn': 'No commits yet',
      'changes.repoTruncated': 'Too many files in this repository; only part of them is shown',
      'changes.diffEmpty': 'No diff preview available for this file.',
    }

    /** 插件样式，随视图渲染。 */
    const STYLE = `
.gm-root{height:100%;min-height:0;display:flex;flex-direction:column;position:relative;z-index:1;color:var(--dsw-alias-label-primary);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.5;box-sizing:border-box;background:var(--dsw-alias-bg-base)}
.gm-toolbar{flex:none;position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;min-height:44px;padding:4px 10px 4px 20px;flex-wrap:wrap;border-bottom:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.gm-heading{flex:none;display:flex;align-items:baseline;gap:10px;max-width:26%;overflow:hidden}
.gm-heading-text{flex:none;font-size:14px;font-weight:600;white-space:nowrap}
.gm-spacer{flex:auto;min-width:0}
.gm-seg{flex:none;display:inline-flex;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,4px);overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.gm-seg button{border:0;background:0 0;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);padding:4px 9px;cursor:pointer;white-space:nowrap;transition:background .12s ease,color .12s ease}
.gm-seg button+button{border-left:.5px solid var(--dsw-alias-border-l1)}
.gm-seg button:hover{color:var(--dsw-alias-label-primary)}
.gm-seg button[aria-pressed=true]{background:color-mix(in srgb,var(--dsw-alias-label-primary) 15%,transparent);color:var(--dsw-alias-label-primary);font-weight:600}
.gm-seg button[aria-pressed=true]:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 20%,transparent)}
.gm-seg button[disabled]{opacity:.5;cursor:default}
.gm-tool{height:28px;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;border:0;background:0 0;padding:0 8px;border-radius:var(--dsw-radius-sm,4px);color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:12px;white-space:nowrap}
.gm-tool:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary)}
.gm-tool[disabled]{opacity:.45;cursor:default}
.gm-tool[aria-busy=true]{color:var(--dsw-alias-brand-primary)}
.gm-tool svg{width:15px;height:15px;display:block;flex:none}
.gm-bar{flex:none;display:flex;align-items:center;gap:14px;padding:8px 20px;flex-wrap:wrap;border-bottom:.5px solid var(--dsw-alias-border-l1)}
.gm-bar-right{margin-left:auto;display:flex;align-items:center;gap:10px;flex:none}
.gm-meta{flex:none;display:flex;align-items:center;gap:14px;color:var(--dsw-alias-label-secondary);font-size:12px}
.gm-meta-warn{color:var(--dsw-alias-state-warn-primary)}
.gm-meta-ok{color:var(--dsw-alias-state-success-primary)}
.gm-search{flex:none;width:320px;max-width:45vw;min-width:160px}
.gm-search input{width:100%;box-sizing:border-box;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,4px);padding:5px 9px;outline:none}
.gm-search input:focus{border-color:var(--dsw-alias-brand-primary)}
.gm-search input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.7}
.gm-chips{flex:none;display:flex;align-items:center;gap:6px;padding:8px 20px 10px;flex-wrap:wrap;border-bottom:.5px solid var(--dsw-alias-border-l1)}
.gm-chip{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:11px;line-height:1.4;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);border:.5px solid var(--dsw-alias-border-l1);cursor:pointer;white-space:nowrap}
.gm-chip:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.gm-chip[aria-pressed=false]{opacity:.38}
.gm-chip-dot{width:7px;height:7px;border-radius:50%;flex:none}
.gm-chip-dirty{color:var(--dsw-alias-state-warn-primary)}
.gm-chip-unknown{color:var(--dsw-alias-state-warn-primary)}
.gm-chip-error{color:var(--dsw-alias-state-error-primary)}
.gm-chip-track{display:inline-flex;gap:4px;font-size:10px;font-variant-numeric:tabular-nums}
.gm-up{color:var(--dsw-alias-state-warn-primary)}
.gm-down{color:var(--dsw-alias-label-secondary)}
.gm-dialog-backdrop{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.42)}
.gm-dialog{width:min(440px,100%);box-sizing:border-box;display:flex;flex-direction:column;gap:10px;padding:18px 20px 16px;border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base);box-shadow:0 16px 48px rgba(0,0,0,.28);color:var(--dsw-alias-label-primary)}
.gm-dialog-title{margin:0;font-size:14px;font-weight:600;line-height:1.4}
.gm-dialog-text{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.6}
.gm-dialog-note{margin:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.5;opacity:.85}
.gm-dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
.gm-dialog-btn{height:30px;padding:0 13px;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,4px);background:0 0;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.gm-dialog-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}
.gm-dialog-btn:focus{outline:none}
.gm-dialog-btn:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent);outline-offset:2px}
.gm-dialog-btn-primary{border-color:transparent;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 11%,transparent);color:var(--dsw-alias-brand-primary);font-weight:600}
.gm-dialog-btn-primary:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 17%,transparent)}
.gm-fetch-toast{position:absolute;top:52px;left:50%;transform:translateX(-50%);z-index:20;display:flex;align-items:flex-start;gap:10px;width:min(560px,calc(100% - 32px));max-height:60%;overflow:auto;box-sizing:border-box;padding:12px 14px;border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);box-shadow:0 8px 24px rgba(0,0,0,.18);font-size:12px;color:var(--dsw-alias-label-primary)}
.gm-fetch-toast-ok{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,transparent)}
.gm-fetch-toast-partial,.gm-fetch-toast-timeout{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 55%,transparent)}
.gm-fetch-toast-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,transparent)}
.gm-fetch-toast-icon{flex:none;display:flex;margin-top:1px;color:var(--dsw-alias-label-secondary)}
.gm-fetch-toast-ok .gm-fetch-toast-icon{color:var(--dsw-alias-state-success-primary)}
.gm-fetch-toast-partial .gm-fetch-toast-icon{color:var(--dsw-alias-state-warn-primary)}
.gm-fetch-toast-timeout .gm-fetch-toast-icon{color:var(--dsw-alias-state-warn-primary)}
.gm-fetch-toast-error .gm-fetch-toast-icon{color:var(--dsw-alias-state-error-primary)}
.gm-fetch-toast-body{flex:auto;min-width:0;display:flex;flex-direction:column;gap:2px}
.gm-fetch-toast-title{font-weight:600}
.gm-fetch-toast-text{color:var(--dsw-alias-label-secondary);line-height:1.5;word-break:break-word}
.gm-fetch-toast-close{flex:none;border:0;background:0 0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;line-height:1;padding:2px 5px;border-radius:3px;cursor:pointer}
.gm-fetch-toast-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary)}
.gm-fetch-toast-close:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent);outline-offset:2px}
.gm-fetch-toast-more{align-self:flex-start;margin-top:4px;padding:0;border:0;background:0 0;font:inherit;font-size:11px;line-height:1.5;color:var(--dsw-alias-brand-primary);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.gm-fetch-toast-more:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent);outline-offset:2px;border-radius:2px}
.gm-fetch-toast-details{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:180px;overflow:auto}
.gm-fetch-toast-detail{display:flex;gap:6px;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary);word-break:break-word}
.gm-fetch-toast-repo{flex:none;font-weight:600;color:var(--dsw-alias-label-primary)}
.gm-fetch-toast-msg{flex:auto;min-width:0}
.gm-fetch-toast-detail-skip .gm-fetch-toast-msg{opacity:.75}
.gm-menu-layer{position:fixed;inset:0;z-index:1000}
.gm-menu{position:fixed;min-width:160px;padding:4px;border:.5px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);box-shadow:0 8px 24px rgba(0,0,0,.18);display:flex;flex-direction:column}
.gm-menu-item{display:flex;align-items:center;border:0;background:0 0;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.6;padding:6px 10px;border-radius:4px;cursor:pointer;text-align:left;white-space:nowrap}
.gm-menu-item:hover,.gm-menu-item:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));outline:none}
.gm-list{flex:auto;min-height:0;overflow:auto;padding:2px 0 24px;position:relative}
.gm-list::-webkit-scrollbar-track{margin:2px}
.gm-row{display:flex;align-items:flex-start;gap:10px;padding:4px 20px;cursor:pointer;outline:none;scroll-margin-top:56px}
.gm-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}
.gm-row-remote{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 7%,transparent)}
.gm-row-remote:hover{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,transparent)}
.gm-row-remote .gm-rail{opacity:.35}
.gm-divider{display:flex;align-items:center;gap:10px;padding:8px 20px;color:var(--dsw-alias-state-warn-primary);font-size:11px;white-space:nowrap;scroll-margin-top:56px}
.gm-section{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;border:0;border-top:.5px solid var(--dsw-alias-border-l1);border-bottom:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font:inherit;font-size:11px;white-space:nowrap;text-align:left;padding:7px 20px;margin-top:6px;cursor:pointer;color:var(--dsw-alias-label-secondary);scroll-margin-top:56px}
.gm-section:hover{color:var(--dsw-alias-label-primary)}
.gm-section::after{content:'';flex:auto;height:1px;background:currentColor;opacity:.25}
.gm-section-remote{color:var(--dsw-alias-state-warn-primary)}
.gm-section-remote:hover{color:var(--dsw-alias-state-warn-primary);opacity:.85}
.gm-caret{flex:none;display:block;opacity:.75}
.gm-divider::before,.gm-divider::after{content:'';flex:auto;height:1px;background:currentColor;opacity:.3}
.gm-row:focus-visible{box-shadow:inset 0 0 0 2px var(--dsw-alias-brand-primary)}
.gm-row-open{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}
.gm-row-graph{min-height:42px;padding-top:0;padding-bottom:0;align-items:stretch}
.gm-row-graph .gm-main{padding:4px 0;justify-content:center}
.gm-graph{flex:none;position:relative;display:flex;flex-direction:column;align-items:stretch;align-self:stretch;overflow:hidden}
.gm-graph-core{display:block;flex:none;width:100%;height:42px}
.gm-graph-ext{position:relative;flex:1 1 0;min-height:0;width:100%;overflow:hidden;pointer-events:none}
.gm-graph-ext-full{position:relative;flex:1 1 auto;width:100%;height:100%;overflow:hidden;pointer-events:none}
.gm-graph-track{position:absolute;top:0;bottom:0;width:2px;border-radius:0}
.gm-graph-continuation{flex:none;display:flex;flex-direction:column;align-items:stretch;align-self:stretch;overflow:hidden}
.gm-detail-row{display:flex;align-items:stretch}
.gm-detail-row-graph{padding:0 20px;gap:10px}
.gm-detail-row-graph .gm-detail{flex:1;min-width:0;margin:0 0 10px}
.gm-tree-list{padding:4px 0 24px}
.gm-tree-repo{margin:8px 16px 6px;border:.5px solid var(--dsw-alias-border-l1);border-radius:6px;overflow:hidden;background:var(--dsw-alias-bg-base)}
.gm-tree-head{display:flex;align-items:center;gap:8px;padding:7px 14px;cursor:pointer;outline:none;user-select:none;background:var(--dsw-alias-bg-layer-1);border-bottom:.5px solid var(--dsw-alias-border-l1)}
.gm-tree-repo-collapsed .gm-tree-head{border-bottom:0}
.gm-tree-head:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}
.gm-tree-head:focus-visible{box-shadow:inset 0 0 0 2px var(--dsw-alias-brand-primary)}
.gm-tree-name{flex:none;max-width:240px;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gm-tree-count{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.gm-tree-dirty{flex:none;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);color:var(--dsw-alias-state-warn-primary);border-radius:3px;padding:0 6px;font:inherit;font-size:10px;line-height:1.5;cursor:pointer}
.gm-tree-dirty:hover{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 18%,transparent)}
.gm-tree-body{padding:2px 0}
.gm-tree-body .gm-row{padding-left:14px;padding-right:14px}
.gm-tree-body .gm-detail-row-graph{padding-left:14px;padding-right:14px}
.gm-tree-empty{padding:12px 14px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.gm-rail{flex:none;width:3px;border-radius:2px;align-self:stretch;margin:3px 0}
.gm-main{flex:auto;min-width:0;display:flex;flex-direction:column;gap:1px}
.gm-line1{display:flex;align-items:baseline;gap:8px;min-width:0}
.gm-line2{display:flex;align-items:baseline;gap:10px;min-width:0;font-size:11px;color:var(--dsw-alias-label-secondary)}
.gm-repo{flex:none;max-width:180px;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gm-subject{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gm-branch{flex:none;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-brand-primary);font-size:11px}
.gm-refs{flex:none;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-brand-primary);font-size:11px;opacity:.85}
.gm-author{flex:none;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gm-time{flex:none;margin-left:auto;padding-left:8px;color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.gm-hash{flex:none;font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace);opacity:.85}
.gm-row-pending{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent)}
.gm-row-busy{flex:none;align-self:center;width:10px;height:10px;border:1.5px solid var(--dsw-alias-label-secondary);border-top-color:transparent;border-radius:50%;animation:gm-spin .8s linear infinite}
@keyframes gm-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.gm-row-busy{animation:none}}
.gm-merge{flex:none;font-size:10px;line-height:1.5;padding:0 5px;border-radius:3px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.gm-badge{flex:none;font-size:10px;line-height:1.5;padding:0 5px;border-radius:3px;border:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.gm-badge-head{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent)}
.gm-badge-remote{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,transparent)}
.gm-merge-block{margin:10px 0 0;border:.5px solid var(--dsw-alias-border-l1);border-radius:4px;background:var(--dsw-alias-bg-base);overflow:hidden}
.gm-merge-summary{padding:5px 10px;cursor:pointer;color:var(--dsw-alias-brand-primary);font-size:11px;user-select:none}
.gm-merge-list{margin:0;padding:0 10px 6px;list-style:none;max-height:220px;overflow:auto}
.gm-merge-item{display:flex;align-items:baseline;gap:8px;padding:1px 0;font-size:11px}
.gm-merge-date{flex:none;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.gm-merge-subject{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gm-merge-hash{flex:none;font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace);color:var(--dsw-alias-label-secondary);opacity:.85}
.gm-range{flex:none;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,4px);padding:4px 6px;outline:none;cursor:pointer}
.gm-detail{margin:0 20px 10px 33px;padding:10px 14px;border:.5px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.6}
.gm-detail-loading{color:var(--dsw-alias-label-secondary);min-height:56px;display:flex;align-items:center;justify-content:center}
.gm-detail-error{color:var(--dsw-alias-state-error-primary)}
.gm-detail-grid{display:grid;grid-template-columns:64px minmax(0,1fr);gap:3px 12px;align-items:baseline}
.gm-detail-key{color:var(--dsw-alias-label-secondary);font-size:11px}
.gm-detail-mono{font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace);font-size:11px;word-break:break-all;user-select:all}
.gm-detail-message{margin:10px 0 0;padding:8px 10px;background:var(--dsw-alias-bg-base);border-radius:4px;border:.5px solid var(--dsw-alias-border-l1);white-space:pre-wrap;word-break:break-word;font-family:inherit;font-size:12px;line-height:1.65;max-height:200px;overflow:auto}
.gm-detail-files-head{margin:12px 0 4px;color:var(--dsw-alias-label-secondary);font-size:11px}
.gm-detail-empty{color:var(--dsw-alias-label-secondary);font-size:11px}
.gm-detail-files{margin:0;padding:0;list-style:none;max-height:240px;overflow:auto}
.gm-file{display:flex;align-items:baseline;gap:8px;padding:1px 0;font-size:11px}
.gm-file-status{flex:none;width:16px;text-align:center;font-weight:600}
.gm-file-A{color:var(--dsw-alias-state-success-primary)}
.gm-file-D{color:var(--dsw-alias-state-error-primary)}
.gm-file-M,.gm-file-R{color:var(--dsw-alias-state-warn-primary)}
.gm-file-path{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace)}
.gm-file-open{border:0;background:0 0;padding:0;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
.gm-file-open:hover{color:var(--dsw-alias-brand-primary);text-decoration:underline}
.gm-file-num,.gm-file-del{flex:none;font-variant-numeric:tabular-nums;font-size:11px}
.gm-file-num{color:var(--dsw-alias-state-success-primary)}
.gm-file-del{color:var(--dsw-alias-state-error-primary)}
.gm-status{padding:28px 20px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.7}
.gm-status-error{color:var(--dsw-alias-state-error-primary)}
.gm-confirm{flex:none;display:flex;align-items:center;gap:10px;padding:8px 20px;border-bottom:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font-size:12px}
.gm-confirm-text{flex:auto;min-width:0;color:var(--dsw-alias-label-secondary);line-height:1.5}
.gm-confirm-error{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent)}
.gm-confirm-error .gm-confirm-text{color:var(--dsw-alias-state-error-primary)}
.gm-retry{margin-left:10px;font:inherit;font-size:11px;padding:1px 8px;border-radius:3px;border:.5px solid var(--dsw-alias-border-l1);background:0 0;color:var(--dsw-alias-brand-primary);cursor:pointer}
.gm-retry:hover{border-color:var(--dsw-alias-brand-primary)}
.gm-load-more{display:flex;justify-content:center;padding:12px 20px 20px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.gm-load-more-btn{font:inherit;font-size:12px;padding:4px 16px;border-radius:4px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-brand-primary);cursor:pointer}
.gm-load-more-btn:hover{border-color:var(--dsw-alias-brand-primary)}
.gm-load-more-btn:disabled{cursor:default;opacity:.6}
.gm-mode{flex:none;display:inline-flex;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,4px);overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.gm-mode-btn{border:0;background:0 0;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);padding:4px 11px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:5px;transition:background .12s ease,color .12s ease}
.gm-mode-btn+.gm-mode-btn{border-left:.5px solid var(--dsw-alias-border-l1)}
.gm-mode-btn:hover{color:var(--dsw-alias-label-primary)}
.gm-mode-btn[aria-selected=true]{background:color-mix(in srgb,var(--dsw-alias-label-primary) 15%,transparent);color:var(--dsw-alias-label-primary);font-weight:600}
.gm-mode-btn:focus-visible{outline:none;box-shadow:inset 0 0 0 2px var(--dsw-alias-brand-primary)}
.gm-mode-badge{font-size:10px;line-height:1.5;padding:0 5px;border-radius:3px;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);color:var(--dsw-alias-brand-primary);font-variant-numeric:tabular-nums}
.gm-summary{gap:8px;flex-wrap:wrap}
.gm-summary-part+.gm-summary-part::before{content:'·';margin-right:8px;opacity:.45}
.gm-summary-link{border:0;background:0 0;padding:0;font:inherit;font-size:12px;cursor:pointer;color:var(--dsw-alias-state-warn-primary);text-decoration:underline;text-underline-offset:2px}
.gm-summary-link:hover{color:var(--dsw-alias-label-primary)}
.gm-summary-link:focus-visible{outline:none;border-radius:2px;box-shadow:0 0 0 2px var(--dsw-alias-brand-primary)}
.gm-grow{flex:auto;min-width:0}
.gm-changes{padding:4px 16px 24px}
.gm-wt-repo{margin:6px 0 2px;border:.5px solid var(--dsw-alias-border-l1);border-radius:6px;overflow:hidden;background:var(--dsw-alias-bg-base)}
.gm-wt-head{display:flex;align-items:center;gap:8px;padding:6px 12px;cursor:pointer;outline:none;user-select:none;background:var(--dsw-alias-bg-layer-1)}
.gm-wt-head:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}
.gm-wt-head:focus-visible{box-shadow:inset 0 0 0 2px var(--dsw-alias-brand-primary)}
.gm-wt-name{flex:none;max-width:240px;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gm-wt-track{flex:none;display:inline-flex;gap:4px;font-size:10px;font-variant-numeric:tabular-nums}
.gm-wt-files{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.gm-wt-group{border-top:.5px solid var(--dsw-alias-border-l1)}
.gm-wt-group-title{display:flex;align-items:center;gap:6px;padding:4px 12px 3px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.gm-wt-group-count{flex:none;font-size:10px;line-height:1.5;padding:0 5px;border-radius:3px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l1);font-variant-numeric:tabular-nums}
.gm-wt-row{display:flex;align-items:baseline;gap:8px;padding:2px 12px 2px 24px;outline:none;cursor:pointer}
.gm-wt-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16))}
.gm-wt-row:focus-visible{box-shadow:inset 0 0 0 2px var(--dsw-alias-brand-primary)}
.gm-wt-row-disabled{cursor:default;opacity:.55}
.gm-wt-row-disabled:hover{background:0 0}
.gm-wt-status{flex:none;width:16px;text-align:center;font-weight:600;font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace)}
.gm-wt-status-A{color:var(--dsw-alias-state-success-primary)}
.gm-wt-status-D{color:var(--dsw-alias-state-error-primary)}
.gm-wt-status-M,.gm-wt-status-R,.gm-wt-status-U{color:var(--dsw-alias-state-warn-primary)}
.gm-wt-path{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace);font-size:11px}
.gm-wt-dir{color:var(--dsw-alias-label-secondary);opacity:.85}
.gm-wt-file{color:inherit}
.gm-wt-counts{flex:none;margin-left:auto;padding-left:8px;display:inline-flex;gap:6px;font-variant-numeric:tabular-nums;font-size:11px}
.gm-wt-add{color:var(--dsw-alias-state-success-primary)}
.gm-wt-del{color:var(--dsw-alias-state-error-primary)}
.gm-wt-bin{color:var(--dsw-alias-label-secondary)}
.gm-wt-empty{padding:24px 20px;color:var(--dsw-alias-label-secondary)}
.gm-wt-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent)}
.gm-wt-error .gm-wt-head{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent)}
.gm-wt-error .gm-wt-name{color:var(--dsw-alias-state-error-primary)}
.gm-wt-error-msg{padding:4px 12px 6px;font-size:11px;color:var(--dsw-alias-state-error-primary);word-break:break-word}
.gm-wt-note{padding:4px 12px 6px;font-size:11px;color:var(--dsw-alias-state-warn-primary)}
.gm-summary-filtered{min-width:76px;text-align:right;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
/* The Git log tab is a full-surface inspection view: while it is mounted the
   conversation composer is hidden so the timeline can use the whole height. The
   style tag lives inside this view, so it disappears when the user switches back
   to Chat or Trajectory. :has() keeps the rules scoped to the conversation that
   actually contains this view, so a second pane is never affected. */
[data-conversation-scroll]:has(.gm-root)>*:first-child,
[data-conversation-scroll]:has(.gm-root)>*:first-child>*:first-child{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
[data-conversation-scroll]:has(.gm-root) [data-composer-seat]{display:none!important}
@media (max-width:900px){.gm-author{display:none}}
@media (max-width:700px){.gm-branch{max-width:150px}.gm-refs{display:none}}
`

    /** 差异页签样式。 */
    const DIFF_STYLE = `
.gd-root{height:100%;min-height:0;display:flex;flex-direction:column;color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.5;box-sizing:border-box;background:var(--dsw-alias-bg-base)}
.gd-head{flex:none;display:flex;align-items:center;gap:8px;height:34px;padding:0 12px;border-bottom:.5px solid var(--dsw-alias-border-l1)}
.gd-name{flex:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.gd-add{flex:none;color:var(--dsw-alias-state-success-primary);font-variant-numeric:tabular-nums}
.gd-del{flex:none;color:var(--dsw-alias-state-error-primary);font-variant-numeric:tabular-nums}
.gd-body{flex:auto;min-height:0;overflow:auto;font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace);font-size:12px;line-height:1.55;padding-bottom:20px}
.gd-hunk{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);padding:2px 10px;white-space:pre;overflow:hidden;text-overflow:ellipsis;border-top:.5px solid var(--dsw-alias-border-l1);border-bottom:.5px solid var(--dsw-alias-border-l1);margin-top:6px}
.gd-gap{padding:2px 12px;color:var(--dsw-alias-label-secondary);opacity:.7;font-size:11px;text-align:center;background:var(--dsw-alias-bg-layer-1)}
.gd-row{display:flex;white-space:pre}
.gd-num{flex:none;width:46px;text-align:right;padding-right:8px;color:var(--dsw-alias-label-secondary);opacity:.55;user-select:none}
.gd-sign{flex:none;width:14px;text-align:center;user-select:none;opacity:.8}
.gd-text{flex:auto;min-width:0;padding-right:12px;white-space:pre-wrap;word-break:break-all}
.gd-add-row{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent)}
.gd-del-row{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent)}
.gd-add-row .gd-sign{color:var(--dsw-alias-state-success-primary)}
.gd-del-row .gd-sign{color:var(--dsw-alias-state-error-primary)}
.gd-status{padding:14px 12px;color:var(--dsw-alias-label-secondary);font-size:12px}
.gd-error{color:var(--dsw-alias-state-error-primary)}
.gd-scope{flex:none;font-size:10px;line-height:1.6;padding:0 6px;border-radius:3px;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);color:var(--dsw-alias-brand-primary);white-space:nowrap}
`

    /**
     * 把 ISO 时间转成浏览器本地时区的紧凑显示。
     * @param {string} iso ISO 8601 时间。
     */
    function formatTime(iso) {
      const date = new Date(iso || '')
      if (Number.isNaN(date.getTime())) return iso || ''
      const pad = (value) => String(value).padStart(2, '0')
      const sameYear = date.getFullYear() === new Date().getFullYear()
      return sameYear
        ? `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
        : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    /**
     * 渲染带占位符的文案。
     * @param {(key: string) => string} t 翻译函数。
     * @param {string} key 文案键。
     * @param {Record<string, string|number>} [values] 占位值。
     */
    function text(t, key, values) {
      let value = t(key)
      if (values === undefined) return value
      for (const name of Object.keys(values)) {
        value = value.split(`{${name}}`).join(String(values[name]))
      }
      return value
    }

    /**
     * 汇总 Host 的拉取响应：区分真正失败的仓库与扫描时被跳过的非仓库目录。
     * status 只会是 timeout / partial / ok 之一；网络或 HTTP 错误由调用方记为 error。
     * @param {{ timedOut?: boolean, results?: Array<{ name?: string, ok?: boolean, message?: string|null }> }} payload Host 响应。
     * @returns {{ status: string, count: number, okCount: number, failed: number, skipped: string[], failures: Array<{name: string, message: string}>, timedOut: boolean }}
     */
    function summarizeFetchReport(payload) {
      const results = Array.isArray(payload?.results) ? payload.results : []
      const failures = []
      const skipped = []
      let okCount = 0
      for (const item of results) {
        if (item === null || typeof item !== 'object') continue
        const name = typeof item.name === 'string' && item.name !== '' ? item.name : '?'
        if (item.ok === true) {
          okCount += 1
          continue
        }
        if (item.message === 'not-a-repository-root') {
          skipped.push(name)
          continue
        }
        failures.push({ name, message: typeof item.message === 'string' ? item.message : '' })
      }
      const timedOut = payload?.timedOut === true
      return {
        status: timedOut ? 'timeout' : failures.length > 0 ? 'partial' : 'ok',
        count: results.length,
        okCount,
        failed: failures.length,
        skipped,
        failures,
        timedOut,
      }
    }

    /**
     * 渲染拉取确认模态框：遮罩 + 居中卡片，明确展示仓库数量与只读语义。
     * @param {(key: string) => string} t 翻译函数。
     * @param {number} count 仓库数量。
     * @param {() => void} onConfirm 开始拉取。
     * @param {() => void} onCancel 取消。
     * @param {{ current: any }} [dialogRef] 指向对话框节点的 ref，供焦点陷阱使用。
     */
    function renderFetchConfirm(t, count, onConfirm, onCancel, dialogRef) {
      return h(
        'div',
        { className: 'gm-dialog-backdrop', onClick: onCancel },
        h(
          'div',
          {
            className: 'gm-dialog',
            ref: dialogRef,
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'gm-fetch-confirm-title',
            'aria-describedby': 'gm-fetch-confirm-text gm-fetch-confirm-note',
            onClick: (event) => event.stopPropagation(),
          },
          h('h2', { id: 'gm-fetch-confirm-title', className: 'gm-dialog-title' }, t('fetch.confirmTitle')),
          h('p', { id: 'gm-fetch-confirm-text', className: 'gm-dialog-text' }, text(t, 'fetch.confirm', { count })),
          h('p', { id: 'gm-fetch-confirm-note', className: 'gm-dialog-note' }, t('fetch.confirmNote')),
          h(
            'div',
            { className: 'gm-dialog-actions' },
            h('button', { type: 'button', className: 'gm-dialog-btn', onClick: onCancel }, t('fetch.confirmNo')),
            h(
              'button',
              {
                type: 'button',
                className: 'gm-dialog-btn gm-dialog-btn-primary',
                autoFocus: true,
                onClick: onConfirm,
              },
              t('fetch.confirmYes'),
            ),
          ),
        ),
      )
    }

    /**
     * 渲染拉取结果横幅：成功、部分失败、超时、失败都是可关闭的醒目浮层。
     * 失败明细按仓库展开，区分真正的 fetch 失败与扫描时跳过的非仓库目录。
     * @param {(key: string) => string} t 翻译函数。
     * @param {{ status: string, okCount?: number, failed?: number, skipped?: string[], failures?: Array<{name: string, message: string}>, timedOut?: boolean, message?: string }} report 拉取结果。
     * @param {() => void} onDismiss 关闭横幅。
     * @param {boolean} detailsOpen 失败明细是否展开。
     * @param {() => void} onToggleDetails 展开/收起失败明细。
     */
    function renderFetchToast(t, report, onDismiss, detailsOpen, onToggleDetails) {
      const status = report.status
      const failed = report.failed ?? 0
      const skipped = Array.isArray(report.skipped) ? report.skipped : []
      const failures = Array.isArray(report.failures) ? report.failures : []
      const timedOut = report.timedOut === true
      const title =
        status === 'error'
          ? t('fetch.errorTitle')
          : status === 'timeout'
            ? t('fetch.timeoutTitle')
            : status === 'partial'
              ? t('fetch.partialTitle')
              : t('fetch.doneTitle')
      const detail =
        status === 'error'
          ? text(t, 'fetch.error', { message: report.message ?? '' })
          : status === 'timeout'
            ? failed > 0
              ? text(t, 'fetch.timeoutWithFailures', { count: failed })
              : t('fetch.timedOut')
            : status === 'partial'
              ? text(t, 'fetch.partial', { count: failed })
              : text(t, 'fetch.ok', { count: report.okCount ?? 0 })
      const rows = []
      for (const failure of failures) {
        rows.push(
          h(
            'li',
            { className: 'gm-fetch-toast-detail', key: `f:${failure.name}` },
            h('span', { className: 'gm-fetch-toast-repo' }, failure.name),
            h(
              'span',
              { className: 'gm-fetch-toast-msg' },
              failure.message !== '' ? failure.message : t('fetch.unknownError'),
            ),
          ),
        )
      }
      for (const name of skipped) {
        rows.push(
          h(
            'li',
            { className: 'gm-fetch-toast-detail gm-fetch-toast-detail-skip', key: `s:${name}` },
            h('span', { className: 'gm-fetch-toast-repo' }, name),
            h('span', { className: 'gm-fetch-toast-msg' }, t('fetch.skippedRoot')),
          ),
        )
      }
      if (timedOut) {
        rows.push(
          h(
            'li',
            { className: 'gm-fetch-toast-detail gm-fetch-toast-detail-timeout', key: 'timeout' },
            h('span', { className: 'gm-fetch-toast-msg' }, t('fetch.untriedNote')),
          ),
        )
      }
      return h(
        'div',
        {
          className: `gm-fetch-toast gm-fetch-toast-${status}`,
          role: status === 'ok' ? 'status' : 'alert',
          'data-gm-fetch-report': status,
        },
        h('span', { className: 'gm-fetch-toast-icon' }, status === 'ok' ? h(CheckGlyph) : h(AlertGlyph)),
        h(
          'div',
          { className: 'gm-fetch-toast-body' },
          h('div', { className: 'gm-fetch-toast-title' }, title),
          h('div', { className: 'gm-fetch-toast-text' }, detail),
          rows.length === 0
            ? null
            : h(
                'button',
                {
                  type: 'button',
                  className: 'gm-fetch-toast-more',
                  'aria-expanded': detailsOpen ? 'true' : 'false',
                  onClick: onToggleDetails,
                },
                detailsOpen ? t('fetch.hideDetails') : text(t, 'fetch.details', { count: rows.length }),
              ),
          rows.length === 0 || !detailsOpen
            ? null
            : h('ul', { className: 'gm-fetch-toast-details' }, rows),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'gm-fetch-toast-close',
            title: t('fetch.dismiss'),
            'aria-label': t('fetch.dismiss'),
            onClick: onDismiss,
          },
          '×',
        ),
      )
    }

    /** 生成插入对话输入框的提交引用标记，发送后由 UserText 渲染成胶囊。 */
    function commitReference(commit) {
      const short = typeof commit.short === 'string' && commit.short !== ''
        ? commit.short
        : String(commit.hash ?? '').slice(0, 8)
      return `[commit:${encodeURIComponent(commit.repo)}@${short}]\n`
    }

    /** 提交引用标记的正则；仓库名允许 URL 编码后出现 `]`、空格或 `@`。 */
    const COMMIT_REFERENCE_PATTERN = /\[commit:([^\]\s]+?)@([0-9a-fA-F]{4,64})\]/g

    /** 提交操作菜单的 DOM id，供提交行的 aria-controls 引用。 */
    const COMMIT_MENU_ID = 'git-multirepo-commit-menu'

    /** UserText 规则：把 `[commit:repo@hash]` 标记解析成行内节点。 */
    const COMMIT_REFERENCE_RULE = {
      id: 'git-commit',
      order: 40,
      match(text, from) {
        COMMIT_REFERENCE_PATTERN.lastIndex = from
        for (let match = COMMIT_REFERENCE_PATTERN.exec(text); match !== null; match = COMMIT_REFERENCE_PATTERN.exec(text)) {
          let repo = match[1]
          try {
            repo = decodeURIComponent(match[1])
          } catch {
            // 保持原样：非法编码由渲染器显示为原始标记内容。
          }
          return {
            id: 'git-commit',
            start: match.index,
            end: match.index + match[0].length,
            data: { repo, hash: match[2] },
          }
        }
        return undefined
      },
    }

    /** 行内提交引用胶囊；草稿编辑器里若未做节点渲染，则显示原始标记。 */
    function CommitReference({ node, raw }) {
      const repo = typeof node?.data?.repo === 'string' ? node.data.repo : ''
      const hash = typeof node?.data?.hash === 'string' ? node.data.hash : ''
      return h(
        'span',
        {
          className: 'gm-commit-chip',
          title: typeof raw === 'string' ? raw : `${repo}@${hash}`,
        },
        h('span', { className: 'gm-commit-chip-dot' }),
        h('span', { className: 'gm-commit-chip-repo' }, repo),
        h('span', { className: 'gm-commit-chip-hash' }, hash.slice(0, 8)),
      )
    }

    /** 提交引用胶囊的全局样式：它在 Chat 视图里渲染，不能依赖 Git 视图的 STYLE。 */
    const COMMIT_CHIP_STYLE = `
.gm-commit-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border:.5px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:.92em;line-height:1.5;white-space:nowrap;vertical-align:baseline}
.gm-commit-chip-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:none}
.gm-commit-chip-repo{font-weight:600;max-width:220px;overflow:hidden;text-overflow:ellipsis}
.gm-commit-chip-hash{font-family:var(--dsh-code-font-family,ui-monospace,SFMono-Regular,Consolas,monospace);color:var(--dsw-alias-label-secondary);font-size:.92em}
`

    /** 拉取图标。 */
    function FetchGlyph() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true, fill: 'none' },
        h('path', {
          d: 'M8 2.2v7m0 0 2.6-2.6M8 9.2 5.4 6.6M2.6 10.6v1.3a1.5 1.5 0 0 0 1.5 1.5h7.8a1.5 1.5 0 0 0 1.5-1.5v-1.3',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /** 成功状态图标。 */
    function CheckGlyph() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true, fill: 'none' },
        h('path', {
          d: 'm3.5 8.4 3 3 6-6.2',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /** 警告/失败状态图标。 */
    function AlertGlyph() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true, fill: 'none' },
        h('path', {
          d: 'M8 2.2 1.8 13.4h12.4z',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinejoin: 'round',
        }),
        h('path', { d: 'M8 6.2v3.2', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 11.6, r: 0.8, fill: 'currentColor' }),
      )
    }

    /** 回到 HEAD 图标。 */
    function TargetGlyph() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true, fill: 'none' },
        h('circle', { cx: 8, cy: 8, r: 4.2, stroke: 'currentColor', strokeWidth: 1.2 }),
        h('path', {
          d: 'M8 1.6v2.4M8 12v2.4M1.6 8h2.4M12 8h2.4',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
        }),
      )
    }

    /** 折叠指示图标。 */
    function CaretGlyph({ collapsed }) {
      return h(
        'svg',
        { viewBox: '0 0 12 12', width: 12, height: 12, className: 'gm-caret', 'aria-hidden': true },
        h('path', {
          d: collapsed ? 'M4.2 2.6 7.6 6l-3.4 3.4' : 'M2.6 4.2 6 7.6l3.4-3.4',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /** 回到顶部图标。 */
    function TopGlyph() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true, fill: 'none' },
        h('path', {
          d: 'M8 13V4.4M8 4.4 4.6 7.8M8 4.4l3.4 3.4M3 2.4h10',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /** 刷新图标。 */
    function RefreshGlyph() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true, fill: 'none' },
        h('path', {
          d: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.6V6h-3.4',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /**
     * 过滤引用标签，去掉与分支来源重复的项。
     * @param {string} refs git 的 %D 输出。
     * @param {string} source 已显示的分支来源。
     */
    function extraRefs(refs, source) {
      if (refs === '') return ''
      return refs
        .split(',')
        .map((item) => item.trim().replace(/^HEAD -> /, ''))
        .filter((item) => item !== '' && item !== source && item !== `origin/${source}`)
        .join(', ')
    }

    /** 工作区状态缓存：切回视图时先用旧数据渲染，再后台刷新。 */
    const stateCache = new Map()
    /** 工作区改动缓存：切模式或重挂载时先用旧数据渲染。 */
    const changesCache = new Map()
    /** 提交详情缓存：重复展开同一条提交不再请求。 */
    const detailCache = new Map()
    /** 状态缓存条目上限。 */
    const STATE_CACHE_LIMIT = 4
    /** 工作区改动缓存条目上限。 */
    const CHANGES_CACHE_LIMIT = 4
    /** 详情缓存条目上限。 */
    const DETAIL_CACHE_LIMIT = 120

    /**
     * 写入有上限的缓存，超出时淘汰最旧的条目。
     * @param {Map<string, unknown>} cache 目标缓存。
     * @param {string} key 键。
     * @param {unknown} value 值。
     * @param {number} limit 条目上限。
     */
    function remember(cache, key, value, limit) {
      cache.set(key, value)
      while (cache.size > limit) {
        const oldest = cache.keys().next().value
        if (oldest === undefined) break
        cache.delete(oldest)
      }
    }

    /**
     * 写入有上限的对象状态，按插入顺序淘汰最早的详情。
     * @param {Record<string, unknown>} record 目标状态对象。
     * @param {string} key 条目键。
     * @param {unknown} value 条目值。
     * @param {number} limit 条目上限。
     * @returns {Record<string, unknown>} 新状态对象。
     */
    function rememberRecord(record, key, value, limit) {
      const next = { ...record, [key]: value }
      const keys = Object.keys(next)
      while (keys.length > limit) {
        const oldest = keys.shift()
        if (oldest !== undefined) delete next[oldest]
      }
      return next
    }

    /**
     * 判断提交引用是否指向当前 HEAD，包括 detached HEAD。
     * @param {string} refs git 的 %D 输出。
     */
    function isHeadRef(refs) {
      return refs
        .split(',')
        .map((item) => item.trim())
        .some((item) => item === 'HEAD' || item.startsWith('HEAD -> '))
    }

    /* ==================== 1. 提交树拓扑与布局引擎 (纯数据) ==================== */

    const GRAPH_HASH_PATTERN = /^[0-9a-f]{4,64}$/i

    /**
     * 规范化父提交哈希列表（去重并保留先后顺序）。
     * @param {any} commit 提交对象。
     * @returns {string[]} 小写父哈希列表。
     */
    function normalizeParents(commit) {
      if (!Array.isArray(commit?.parents)) return []
      const seen = new Set()
      const parents = []
      for (const raw of commit.parents) {
        if (typeof raw !== 'string' || !GRAPH_HASH_PATTERN.test(raw)) continue
        const normalized = raw.toLowerCase()
        if (seen.has(normalized)) continue
        seen.add(normalized)
        parents.push(normalized)
      }
      return parents
    }

    /**
     * 对单仓库提交窗口做稳定拓扑保序：保证任何已加载的子提交都出现在父提交之前，
     * 同时尽量维持原有的时间/git-log 相对顺序。
     * @param {Array<{ hash?: string, parents?: string[] }>} commits 同仓库提交列表。
     * @returns {Array<{ hash?: string, parents?: string[] }>} 拓扑安全的提交列表。
     */
    function topoOrderCommits(commits) {
      if (!Array.isArray(commits) || commits.length <= 1) return commits ?? []
      const indexByHash = new Map()
      const hashes = commits.map((commit, index) => {
        const hash = typeof commit?.hash === 'string' ? commit.hash.toLowerCase() : ''
        if (hash !== '' && !indexByHash.has(hash)) indexByHash.set(hash, index)
        return hash
      })

      // 快速检查：绝大多数来自 git log --date-order 的单仓列表已经严格满足拓扑序。
      let alreadyValid = true
      for (let index = 0; index < commits.length && alreadyValid; index += 1) {
        const parents = normalizeParents(commits[index])
        for (const parent of parents) {
          const parentIndex = indexByHash.get(parent)
          if (parentIndex !== undefined && parentIndex <= index) {
            alreadyValid = false
            break
          }
        }
      }
      if (alreadyValid) return commits

      const inDegree = new Array(commits.length).fill(0)
      const parentIndicesList = new Array(commits.length)
      for (let index = 0; index < commits.length; index += 1) {
        const parents = normalizeParents(commits[index])
        const targets = []
        for (const parent of parents) {
          const parentIndex = indexByHash.get(parent)
          if (parentIndex !== undefined && parentIndex !== index) {
            targets.push(parentIndex)
            inDegree[parentIndex] += 1
          }
        }
        parentIndicesList[index] = targets
      }

      const ready = []
      for (let index = 0; index < commits.length; index += 1) {
        if (inDegree[index] === 0) ready.push(index)
      }
      const ordered = []
      const emitted = new Array(commits.length).fill(false)
      while (ready.length > 0) {
        // 取原始下标最靠前的就绪提交，最大程度保留原有顺序。
        let bestPos = 0
        for (let pos = 1; pos < ready.length; pos += 1) {
          if (ready[pos] < ready[bestPos]) bestPos = pos
        }
        const current = ready[bestPos]
        ready.splice(bestPos, 1)
        if (emitted[current]) continue
        emitted[current] = true
        ordered.push(commits[current])
        for (const parentIndex of parentIndicesList[current]) {
          inDegree[parentIndex] -= 1
          if (inDegree[parentIndex] === 0 && !emitted[parentIndex]) ready.push(parentIndex)
        }
      }
      // 异常数据存在环时按原序兜底，不丢失任何提交。
      if (ordered.length < commits.length) {
        for (let index = 0; index < commits.length; index += 1) {
          if (!emitted[index]) ordered.push(commits[index])
        }
      }
      return ordered
    }

    /**
     * 为新分叉挑选一条尽量不与相邻活跃泳道撞色的颜色下标。
     * @param {Array<{ colorIndex: number } | null>} lanes 当前活跃泳道。
     * @param {number} targetLane 新泳道下标。
     * @param {number} [avoidColor] 需要避开的颜色（例如分叉来源主线色）。
     */
    function pickTrackColor(lanes, targetLane, avoidColor = -1) {
      const neighborColors = new Set()
      if (avoidColor >= 0) neighborColors.add(avoidColor)
      for (const offset of [-1, 1]) {
        const neighbor = lanes[targetLane + offset]
        if (neighbor !== null && neighbor !== undefined) neighborColors.add(neighbor.colorIndex)
      }
      const usedCount = new Array(PALETTE.length).fill(0)
      for (const slot of lanes) {
        if (slot !== null && slot !== undefined) usedCount[slot.colorIndex % PALETTE.length] += 1
      }
      let bestColor = (targetLane + 1) % PALETTE.length
      let bestScore = Infinity
      for (let index = 0; index < PALETTE.length; index += 1) {
        const colorIndex = (targetLane + index) % PALETTE.length
        const score = usedCount[colorIndex] * 10 + (neighborColors.has(colorIndex) ? 100 : 0)
        if (score < bestScore) {
          bestScore = score
          bestColor = colorIndex
          if (score === 0) break
        }
      }
      return bestColor
    }

    /**
     * 找一个尽量与刚汇聚线不冲突的空闲列，用于分配新分支出口。
     * @param {Array<any>} lanes 当前泳道列表。
     * @param {Set<number>} avoidIncoming 本行已有顶部来线的空闲槽位。
     * @param {number} minLane 首选最低列号。
     */
    function findFreeLane(lanes, avoidIncoming, minLane = 0) {
      for (let index = minLane; index < lanes.length; index += 1) {
        if (lanes[index] === null && !avoidIncoming.has(index)) return index
      }
      for (let index = 0; index < minLane; index += 1) {
        if (lanes[index] === null && !avoidIncoming.has(index)) return index
      }
      for (let index = 0; index < lanes.length; index += 1) {
        if (lanes[index] === null) return index
      }
      return lanes.length
    }

    /**
     * 基于边模型计算单仓库提交树布局：
     * - 颜色绑定逻辑轨道而非物理列，分支换列不断色；
     * - 先提取纯直通边，再释放汇聚槽并分配出边，杜绝槽位复用误连；
     * - 识别超出当前加载窗口的父提交，用短虚线收尾并立刻释放列空间。
     * @param {Array<{ hash?: string, parents?: string[] }>} commits 拓扑有序提交列表。
     * @returns {{ rows: Array<any>, maxLanes: number, indexByHash: Map<string, number> }}
     */
    function buildCommitGraph(commits) {
      const ordered = topoOrderCommits(commits)
      const loadedHashes = new Set()
      const indexByHash = new Map()
      for (let index = 0; index < ordered.length; index += 1) {
        const hash = typeof ordered[index]?.hash === 'string' ? ordered[index].hash.toLowerCase() : ''
        if (hash === '') continue
        loadedHashes.add(hash)
        if (!indexByHash.has(hash)) indexByHash.set(hash, index)
      }

      const rows = []
      const lanes = []
      let nextTrackId = 1
      let maxLanes = 1

      for (const commit of ordered) {
        const hash = typeof commit?.hash === 'string' ? commit.hash.toLowerCase() : ''
        if (hash === '') continue

        const matching = []
        for (let index = 0; index < lanes.length; index += 1) {
          if (lanes[index]?.hash === hash) matching.push(index)
        }

        let nodeLane
        let nodeTrack
        let hasNodeTop = false
        const incoming = []
        const justMergedFrom = new Set()

        if (matching.length > 0) {
          nodeLane = matching[0]
          nodeTrack = lanes[nodeLane]
          hasNodeTop = true
          for (const fromLane of matching.slice(1)) {
            const track = lanes[fromLane]
            incoming.push({ fromLane, toLane: nodeLane, colorIndex: track.colorIndex })
            lanes[fromLane] = null
            justMergedFrom.add(fromLane)
          }
        } else {
          nodeLane = findFreeLane(lanes, justMergedFrom, 0)
          const colorIndex = pickTrackColor(lanes, nodeLane)
          nodeTrack = { hash, trackId: nextTrackId++, colorIndex }
          if (nodeLane >= lanes.length) lanes.push(nodeTrack)
          else lanes[nodeLane] = nodeTrack
        }

        // 必须在分配 parents 之前统计纯直通线，避免刚清空的槽位被新分支复用成“直通误连”。
        const passThrough = []
        for (let index = 0; index < lanes.length; index += 1) {
          if (index === nodeLane) continue
          const slot = lanes[index]
          if (slot !== null && slot !== undefined) {
            passThrough.push({ lane: index, colorIndex: slot.colorIndex })
          }
        }

        const topLanes = passThrough.slice()
        if (hasNodeTop) topLanes.push({ lane: nodeLane, colorIndex: nodeTrack.colorIndex })
        for (const edge of incoming) {
          topLanes.push({ lane: edge.fromLane, colorIndex: edge.colorIndex })
        }

        const parents = normalizeParents(commit)
        const outgoing = []

        if (parents.length === 0) {
          lanes[nodeLane] = null
        } else {
          const firstParent = parents[0]
          if (!loadedHashes.has(firstParent)) {
            lanes[nodeLane] = null
            outgoing.push({
              fromLane: nodeLane,
              toLane: nodeLane,
              colorIndex: nodeTrack.colorIndex,
              missingParent: true,
            })
          } else {
            const existing = lanes.findIndex((slot, index) => index !== nodeLane && slot?.hash === firstParent)
            if (existing !== -1) {
              // 主干/目标父提交已在另一列直通下来：当前线优雅弯回该列并释放自身。
              lanes[nodeLane] = null
              outgoing.push({
                fromLane: nodeLane,
                toLane: existing,
                colorIndex: nodeTrack.colorIndex,
                missingParent: false,
              })
            } else {
              lanes[nodeLane] = { hash: firstParent, trackId: nodeTrack.trackId, colorIndex: nodeTrack.colorIndex }
              outgoing.push({
                fromLane: nodeLane,
                toLane: nodeLane,
                colorIndex: nodeTrack.colorIndex,
                missingParent: false,
              })
            }
          }

          for (const extraParent of parents.slice(1)) {
            if (!loadedHashes.has(extraParent)) {
              const stubLane = Math.min(findFreeLane(lanes, justMergedFrom, nodeLane + 1), GRAPH_MAX_LANES - 1)
              const stubColor = pickTrackColor(lanes, stubLane, nodeTrack.colorIndex)
              outgoing.push({
                fromLane: nodeLane,
                toLane: stubLane === nodeLane ? nodeLane : stubLane,
                colorIndex: stubColor,
                missingParent: true,
              })
              continue
            }
            const existing = lanes.findIndex((slot) => slot?.hash === extraParent)
            if (existing !== -1) {
              if (existing !== nodeLane) {
                outgoing.push({
                  fromLane: nodeLane,
                  toLane: existing,
                  colorIndex: lanes[existing].colorIndex,
                  missingParent: false,
                })
              }
              continue
            }
            const targetLane = findFreeLane(lanes, justMergedFrom, nodeLane + 1)
            const branchColor = pickTrackColor(lanes, targetLane, nodeTrack.colorIndex)
            const branchTrack = { hash: extraParent, trackId: nextTrackId++, colorIndex: branchColor }
            if (targetLane >= lanes.length) lanes.push(branchTrack)
            else lanes[targetLane] = branchTrack
            outgoing.push({
              fromLane: nodeLane,
              toLane: targetLane,
              colorIndex: branchColor,
              missingParent: false,
            })
          }
        }

        while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop()

        const afterLanes = []
        for (let index = 0; index < lanes.length; index += 1) {
          const slot = lanes[index]
          if (slot !== null && slot !== undefined) {
            afterLanes.push({ lane: index, colorIndex: slot.colorIndex })
          }
        }

        let rowMaxLane = nodeLane + 1
        for (const item of topLanes) rowMaxLane = Math.max(rowMaxLane, item.lane + 1)
        for (const item of afterLanes) rowMaxLane = Math.max(rowMaxLane, item.lane + 1)
        for (const edge of outgoing) rowMaxLane = Math.max(rowMaxLane, edge.toLane + 1)
        maxLanes = Math.max(maxLanes, rowMaxLane)

        rows.push({
          hash,
          nodeLane,
          nodeColorIndex: nodeTrack.colorIndex,
          hasNodeTop,
          passThrough,
          incoming,
          outgoing,
          topLanes,
          afterLanes,
          parents,
        })
      }

      return { rows, maxLanes, indexByHash }
    }

    /**
     * 读取持久化的视图模式；非法值（含存储不可用）回落「提交历史」。
     * @returns {'history' | 'changes'} 视图模式。
     */
    function readViewMode() {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(VIEW_MODE_KEY)
          if (raw === 'history' || raw === 'changes') return raw
        }
      } catch {
        // 隐私模式读不到本地存储时使用默认模式。
      }
      return 'history'
    }

    /**
     * 读取持久化的历史展示布局；非法值（含存储不可用）默认「提交树」。
     * @returns {'tree' | 'timeline'} 历史展示模式。
     */
    function readHistoryLayout() {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(HISTORY_LAYOUT_KEY)
          if (raw === 'tree' || raw === 'timeline') return raw
        }
      } catch {
        // 隐私模式读不到本地存储时使用默认模式。
      }
      return 'tree'
    }

    /** 差异页签参数持久化键：DSH 只持久化页签的 contentId/title，不持久化 navigation.params。 */
    const TAB_PARAMS_KEY = 'dsh-git-multirepo:tab-params:v1'
    /** 最多记住多少个差异页签的定位参数。 */
    const TAB_PARAMS_LIMIT = 100
    /** 单个差异页签最多渲染的 diff 行数（服务端上限 5000，这里再兜一层）。 */
    const DIFF_RENDER_LIMIT = 3000
    /** 提交详情里最多渲染的文件条目数（服务端上限 500）。 */
    const FILES_RENDER_LIMIT = 500

    /**
     * 记住一个差异页签的定位参数，供同源页面重载后恢复
     * （桌面端冷启动换随机端口时 origin 变化，本地存储无法跨 origin，属已知限制）。
     * @param {string} contentId 页签持久化 id。
     * @param {{ repo: string, hash?: string, file: string, scope?: string }} params 定位参数。
     */
    function rememberTabParams(contentId, params) {
      if (contentId === '' || typeof localStorage === 'undefined') return
      try {
        const raw = localStorage.getItem(TAB_PARAMS_KEY)
        const parsed = raw === null ? {} : JSON.parse(raw)
        const map = typeof parsed === 'object' && parsed !== null ? parsed : {}
        map[contentId] = params
        const keys = Object.keys(map)
        while (keys.length > TAB_PARAMS_LIMIT) {
          const oldest = keys.shift()
          if (oldest !== undefined) delete map[oldest]
        }
        localStorage.setItem(TAB_PARAMS_KEY, JSON.stringify(map))
      } catch {
        // 隐私模式或存储配额不足时放弃持久化；页签重开时仍会显示缺参提示。
      }
    }

    /**
     * 读取一个差异页签记住的定位参数。
     * @param {string} contentId 页签持久化 id。
     * @returns {{ repo: string, hash?: string, file: string, scope?: string } | undefined} 定位参数。
     */
    function recallTabParams(contentId) {
      if (contentId === '' || typeof localStorage === 'undefined') return undefined
      try {
        const raw = localStorage.getItem(TAB_PARAMS_KEY)
        if (raw === null) return undefined
        const parsed = JSON.parse(raw)
        if (typeof parsed !== 'object' || parsed === null) return undefined
        const params = parsed[contentId]
        return typeof params === 'object' && params !== null ? params : undefined
      } catch {
        return undefined
      }
    }

    /** Empty navigation parameters are also used by the host on restoration. */
    function tabParams(tab) {
      const params = tab.navigation?.params
      if (params !== null && typeof params === 'object' && Object.keys(params).length > 0) return params
      const contentId = typeof tab.contentId === 'string' ? tab.contentId : ''
      return recallTabParams(contentId) ?? {}
    }

    /**
     * 按仓库路径稳定分配配色，避免重扫/新增仓库后颜色整体位移。
     * @param {string} value 仓库路径或名字。
     */
    function paletteIndex(value) {
      let hash = 0
      for (let index = 0; index < value.length; index += 1) {
        hash = (hash * 31 + value.charCodeAt(index)) >>> 0
      }
      return hash % PALETTE.length
    }

    /** 服务端错误码到文案键的映射。 */
    const ERROR_CODE_KEYS = {
      'outside-workspace': 'error.outsideWorkspace',
      'invalid-root': 'error.invalidRoot',
      'invalid-repo': 'error.invalidRepo',
      'invalid-hash': 'error.invalidHash',
      'invalid-file': 'error.invalidFile',
      'fetch-in-progress': 'error.fetchInProgress',
      'commit-not-found': 'error.commitNotFound',
      'patch-not-found': 'error.patchNotFound',
      'unsupported-object-format': 'error.unsupportedObjectFormat',
      'repository-boundary': 'error.repositoryBoundary',
      'unsafe-config': 'error.unsafeConfig',
      'offline-object-missing': 'error.offlineObjectMissing',
      'resource-limit': 'error.resourceLimit',
      busy: 'error.busy',
      'unsupported-git-version': 'error.unsupportedGitVersion',
      'request-cancelled': 'error.requestCancelled',
      'request-failed': 'error.requestFailed',
    }

    /**
     * 把一个失败响应转换成可读文案：优先按服务端错误码本地化，否则回退到 HTTP 状态。
     * @param {Response} response 失败响应。
     * @param {(key: string) => string} t 翻译函数。
     */
    async function failureMessage(response, t) {
      let code = ''
      try {
        const body = await response.clone().json()
        if (typeof body?.error === 'string') code = body.error
      } catch {
        // 非 JSON 响应按 HTTP 状态兜底。
      }
      const key = ERROR_CODE_KEYS[code]
      if (key !== undefined) return t(key)
      return text(t, 'error.http', { status: response.status })
    }

    /**
     * 计算一条提交应显示的分支标注。
     * @param {any} commit 提交记录。
     * @param {any} repo 所属仓库信息。
     * @param {boolean} allBranches 是否「所有分支」模式。
     */
    function branchLabel(commit, repo, allBranches) {
      if (!allBranches) return repo === undefined ? '' : repo.branch || ''
      const source = commit.source ?? ''
      if (source === '' || source === 'HEAD') return ''
      if (source.startsWith('refs/remotes/')) return source.slice('refs/remotes/'.length)
      if (source.startsWith('refs/heads/')) return source.slice('refs/heads/'.length)
      if (source.startsWith('refs/tags/')) return `tag:${source.slice('refs/tags/'.length)}`
      return source
    }

    /**
     * 差异页签类型定义。
     * @param {(key: string) => string} t 翻译函数。
     */
    function diffDefinition(t) {
      return {
        id: DIFF_ID,
        kind: DIFF_KIND,
        priority: 'builtin',
        multiple: true,
        title: () => t('diff.title'),
      }
    }

    /**
     * 解析 hunk 头里的新旧起始行号与行数。
     * @param {string} header hunk 头。
     */
    function hunkInfo(header) {
      const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(header)
      if (match === null) return { oldLine: 1, oldCount: 0, newLine: 1, newCount: 0 }
      return {
        oldLine: Number(match[1]),
        oldCount: match[2] === undefined ? 1 : Number(match[2]),
        newLine: Number(match[3]),
        newCount: match[4] === undefined ? 1 : Number(match[4]),
      }
    }

    /**
     * 构造差异页签组件：提交 patch 与工作区改动（scope）共用同一种页签。
     * @param {(key: string) => string} t 翻译函数。
     */
    function createDiffView(t) {
      /** 单个文件在一次提交或某类工作区改动中的 unified diff。 */
      return function DiffView({ useTabInfo }) {
        const { tab } = useTabInfo()
        const contentId = typeof tab.contentId === 'string' ? tab.contentId : ''
        // 同源页面重载后 DSH 不恢复 navigation.params，用本地记住的定位参数兜底。
        const params = tabParams(tab)
        const repo = typeof params.repo === 'string' ? params.repo : ''
        const hash = typeof params.hash === 'string' ? params.hash : ''
        const file = typeof params.file === 'string' ? params.file : ''
        // 工作区差异页签用 scope 定位，没有提交 hash；旧页签参数没有合法 scope，仍走提交 patch。
        const scope = WORKTREE_SCOPES.includes(params.scope) ? params.scope : ''
        const isWorktree = scope !== ''
        const [state, setState] = useState({ status: 'loading' })

        useEffect(() => {
          if (contentId === '' || repo === '' || file === '') return
          if (isWorktree) rememberTabParams(contentId, { repo, scope, file })
          else if (hash !== '') rememberTabParams(contentId, { repo, hash, file })
        }, [contentId, repo, hash, file, scope])

        useEffect(() => {
          if (repo === '' || file === '' || (!isWorktree && hash === '')) {
            setState({ status: 'error', message: t('diff.missingParams') })
            return undefined
          }
          const controller = new AbortController()
          setState({ status: 'loading' })
          const query = isWorktree
            ? new URLSearchParams({ repo, scope, file })
            : new URLSearchParams({ repo, hash, file })
          fetch(`${isWorktree ? WORKTREE_DIFF_URL : PATCH_URL}?${query.toString()}`, { signal: controller.signal })
            .then(async (response) => {
              if (!response.ok) throw new Error(await failureMessage(response, t))
              return response.json()
            })
            .then((data) => {
              if (!controller.signal.aborted) setState({ status: 'ready', data })
            })
            .catch((error) => {
              if (controller.signal.aborted) return
              setState({
                status: 'error',
                message: error instanceof Error ? error.message : String(error),
              })
            })
          return () => controller.abort()
        }, [repo, hash, file, scope])

        const hasAdditions = state.status === 'ready' && typeof state.data.additions === 'number'
        const hasDeletions =
          state.status === 'ready' && scope !== 'untracked' && typeof state.data.deletions === 'number'
        const head = h(
          'div',
          { className: 'gd-head' },
          h('span', { className: 'gd-name', title: file }, file),
          isWorktree ? h('span', { className: 'gd-scope' }, t(WORKTREE_SCOPE_KEYS[scope])) : null,
          hasAdditions ? h('span', { className: 'gd-add' }, `+${state.data.additions}`) : null,
          hasDeletions ? h('span', { className: 'gd-del' }, `−${state.data.deletions}`) : null,
        )

        if (state.status !== 'ready') {
          return h(
            'div',
            { className: 'gd-root' },
            h('style', null, DIFF_STYLE),
            head,
            h(
              'div',
              { className: state.status === 'error' ? 'gd-status gd-error' : 'gd-status' },
              state.status === 'error' ? text(t, 'diff.error', { message: state.message }) : t('diff.loading'),
            ),
          )
        }

        const data = state.data
        const hunks = Array.isArray(data.hunks) ? data.hunks : []
        const rows = []
        let previousOldEnd = 0
        let rendered = 0
        let renderTruncated = false
        for (const hunk of hunks) {
          if (renderTruncated) break
          const info = hunkInfo(hunk.header)
          if (previousOldEnd > 0 && info.oldLine > previousOldEnd) {
            rows.push(
              h(
                'div',
                { className: 'gd-gap', key: `g${rows.length}` },
                text(t, 'diff.gap', { count: info.oldLine - previousOldEnd }),
              ),
            )
          }
          rows.push(h('div', { className: 'gd-hunk', key: `h${rows.length}` }, hunk.header))
          let oldLine = info.oldLine
          let newLine = info.newLine
          const lines = Array.isArray(hunk.lines) ? hunk.lines : []
          for (const line of lines) {
            if (rendered >= DIFF_RENDER_LIMIT) {
              renderTruncated = true
              break
            }
            let number
            if (line.type === 'add') {
              number = newLine
              newLine += 1
            } else if (line.type === 'del') {
              number = oldLine
              oldLine += 1
            } else {
              number = newLine
              oldLine += 1
              newLine += 1
            }
            rows.push(
              h(
                'div',
                { className: `gd-row gd-${line.type}-row`, key: `l${rows.length}` },
                h('span', { className: 'gd-num' }, String(number)),
                h('span', { className: 'gd-sign' }, line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '),
                h('span', { className: 'gd-text' }, line.text),
              ),
            )
            rendered += 1
          }
          previousOldEnd = info.oldLine + info.oldCount
        }

        // 无法预览的差异原因优先展示（二进制/过大/符号链接），工作区差异用改动文案。
        const notice = data.tooLarge
          ? t('changes.tooLarge')
          : data.symbolicLink
            ? t('changes.symbolicLink')
            : data.binary
              ? t(isWorktree ? 'changes.binary' : 'diff.binary')
              : ''
        const truncated = data.truncated || renderTruncated
        let body
        if (rows.length === 0) {
          body = h(
            'div',
            { className: 'gd-status' },
            notice !== '' ? notice : t(isWorktree ? 'changes.diffEmpty' : 'diff.empty'),
          )
        } else body = h('div', { className: 'gd-body' }, rows)

        return h(
          'div',
          { className: 'gd-root' },
          h('style', null, DIFF_STYLE),
          head,
          notice !== '' && rows.length > 0 ? h('div', { className: 'gd-status' }, notice) : null,
          truncated ? h('div', { className: 'gd-status' }, t('diff.truncated')) : null,
          body,
        )
      }
    }

    /** 差异页签的标题：文件名。 */
    function DiffTitle({ useTabInfo }) {
      const { tab } = useTabInfo()
      const params = tabParams(tab)
      const file = typeof params.file === 'string' ? params.file : ''
      const name = file.split(/[/\\]/).pop() ?? ''
      return h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name)
    }

    /* ==================== 2. 独立界面绘制层 (Pure UI Renderers) ==================== */

    /**
     * 绘制自适应高度的垂直轨道层：用于行高大于 42px 时的上下补齐，
     * 以及提交详情展开时在详情左侧继续延伸提交树。
     */
    function renderGraphTrackLayer(lanes, maxVisibleLanes, className, keyPrefix) {
      const tracks = []
      if (Array.isArray(lanes)) {
        for (const item of lanes) {
          if (item.lane >= maxVisibleLanes) continue
          const x = item.lane * GRAPH_LANE_WIDTH + GRAPH_LANE_WIDTH / 2
          const color = PALETTE[item.colorIndex % PALETTE.length]
          tracks.push(
            h('span', {
              key: `${keyPrefix}-t-${item.lane}`,
              className: 'gm-graph-track',
              style: { left: `${x - 1}px`, background: color },
            }),
          )
        }
      }
      return h('span', { key: keyPrefix, className, 'aria-hidden': 'true' }, tracks)
    }

    /**
     * 绘制一行提交树节点与连接曲线（中心 42px SVG + 上下自适应延展轨道）。
     * @param {any} row buildCommitGraph 生成的行布局。
     * @param {number} width 槽位总宽度（px）。
     * @param {number} laneCount 最大泳道数。
     * @param {{ isHead?: boolean, isMerge?: boolean, isRemote?: boolean }} [options] 节点视觉修饰。
     */
    function renderCommitGraphCell(row, width, laneCount, options = {}) {
      const height = GRAPH_ROW_HEIGHT
      const centerY = height / 2
      const count = Math.max(Math.min(laneCount, GRAPH_MAX_LANES), row.nodeLane + 1)
      const laneX = (index) => index * GRAPH_LANE_WIDTH + GRAPH_LANE_WIDTH / 2
      const colorOf = (colorIndex) => PALETTE[colorIndex % PALETTE.length]
      const svgNodes = []

      for (const item of row.passThrough) {
        if (item.lane >= count) continue
        const x = laneX(item.lane)
        svgNodes.push(
          h('path', {
            key: `pass-${item.lane}`,
            d: `M ${x} 0 L ${x} ${height}`,
            stroke: colorOf(item.colorIndex),
            strokeWidth: 2,
            fill: 'none',
          }),
        )
      }

      if (row.hasNodeTop && row.nodeLane < count) {
        const nx = laneX(row.nodeLane)
        svgNodes.push(
          h('path', {
            key: `node-in-${row.nodeLane}`,
            d: `M ${nx} 0 L ${nx} ${centerY}`,
            stroke: colorOf(row.nodeColorIndex),
            strokeWidth: 2,
            fill: 'none',
          }),
        )
      }

      for (let idx = 0; idx < row.incoming.length; idx += 1) {
        const edge = row.incoming[idx]
        if (edge.fromLane >= count || edge.toLane >= count) continue
        const fx = laneX(edge.fromLane)
        const tx = laneX(edge.toLane)
        svgNodes.push(
          h('path', {
            key: `in-curve-${idx}-${edge.fromLane}`,
            d: `M ${fx} 0 C ${fx} 12 ${tx} 9 ${tx} ${centerY}`,
            stroke: colorOf(edge.colorIndex),
            strokeWidth: 2,
            fill: 'none',
          }),
        )
      }

      for (let idx = 0; idx < row.outgoing.length; idx += 1) {
        const edge = row.outgoing[idx]
        if (edge.fromLane >= count || edge.toLane >= count) continue
        const fx = laneX(edge.fromLane)
        const tx = laneX(edge.toLane)
        const stroke = colorOf(edge.colorIndex)
        const dashed = edge.missingParent === true
        if (edge.fromLane === edge.toLane) {
          svgNodes.push(
            h('path', {
              key: `out-line-${idx}`,
              d: `M ${fx} ${centerY} L ${fx} ${dashed ? height - 4 : height}`,
              stroke,
              strokeWidth: 2,
              fill: 'none',
              strokeDasharray: dashed ? '2.5 2.5' : undefined,
              opacity: dashed ? 0.65 : undefined,
            }),
          )
        } else {
          svgNodes.push(
            h('path', {
              key: `out-curve-${idx}-${edge.toLane}`,
              d: dashed
                ? `M ${fx} ${centerY} C ${fx} ${centerY + 10} ${tx} ${height - 12} ${tx} ${height - 4}`
                : `M ${fx} ${centerY} C ${fx} ${centerY + 12} ${tx} ${height - 8} ${tx} ${height}`,
              stroke,
              strokeWidth: 2,
              fill: 'none',
              strokeDasharray: dashed ? '2.5 2.5' : undefined,
              opacity: dashed ? 0.65 : undefined,
            }),
          )
        }
      }

      if (row.nodeLane < count) {
        const nx = laneX(row.nodeLane)
        const nodeColor = colorOf(row.nodeColorIndex)
        const halo = 'var(--dsw-alias-bg-base, #1a1a1a)'
        if (options.isHead === true) {
          svgNodes.push(
            h('circle', {
              key: 'node-head-ring',
              cx: nx,
              cy: centerY,
              r: 5.8,
              fill: 'none',
              stroke: nodeColor,
              strokeWidth: 1.4,
              opacity: 0.55,
            }),
          )
          svgNodes.push(
            h('circle', {
              key: 'node-dot',
              cx: nx,
              cy: centerY,
              r: 3.6,
              fill: nodeColor,
              stroke: halo,
              strokeWidth: 1.4,
            }),
          )
        } else if (options.isMerge === true) {
          svgNodes.push(
            h('circle', {
              key: 'node-dot',
              cx: nx,
              cy: centerY,
              r: 3.8,
              fill: halo,
              stroke: nodeColor,
              strokeWidth: 2,
            }),
          )
        } else if (options.isRemote === true) {
          svgNodes.push(
            h('circle', {
              key: 'node-dot',
              cx: nx,
              cy: centerY,
              r: 3.5,
              fill: halo,
              stroke: nodeColor,
              strokeWidth: 1.8,
              strokeDasharray: '2 1.5',
            }),
          )
        } else {
          svgNodes.push(
            h('circle', {
              key: 'node-dot',
              cx: nx,
              cy: centerY,
              r: 3.6,
              fill: nodeColor,
              stroke: halo,
              strokeWidth: 1.4,
            }),
          )
        }
      }

      return [
        renderGraphTrackLayer(row.topLanes, count, 'gm-graph-ext gm-graph-ext-top', 'top'),
        h(
          'svg',
          {
            key: 'core',
            className: 'gm-graph-core',
            width,
            height,
            viewBox: `0 0 ${width} ${height}`,
            'aria-hidden': 'true',
            focusable: 'false',
          },
          svgNodes,
        ),
        renderGraphTrackLayer(row.afterLanes, count, 'gm-graph-ext gm-graph-ext-bottom', 'bottom'),
      ]
    }

    /** 绘制提交详情面板左侧的贯穿轨道，保证展开详情时提交树不断裂。 */
    function renderCommitGraphContinuation(row, width, laneCount) {
      const count = row === null ? 0 : Math.max(Math.min(laneCount, GRAPH_MAX_LANES), row.nodeLane + 1)
      return h(
        'div',
        { className: 'gm-graph-continuation', style: { width: `${width}px` }, 'aria-hidden': 'true', key: 'cont' },
        row === null ? null : renderGraphTrackLayer(row.afterLanes, count, 'gm-graph-ext gm-graph-ext-full', 'full'),
      )
    }

    /** 绘制单条提交的展开详情面板；处于树布局且存在槽位宽度时左侧伴随贯穿轨道。 */
    function renderCommitDetailPanel({
      t,
      commit,
      detailKey,
      entry,
      graphRow,
      graphWidth,
      graphLaneCount,
      repoPath,
      onRetry,
      onOpenDiff,
    }) {
      let card
      if (entry === undefined || entry.status === 'loading') {
        card = h('div', { className: 'gm-detail gm-detail-loading', key: `${detailKey}#card` }, t('detail.loading'))
      } else if (entry.status === 'error') {
        card = h(
          'div',
          { className: 'gm-detail gm-detail-error', key: `${detailKey}#card` },
          h('span', null, text(t, 'detail.error', { message: entry.message })),
          h(
            'button',
            {
              type: 'button',
              className: 'gm-retry',
              onClick: (event) => {
                event.stopPropagation()
                onRetry(detailKey, commit)
              },
            },
            t('detail.retry'),
          ),
        )
      } else {
        const info = entry.data
        const cells = []
        const field = (label, value, mono) => {
          cells.push(h('span', { className: 'gm-detail-key', key: `${label}#k` }, label))
          cells.push(h('span', { className: mono ? 'gm-detail-mono' : undefined, key: `${label}#v` }, value))
        }
        field(t('detail.hash'), info.hash, true)
        field(t('detail.author'), `${info.author.name} <${info.author.email}>`)
        field(t('detail.authorDate'), info.author.date)
        if (info.committer.date !== info.author.date) {
          field(t('detail.commitDate'), info.committer.date)
        }
        if (info.committer.name !== info.author.name || info.committer.email !== info.author.email) {
          field(t('detail.committer'), `${info.committer.name} <${info.committer.email}>`)
        }
        if (info.refs !== '') field(t('detail.refs'), info.refs)
        if (info.parents.length > 0) {
          field(t('detail.parents'), info.parents.map((value) => value.slice(0, 10)).join('  '), true)
        }
        field(
          t('detail.stat'),
          text(t, 'detail.statValue', {
            files: info.stat.files,
            insertions: info.stat.insertions,
            deletions: info.stat.deletions,
          }),
        )

        const message = info.body === '' ? info.subject : `${info.subject}\n\n${info.body}`
        card = h(
          'div',
          { className: 'gm-detail', key: `${detailKey}#card` },
          h('div', { className: 'gm-detail-grid' }, cells),
          h('pre', { className: 'gm-detail-message' }, message),
          info.merge === null || info.merge === undefined
            ? null
            : h(
                'details',
                { className: 'gm-merge-block' },
                h(
                  'summary',
                  { className: 'gm-merge-summary' },
                  info.merge.truncated
                    ? `${text(t, 'detail.mergeIntroduced', { count: info.merge.introduced.length })} (${t('detail.mergeTruncated')})`
                    : text(t, 'detail.mergeIntroduced', { count: info.merge.introduced.length }),
                ),
                info.merge.introduced.length === 0
                  ? h('div', { className: 'gm-detail-empty' }, t('detail.mergeNone'))
                  : h(
                      'ul',
                      { className: 'gm-merge-list' },
                      info.merge.introduced.map((item) =>
                        h(
                          'li',
                          { className: 'gm-merge-item', key: item.hash },
                          h('span', { className: 'gm-merge-date' }, formatTime(item.committerDate || item.date)),
                          h('span', { className: 'gm-merge-subject', title: item.subject }, item.subject),
                          h('span', { className: 'gm-merge-hash' }, item.short),
                        ),
                      ),
                    ),
              ),
          h('div', { className: 'gm-detail-files-head' }, t('detail.files')),
          info.files.length === 0
            ? h(
                'div',
                { className: 'gm-detail-empty' },
                info.filesTruncated ? text(t, 'detail.filesTruncated', { count: 0 }) : t('detail.noFiles'),
              )
            : h(
                'ul',
                { className: 'gm-detail-files' },
                [
                  ...info.files.slice(0, FILES_RENDER_LIMIT).map((file) =>
                    h(
                      'li',
                      { className: 'gm-file', key: file.path },
                      h(
                        'span',
                        { className: `gm-file-status gm-file-${file.status.charAt(0)}`, title: file.status },
                        file.status.charAt(0),
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'gm-file-path gm-file-open',
                          title: t('diff.open'),
                          onClick: (event) => {
                            event.stopPropagation()
                            onOpenDiff(repoPath, commit.hash, file.path)
                          },
                        },
                        file.path,
                      ),
                      h('span', { className: 'gm-file-num' }, file.insertions === null ? 'bin' : `+${file.insertions}`),
                      h('span', { className: 'gm-file-del' }, file.deletions === null ? '' : `−${file.deletions}`),
                    ),
                  ),
                  info.filesTruncated === true || info.files.length > FILES_RENDER_LIMIT
                    ? h(
                        'li',
                        { className: 'gm-detail-empty', key: 'files-truncated' },
                        text(t, 'detail.filesTruncated', {
                          count: Math.min(info.files.length, FILES_RENDER_LIMIT),
                        }),
                      )
                    : null,
                ].filter(Boolean),
              ),
        )
      }

      if (graphWidth > 0) {
        return h(
          'div',
          { className: 'gm-detail-row gm-detail-row-graph', key: `${detailKey}#d` },
          renderCommitGraphContinuation(graphRow, graphWidth, graphLaneCount),
          card,
        )
      }
      return h('div', { className: 'gm-detail-row', key: `${detailKey}#d` }, card)
    }

    /** 绘制单条提交行（包含树槽位或仓库色条、主信息及可选的详情面板）。 */
    function renderCommitRowItem({
      t,
      commit,
      detailKey,
      expanded,
      pending,
      menuOpen,
      color,
      source,
      refs,
      hasGraphGutter,
      graphRow,
      graphWidth,
      graphLaneCount,
      showRepoLabel,
      showRemoteBadge,
      detailEntry,
      repoPath,
      onToggle,
      onOpenMenu,
      onRetryDetail,
      onOpenDiff,
    }) {
      const head = isHeadRef(commit.refs)
      const isRemote = commit.remoteOnly === true
      const isMerge = commit.parentCount > 1
      const activate = () => onToggle(commit)

      return h(
        'div',
        { className: 'gm-item', key: detailKey },
        h(
          'div',
          {
            className: [
              'gm-row',
              hasGraphGutter ? 'gm-row-graph' : '',
              expanded ? 'gm-row-open' : '',
              pending ? 'gm-row-pending' : '',
              isRemote ? 'gm-row-remote' : '',
            ]
              .filter(Boolean)
              .join(' '),
            role: 'button',
            tabIndex: 0,
            'aria-expanded': menuOpen ? true : expanded,
            'aria-busy': pending ? 'true' : undefined,
            'aria-haspopup': 'menu',
            'aria-controls': menuOpen ? COMMIT_MENU_ID : undefined,
            title: `${isRemote ? t('badge.remoteHint') : t('detail.expand')} · ${t('chat.menuHint')}`,
            onClick: activate,
            onKeyDown: (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                activate()
                return
              }
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                event.preventDefault()
                const rect =
                  typeof event.currentTarget?.getBoundingClientRect === 'function'
                    ? event.currentTarget.getBoundingClientRect()
                    : null
                onOpenMenu(commit, detailKey, event.currentTarget ?? null, rect === null ? 0 : rect.left + 8, rect === null ? 0 : rect.bottom + 4)
              }
            },
            onContextMenu: (event) => {
              event.preventDefault()
              event.stopPropagation()
              onOpenMenu(
                commit,
                detailKey,
                event.currentTarget ?? null,
                Number.isFinite(event.clientX) ? event.clientX : 0,
                Number.isFinite(event.clientY) ? event.clientY : 0,
              )
            },
            'data-gm-repo': commit.repo,
            'data-gm-head': head ? 'true' : undefined,
          },
          !hasGraphGutter
            ? null
            : h(
                'span',
                { className: 'gm-graph', style: { width: `${graphWidth}px` }, 'aria-hidden': 'true' },
                graphRow === null
                  ? null
                  : renderCommitGraphCell(graphRow, graphWidth, graphLaneCount, {
                      isHead: head,
                      isMerge,
                      isRemote,
                    }),
              ),
          showRepoLabel ? h('span', { className: 'gm-rail', style: { background: color } }) : null,
          h(
            'div',
            { className: 'gm-main' },
            h(
              'div',
              { className: 'gm-line1' },
              showRepoLabel ? h('span', { className: 'gm-repo', style: { color }, title: commit.repo }, commit.repo) : null,
              h('span', { className: 'gm-subject' }, commit.subject),
              h(
                'span',
                {
                  className: 'gm-time',
                  title: `${t('detail.authorDate')} ${commit.date} / ${t('detail.commitDate')} ${commit.committerDate}`,
                },
                formatTime(commit.committerDate || commit.date),
              ),
            ),
            h(
              'div',
              { className: 'gm-line2' },
              source === '' ? null : h('span', { className: 'gm-branch', title: source }, source),
              head ? h('span', { className: 'gm-badge gm-badge-head', title: t('badge.headHint') }, t('badge.head')) : null,
              showRemoteBadge && isRemote
                ? h('span', { className: 'gm-badge gm-badge-remote', title: t('badge.remoteHint') }, t('badge.remote'))
                : null,
              isMerge
                ? h('span', { className: 'gm-merge', title: text(t, 'detail.merge', { count: commit.parentCount }) }, 'merge')
                : null,
              refs === '' ? null : h('span', { className: 'gm-refs', title: commit.refs }, refs),
              h('span', { className: 'gm-author', title: commit.author }, commit.author),
              h('span', { className: 'gm-hash', title: commit.hash }, commit.short),
              pending
                ? h('span', {
                    className: 'gm-row-busy',
                    key: 'busy',
                    title: t('detail.loading'),
                    'aria-label': t('detail.loading'),
                  })
                : null,
            ),
          ),
        ),
        expanded
          ? renderCommitDetailPanel({
              t,
              commit,
              detailKey,
              entry: detailEntry,
              graphRow,
              graphWidth: hasGraphGutter ? graphWidth : 0,
              graphLaneCount,
              repoPath,
              onRetry: onRetryDetail,
              onOpenDiff,
            })
          : null,
      )
    }

    /** 绘制分页底部区域（加载更多 / 全部已加载）。 */
    function renderLoadMoreFooter({ t, canLoadMore, noMoreCommits, loading, onLoadMore }) {
      if (!canLoadMore && !noMoreCommits) return null
      return h(
        'div',
        { className: 'gm-load-more', key: 'load-more' },
        noMoreCommits
          ? t('list.allLoaded')
          : h(
              'button',
              {
                type: 'button',
                className: 'gm-load-more-btn',
                'data-gm-load-more': 'true',
                disabled: loading,
                onClick: onLoadMore,
              },
              loading ? t('list.loadingMore') : t('list.loadMore'),
            ),
      )
    }

    /**
     * 绘制「时间线」模式的历史视图：按时间混排所有仓库的提交，专注跨仓库时间对比。
     */
    function renderTimelineHistory({
      t,
      visible,
      allBranches,
      collapsedRemote,
      collapsedLocal,
      onToggleRemote,
      onToggleLocal,
      canLoadMore,
      noMoreCommits,
      loading,
      onLoadMore,
      listRef,
      onScroll,
      buildRow,
    }) {
      const items = []
      if (visible.remote.length > 0) {
        items.push(
          h(
            'button',
            {
              type: 'button',
              className: 'gm-section gm-section-remote',
              key: 'sec-remote',
              'aria-expanded': !collapsedRemote,
              onClick: onToggleRemote,
            },
            h(CaretGlyph, { collapsed: collapsedRemote }),
            text(t, 'section.remote', { count: visible.remote.length }),
          ),
        )
        if (!collapsedRemote) {
          for (const commit of visible.remote) items.push(buildRow(commit, null))
        }
      }
      if (visible.local.length > 0) {
        items.push(
          h(
            'button',
            {
              type: 'button',
              className: 'gm-section gm-section-local',
              key: 'sec-local',
              'aria-expanded': !collapsedLocal,
              onClick: onToggleLocal,
            },
            h(CaretGlyph, { collapsed: collapsedLocal }),
            allBranches ? t('section.all') : t('section.local'),
          ),
        )
        if (!collapsedLocal) {
          for (const commit of visible.local) items.push(buildRow(commit, null))
        }
      }
      const footer = items.length > 0 ? renderLoadMoreFooter({ t, canLoadMore, noMoreCommits, loading, onLoadMore }) : null
      if (footer !== null) items.push(footer)

      if (items.length === 0) {
        return h('div', { className: 'gm-status', 'data-gm-state': 'no-match' }, t('state.noMatch'))
      }
      return h('div', { className: 'gm-list', 'data-gm-count': items.length, ref: listRef, onScroll }, items)
    }

    /**
     * 绘制「按仓库提交树」模式的历史视图：
     * - 单仓库工作区直接铺开整棵提交树，省去外层卡片框与重复仓库名；
     * - 多仓库工作区按仓库分组卡片渲染，每个仓库拥有独立、连续、互不干扰的分支拓扑树。
     */
    function renderRepoTreeHistory({
      t,
      repoGroups,
      singleRepoWorkspace,
      collapsedTreeRepos,
      onToggleTreeRepo,
      onOpenChanges,
      colors,
      canLoadMore,
      noMoreCommits,
      loading,
      onLoadMore,
      listRef,
      onScroll,
      buildRow,
    }) {
      const totalMatched = repoGroups.reduce((sum, group) => sum + group.commits.length, 0)
      if (repoGroups.length === 0) {
        return h('div', { className: 'gm-status', 'data-gm-state': 'no-match' }, t('state.noMatch'))
      }

      if (singleRepoWorkspace && repoGroups.length === 1) {
        const group = repoGroups[0]
        if (group.commits.length === 0) {
          return h('div', { className: 'gm-status', 'data-gm-state': 'no-match' }, t('state.noMatch'))
        }
        const items = group.commits.map((commit) => buildRow(commit, group.graph))
        const footer = renderLoadMoreFooter({ t, canLoadMore, noMoreCommits, loading, onLoadMore })
        if (footer !== null) items.push(footer)
        return h('div', { className: 'gm-list', 'data-gm-count': items.length, ref: listRef, onScroll }, items)
      }

      const nodes = []
      const collapsedKeys = new Set(collapsedTreeRepos)
      for (const group of repoGroups) {
        const repo = group.repo
        const repoKey = repo.path ?? repo.name
        const collapsed = collapsedKeys.has(repoKey)
        const color = colors.get(repo.name) ?? PALETTE[0]
        const upstream = repo.upstream
        const repoError = typeof repo.error === 'string' && repo.error !== ''

        const headChildren = [
          h(CaretGlyph, { key: 'caret', collapsed }),
          h('span', { className: 'gm-chip-dot', key: 'dot', style: { background: color } }),
          h('span', { className: 'gm-tree-name', key: 'name', title: repo.name }, repo.name),
        ]
        if (typeof repo.branch === 'string' && repo.branch !== '') {
          headChildren.push(h('span', { className: 'gm-branch', key: 'branch', title: repo.branch }, repo.branch))
        }
        headChildren.push(h('span', { className: 'gm-grow', key: 'grow' }))
        if (upstream !== null && upstream !== undefined) {
          headChildren.push(
            h(
              'span',
              { className: 'gm-wt-track', key: 'track' },
              upstream.ahead > 0
                ? h(
                    'span',
                    { className: 'gm-up', title: text(t, 'upstream.ahead', { count: upstream.ahead }) },
                    `↑${upstream.ahead}`,
                  )
                : null,
              upstream.behind > 0
                ? h(
                    'span',
                    { className: 'gm-down', title: text(t, 'upstream.behind', { count: upstream.behind }) },
                    `↓${upstream.behind}`,
                  )
                : null,
            ),
          )
        }
        if (repo.dirty === true) {
          headChildren.push(
            h(
              'button',
              {
                type: 'button',
                className: 'gm-tree-dirty',
                key: 'dirty',
                title: t('tree.dirtyHint'),
                onClick: (event) => {
                  event.stopPropagation()
                  onOpenChanges()
                },
              },
              t('tree.dirty'),
            ),
          )
        }
        headChildren.push(
          h(
            'span',
            { className: 'gm-tree-count', key: 'count' },
            text(t, 'tree.repoCommits', { count: group.commits.length }),
          ),
        )

        nodes.push(
          h(
            'div',
            {
              className: collapsed ? 'gm-tree-repo gm-tree-repo-collapsed' : 'gm-tree-repo',
              key: repoKey,
              'data-gm-tree-repo': repo.name,
            },
            h(
              'div',
              {
                className: 'gm-tree-head',
                role: 'button',
                tabIndex: 0,
                'aria-expanded': !collapsed,
                title: typeof repo.path === 'string' ? repo.path : repo.name,
                onClick: () => onToggleTreeRepo(repoKey),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onToggleTreeRepo(repoKey)
                  }
                },
              },
              headChildren,
            ),
            collapsed
              ? null
              : h(
                  'div',
                  { className: 'gm-tree-body' },
                  repoError
                    ? h('div', { className: 'gm-wt-error-msg' }, `${t('repo.error')}: ${repo.error}`)
                    : null,
                  group.commits.length === 0
                    ? repoError
                      ? null
                      : h('div', { className: 'gm-tree-empty' }, t('state.noMatch'))
                    : group.commits.map((commit) => buildRow(commit, group.graph)),
                ),
          ),
        )
      }

      if (totalMatched > 0) {
        const footer = renderLoadMoreFooter({ t, canLoadMore, noMoreCommits, loading, onLoadMore })
        if (footer !== null) nodes.push(footer)
      }
      return h(
        'div',
        { className: 'gm-list gm-tree-list', 'data-gm-count': totalMatched, ref: listRef, onScroll },
        nodes,
      )
    }

    /** 绘制顶部工具栏。 */
    function renderToolbarView({
      t,
      mode,
      historyLayout,
      allBranches,
      changesBadge,
      loading,
      changesLoading,
      fetching,
      hasCommits,
      fetchButtonElRef,
      onSwitchMode,
      onSwitchHistoryLayout,
      onSetAllBranches,
      onFetch,
      onGotoHead,
      onGotoTop,
      onRefresh,
    }) {
      const modeSeg = h(
        'div',
        { className: 'gm-mode', role: 'tablist', 'aria-label': t('mode.hint'), key: 'mode-seg' },
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            className: 'gm-mode-btn',
            'aria-selected': mode === 'history',
            'data-gm-mode': 'history',
            title: t('mode.historyHint'),
            onClick: () => onSwitchMode('history'),
          },
          t('mode.history'),
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            className: 'gm-mode-btn',
            'aria-selected': mode === 'changes',
            'data-gm-mode': 'changes',
            title: t('mode.changesHint'),
            onClick: () => onSwitchMode('changes'),
          },
          t('mode.changes'),
          changesBadge === null ? null : h('span', { className: 'gm-mode-badge' }, String(changesBadge)),
        ),
      )

      const layoutSeg = h(
        'div',
        { className: 'gm-seg', role: 'group', key: 'layout-seg', 'aria-label': t('layout.hint') },
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': historyLayout === 'tree',
            'data-gm-history-layout': 'tree',
            title: t('layout.treeHint'),
            onClick: () => onSwitchHistoryLayout('tree'),
          },
          t('layout.tree'),
        ),
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': historyLayout === 'timeline',
            'data-gm-history-layout': 'timeline',
            title: t('layout.timelineHint'),
            onClick: () => onSwitchHistoryLayout('timeline'),
          },
          t('layout.timeline'),
        ),
      )

      const branchSeg = h(
        'div',
        {
          className: 'gm-seg',
          role: 'group',
          key: 'branch-seg',
          title: allBranches ? t('branch.allHint') : t('branch.currentHint'),
        },
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': !allBranches,
            title: t('branch.currentHint'),
            onClick: () => onSetAllBranches(false),
          },
          t('branch.current'),
        ),
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': allBranches,
            title: t('branch.allHint'),
            onClick: () => onSetAllBranches(true),
          },
          t('branch.all'),
        ),
      )

      const fetchButton = h(
        'button',
        {
          type: 'button',
          className: 'gm-tool',
          key: 'fetch',
          ref: fetchButtonElRef,
          title: t('action.fetchHint'),
          'aria-busy': fetching,
          disabled: loading || fetching,
          onClick: onFetch,
        },
        h(FetchGlyph),
        fetching ? t('action.fetching') : t('action.fetch'),
      )

      const gotoHeadButton = h(
        'button',
        {
          type: 'button',
          className: 'gm-tool',
          key: 'goto-head',
          title: hasCommits ? t('action.gotoHead') : t('action.gotoHeadMissing'),
          disabled: !hasCommits,
          onClick: onGotoHead,
        },
        h(TargetGlyph),
        t('action.gotoHead'),
      )

      const gotoTopButton = h(
        'button',
        {
          type: 'button',
          className: 'gm-tool',
          key: 'goto-top',
          title: t('action.gotoTop'),
          onClick: onGotoTop,
        },
        h(TopGlyph),
        t('action.gotoTop'),
      )

      const refreshButton = h(
        'button',
        {
          type: 'button',
          className: 'gm-tool',
          key: 'refresh',
          title: mode === 'changes' ? t('changes.refreshHint') : t('action.refresh'),
          disabled: (mode === 'history' && loading) || (mode === 'changes' && changesLoading),
          onClick: onRefresh,
        },
        h(RefreshGlyph),
        t('action.refresh'),
      )

      const children = [
        h('div', { className: 'gm-heading', key: 'heading' }, h('span', { className: 'gm-heading-text' }, t('title'))),
        modeSeg,
        h('div', { className: 'gm-spacer', key: 'spacer' }),
      ]
      if (mode === 'history') children.push(layoutSeg, branchSeg, fetchButton, gotoHeadButton, gotoTopButton)
      children.push(refreshButton)
      return h('div', { className: 'gm-toolbar' }, children)
    }

    /** 绘制仓库筛选 Chip 条。 */
    function renderRepoChipsView({ t, repos, activeHiddenRepos, colors, isChanges, changeRepoFiles, onToggleRepo, onShowAll }) {
      if (repos.length === 0) return null
      return h(
        'div',
        { className: 'gm-chips' },
        repos.map((repo) => {
          const shown = !activeHiddenRepos.includes(repo.name)
          const repoError = typeof repo.error === 'string' && repo.error !== ''
          const tone = repoError
            ? ' gm-chip-error'
            : isChanges
              ? changeRepoFiles(repo) > 0
                ? ' gm-chip-dirty'
                : ''
              : repo.dirty === null || repo.dirty === undefined
                ? ' gm-chip-unknown'
                : repo.dirty
                  ? ' gm-chip-dirty'
                  : ''
          return h(
            'button',
            {
              type: 'button',
              className: `gm-chip${tone}`,
              key: repo.path ?? repo.name,
              'aria-pressed': shown,
              title: repoError ? `${repo.name} · ${t('repo.error')}: ${repo.error}` : `${repo.name} · ${repo.branch ?? ''}`,
              onClick: () => onToggleRepo(repo.name),
            },
            h('span', { className: 'gm-chip-dot', style: { background: colors.get(repo.name) ?? PALETTE[0] } }),
            repo.name,
            repo.upstream === null || repo.upstream === undefined
              ? null
              : h(
                  'span',
                  { className: 'gm-chip-track' },
                  repo.upstream.ahead > 0
                    ? h(
                        'span',
                        { className: 'gm-up', title: text(t, 'upstream.ahead', { count: repo.upstream.ahead }) },
                        `↑${repo.upstream.ahead}`,
                      )
                    : null,
                  repo.upstream.behind > 0
                    ? h(
                        'span',
                        { className: 'gm-down', title: text(t, 'upstream.behind', { count: repo.upstream.behind }) },
                        `↓${repo.upstream.behind}`,
                      )
                    : null,
                ),
          )
        }),
        activeHiddenRepos.length === 0
          ? null
          : h('button', { type: 'button', className: 'gm-chip', onClick: onShowAll }, t('chip.showAll')),
      )
    }

    /** 绘制提交历史汇总与右侧筛选栏。 */
    function renderHistoryBarView({
      t,
      data,
      repos,
      dirtyCount,
      activeHiddenRepos,
      loading,
      timeRange,
      query,
      shownCount,
      onSwitchChanges,
      onTimeRangeChange,
      onQueryChange,
    }) {
      const unknownStatusCount = repos.filter(
        (repo) => repo.dirty === null || repo.dirty === undefined || (typeof repo.error === 'string' && repo.error !== ''),
      ).length
      const summaryParts = [
        h('span', { className: 'gm-summary-part', key: 'repos' }, text(t, 'summary.repos', { count: repos.length })),
        h('span', { className: 'gm-summary-part', key: 'commits' }, text(t, 'summary.commits', { count: data?.total ?? 0 })),
      ]
      if (unknownStatusCount > 0) {
        summaryParts.push(
          h('span', { className: 'gm-summary-part', key: 'unknown' }, text(t, 'summary.unknown', { count: unknownStatusCount })),
        )
      } else if (dirtyCount === 0) {
        summaryParts.push(h('span', { className: 'gm-summary-part', key: 'clean' }, t('summary.clean')))
      } else {
        summaryParts.push(
          h(
            'button',
            {
              type: 'button',
              className: 'gm-summary-part gm-summary-link',
              key: 'dirty',
              role: 'button',
              tabIndex: 0,
              title: t('mode.changesHint'),
              'data-gm-dirty-link': 'true',
              onClick: onSwitchChanges,
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSwitchChanges()
                }
              },
            },
            text(t, 'summary.dirty', { count: dirtyCount }),
          ),
        )
      }

      return h(
        'div',
        { className: 'gm-bar' },
        h('div', { className: 'gm-meta gm-summary' }, data === null ? null : summaryParts),
        activeHiddenRepos.length > 0
          ? h('span', { className: 'gm-meta' }, text(t, 'summary.hidden', { count: activeHiddenRepos.length }))
          : null,
        data?.reposTruncated === true ? h('span', { className: 'gm-meta gm-meta-warn' }, t('state.reposTruncated')) : null,
        (data?.reposSkipped ?? 0) > 0
          ? h('span', { className: 'gm-meta gm-meta-warn' }, text(t, 'state.reposSkipped', { count: data.reposSkipped }))
          : null,
        data?.truncated === true ? h('span', { className: 'gm-meta gm-meta-warn' }, t('state.truncated')) : null,
        loading && data !== null ? h('span', { className: 'gm-meta' }, t('state.loading')) : null,
        h(
          'div',
          { className: 'gm-bar-right' },
          h(
            'select',
            {
              className: 'gm-range',
              value: timeRange,
              'aria-label': t('range.label'),
              title: t('range.label'),
              onChange: (event) => onTimeRangeChange(event.currentTarget.value),
            },
            h('option', { value: 'all', key: 'all' }, t('range.all')),
            h('option', { value: 'today', key: 'today' }, t('range.today')),
            h('option', { value: '3d', key: '3d' }, t('range.3d')),
            h('option', { value: '7d', key: '7d' }, t('range.7d')),
          ),
          query.trim() === ''
            ? null
            : h('span', { className: 'gm-meta gm-summary-filtered' }, text(t, 'summary.filtered', { count: shownCount })),
          h(
            'div',
            { className: 'gm-search' },
            h('input', {
              type: 'search',
              value: query,
              placeholder: t('filter.placeholder'),
              'aria-label': t('filter.placeholder'),
              onChange: (event) => onQueryChange(event.currentTarget.value),
            }),
          ),
        ),
      )
    }

    /** 绘制提交右键菜单浮层。 */
    function renderCommitMenuView({ t, chatMenu, onClose, onAddToChat }) {
      if (chatMenu === null) return null
      const viewportWidth = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : 1024
      const viewportHeight = typeof window !== 'undefined' && Number.isFinite(window.innerHeight) ? window.innerHeight : 768
      return h(
        'div',
        { className: 'gm-menu-layer', onClick: onClose },
        h(
          'div',
          {
            id: COMMIT_MENU_ID,
            className: 'gm-menu',
            role: 'menu',
            'aria-label': t('chat.menuLabel'),
            style: {
              left: `${Math.max(8, Math.min(chatMenu.x, viewportWidth - 180))}px`,
              top: `${Math.max(8, Math.min(chatMenu.y, viewportHeight - 48))}px`,
            },
            onClick: (event) => event.stopPropagation(),
            onContextMenu: (event) => event.preventDefault(),
          },
          h(
            'button',
            {
              type: 'button',
              role: 'menuitem',
              className: 'gm-menu-item',
              autoFocus: true,
              title: t('chat.addHint'),
              onClick: () => onAddToChat(chatMenu.commit),
            },
            t('chat.add'),
          ),
        ),
      )
    }

    /** 绘制工作区未提交改动视图。 */
    function renderWorktreeChanges({
      t,
      rootRef,
      listRef,
      toolbar,
      diffErrorBanner,
      fetchConfirmDialog,
      fetchToast,
      changesState,
      changesData,
      changeRepos,
      changeGroups,
      changeTotals,
      activeHiddenChangeRepos,
      collapsedChangeRepos,
      colors,
      query,
      changeRepoFiles,
      onToggleChangeRepo,
      onToggleRepoChip,
      onShowAllRepos,
      onQueryChange,
      onOpenWorktreeDiff,
    }) {
      const collapsedKeys = new Set(collapsedChangeRepos)
      const renderChangeRow = (repo, scope, file) => {
        const path = typeof file.path === 'string' ? file.path : ''
        const rawStatus = typeof file.status === 'string' && file.status !== '' ? file.status.charAt(0) : ''
        const status = rawStatus !== '' ? rawStatus : scope === 'untracked' ? '?' : '•'
        const isDirectory = scope === 'untracked' && file.directory === true
        const disabled = scope === 'conflicted' || isDirectory
        const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
        const dirPart = slash > 0 ? path.slice(0, slash + 1) : ''
        const basePart = slash >= 0 ? path.slice(slash + 1) : path
        const counts = []
        if ((scope === 'staged' || scope === 'unstaged') && file.binary === true) {
          counts.push(h('span', { className: 'gm-wt-bin', key: 'bin' }, 'bin'))
        } else if (scope === 'staged' || scope === 'unstaged') {
          if (typeof file.insertions === 'number') counts.push(h('span', { className: 'gm-wt-add', key: 'add' }, `+${file.insertions}`))
          if (typeof file.deletions === 'number') counts.push(h('span', { className: 'gm-wt-del', key: 'del' }, `−${file.deletions}`))
        }
        const activate = () => onOpenWorktreeDiff(repo.path || repo.name, scope, path)
        const rowProps = {
          className: disabled ? 'gm-wt-row gm-wt-row-disabled' : 'gm-wt-row',
          key: `${scope}:${path}`,
          'data-gm-wt-file': path,
          'data-gm-wt-scope': scope,
        }
        if (disabled) {
          rowProps['aria-disabled'] = true
          rowProps.title = scope === 'conflicted' ? t('changes.conflictUnsupported') : t('changes.directory')
        } else {
          rowProps.role = 'button'
          rowProps.tabIndex = 0
          rowProps.title = t('changes.openDiff')
          rowProps.onClick = activate
          rowProps.onKeyDown = (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              activate()
            }
          }
        }
        return h(
          'div',
          rowProps,
          h('span', { className: /^[A-Z]$/.test(status) ? `gm-wt-status gm-wt-status-${status}` : 'gm-wt-status' }, status),
          h(
            'span',
            { className: 'gm-wt-path' },
            dirPart === '' ? null : h('span', { className: 'gm-wt-dir' }, dirPart),
            h('span', { className: 'gm-wt-file' }, basePart),
          ),
          h('span', { className: 'gm-wt-counts' }, counts),
        )
      }

      const changeItems = []
      for (const group of changeGroups) {
        const repo = group.repo
        const repoKey = repo.path ?? repo.name
        const collapsed = collapsedKeys.has(repoKey)
        const color = colors.get(repo.name) ?? PALETTE[0]
        const upstream = repo.upstream
        const totals = repo.totals ?? {}
        const headChildren = [
          h(CaretGlyph, { key: 'caret', collapsed }),
          h('span', { className: 'gm-chip-dot', key: 'dot', style: { background: color } }),
          h('span', { className: 'gm-wt-name', key: 'name', title: repo.name }, repo.name),
        ]
        if (repo.unborn === true) {
          headChildren.push(h('span', { className: 'gm-badge', key: 'unborn' }, t('changes.unborn')))
        } else if (typeof repo.branch === 'string' && repo.branch !== '') {
          headChildren.push(h('span', { className: 'gm-branch', key: 'branch', title: repo.branch }, repo.branch))
        }
        headChildren.push(h('span', { className: 'gm-grow', key: 'grow' }))
        if (upstream !== null && upstream !== undefined) {
          headChildren.push(
            h(
              'span',
              { className: 'gm-wt-track', key: 'track' },
              upstream.ahead > 0
                ? h('span', { className: 'gm-up', title: text(t, 'upstream.ahead', { count: upstream.ahead }) }, `↑${upstream.ahead}`)
                : null,
              upstream.behind > 0
                ? h('span', { className: 'gm-down', title: text(t, 'upstream.behind', { count: upstream.behind }) }, `↓${upstream.behind}`)
                : null,
            ),
          )
        }
        headChildren.push(
          h(
            'span',
            { className: 'gm-wt-counts', key: 'totals' },
            h('span', { className: 'gm-wt-add' }, `+${typeof totals.insertions === 'number' ? totals.insertions : 0}`),
            h('span', { className: 'gm-wt-del' }, `−${typeof totals.deletions === 'number' ? totals.deletions : 0}`),
          ),
          h('span', { className: 'gm-wt-files', key: 'files' }, text(t, 'changes.repoSummary', { files: changeRepoFiles(repo) })),
        )
        changeItems.push(
          h(
            'div',
            {
              className: group.repoError ? 'gm-wt-repo gm-wt-error' : 'gm-wt-repo',
              key: repoKey,
              'data-gm-wt-repo': repo.name,
            },
            h(
              'div',
              {
                className: 'gm-wt-head',
                role: 'button',
                tabIndex: 0,
                'aria-expanded': !collapsed,
                title: typeof repo.path === 'string' ? repo.path : repo.name,
                onClick: () => onToggleChangeRepo(repoKey),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onToggleChangeRepo(repoKey)
                  }
                },
              },
              headChildren,
            ),
            group.repoError ? h('div', { className: 'gm-wt-error-msg' }, `${t('repo.error')}: ${repo.error}`) : null,
            collapsed
              ? null
              : ['conflicted', 'staged', 'unstaged', 'untracked'].map((scope) => {
                  const files = group[scope]
                  if (!Array.isArray(files) || files.length === 0) return null
                  const labelKey = scope === 'conflicted' ? 'changes.conflicted' : WORKTREE_SCOPE_KEYS[scope]
                  return h(
                    'div',
                    { className: 'gm-wt-group', key: `${repoKey}#${scope}`, 'data-gm-wt-group': scope },
                    h('div', { className: 'gm-wt-group-title' }, t(labelKey), h('span', { className: 'gm-wt-group-count' }, String(files.length))),
                    files.map((file) => renderChangeRow(repo, scope, file)),
                  )
                }),
            !collapsed && !group.repoError && repo.filesTruncated === true
              ? h('div', { className: 'gm-wt-note' }, t('changes.repoTruncated'))
              : null,
          ),
        )
      }

      const changeChips = renderRepoChipsView({
        t,
        repos: changeRepos,
        activeHiddenRepos: activeHiddenChangeRepos,
        colors,
        isChanges: true,
        changeRepoFiles,
        onToggleRepo: onToggleRepoChip,
        onShowAll: onShowAllRepos,
      })

      const visibleFileCount = changeGroups.reduce(
        (sum, group) => sum + group.conflicted.length + group.staged.length + group.unstaged.length + group.untracked.length,
        0,
      )
      const changesSummaryParts = [
        h(
          'span',
          { className: 'gm-summary-part', key: 'summary' },
          text(t, 'changes.summary', {
            repos: changeTotals.dirty,
            files: changeTotals.files,
            insertions: changeTotals.insertions,
            deletions: changeTotals.deletions,
          }),
        ),
      ]
      if (changeTotals.clean > 0) {
        changesSummaryParts.push(
          h('span', { className: 'gm-summary-part', key: 'clean' }, text(t, 'changes.cleanCount', { count: changeTotals.clean })),
        )
      }

      const changesWarnings = []
      if (activeHiddenChangeRepos.length > 0) {
        changesWarnings.push(h('span', { className: 'gm-meta', key: 'hidden' }, text(t, 'summary.hidden', { count: activeHiddenChangeRepos.length })))
      }
      if (changesData?.reposTruncated === true) {
        changesWarnings.push(h('span', { className: 'gm-meta gm-meta-warn', key: 'repos-truncated' }, t('state.reposTruncated')))
      }
      if ((changesData?.reposSkipped ?? 0) > 0) {
        changesWarnings.push(
          h('span', { className: 'gm-meta gm-meta-warn', key: 'repos-skipped' }, text(t, 'state.reposSkipped', { count: changesData.reposSkipped })),
        )
      }
      if (changesData?.truncated === true) {
        changesWarnings.push(h('span', { className: 'gm-meta gm-meta-warn', key: 'truncated' }, t('changes.truncated')))
      }
      if (changesState.status === 'loading' && changesData !== null) {
        changesWarnings.push(h('span', { className: 'gm-meta', key: 'loading' }, t('changes.loading')))
      }

      const changesBar = h(
        'div',
        { className: 'gm-bar' },
        h('div', { className: 'gm-meta gm-summary' }, changesData === null ? null : changesSummaryParts),
        changesWarnings,
        h(
          'div',
          { className: 'gm-bar-right' },
          query.trim() === ''
            ? null
            : h('span', { className: 'gm-meta gm-summary-filtered' }, text(t, 'summary.filtered', { count: visibleFileCount })),
          h(
            'div',
            { className: 'gm-search' },
            h('input', {
              type: 'search',
              value: query,
              placeholder: t('changes.filterPlaceholder'),
              'aria-label': t('changes.filterPlaceholder'),
              onChange: (event) => onQueryChange(event.currentTarget.value),
            }),
          ),
        ),
      )

      let changesBody
      if (changesState.status === 'error') {
        changesBody = h(
          'div',
          { className: 'gm-status gm-status-error', 'data-gm-state': 'error' },
          text(t, 'changes.error', { message: changesState.failure ?? '' }),
        )
      } else if ((changesState.status === 'loading' || changesState.status === 'idle') && changesData === null) {
        changesBody = h('div', { className: 'gm-status', 'data-gm-state': 'loading' }, t('changes.loading'))
      } else if (changeRepos.length === 0) {
        changesBody = h('div', { className: 'gm-status', 'data-gm-state': 'empty' }, t('changes.empty'))
      } else if (changeGroups.length === 0) {
        changesBody = h(
          'div',
          { className: 'gm-status', 'data-gm-state': query.trim() !== '' ? 'no-match' : 'empty' },
          query.trim() !== '' ? t('changes.noMatch') : t('changes.empty'),
        )
      } else {
        changesBody = h('div', { className: 'gm-list gm-changes', 'data-gm-count': changeGroups.length, ref: listRef }, changeItems)
      }

      return h(
        'div',
        { className: 'gm-root', 'data-gm-status': changesState.status, 'data-gm-mode': 'changes', ref: rootRef },
        h('style', null, STYLE),
        toolbar,
        diffErrorBanner,
        changesBar,
        changeChips,
        changesBody,
        fetchConfirmDialog,
        fetchToast,
      )
    }

    /* ==================== 3. 状态控制器 (createView) ==================== */

    /**
     * 构造视图组件；t 以闭包传入。
     * @param {(key: string) => string} t 翻译函数。
     * @param {(repo: string, hash: string, file: string) => void} openDiff 打开提交差异页签。
     * @param {(repo: string, scope: string, file: string) => void} openWorktreeDiff 打开工作区差异页签。
     * @param {() => any} [getWorkspaces] 可选的 DSH 0.4.0 Client workspaces 服务获取器（用于读取多目录环境）。
     */
    function createView(t, openDiff, openWorktreeDiff, getWorkspaces) {
      /** 汇总一个仓库四类改动的文件数（不含被搜索过滤掉的文件）。 */
      const changeRepoFiles = (repo) => {
        const count = (list) => (Array.isArray(list) ? list.length : 0)
        return count(repo.conflicted) + count(repo.staged) + count(repo.unstaged) + count(repo.untracked)
      }
      /** 从 DSH 0.4.0 workspaces.environments 快照中查找指定环境的资源列表。 */
      const readEnvironmentResources = (environmentId) => {
        if (typeof environmentId !== 'string' || environmentId === '') return null
        const environments = getWorkspaces?.()?.environments
        if (typeof environments?.getSnapshot !== 'function') return null
        const list = environments.getSnapshot()
        if (!Array.isArray(list)) return null
        const match = list.find((item) => item?.environmentId === environmentId)
        return Array.isArray(match?.resources) ? match.resources : null
      }
      /** 把当前工作区的一个或多个根目录追加为 URL 查询参数。 */
      const appendRootParams = (params, roots) => {
        for (const root of roots) params.append('root', root)
        return params
      }
      /** 所有仓库提交合并成的一条时间线。 */
      return function GitView({ sessionId, useSessions, useWorkspaces, inputActions }) {
        const cwd = useSessions((sessions) => sessions.byId[sessionId]?.cwd)
        const defaultEnvironmentId =
          typeof useWorkspaces === 'function'
            ? useWorkspaces((snapshot) => {
                const items = snapshot?.items
                if (!Array.isArray(items)) return undefined
                const match = items.find(
                  (item) => Array.isArray(item?.sessionIds) && item.sessionIds.includes(sessionId),
                )
                return typeof match?.defaultEnvironmentId === 'string' && match.defaultEnvironmentId !== ''
                  ? match.defaultEnvironmentId
                  : undefined
              })
            : undefined
        const [envResources, setEnvResources] = useState(() => readEnvironmentResources(defaultEnvironmentId))

        useEffect(() => {
          const sync = () => {
            const next = readEnvironmentResources(defaultEnvironmentId)
            setEnvResources((previous) => (previous === next ? previous : next))
          }
          sync()
          const environments = getWorkspaces?.()?.environments
          if (
            typeof defaultEnvironmentId !== 'string' ||
            defaultEnvironmentId === '' ||
            typeof environments?.subscribe !== 'function'
          ) {
            return undefined
          }
          return environments.subscribe(sync)
        }, [defaultEnvironmentId])

        const workspaceKey = (() => {
          const roots = []
          const seen = new Set()
          const add = (candidate) => {
            if (typeof candidate !== 'string' || candidate === '' || seen.has(candidate)) return
            seen.add(candidate)
            roots.push(candidate)
          }
          add(cwd)
          if (Array.isArray(envResources)) {
            for (const resource of envResources) {
              if (resource?.kind === 'dir') add(resource.path)
            }
          }
          return roots.join('\0')
        })()
        const workspaceRoots = useMemo(
          () => (workspaceKey === '' ? [] : workspaceKey.split('\0')),
          [workspaceKey],
        )

        const [allBranches, setAllBranches] = useState(false)
        const [reloadToken, setReloadToken] = useState(0)
        // 每个仓库的提交加载上限；“加载更多”逐步扩大它。
        const [limit, setLimit] = useState(DEFAULT_LIMIT)
        const [noMoreCommits, setNoMoreCommits] = useState(false)
        const [query, setQuery] = useState('')
        const [hiddenRepos, setHiddenRepos] = useState([])
        const [timeRange, setTimeRange] = useState('all')
        const [collapsedRemote, setCollapsedRemote] = useState(true)
        const [collapsedLocal, setCollapsedLocal] = useState(false)
        const [expandedKey, setExpandedKey] = useState(null)
        // 详情尚未缓存时先在行内显示加载状态，数据就绪后再展开，避免面板先出现占位再撑开造成跳动。
        const [pendingExpandKey, setPendingExpandKey] = useState(null)
        const [details, setDetails] = useState({})
        const [fetching, setFetching] = useState(false)
        const [fetchReport, setFetchReport] = useState(null)
        const [chatMenu, setChatMenu] = useState(null)
        const [state, setState] = useState({ status: 'idle', data: null, failure: null, key: '' })
        const [confirmingFetch, setConfirmingFetch] = useState(false)
        const [fetchDetailsOpen, setFetchDetailsOpen] = useState(false)
        const [openDiffError, setOpenDiffError] = useState(null)
        // 视图模式：提交历史或工作区改动；首次挂载时从本地存储恢复。
        const [mode, setMode] = useState(readViewMode)
        // 提交历史布局模式：按仓库提交树或跨仓时间线；首次挂载时从本地存储恢复。
        const [historyLayout, setHistoryLayout] = useState(readHistoryLayout)
        const [changesState, setChangesState] = useState({ status: 'idle', data: null, failure: null, key: '' })
        const [collapsedChangeRepos, setCollapsedChangeRepos] = useState([])
        const [collapsedTreeRepos, setCollapsedTreeRepos] = useState([])
        const viewKey = `${workspaceKey}|${allBranches ? 'all' : 'head'}`
        const listRef = useRef(null)
        const fetchAbortRef = useRef(null)
        const changesAbortRef = useRef(null)
        const detailAbortsRef = useRef(new Map())
        // 加载更多期间记录上一次已加载的提交数，用来判断是否已经到底。
        const previousTotalRef = useRef(0)
        const pendingLoadMoreRef = useRef(false)
        // 等待展开详情的提交键；数据就绪后在原行下方一次性展开，不做滚动重定位。
        const pendingExpandRef = useRef(null)
        const rootRef = useRef(null)
        const fetchDialogRef = useRef(null)
        const fetchButtonElRef = useRef(null)
        // 打开对话框前焦点所在元素；关闭后恢复。fetch 成功返回后还要把焦点还给 Fetch 按钮。
        const lastFocusedRef = useRef(null)
        const refocusAfterFetchRef = useRef(false)
        const viewKeyRef = useRef(viewKey)
        const workspaceKeyRef = useRef(workspaceKey)
        // Keep the current view identity available to async callbacks immediately after a render.
        viewKeyRef.current = viewKey
        workspaceKeyRef.current = workspaceKey
        /** 打开菜单的提交行元素；菜单关闭后把键盘焦点还给它。 */
        const menuTriggerRef = useRef(null)
        /** 当前工作区已加载的仓库名集合，用于校验提交是否属于当前 workspace。 */
        const knownRepoNamesRef = useRef(new Set())
        {
          const repos = Array.isArray(state.data?.repos) ? state.data.repos : []
          knownRepoNamesRef.current = new Set(repos.map((repo) => repo?.name).filter((name) => typeof name === 'string'))
        }

        /** 打开右侧栏差异页签；失败时把原因显示在视图里而不是抛出。 */
        const openDiffSafe = useCallback(
          (repo, hash, file) => {
            try {
              openDiff(repo, hash, file)
            } catch (error) {
              setOpenDiffError(error instanceof Error ? error.message : String(error))
            }
          },
          [openDiff],
        )

        /** 打开工作区差异页签；失败时把原因显示在视图里而不是抛出。 */
        const openChangeDiffSafe = useCallback(
          (repo, scope, file) => {
            try {
              openWorktreeDiff(repo, scope, file)
            } catch (error) {
              setOpenDiffError(error instanceof Error ? error.message : String(error))
            }
          },
          [openWorktreeDiff],
        )

        /** 关闭提交操作菜单；焦点由下面的 effect 还给触发它的提交行。 */
        const closeChatMenu = useCallback(() => setChatMenu(null), [])

        useEffect(
          () => () => {
            fetchAbortRef.current?.abort()
            changesAbortRef.current?.abort()
            for (const controller of detailAbortsRef.current.values()) controller.abort()
            detailAbortsRef.current.clear()
          },
          [],
        )

        // 确认拉取以模态框呈现：Esc 关闭、Tab 在对话框内循环、锁背景滚动，关闭后恢复焦点。
        // 测试环境的 DOM 桩下跳过绑定。
        useEffect(() => {
          if (!confirmingFetch) return undefined
          if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
          const dialog = fetchDialogRef.current
          const body = document.body
          const previousOverflow = body?.style?.overflow ?? ''
          if (body?.style) body.style.overflow = 'hidden'
          const focusableItems = () => {
            if (dialog === null || dialog === undefined || typeof dialog.querySelectorAll !== 'function') return []
            return Array.from(
              dialog.querySelectorAll(
                'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
              ),
            ).filter((element) => element.disabled !== true)
          }
          const onKeyDown = (event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              setConfirmingFetch(false)
              return
            }
            if (event.key !== 'Tab') return
            const items = focusableItems()
            if (items.length === 0) return
            const first = items[0]
            const last = items[items.length - 1]
            const active = document.activeElement
            if (event.shiftKey) {
              if (active === first || (active !== undefined && active !== null && !items.includes(active))) {
                event.preventDefault()
                last.focus()
              }
            } else if (active === last || (active !== undefined && active !== null && !items.includes(active))) {
              event.preventDefault()
              first.focus()
            }
          }
          document.addEventListener('keydown', onKeyDown)
          return () => {
            document.removeEventListener('keydown', onKeyDown)
            if (body?.style) body.style.overflow = previousOverflow
            const previous = lastFocusedRef.current
            // 确认后 fetch 异步进行中，等它结束再把焦点还给 Fetch 按钮。
            if (refocusAfterFetchRef.current) return
            if (previous !== null && previous !== undefined && typeof previous.focus === 'function') previous.focus()
          }
        }, [confirmingFetch])

        // 对话框打开时把插件内其余内容设为 inert / aria-hidden，避免 Tab 或读屏进入背景。
        useEffect(() => {
          if (!confirmingFetch) return undefined
          const root = rootRef.current
          if (root === null || root === undefined || root.children === null || root.children === undefined) {
            return undefined
          }
          const dialog = fetchDialogRef.current
          const marked = []
          for (const child of Array.from(root.children)) {
            // 背景内容不能把对话框一起标记：对话框挂在固定的遮罩层里，是 root 的孙节点。
            if (child === dialog) continue
            if (dialog !== null && dialog !== undefined && typeof child.contains === 'function' && child.contains(dialog)) {
              continue
            }
            if (typeof child.setAttribute !== 'function') continue
            child.setAttribute('inert', '')
            child.setAttribute('aria-hidden', 'true')
            marked.push(child)
          }
          return () => {
            for (const child of marked) {
              if (typeof child.removeAttribute === 'function') {
                child.removeAttribute('inert')
                child.removeAttribute('aria-hidden')
              }
            }
          }
        }, [confirmingFetch])

        // 成功结果横幅短暂停留；失败、部分失败和超时保留到用户关闭或下一次拉取。
        // 测试环境的定时器桩不存在时跳过。
        useEffect(() => {
          if (fetchReport === null || fetchReport.status !== 'ok') return undefined
          if (typeof setTimeout !== 'function') return undefined
          const timer = setTimeout(() => setFetchReport(null), FETCH_TOAST_MS)
          return () => {
            if (typeof clearTimeout === 'function') clearTimeout(timer)
          }
        }, [fetchReport])

        // 确认后 fetch 结束（按钮重新可用）再把焦点还给 Fetch 按钮。
        useEffect(() => {
          if (fetching || !refocusAfterFetchRef.current) return undefined
          refocusAfterFetchRef.current = false
          const target = fetchButtonElRef.current ?? lastFocusedRef.current
          if (target !== null && target !== undefined && typeof target.focus === 'function') target.focus()
          return undefined
        }, [fetching])

        // A view instance can be reused while its session cwd changes. Cancel all work and
        // clear state tied to the previous workspace before accepting the new responses.
        useEffect(() => {
          fetchAbortRef.current?.abort()
          fetchAbortRef.current = null
          changesAbortRef.current?.abort()
          changesAbortRef.current = null
          for (const controller of detailAbortsRef.current.values()) controller.abort()
          detailAbortsRef.current.clear()
          setFetching(false)
          setHiddenRepos([])
          setLimit(DEFAULT_LIMIT)
          setNoMoreCommits(false)
          previousTotalRef.current = 0
          pendingLoadMoreRef.current = false
          setExpandedKey(null)
          pendingExpandRef.current = null
          setPendingExpandKey(null)
          setDetails({})
          setFetchReport(null)
          setFetchDetailsOpen(false)
          setConfirmingFetch(false)
          refocusAfterFetchRef.current = false
          setOpenDiffError(null)
          setCollapsedChangeRepos([])
          setCollapsedTreeRepos([])
          setChangesState({ status: 'idle', data: null, failure: null, key: '' })
          // 菜单属于旧工作区，切换工作区目录后不能继续操作旧的提交。
          setChatMenu(null)
          menuTriggerRef.current = null
        }, [workspaceKey])

        // Search and time filters belong to a workspace, so do not carry them into a new workspace.
        useEffect(() => {
          setQuery('')
          setTimeRange('all')
        }, [workspaceKey])

        // 菜单关闭后把焦点还给触发它的提交行，避免焦点落到 body。
        useEffect(() => {
          if (chatMenu !== null) return
          const trigger = menuTriggerRef.current
          menuTriggerRef.current = null
          if (trigger !== null && typeof trigger.focus === 'function') trigger.focus()
        }, [chatMenu])

        // 右键菜单在页面滚动或按 Esc 时关闭；测试环境的 DOM 桩下跳过绑定。
        useEffect(() => {
          if (chatMenu === null) return undefined
          if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
          const close = closeChatMenu
          const onKeyDown = (event) => {
            if (event.key === 'Escape') close()
          }
          document.addEventListener('keydown', onKeyDown)
          const scroller = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null
          scroller?.addEventListener('scroll', close, true)
          return () => {
            document.removeEventListener('keydown', onKeyDown)
            scroller?.removeEventListener('scroll', close, true)
          }
        }, [chatMenu, closeChatMenu])

        useEffect(() => {
          if (mode !== 'history') return undefined
          if (workspaceRoots.length === 0) {
            setState({ status: 'no-workspace', data: null, failure: null, key: viewKey })
            return undefined
          }
          const controller = new AbortController()
          const slotKey = viewKey
          const cached = stateCache.get(slotKey)
          setState({
            status: 'loading',
            data: cached ?? null,
            failure: null,
            key: slotKey,
          })
          const params = appendRootParams(
            new URLSearchParams({
              limit: String(limit),
              all: allBranches ? '1' : '0',
            }),
            workspaceRoots,
          )
          fetch(`${STATE_URL}?${params.toString()}`, { signal: controller.signal })
            .then(async (response) => {
              if (!response.ok) throw new Error(await failureMessage(response, t))
              return response.json()
            })
            .then((value) => {
              if (controller.signal.aborted || viewKeyRef.current !== slotKey) return
              if (pendingLoadMoreRef.current) {
                pendingLoadMoreRef.current = false
                if (value.total <= previousTotalRef.current) setNoMoreCommits(true)
              }
              previousTotalRef.current = value.total
              remember(stateCache, slotKey, value, STATE_CACHE_LIMIT)
              setState({ status: 'ready', data: value, failure: null, key: slotKey })
            })
            .catch((error) => {
              if (controller.signal.aborted || viewKeyRef.current !== slotKey) return
              pendingLoadMoreRef.current = false
              setState({
                status: 'error',
                data: null,
                failure: error instanceof Error ? error.message : String(error),
                key: slotKey,
              })
            })
          return () => controller.abort()
        }, [workspaceKey, workspaceRoots, allBranches, mode, reloadToken, limit])

        // 工作区改动只在「改动」模式下请求：切模式或切工作区目录时 abort，并先用缓存渲染。
        useEffect(() => {
          if (mode !== 'changes') {
            changesAbortRef.current?.abort()
            changesAbortRef.current = null
            return undefined
          }
          if (workspaceRoots.length === 0) {
            setChangesState({ status: 'no-workspace', data: null, failure: null, key: '' })
            return undefined
          }
          const controller = new AbortController()
          changesAbortRef.current?.abort()
          changesAbortRef.current = controller
          const slotKey = workspaceKey
          const cached = changesCache.get(slotKey)
          setChangesState({ status: 'loading', data: cached ?? null, failure: null, key: slotKey })
          const params = appendRootParams(new URLSearchParams(), workspaceRoots)
          fetch(`${WORKTREE_URL}?${params.toString()}`, { signal: controller.signal })
            .then(async (response) => {
              if (!response.ok) throw new Error(await failureMessage(response, t))
              return response.json()
            })
            .then((value) => {
              if (controller.signal.aborted || workspaceKeyRef.current !== slotKey) return
              remember(changesCache, slotKey, value, CHANGES_CACHE_LIMIT)
              setChangesState({ status: 'ready', data: value, failure: null, key: slotKey })
            })
            .catch((error) => {
              if (controller.signal.aborted || workspaceKeyRef.current !== slotKey) return
              setChangesState({
                status: 'error',
                data: null,
                failure: error instanceof Error ? error.message : String(error),
                key: slotKey,
              })
            })
            .finally(() => {
              if (changesAbortRef.current === controller) changesAbortRef.current = null
            })
          return () => controller.abort()
        }, [workspaceKey, workspaceRoots, mode, reloadToken])

        const cacheKey = viewKey
        const data = state.status === 'error'
          ? null
          : state.key === cacheKey ? state.data ?? stateCache.get(cacheKey) ?? null : stateCache.get(cacheKey) ?? null
        const repos = data?.repos ?? []

        const changesCacheKey = workspaceKey
        const changesData =
          changesState.status === 'error'
            ? null
            : changesState.key === changesCacheKey
              ? changesState.data ?? changesCache.get(changesCacheKey) ?? null
              : changesCache.get(changesCacheKey) ?? null
        const changeRepos = Array.isArray(changesData?.repos) ? changesData.repos : []

        const repoInfo = useMemo(() => {
          const map = new Map()
          for (const repo of repos) map.set(repo.name, repo)
          return map
        }, [data])

        const activeHiddenRepos = useMemo(
          () => hiddenRepos.filter((name) => repoInfo.has(name)),
          [hiddenRepos, repoInfo],
        )

        const changeRepoInfo = useMemo(() => {
          const map = new Map()
          for (const repo of changeRepos) map.set(repo.name, repo)
          return map
        }, [changesData])

        const activeHiddenChangeRepos = useMemo(
          () => hiddenRepos.filter((name) => changeRepoInfo.has(name)),
          [hiddenRepos, changeRepoInfo],
        )

        const colors = useMemo(() => {
          const map = new Map()
          for (const repo of repos) map.set(repo.name, PALETTE[paletteIndex(repo.path ?? repo.name)])
          for (const repo of changeRepos) map.set(repo.name, PALETTE[paletteIndex(repo.path ?? repo.name)])
          return map
        }, [data, changesData])

        /** 汇总改动文件数/增删行数，供模式徽标与摘要栏使用。 */
        const changeTotals = useMemo(() => {
          let insertions = 0
          let deletions = 0
          let files = 0
          let dirty = 0
          let clean = 0
          for (const repo of changeRepos) {
            const totals = repo.totals ?? {}
            if (typeof totals.insertions === 'number') insertions += totals.insertions
            if (typeof totals.deletions === 'number') deletions += totals.deletions
            const repoFiles = changeRepoFiles(repo)
            files += repoFiles
            const repoError = typeof repo.error === 'string' && repo.error !== ''
            if (!repoError) {
              if (repoFiles > 0) dirty += 1
              else clean += 1
            }
          }
          if (typeof changesData?.totalFiles === 'number') files = changesData.totalFiles
          if (typeof changesData?.dirtyRepos === 'number') dirty = changesData.dirtyRepos
          if (typeof changesData?.cleanRepos === 'number') clean = changesData.cleanRepos
          return { insertions, deletions, files, dirty, clean }
        }, [changesData])

        /** 改动视图按仓库分组的可见结果：错误仓库在前，再按有改动仓库。 */
        const changeGroups = useMemo(() => {
          const needle = query.trim().toLowerCase()
          const hidden = new Set(activeHiddenChangeRepos)
          const errors = []
          const active = []
          for (const repo of changeRepos) {
            if (hidden.has(repo.name)) continue
            const repoError = typeof repo.error === 'string' && repo.error !== ''
            const repoHit =
              needle === '' ||
              String(repo.name).toLowerCase().includes(needle) ||
              String(repo.path ?? '').toLowerCase().includes(needle)
            const keep = (file) =>
              needle === '' || repoHit || String(file.path ?? '').toLowerCase().includes(needle)
            const lists = {
              conflicted: (Array.isArray(repo.conflicted) ? repo.conflicted : []).filter(keep),
              staged: (Array.isArray(repo.staged) ? repo.staged : []).filter(keep),
              unstaged: (Array.isArray(repo.unstaged) ? repo.unstaged : []).filter(keep),
              untracked: (Array.isArray(repo.untracked) ? repo.untracked : []).filter(keep),
            }
            const visibleFiles =
              lists.conflicted.length + lists.staged.length + lists.unstaged.length + lists.untracked.length
            const group = { repo, repoError, ...lists }
            if (repoError) {
              if (repoHit) errors.push(group)
              continue
            }
            if (visibleFiles === 0) continue
            active.push(group)
          }
          return [...errors, ...active]
        }, [changesData, query, activeHiddenChangeRepos])

        const changesBadge = changeTotals.files > 0 ? changeTotals.files : null

        const repoPaths = useMemo(() => {
          const map = new Map()
          for (const repo of repos) map.set(repo.name, repo.path)
          return map
        }, [data])

        /** 详情/展开状态键必须包含仓库真实路径，避免同名仓库跨工作区复用状态。 */
        const getDetailKey = useCallback(
          (commit) => `${repoPaths.get(commit.repo) ?? workspaceRoots[0] ?? commit.repo}:${commit.hash}`,
          [repoPaths, workspaceRoots],
        )

        const cutoff = useMemo(() => {
          if (timeRange === 'all') return null
          const now = new Date()
          const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
          if (timeRange === '3d') start.setDate(start.getDate() - 2)
          if (timeRange === '7d') start.setDate(start.getDate() - 6)
          return start.getTime()
        }, [timeRange, reloadToken, data?.scannedAt])

        /** 判断一条提交是否满足时间范围与关键字筛选。 */
        const matchesCommitFilter = (commit, cutoffTime, needle) => {
          if (cutoffTime !== null) {
            const time = new Date(commit.committerDate || commit.date).getTime()
            if (!Number.isFinite(time) || time < cutoffTime) return false
          }
          if (needle === '') return true
          const files = Array.isArray(commit.files) ? commit.files : []
          return (
            commit.subject.toLowerCase().includes(needle) ||
            commit.author.toLowerCase().includes(needle) ||
            commit.repo.toLowerCase().includes(needle) ||
            (commit.hash ?? '').toLowerCase().includes(needle) ||
            commit.short.toLowerCase().includes(needle) ||
            commit.refs.toLowerCase().includes(needle) ||
            files.some((file) => String(file).toLowerCase().includes(needle))
          )
        }

        const visible = useMemo(() => {
          const list = data?.commits ?? []
          const needle = query.trim().toLowerCase()
          const hidden = new Set(activeHiddenRepos)
          const remote = []
          const local = []
          for (const commit of list) {
            if (hidden.has(commit.repo)) continue
            if (!matchesCommitFilter(commit, cutoff, needle)) continue
            if (commit.remoteOnly === true) remote.push(commit)
            else local.push(commit)
          }
          return { remote, local }
        }, [data, query, activeHiddenRepos, cutoff])

        const repoTreeGroups = useMemo(() => {
          const list = data?.commits ?? []
          const hidden = new Set(activeHiddenRepos)
          const needle = query.trim().toLowerCase()
          const filtering = needle !== '' || cutoff !== null
          const hasParentData = list.some((commit) => Array.isArray(commit.parents))
          const byRepo = new Map()
          for (const commit of list) {
            if (hidden.has(commit.repo)) continue
            let bucket = byRepo.get(commit.repo)
            if (bucket === undefined) {
              bucket = []
              byRepo.set(commit.repo, bucket)
            }
            bucket.push(commit)
          }
          const groups = []
          for (const repo of repos) {
            if (hidden.has(repo.name)) continue
            const rawCommits = byRepo.get(repo.name) ?? []
            const ordered = topoOrderCommits(rawCommits)
            const graph = hasParentData && ordered.length > 0 ? buildCommitGraph(ordered) : null
            const matched = ordered.filter((commit) => matchesCommitFilter(commit, cutoff, needle))
            if (matched.length === 0 && (filtering || !(repos.length > 1 && typeof repo.error === 'string' && repo.error !== ''))) {
              continue
            }
            groups.push({ repo, graph, commits: matched })
          }
          return groups
        }, [data, repos, activeHiddenRepos, query, cutoff])

        const commits = useMemo(() => [...visible.remote, ...visible.local], [visible])

        const hasCommits = useMemo(() => commits.length > 0, [commits])

        /** 找到当前列表中第一个 HEAD 提交，退回本地段或第一条。 */
        const findAnchor = useCallback((container) => {
          return (
            container.querySelector('[data-gm-head="true"]') ??
            container.querySelector('.gm-section-local') ??
            container.querySelector('.gm-row') ??
            container.querySelector('.gm-tree-head')
          )
        }, [])

        const scrollToTop = useCallback(() => {
          const container = listRef.current
          if (container === null) return
          let node = container.parentElement
          while (node !== null) {
            const style = getComputedStyle(node)
            if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
              node.scrollTop = 0
              return
            }
            node = node.parentElement
          }
          container.scrollTop = 0
        }, [])

        const scrollToHead = useCallback(() => {
          const container = listRef.current
          if (container === null) return
          const anchor = findAnchor(container)
          if (anchor === null) {
            scrollToTop()
            return
          }
          anchor.scrollIntoView({ block: 'start' })
        }, [findAnchor, scrollToTop])

        const dirtyCount = repos.filter((repo) => repo.dirty).length
        const loading = state.status === 'loading'
        const refresh = useCallback(() => {
          pendingLoadMoreRef.current = false
          setNoMoreCommits(false)
          setReloadToken((value) => value + 1)
        }, [])
        const toggleRepo = useCallback((name) => {
          setHiddenRepos((previous) =>
            previous.includes(name) ? previous.filter((value) => value !== name) : [...previous, name],
          )
        }, [])

        /** 是否还有更多提交可以加载：按当前每仓库上限判断，加载后没有增长就标记到底。 */
        const canLoadMore =
          data !== null && !noMoreCommits && limit < MAX_CLIENT_LIMIT && (data.total ?? 0) >= limit
        const loadMore = useCallback(() => {
          if (state.status === 'loading') return
          if (limit >= MAX_CLIENT_LIMIT) {
            setNoMoreCommits(true)
            return
          }
          pendingLoadMoreRef.current = true
          setLimit((value) => Math.min(value + LOAD_MORE_STEP, MAX_CLIENT_LIMIT))
        }, [limit, state.status])

        /** 滚动接近底部时自动加载更多；留 120px 提前量。 */
        const handleListScroll = useCallback(
          (event) => {
            if (!canLoadMore || state.status === 'loading') return
            const node = event?.currentTarget
            if (node === null || node === undefined) return
            const top = Number(node.scrollTop)
            const height = Number(node.clientHeight)
            const total = Number(node.scrollHeight)
            if (!Number.isFinite(top) || !Number.isFinite(height) || !Number.isFinite(total)) return
            if (top + height >= total - 120) loadMore()
          },
          [canLoadMore, loadMore, state.status],
        )

        const loadDetail = useCallback(
          (key, commit, force = false) => {
            const entry = details[key]
            const active = detailAbortsRef.current.get(key)
            // An aborted request leaves the entry in "loading" state. Treat it as
            // retryable so cancelling a pending row and opening it again works.
            const staleLoading = entry?.status === 'loading' && (active === undefined || active.signal.aborted)
            if (
              !force &&
              !staleLoading &&
              (entry?.status === 'loading' || entry?.status === 'ready' || detailCache.has(key))
            ) {
              return
            }
            const repoPath = repoPaths.get(commit.repo)
            if (repoPath === undefined) {
              setDetails((current) =>
                rememberRecord(current, key, { status: 'error', message: t('error.invalidRepo') }, DETAIL_CACHE_LIMIT),
              )
              return
            }
            if (force) detailCache.delete(key)
            // Only one commit is expanded at a time, so a detail request for a
            // different commit is stale: abort it instead of letting concurrent
            // requests pile up against the host's shared request budget.
            for (const [otherKey, otherController] of detailAbortsRef.current) {
              if (otherKey !== key) otherController.abort()
            }
            detailAbortsRef.current.get(key)?.abort()
            const controller = new AbortController()
            detailAbortsRef.current.set(key, controller)
            setDetails((current) => rememberRecord(current, key, { status: 'loading' }, DETAIL_CACHE_LIMIT))
            const params = new URLSearchParams({ repo: repoPath, hash: commit.hash })
            fetch(`${COMMIT_URL}?${params.toString()}`, { signal: controller.signal })
              .then(async (response) => {
                if (!response.ok) throw new Error(await failureMessage(response, t))
                return response.json()
              })
              .then((payload) => {
                if (controller.signal.aborted || workspaceKeyRef.current !== workspaceKey) return
                remember(detailCache, key, payload, DETAIL_CACHE_LIMIT)
                setDetails((current) =>
                  rememberRecord(current, key, { status: 'ready', data: payload }, DETAIL_CACHE_LIMIT),
                )
                if (pendingExpandRef.current === key) {
                  pendingExpandRef.current = null
                  setPendingExpandKey(null)
                  setExpandedKey(key)
                }
              })
              .catch((error) => {
                if (controller.signal.aborted || workspaceKeyRef.current !== workspaceKey) return
                setDetails((current) =>
                  rememberRecord(
                    current,
                    key,
                    { status: 'error', message: error instanceof Error ? error.message : String(error) },
                    DETAIL_CACHE_LIMIT,
                  ),
                )
                if (pendingExpandRef.current === key) {
                  pendingExpandRef.current = null
                  setPendingExpandKey(null)
                  setExpandedKey(key)
                }
              })
              .finally(() => {
                if (detailAbortsRef.current.get(key) === controller) detailAbortsRef.current.delete(key)
              })
          },
          [repoPaths, details, t, workspaceKey],
        )

        const toggleCommit = useCallback(
          (commit) => {
            const key = getDetailKey(commit)
            if (expandedKey === key) {
              pendingExpandRef.current = null
              setPendingExpandKey(null)
              setExpandedKey(null)
              return
            }
            if (pendingExpandKey === key) {
              // 再次点击正在加载的提交行：取消这次的等待，不展开。
              pendingExpandRef.current = null
              setPendingExpandKey(null)
              detailAbortsRef.current.get(key)?.abort()
              return
            }
            const entry = details[key]
            if (entry?.status === 'ready' || entry?.status === 'error' || detailCache.has(key)) {
              pendingExpandRef.current = null
              setPendingExpandKey(null)
              setExpandedKey(key)
              return
            }
            // 数据未就绪：先在行内转圈，等详情返回后在原位置一次性向下展开。
            pendingExpandRef.current = key
            setPendingExpandKey(key)
            loadDetail(key, commit)
          },
          [details, expandedKey, pendingExpandKey, getDetailKey, loadDetail],
        )

        const runFetch = useCallback((options = {}) => {
          if (workspaceRoots.length === 0) return
          const requestWorkspace = workspaceKey
          fetchAbortRef.current?.abort()
          const controller = new AbortController()
          fetchAbortRef.current = controller
          setConfirmingFetch(false)
          setFetching(true)
          setFetchReport(null)
          setFetchDetailsOpen(false)
          const params = appendRootParams(new URLSearchParams(), workspaceRoots)
          fetch(`${FETCH_URL}?${params.toString()}`, { method: 'POST', signal: controller.signal })
            .then(async (response) => {
              if (!response.ok) throw new Error(await failureMessage(response, t))
              return response.json()
            })
            .then((payload) => {
              if (controller.signal.aborted || workspaceKeyRef.current !== requestWorkspace) return
              const report = summarizeFetchReport(payload)
              setFetchReport(report)
              // 只有用户确认过、且真正成功拉取了至少一个仓库，才记住这个工作区。
              // 部分失败、超时、全部跳过都不算成功，下次仍要询问。
              if (options.remember === true && report.status === 'ok' && report.okCount > 0) {
                fetchConfirmedRoots.set(requestWorkspace, Date.now())
              }
              setExpandedKey(null)
              pendingExpandRef.current = null
              setPendingExpandKey(null)
              setDetails({})
              pendingLoadMoreRef.current = false
              setNoMoreCommits(false)
              setReloadToken((value) => value + 1)
            })
            .catch((error) => {
              if (controller.signal.aborted || workspaceKeyRef.current !== requestWorkspace) return
              setFetchReport({
                status: 'error',
                message: error instanceof Error ? error.message : String(error),
              })
            })
            .finally(() => {
              if (fetchAbortRef.current !== controller || workspaceKeyRef.current !== requestWorkspace) return
              fetchAbortRef.current = null
              setFetching(false)
            })
        }, [workspaceKey, workspaceRoots, t])

        /** 把提交引用插入当前对话输入框；返回是否真正插入成功，供调用方提示。 */
        const attachToChat = useCallback(
          (commit) => {
            if (workspaceRoots.length === 0) return false
            if (typeof commit?.hash !== 'string' || commit.hash === '') return false
            // commit.repo 是工作区相对仓库名；只有当前工作区加载出的仓库才允许插入，
            // 避免工作区切换后把旧 workspace 的提交引用发进新对话。
            if (typeof commit?.repo !== 'string' || !knownRepoNamesRef.current.has(commit.repo)) return false
            if (typeof inputActions?.captureInsertion !== 'function' || typeof inputActions?.insertText !== 'function') return false
            return inputActions.insertText(commitReference(commit), inputActions.captureInsertion()) === true
          },
          [workspaceRoots, inputActions],
        )

        /** 切换视图模式并持久化；刷新页面后仍停留在同一模式。 */
        const switchMode = useCallback((next) => {
          setMode(next)
          try {
            localStorage.setItem(VIEW_MODE_KEY, next)
          } catch {
            // 存储不可用时只在当前会话内切换。
          }
        }, [])

        /** 切换提交历史布局模式（提交树 / 时间线）并持久化。 */
        const switchHistoryLayout = useCallback((next) => {
          setHistoryLayout(next)
          try {
            localStorage.setItem(HISTORY_LAYOUT_KEY, next)
          } catch {
            // 存储不可用时只在当前会话内切换。
          }
        }, [])

        const toggleTreeRepo = useCallback((key) => {
          setCollapsedTreeRepos((previous) =>
            previous.includes(key) ? previous.filter((value) => value !== key) : [...previous, key],
          )
        }, [])

        const toggleChangeRepo = useCallback((key) => {
          setCollapsedChangeRepos((previous) =>
            previous.includes(key) ? previous.filter((value) => value !== key) : [...previous, key],
          )
        }, [])

        const openCommitMenu = useCallback((commit, key, triggerEl, x, y) => {
          menuTriggerRef.current = triggerEl
          setChatMenu({ commit, key, x, y })
        }, [])

        const handleFetchClick = useCallback(() => {
          // 同一工作区确认后 10 分钟内直接拉取；换工作区或过期则重新询问。
          const confirmedAt = fetchConfirmedRoots.get(workspaceKey) ?? 0
          if (repos.length === 0 || Date.now() - confirmedAt <= FETCH_CONFIRM_TTL_MS) {
            runFetch()
            return
          }
          lastFocusedRef.current =
            (typeof document === 'undefined' ? null : document.activeElement) ?? fetchButtonElRef.current ?? null
          setConfirmingFetch(true)
        }, [workspaceKey, repos.length, runFetch])

        const toolbar = renderToolbarView({
          t,
          mode,
          historyLayout,
          allBranches,
          changesBadge,
          loading,
          changesLoading: changesState.status === 'loading',
          fetching,
          hasCommits,
          fetchButtonElRef,
          onSwitchMode: switchMode,
          onSwitchHistoryLayout: switchHistoryLayout,
          onSetAllBranches: (next) => {
            setAllBranches(next)
            setLimit(DEFAULT_LIMIT)
            setNoMoreCommits(false)
            previousTotalRef.current = 0
            pendingLoadMoreRef.current = false
            setExpandedKey(null)
          },
          onFetch: handleFetchClick,
          onGotoHead: scrollToHead,
          onGotoTop: scrollToTop,
          onRefresh: refresh,
        })

        const diffErrorBanner =
          openDiffError === null
            ? null
            : h(
                'div',
                { className: 'gm-confirm gm-confirm-error', role: 'alert' },
                h('span', { className: 'gm-confirm-text' }, text(t, 'diff.openFailed', { message: openDiffError })),
                h(
                  'button',
                  { type: 'button', className: 'gm-tool', onClick: () => setOpenDiffError(null) },
                  t('fetch.confirmNo'),
                ),
              )

        // 确认后开始拉取，并在 fetch 结束后把焦点还给 Fetch 按钮。
        const confirmFetch = () => {
          refocusAfterFetchRef.current = true
          runFetch({ remember: true })
        }
        const dismissFetchDialog = () => setConfirmingFetch(false)

        // 拉取前用模态框确认，拉取后用醒目且可关闭的横幅反馈结果。
        const fetchConfirmDialog = confirmingFetch
          ? renderFetchConfirm(t, repos.length, confirmFetch, dismissFetchDialog, fetchDialogRef)
          : null
        const fetchToast =
          fetchReport === null
            ? null
            : renderFetchToast(
                t,
                fetchReport,
                () => setFetchReport(null),
                fetchDetailsOpen,
                () => setFetchDetailsOpen((value) => !value),
              )

        const chatMenuLayer = renderCommitMenuView({
          t,
          chatMenu,
          onClose: closeChatMenu,
          onAddToChat: (commit) => {
            closeChatMenu()
            attachToChat(commit)
          },
        })

        if ((mode === 'history' && state.status === 'no-workspace') || (mode === 'changes' && changesState.status === 'no-workspace')) {
          return h(
            'div',
            { className: 'gm-root', 'data-gm-mode': mode },
            h('style', null, STYLE),
            toolbar,
            h('div', { className: 'gm-status', 'data-gm-state': 'no-workspace' }, t('state.noWorkspace')),
          )
        }

        if (mode === 'changes') {
          return renderWorktreeChanges({
            t,
            rootRef,
            listRef,
            toolbar,
            diffErrorBanner,
            fetchConfirmDialog,
            fetchToast,
            changesState,
            changesData,
            changeRepos,
            changeGroups,
            changeTotals,
            activeHiddenChangeRepos,
            collapsedChangeRepos,
            colors,
            query,
            changeRepoFiles,
            onToggleChangeRepo: toggleChangeRepo,
            onToggleRepoChip: toggleRepo,
            onShowAllRepos: () => setHiddenRepos([]),
            onQueryChange: setQuery,
            onOpenWorktreeDiff: openChangeDiffSafe,
          })
        }

        const isTreeLayout = historyLayout === 'tree'
        const filtering = query.trim() !== '' || timeRange !== 'all'
        const buildCommitRow = (commit, graphLayout) => {
          const detailKey = getDetailKey(commit)
          const expanded = expandedKey === detailKey
          const pending = pendingExpandKey === detailKey
          const menuOpen = chatMenu !== null && chatMenu.key === detailKey
          const color = colors.get(commit.repo) ?? PALETTE[0]
          const source = branchLabel(commit, repoInfo.get(commit.repo), allBranches)
          const refs = extraRefs(commit.refs, source)
          const hasGraphGutter = isTreeLayout && graphLayout !== null
          const graphWidth = hasGraphGutter
            ? Math.min(graphLayout.maxLanes, GRAPH_MAX_LANES) * GRAPH_LANE_WIDTH + 2
            : 0
          const graphLaneCount = hasGraphGutter ? graphLayout.maxLanes : 0
          const hashKey = typeof commit.hash === 'string' ? commit.hash.toLowerCase() : ''
          const graphIdx = hasGraphGutter && !filtering && hashKey !== '' ? graphLayout.indexByHash.get(hashKey) : undefined
          const graphRow = graphIdx !== undefined ? graphLayout.rows[graphIdx] : null
          const detailEntry =
            details[detailKey] ??
            (detailCache.has(detailKey) ? { status: 'ready', data: detailCache.get(detailKey) } : undefined)

          return renderCommitRowItem({
            t,
            commit,
            detailKey,
            expanded,
            pending,
            menuOpen,
            color,
            source,
            refs,
            hasGraphGutter,
            graphRow,
            graphWidth,
            graphLaneCount,
            showRepoLabel: !isTreeLayout,
            showRemoteBadge: isTreeLayout,
            detailEntry,
            repoPath: repoPaths.get(commit.repo) ?? '',
            onToggle: toggleCommit,
            onOpenMenu: openCommitMenu,
            onRetryDetail: (targetKey, targetCommit) => loadDetail(targetKey, targetCommit, true),
            onOpenDiff: openDiffSafe,
          })
        }

        const chips = renderRepoChipsView({
          t,
          repos,
          activeHiddenRepos,
          colors,
          isChanges: false,
          changeRepoFiles,
          onToggleRepo: toggleRepo,
          onShowAll: () => setHiddenRepos([]),
        })

        let body
        if (state.status === 'error') {
          body = h(
            'div',
            { className: 'gm-status gm-status-error', 'data-gm-state': 'error' },
            text(t, 'state.error', { message: state.failure ?? '' }),
          )
        } else if ((state.status === 'loading' || state.status === 'idle') && data === null) {
          body = h('div', { className: 'gm-status', 'data-gm-state': 'loading' }, t('state.loading'))
        } else if (repos.length === 0) {
          body = h('div', { className: 'gm-status', 'data-gm-state': 'empty' }, t('state.empty'))
        } else if (isTreeLayout) {
          body = renderRepoTreeHistory({
            t,
            repoGroups: repoTreeGroups,
            singleRepoWorkspace: repos.length === 1,
            collapsedTreeRepos,
            onToggleTreeRepo: toggleTreeRepo,
            onOpenChanges: () => switchMode('changes'),
            colors,
            canLoadMore,
            noMoreCommits,
            loading,
            onLoadMore: loadMore,
            listRef,
            onScroll: handleListScroll,
            buildRow: buildCommitRow,
          })
        } else {
          body = renderTimelineHistory({
            t,
            visible,
            allBranches,
            collapsedRemote,
            collapsedLocal,
            onToggleRemote: () => setCollapsedRemote((value) => !value),
            onToggleLocal: () => setCollapsedLocal((value) => !value),
            canLoadMore,
            noMoreCommits,
            loading,
            onLoadMore: loadMore,
            listRef,
            onScroll: handleListScroll,
            buildRow: buildCommitRow,
          })
        }

        const shownCount = isTreeLayout
          ? repoTreeGroups.reduce((sum, group) => sum + group.commits.length, 0)
          : commits.length

        const historyBar = renderHistoryBarView({
          t,
          data,
          repos,
          dirtyCount,
          activeHiddenRepos,
          loading,
          timeRange,
          query,
          shownCount,
          onSwitchChanges: () => switchMode('changes'),
          onTimeRangeChange: setTimeRange,
          onQueryChange: setQuery,
        })

        return h(
          'div',
          {
            className: 'gm-root',
            'data-gm-status': state.status,
            'data-gm-mode': 'history',
            'data-gm-history-layout': historyLayout,
            ref: rootRef,
          },
          h('style', null, STYLE),
          toolbar,
          fetchConfirmDialog,
          chatMenuLayer,
          diffErrorBanner,
          fetchToast,
          historyBar,
          chips,
          body,
        )
      }
    }

    /** Client 半：注册字典、差异页签与顶部 Conversation 视图。 */
    function apply(ctx) {
      const t = ctx.locale.bind(NS)

      /**
       * 注册一个客户端能力。单个注册失败只记录错误：rc.5 上任一 client entry
       * 未激活会让整个 Web GUI 启动失败，不能因为一个可选视图/页签失败而拖垮宿主。
       * @param {string} label 注册名，用于错误日志。
       * @param {() => (() => void) | undefined} start 注册函数。
       */
      const register = (label, start) => {
        try {
          ctx.effect(() => {
            try {
              return start()
            } catch (error) {
              console.error(`[git-multirepo] ${label} failed`, error)
              return undefined
            }
          }, label)
        } catch (error) {
          console.error(`[git-multirepo] ${label} failed`, error)
        }
      }

      register('git-multirepo: dictionaries', () => ctx.locale.register(NS, { zh, en }))

      register('git-multirepo: chat chip styles', () => {
        if (typeof document === 'undefined' || typeof document.createElement !== 'function') return undefined
        if (document.head === null || document.head === undefined) return undefined
        const style = document.createElement('style')
        style.textContent = COMMIT_CHIP_STYLE
        document.head.appendChild(style)
        return () => style.remove()
      })

      register('git-multirepo: commit reference rule', () => {
        const uiConversation = typeof ctx.get === 'function' ? ctx.get('uiConversation', false) : ctx.uiConversation
        const userText = uiConversation?.userText
        if (typeof userText?.register === 'function') return userText.register(COMMIT_REFERENCE_RULE)
        // 服务尚未提供时不能静默跳过：先给出可见日志，再等 uiConversation 就绪后补注册。
        console.warn('[git-multirepo] uiConversation.userText is not available yet; waiting for the service before registering commit reference markers')
        if (typeof ctx.inject !== 'function') {
          console.error('[git-multirepo] cannot wait for uiConversation: ctx.inject is unavailable; commit reference markers will not render')
          return undefined
        }
        ctx.inject(['uiConversation'], (injected) => {
          injected.effect(() => {
            const lateUserText = injected.get('uiConversation')?.userText
            if (typeof lateUserText?.register !== 'function') {
              console.error('[git-multirepo] uiConversation is available but userText.register is missing; commit reference markers will not render')
              return undefined
            }
            return lateUserText.register(COMMIT_REFERENCE_RULE)
          }, 'git-multirepo: commit reference rule (deferred)')
        })
        return undefined
      })

      register('git-multirepo: commit reference chip', () =>
        ctx.slots.inject('conversation.user.text.node', () =>
          ctx.slots.register(
            { name: 'conversation.user.text.node', key: 'git-commit', priority: 100, locale: NS },
            CommitReference,
          ),
        ),
      )

      /** 在右侧栏打开一个文件的差异页签。 */
      const openDiff = (repo, hash, file) => {
        ctx.sidebarRight.openTab(DIFF_KIND, { params: { repo, hash, file } })
      }

      /** 在右侧栏打开一个工作区改动文件的差异页签（同一 diff kind，附加 scope）。 */
      const openWorktreeDiff = (repo, scope, file) => {
        ctx.sidebarRight.openTab(DIFF_KIND, { params: { repo, scope, file } })
      }

      register('git-multirepo: diff type', () => ctx.sidebarRightTabs.register(diffDefinition(t)))
      register('git-multirepo: diff body', () =>
        ctx.slots.inject('sidebar.right.pane.tab', () =>
          ctx.slots.register(
            { name: 'sidebar.right.pane.tab', key: DIFF_ID, locale: NS },
            createDiffView(t),
          ),
        ),
      )
      register('git-multirepo: diff title', () =>
        ctx.slots.inject('sidebar.right.pane.tab.title', () =>
          ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: DIFF_ID }, DiffTitle),
        ),
      )
      /** 读取可选的 DSH 0.4.0 workspaces 服务，用于解析多目录工作区的环境目录列表。 */
      const getWorkspaces = () => (typeof ctx.get === 'function' ? ctx.get('workspaces', false) : ctx.workspaces)

      register('git-multirepo: view', () =>
        ctx.slots.inject('conversation.view', () =>
          ctx.slots.register(
            {
              name: 'conversation.view',
              id: VIEW_ID,
              order: 20,
              label: () => t('view.label'),
            },
            createView(t, openDiff, openWorktreeDiff, getWorkspaces),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight'],
      apply,
    }
  },
})
