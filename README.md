[![Tests](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml/badge.svg)](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml)

# Unified Test Framework

One repo, one runner, for **web**, **API** and **mobile** tests. Playwright handles web and API.
[Mobilewright](https://github.com/mobile-next/mobilewright) handles iOS and Android, using the same
`test` and `expect` style.

| Layer  | Tool                                 | Config                                                  | Command               |
|--------|--------------------------------------|---------------------------------------------------------|-----------------------|
| Web    | Playwright (Chromium)                | `playwright.config.ts`                                  | `npm run test:web`    |
| API    | Playwright `request` + `ApiClient`   | `playwright.config.ts`                                  | `npm run test:api`    |
| Mobile | Mobilewright (iOS and Android)       | `playwright.mobile.config.ts`, `mobilewright.config.ts` | `npm run test:mobile` |

Web and API share one Playwright runner, reporter and artifacts. Mobile is a separate config,
because it needs a booted simulator, emulator or connected device.

## Who this is for

- **Playwright teams** that also need API checks and want them in the same runner, reporter and CI job.
- **Mobilewright users** who want iOS and Android tests next to their web suite, without a second toolchain.
- **QA engineers** who need one repo that covers web, API and mobile, with a clear split between what runs everywhere and what needs a device.

## Comparison

How this repo is set up, compared with running Playwright and Mobilewright in two separate projects:

| | Separate projects | This repo |
|---|---|---|
| Web and API runner | Two tools or two configs to keep in step | One Playwright config, one reporter, one set of artifacts |
| Mobile tests | Their own project and CI setup | Own config, kept out of the default `npm test` run |
| CI without a device | Depends on each project’s setup | Web and API run on a plain Ubuntu runner, no device needed |
| Shared test style | Different `expect` and fixtures per tool | Mobile uses Mobilewright’s `test` and `expect` from `@mobilewright/test` |
| Secrets | Each project manages its own | One `.env`, loaded once in `src/config/env.ts` |

## Demo

The web tests drive the TodoMVC demo app. Adding and completing an item:

![Adding and completing a todo in TodoMVC](docs/demo/demo.gif)


| Add a todo | Complete a todo |
|---|---|
| ![Adding "Buy milk" to TodoMVC](docs/demo/add-todo.png) | !["Buy milk" completed, 1 item left](docs/demo/complete-todo.png) |

## Why this layout

- **One reporter and one set of artifacts** for web and API, so CI reads the same way for both.
- **Mobile stays out of the default run.** `npm test` never needs a device, so a laptop or a CI
  runner without one still passes.
- **Each layer has a fixture.** Web gets a page object (`todoPage`), API gets a client (`api`),
  mobile gets `screen` and `device` from `@mobilewright/test`.

## Quick start (web and API)

Needs Node.js 22.12 or newer.

```bash
npm install
npx playwright install chromium
cp .env.example .env
npm test
```

The web and API tests run against public demo sites by default (TodoMVC and JSONPlaceholder),
so no account or secret is needed.

## Mobile (optional)

Mobile tests need a booted device. Check the toolchain first:

```bash
npx mobilewright doctor
npx mobilewright devices
npm run test:mobile:android    # or test:mobile:ios on a Mac
```

Set `ANDROID_BUNDLE_ID`, `ANDROID_DEVICE_ID`, `IOS_BUNDLE_ID` and `IOS_DEVICE_NAME` in `.env` for
your app. The example spec in `tests/mobile/` reads `MOBILE_USER` and `MOBILE_PASSWORD`, and its
selectors (`Email`, `Password`) are placeholders you should change for your screens.
The iOS path needs macOS with Xcode and has not been run from this repo yet.

## Scripts

| Command               | What it does                    |
|-----------------------|---------------------------------|
| `npm test`            | Web and API tests               |
| `npm run test:web`    | Web tests only                  |
| `npm run test:api`    | API tests only                  |
| `npm run test:mobile` | Mobile tests, Android and iOS   |
| `npm run typecheck`   | TypeScript check, no emit       |
| `npm run report`      | Open the Playwright HTML report |

## CI

`.github/workflows/web-api.yml` runs the typecheck and the web and API tests on every push and pull
request, on Ubuntu, with no device. It uploads the Playwright report as an artifact.

The Android job is manual only. To run it: Actions, Tests, Run workflow, tick `run_android`. It downloads
the public F-Droid Basic 2.0.3 APK, checks its SHA-256 against the F-Droid index, starts an API 34
emulator and runs the real-app test. Its Mobilewright report is uploaded as the `mobile-report` artifact.

## Project layout

```
src/
  api/client.ts                API client with expectOk()
  config/env.ts                reads .env once, shared by configs and tests
  fixtures/web-api.ts          api and todoPage fixtures
  web/                         page objects
tests/
  web/                         TodoMVC specs
  api/                         JSONPlaceholder specs
  mobile/                      Mobilewright specs (need a device)
playwright.config.ts           web and API
playwright.mobile.config.ts    mobile projects
mobilewright.config.ts         Mobilewright device defaults
```

## Status

- Web and API: 5 of 5 tests pass locally (Windows, Node 24). The typecheck passes.
- Mobile: the F-Droid Basic suite has two tests. "starts the app and keeps it in the foreground" uses only adb, and passed 4 of 4 local runs. "shows the main tabs" reads the screen through the emulator's UI dump. That dump is intermittently killed on the Android 14 emulator, so this test passed 3 of 5 local runs and 3 of 5 manual CI runs before the split. The mobile project retries once. iOS has not been run.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks
and pull request rules.

- Run `npm run typecheck` and `npm test` before you open a pull request. Web and API tests
  need no device.
- Keep one concern per pull request, and use a short descriptive title.
- Mobile tests need a device. Say in the pull request which device and OS you ran them on.
- New example specs should use public demo sites, so anyone can run them without an account.

## License

MIT. See [LICENSE](LICENSE).

