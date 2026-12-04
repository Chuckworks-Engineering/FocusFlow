# Contributing to FocusFlow

Thanks for your interest! Bug reports, ideas and pull requests are welcome. Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting bugs and suggesting features

- Questions and early ideas go in [Discussions](https://github.com/Chuckworks-Engineering/FocusFlow/discussions); issues are for bugs and concrete feature requests.
- New to the code? Look for issues labelled [`good first issue`](https://github.com/Chuckworks-Engineering/FocusFlow/labels/good%20first%20issue).

- Search the [existing issues](https://github.com/Chuckworks-Engineering/FocusFlow/issues) first.
- Use the [issue templates](https://github.com/Chuckworks-Engineering/FocusFlow/issues/new/choose). For bugs, include your platform (web browser or Android version), FocusFlow version, steps to reproduce, and what you expected.
- **Security problems:** please don't open a public issue. See [SECURITY.md](SECURITY.md).

## Working on the code

1. Read [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (layout, commands, rules) and [AGENTS.md](AGENTS.md) (project conventions, which apply to people too).
2. Fork the repository and create a feature branch from `develop` (see [Branches](#branches)).
3. Keep changes focused. For larger changes, open an issue first so we can agree on the approach.
4. Before opening a pull request, run (the **CI** workflow runs the same checks on every pull request, and they must pass before merging):

   ```bash
   npm run lint
   npm run typecheck
   npm test            # domain, sync client, sync server and Android render tests
   npm run build:web
   ```

5. Add or update tests:
   - business rules live in `src/domain/` and must stay unit-tested;
   - UI changes should keep the Android render tests in `src/__tests__/` passing.
6. Open a pull request **against `develop`** using the template, and describe what you changed and how you checked it. Screenshots help for UI changes.

## Branches

| Branch | Purpose |
| --- | --- |
| `main` | The default branch. Holds released code only: every release tag (`v1.2.3`) is on `main`. |
| `develop` | Where work comes together before a release. Feature pull requests target `develop`. |
| feature branches | One per feature or fix, branched from `develop`, e.g. `feature/csv-import` or `fix/widget-refresh`. Deleted automatically when the pull request is merged. |

- `main` and `develop` are protected: changes arrive only through pull requests, and they can't be force-pushed or deleted.
- A release is a pull request from `develop` into `main`, merged with a **merge commit** (not squash or rebase), so the two branches keep sharing history. The release tag is then pushed on `main` (see [docs/RELEASING.md](docs/RELEASING.md)).
- An urgent fix for a release can branch from `main`, go into `main` by pull request, and then be merged back into `develop`.

### Conventions that matter

- Every data change goes through `useStore().commit(db => ops.someOp(db, …))`, so undo, persistence and sync work.
- Don't break sync guarantees: the randomized convergence and compaction tests must keep passing, and the crypto providers must stay byte-identical.
- Expo changes quickly: verify Expo / React Native APIs against the installed SDK's docs or type definitions, and add packages with `npx expo install`.
- `android/` and `ios/` are generated. Configure native behaviour through `app.json` and config plugins.

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE), the project's license (see Section 5 of the license).
