# Changelog

All notable changes to this project are documented here. Versions follow [Semantic Versioning](https://semver.org/).

## 0.4.0 — 2026-12-27

### Added

- **DSH 0.4.0 multi-folder workspace support.** When a DSH 0.4.0 workspace environment contains multiple local directories, the **Git repos** view subscribes to `workspaces.environments` via `useWorkspaces` and requests every configured folder together; `/api/git-multirepo/state`, `/api/git-multirepo/worktree`, `/api/git-multirepo/fetch`, and the read-only AI tools (`git_multirepo_state`, `git_multirepo_changes`, `git_multirepo_commit`, `git_multirepo_commit_diff`, `git_multirepo_change_diff`) scan and authorize repositories across all directories in the session's workspace environment, with automatic display-name disambiguation when multiple folders share a basename.

### Changed

- **DSH 0.4.0 compatibility.**
  - Migrated Host workspace boundary checks (`isInsideWorkspace` and agent tool scoping) from the removed `Workspace.path` field to DSH 0.4.0's `Workspace.defaultEnvironmentId` + `ctx.workspaceRegistry.environments` (`get` / `mainDirectory`) and `ctx.workspaceRegistry.resolveBySession(sessionId)`, while preserving backwards compatibility with DSH 0.3.x `workspace.path`.
  - Updated `engines.dsh` to `>=0.3.0-rc.1 <0.5.0-0` so the plugin installs and activates cleanly on DSH 0.4.0 (including prereleases such as `0.4.0-rc.1`) as well as DSH 0.3.x.
  - Added `z-index: 1` to `.gm-root` so the full-bleed Git view stays above DSH 0.4.0's conversation width-handle gutters (`z-index: 0`).

## 0.3.0 — 2026-12-14

### Added

- **Dual commit history layouts: Commit tree & Timeline.** Commit history now defaults to **Commit tree** — single-repository workspaces render a full topological lane graph directly, and multi-repository workspaces group commits per repository so each repo gets its own clean, independent commit graph. Switch to **Timeline** anytime for a flat chronological cross-repo feed. The edge-based graph engine repairs inverted timestamps, assigns stable per-branch colors, avoids slot-reuse artifacts, marks out-of-window parents with dashed stubs, and keeps vertical tree tracks running continuously alongside expanded commit details.
- **Changed-file search.** The commit filter now also matches the names of files changed by each commit (up to 24 files per commit, carried with the loaded window).
- **Paged history.** Scrolling to the bottom of the commit list (or using **Load more**) loads older commits, up to 500 per repository; a footer reports when everything is loaded, so the commit graph is no longer limited to the first 40 commits.

### Changed

- **DSH 0.3.0 compatibility.** `engines.dsh` now accepts `^0.3.0-rc.1` instead of stopping before 0.3.0. The Host routes, read-only agent tools, client slots, input insertion API and sidebar diff tabs used by the plugin are unchanged in 0.3.0; the client runs on its React 19 module table.
- **All-branches mode** now queries `--branches --remotes` (plus detached `HEAD` when applicable) instead of `--all`, excluding internal references such as DSH `refs/agents/*` checkpoints and `refs/stash`.
- The search box is pinned to the right edge of the history and working-tree bars, and the “shown” count sits just to its left. Typing a query no longer inserts text into the left summary, so the left side of the bar stays still.
- Add to chat no longer renders a status line in the Git view after inserting a commit reference. Insertion succeeds or fails silently, so the commit list layout stays stable.

### Fixed

- Untracked diff previews now refuse `.git` metadata paths, tracked files and `.gitignore`d files by verifying untracked status before reading.
- Commit and patch routes now enforce commit object resolution (`^{commit}`), rejecting non-commit hashes such as blobs or trees.
- Branch names starting with `HEAD` (for example `HEAD-feature`) are no longer truncated to detached `HEAD`; `Initial commit on` headers are parsed consistently.
- HTTP routes and AI agent tools now share a single concurrency budget and Git version check; nested registered workspaces resolve deterministically to the most specific root, `git_multirepo_state` accurately reports truncation past 200 commits, and `git_multirepo_commit` preserves `merge` metadata.
- Fetch now honors the `depth` parameter, uses POSIX workspace-relative display names, clears the worktree cache, and disables hooks and automatic maintenance (`gc.auto=0`, `maintenance.auto=false`).
- Fixed working-tree and commit-tree error repository cards (applying `.gm-wt-error` and removing misleading empty/no-match copy), skipped redundant `/state` fetches while in working-tree changes mode, disabled Refresh while changes are loading, enabled full commit-hash search, refreshed date cutoffs across midnight, and reset pagination exhaustion when switching branch scopes or refreshing.

## 0.2.2 — 2026-11-17

### Added

- **AI integration (read-only).** The Host registers five model-facing tools — `git_multirepo_state`, `git_multirepo_changes`, `git_multirepo_commit`, `git_multirepo_commit_diff` and `git_multirepo_change_diff` — plus a short system-prompt section, so the agent can inspect repository status, commits and diffs without raw git commands. The tools reuse the same workspace boundary, read-only processors and size limits as the UI; they never fetch, merge or modify files. Hosts without the `tools`/`systemPrompt` services keep working unchanged.
- **Add to chat.** Right-click a commit row and choose「添加到对话」/ “Add to chat” to insert a compact marker (`[commit:<workspace-relative-repository-name>@<short-hash>]`, percent-encoded) into the chat input — no message is sent automatically. Add several commits, write your own question, and send them together; sent messages render each marker as an inline chip, and the agent resolves it with the read-only tools above (state → repository name/path, then commit or diff tools). The draft shows the raw marker until it is sent. The menu also opens with Shift+F10 or the context-menu key.

### Changed

- Commit details now expand in place only after their data is ready. While an uncached detail is loading the row shows a small inline spinner (`aria-busy`) instead of mounting an empty panel, and expanding a detail never scrolls or repositions the list; if the opened content extends past the viewport it simply stays there rather than being nudged into view.
- The README, plugin descriptions and repository description now explain the feature in plainer language.

### Fixed

- Retrying a cancelled commit detail request now loads the detail instead of leaving the row stuck in a permanent loading state.

## 0.2.1 — 2026-11-16

### Changed

- Fetch feedback is now explicit. Clicking **Fetch** opens an accessible confirmation dialog (title, repository count, read-only explanation, explicit start/cancel, `Esc` to close, focus is trapped inside and restored afterwards, and the page behind is inert while it is open). The confirmation is remembered per workspace for 10 minutes in the current page session only; it is recorded after a successful non-empty fetch, so a failed fetch asks again, and a page reload asks again. Results appear in a prominent dismissible banner with four states — success, partial failure, timeout and error — and per-repository details for failures and skipped non-repository directories, plus a note when a timeout leaves the remaining repositories unattempted. Successful results auto-dismiss after 3 seconds; failure states stay until dismissed or the next fetch. The banner and dialog stay visible across the commit-history and working-tree-changes views.

## 0.2.0 — 2026-11-11

### Added

- **Working tree changes view.** Browse staged, unstaged, untracked and conflicted files from every discovered repository in one grouped list. Click a file to render its diff in the right-hand sidebar tab.
- Two new read-only Host routes: `GET /api/git-multirepo/worktree` (per-repository changes listing) and `GET /api/git-multirepo/worktree-diff` (single-file diff for `staged`, `unstaged` or `untracked` scope).
- Mode switch between commit history and working tree changes, remembered per profile through `localStorage`.
- Working tree listings report per-repository totals, branch/upstream state and truncation; filters reuse repository chips and the search box.
- Working tree diffs reuse the existing diff tab: commit diffs keep their parameters, while changes diffs add a `scope` parameter and restore correctly after a page reload.

### Fixed

- Host path canonicalization now expands Windows 8.3 short names (for example `RUNNER~1` in CI temporary directories), so repositories are still discovered when the workspace root uses a short path.

### Limits

- Conflicted files are listed but not rendered (no combined diff yet).
- Untracked directories are collapsed rather than expanded.
- Renames are shown as a deletion plus an addition.
- Untracked file previews are capped at 512 KB; binary files and symbolic links show status only.

### Security

- Working tree reads stay read-only: `git status`, `git diff --numstat`, `git diff`, `git config` and `git rev-parse` only.
- Untracked previews are confined to the repository, do not follow symbolic links, reject directories, and stop at 512 KB.
- Repository-local filter/textconv settings remain neutralised for all working tree reads.

## 0.1.0 – 0.1.3 — 2026-11-04 – 2026-11-08

- Initial public npm releases: multi-repository commit timeline, commit details, per-file diffs, search/time filters, and `git fetch --all --prune` across repositories.
