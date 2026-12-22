# Unified Test Framework

One repository for **Web**, **API** and **Mobile** automation:

| Layer  | Tool                         | Config                      | Runs via                  |
|--------|------------------------------|-----------------------------|---------------------------|
| Web    | Playwright (Chromium)        | `playwright.config.ts`      | `npm run test:web`        |
| API    | Playwright `request` + `ApiClient` | `playwright.config.ts` | `npm run test:api`        |
| Mobile | Mobilewright (iOS / Android) | `playwright.mobile.config.ts` + `mobilewright.config.ts` | `npm run test:mobile` |

Web and API share one Playwright runner, reporter and artifacts. Mobile uses the same runner
with Mobilewright's `screen`, `device` and `expect` fixtures, in a separate config because it
needs a booted simulator, emulator or connected device.

## Setup

```bash
npm install
npx playwright install chromium      # web tests
cp .env.example .env                  # then fill in your targets
```

Node.js 22.12 or newer is required.

For mobile, check the device toolchain first:

```bash
npx mobilewright doctor
npx mobilewright devices
```

## Run

```bash
npm test                 # web + api
npm run test:web
npm run test:api
npm run test:mobile      # android + ios projects
npm run test:mobile:android
npm run report           # open the Playwright HTML report
```

## Layout

```
src/
  config/env.ts          all targets read from .env in one place
  api/client.ts          ApiClient: JSON, bearer auth, expectOk() for status checks
  fixtures/web-api.ts    shared `test` with `api` and `todoPage` fixtures
  web/base-page.ts       page-object base class
  web/todo-page.ts       example page object
tests/
  web/                   Playwright browser specs
  api/                   API specs (no browser)
  mobile/                Mobilewright specs (screen fixture, tap/fill, getByRole/getByLabel)
playwright.config.ts     web + api projects
playwright.mobile.config.ts  android + ios projects
mobilewright.config.ts   default device settings for Mobilewright fixtures
```

## Adding tests

- **Web:** add a page object under `src/web/`, then use it from a spec in `tests/web/` through the shared `test`.
- **API:** import the shared `test` in `tests/api/` and call `api.expectOk(api.get(...))`.
- **Mobile:** import `test` and `expect` from `@mobilewright/test` in `tests/mobile/`.
  Set `ANDROID_BUNDLE_ID` / `IOS_BUNDLE_ID` and, to install a build first, `ANDROID_APK_PATH` / `IOS_IPA_PATH`.

## Notes

- `expect` differs by suite. Web and API use Playwright's `expect`. Mobile uses Mobilewright's `expect`,
  which is a separate implementation. Each spec imports the one for its suite.
- Web and API specs never start a device: Mobilewright's `device` fixture is not auto-started.
- Mobilewright's `expect` is imported only in mobile specs, so the web and API projects never load it.
