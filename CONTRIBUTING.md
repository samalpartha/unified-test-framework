# Contributing

Thanks for looking at this project. Issues and pull requests are welcome.

## Before you start

For a larger change, such as a new layer, a new runner option or a change to the config layout,
open an issue first and describe the problem. This saves you from building something that does
not fit the project.

Small fixes, typo corrections and documentation improvements can go straight to a pull request.

## Setup

```bash
npm install
npx playwright install chromium
cp .env.example .env
```

Node.js 22.12 or newer is required. Never commit `.env`; it is listed in `.gitignore`.

## Checks

Run these before you open a pull request:

```bash
npm run typecheck
npm test
```

`npm test` runs the web and API suites, which need no device. Mobile tests (`npm run test:mobile`)
need a booted simulator, emulator or connected device.

## Pull requests

- Keep one concern per pull request.
- Use a short title that says what changed, for example `fix: wait for the login button before clicking`.
- Add or update a test for any behaviour change.
- For mobile changes, say in the description which device and OS you ran the tests on. If you could
  not run them, say so.
- New example specs should use public demo sites, so anyone can run them without an account or secret.

## Code style

- TypeScript, ES modules.
- Page objects live in `src/web/`, API helpers in `src/api/`, fixtures in `src/fixtures/`.
- Keep test names describing the behaviour, not the implementation.

## License

By contributing, you agree that your contribution is released under the MIT License in
[LICENSE](LICENSE).

Enterprise contributions must add a stable catalog ID and requirement, an independent
assertion or negative control, and a reproducible command. Use only synthetic data.
Do not claim coverage from generated plans or skipped cases. Run
`npm run test:enterprise:coverage` and `npm run quality:package-smoke` for core changes.
Infrastructure changes require the real Compose integration job.
