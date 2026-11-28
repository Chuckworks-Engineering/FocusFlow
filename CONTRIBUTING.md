# Contributing to FocusFlow

Thanks for your interest! Bug reports, ideas and pull requests are welcome.

## Reporting bugs and suggesting features

- Search the [existing issues](https://github.com/smith8ca/FocusFlow/issues) first.
- Use the [issue templates](https://github.com/smith8ca/FocusFlow/issues/new/choose). For bugs, include your platform (web browser or Android version), FocusFlow version, steps to reproduce, and what you expected.
- **Security problems:** please don't open a public issue. See [SECURITY.md](SECURITY.md).

## Working on the code

1. Read [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (layout, commands, rules) and [AGENTS.md](AGENTS.md) (project conventions, which apply to people too).
2. Fork the repository and create a branch from `main`.
3. Keep changes focused. For larger changes, open an issue first so we can agree on the approach.
4. Before opening a pull request, run:

   ```bash
   npm run lint
   npm run typecheck
   npm test            # domain, sync client, sync server and Android render tests
   npm run build:web
   ```

5. Add or update tests:
   - business rules live in `src/domain/` and must stay unit-tested;
   - UI changes should keep the Android render tests in `src/__tests__/` passing.
6. Open a pull request using the template, and describe what you changed and how you checked it. Screenshots help for UI changes.

### Conventions that matter

- Every data change goes through `useStore().commit(db => ops.someOp(db, …))`, so undo, persistence and sync work.
- Don't break sync guarantees: the randomized convergence and compaction tests must keep passing, and the crypto providers must stay byte-identical.
- Expo changes quickly: verify Expo / React Native APIs against the installed SDK's docs or type definitions, and add packages with `npx expo install`.
- `android/` and `ios/` are generated. Configure native behaviour through `app.json` and config plugins.

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE), the project's license (see Section 5 of the license).
