# Repository instructions

Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, verification, formatting, and
the contribution workflow. [docs/README.md](docs/README.md) maps modules to
their code, documentation, and tests.

## YX game-development baseline (this fork)

- Read [new-game-workflow](docs/yx/new-game-workflow.zh-CN.md) before creating a game.
- In this private fork, `main` is the reusable tooling baseline. Start each new game
  from local `main` on its own `feat/<slug>` worktree. Do not merge a whole game's
  source, exported build or per-game evidence into `main`.
- Keep generic adapters, platform fixtures and intentional offline templates;
  these are workbench dependencies, not individual generated games.
- Windows runs Creator 3.8.8; WSL owns source, rule tests and browser testing.
  Do not stop unrelated previews, alter production Docker volumes, copy credentials,
  reuse another game's AppID or publish without explicit authorization.
- New games include Douyin readiness by default unless the user explicitly scopes
  them to Web only: local storage (including empty-key behavior), safe areas and
  menu capsule, touch cancellation, audio, hide/show pause, and capability-gated
  optional sidebar access. Run offline adapter tests and real Web touch tests.
- The user has durably designated the AppID in
  [config/douyin-local-test.json](config/douyin-local-test.json) for local Creator
  ByteDance builds, static package validation and the official local simulator.
  Use this shared test identity for new games without borrowing a production ID.
  The user explicitly authorized committing this identifier (not AppSecret,
  cookies, login state or credentials). Read the file; do not duplicate the ID
  in code. This manifest is documentation/configuration, not enforced tooling.
- Keep each local test's source copy, generated build configuration and output in
  separate directories outside Git. Do not alter an older game's files or clear
  shared test storage to force a pass. Give each game's saves a unique namespace;
  re-anchor simulator actions to the actual project path, window and session.
  Release candidates must use that game's separately assigned production AppID.
  Missing IDE permissions or runtime failures remain pending/blocked, not passed.
- Before native simulator actions, follow the [local IDE evidence and recovery
  procedure](docs/yx/douyin-tools-windows.zh-CN.md#四官方本地模拟器窗口隔离与证据链).
  Coordinate shared IDE use; stop on project/session mismatch. Capture timeouts
  may be visibility-related, and missing `globalThis.cc` alone does not prove
  an engine failure. Reopening/refreshing invalidates prior state evidence.
  Keep basic-smoke, full-mode and phone acceptance separate; per-game receipts
  and screenshots belong only on the game's feature branch.
- Remote preview, upload, review and publication are never automatic. They need
  separate authorization even after a local simulator test passes.
- The upstream `dev`/release policy below applies only when contributing upstream,
  not to game branches in this fork. Commit and push are separate permissions.

## Git (upstream contributions)

- Keep PRs focused on one feature, bug fix, documentation change, chore, or refactor.
- Start contribution branches from `dev` and target ordinary PRs at `dev`.
  `main` receives maintainer release PRs from `dev`.
- Never open a PR whose head branch is `dev` or `main`. The repository deletes
  head branches after merge, and deleting `dev` closes or retargets every PR
  based on it. Release and synchronization PRs use a temporary `chore/` branch
  pushed from the source branch; see
  [release preparation](docs/maintaining.md#release-preparation).
- Use `feat/<short-name>`, `fix/<short-name>`, `chore/<short-name>`,
  `refactor/<short-name>`, or `docs/<short-name>` for contribution branches.
- Use Conventional Commit PR titles, for example
  `feat(editor): add marquee selection`, `fix(runtime): handle missing tween state`,
  or `docs(agents): update collaboration rules`.
- PR descriptions must say what changed, why it changed, and how it was checked.

## Changes and verification

- Match existing style and keep unrelated formatting cleanup in a separate PR.
- Update relevant documentation when public behavior or file contracts change.
- Follow [compatibility](docs/compatibility.md) when changing stored data or a
  public contract: migrate where it loads, never overwrite what you can't
  read, and mark compatibility code with when it goes.
- `README.md` is the source for `README.zh-CN.md` and `README.ja.md`. Update
  all three in the same PR, keeping sections, media, and links aligned; say so
  in the PR if a translation's wording must follow later.
- Add new UI text to both `src/renderer/locales/en.ts` and `zh-CN.ts` in the
  same PR, and keep text sent to the agent in English. See
  [UI languages](docs/ui-languages.md).
- Use the [checks guidance](CONTRIBUTING.md#make-and-check-your-change) for the
  change type. Record skipped checks and manual validation still needed.
- Extend existing tests and guides before adding new ones. Follow
  [focused tests and documentation](CONTRIBUTING.md#keep-tests-and-documentation-focused)
  before merging or removing either.
- Work on letting agent CLIs answer outside chat (canvas, naming, plugin models
  and panel assistants) follows
  [docs/agent-models-plan.zh-CN.md](docs/agent-models-plan.zh-CN.md). Implement
  one PR from it at a time, keep to its scope, and confirm scope changes with a
  maintainer before changing the plan.
