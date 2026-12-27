import { test, expect } from '../../src/fixtures/web-api';

/**
 * Public APIs, no account needed. Pairs with the F-Droid mobile test: the same free public
 * services, checked on the API layer.
 */
test.describe('Public APIs', () => {
  test('F-Droid repo index is published', {tag:['@public','@smoke','@regression']}, async ({ request }) => {
    const res = await request.get('https://f-droid.org/repo/index-v2.json');
    expect(res.status()).toBe(200);
    const index = await res.json();
    expect(Object.keys(index.packages ?? {})).toContain('org.fdroid.basic');
  });

  test('F-Droid Basic APK hash matches the index', {tag:['@public','@smoke','@regression']}, async ({ request }) => {
    test.skip(process.env.VERIFY_PUBLIC_APK !== '1', 'Opt in to the large APK download');
    const index = await (await request.get('https://f-droid.org/repo/index-v2.json')).json();
    const versions = Object.values<any>(index.packages['org.fdroid.basic'].versions);
    const v = versions.find((x) => x.manifest?.versionCode === 2000053);
    expect(v, 'version 2.0.3 is listed').toBeTruthy();
    const apk = await request.get('https://f-droid.org/repo/org.fdroid.basic_2000053.apk');
    expect(apk.status()).toBe(200);
    const { createHash } = await import('node:crypto');
    const sha = createHash('sha256').update(await apk.body()).digest('hex');
    expect(sha).toBe(v.file.sha256);
  });

  test('GitHub REST API answers for a public repo', {tag:['@public','@smoke','@regression']}, async ({ request }) => {
    const res = await request.get('https://api.github.com/repos/mobile-next/mobilewright', {
      headers: { Accept: 'application/vnd.github+json' },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).name).toBe('mobilewright');
  });
});
