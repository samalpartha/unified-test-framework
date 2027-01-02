import test from 'node:test';
import assert from 'node:assert/strict';
import { issueSyntheticToken, verifySyntheticToken } from '../../demo/auth.mjs';
import { auditPiiLeakage, passesLuhn, redactFreeText, redactStructuredValue } from '../../src/security/redactor.ts';
import { generateSchemaFuzzCases } from '../../src/api/schema-fuzzer.ts';

test('synthetic HS256 JWT signs, verifies, and rejects expired, tampered, wrong-alg, and malformed tokens', () => {
  const now = 1_800_000_000;
  const token = issueSyntheticToken({ sub: 'u1', role: 'admin', scopes: ['admin:read'], exp: now + 300 }, 'test-secret');
  const ok = verifySyntheticToken(token, { nowSec: now, secret: 'test-secret' });
  assert.equal(ok.ok, true);
  assert.equal(ok.claims.role, 'admin');

  assert.equal(verifySyntheticToken(token, { nowSec: now + 300, secret: 'test-secret' }).reason, 'token-expired');
  assert.equal(verifySyntheticToken(token, { nowSec: now, secret: 'wrong-secret' }).reason, 'invalid-signature');
  assert.equal(verifySyntheticToken(null).reason, 'missing-token');
  assert.equal(verifySyntheticToken('only.two').reason, 'malformed-token');
  assert.equal(verifySyntheticToken('!!!.@@@.###').reason, 'invalid-json');

  const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = token.split('.')[1];
  assert.equal(verifySyntheticToken(`${noneHeader}.${payload}.sig`).reason, 'unsupported-alg');

  const badClaimsToken = (() => {
    const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify({ sub: 123 })).toString('base64url');
    const valid = issueSyntheticToken({ sub: 'x', role: 'r', scopes: [], exp: now + 10 }, 's');
    assert.ok(valid.split('.').length === 3);
    return `${h}.${p}.sig`;
  })();
  assert.equal(verifySyntheticToken(badClaimsToken, { secret: 's' }).ok, false);
  assert.throws(() => issueSyntheticToken({ role: '', scopes: [] }));
});

test('free-text redactor masks JWT, Bearer, SSN, email, Luhn card, phone, and structured secrets', () => {
  const synthJwt = issueSyntheticToken({ sub: 'alice', role: 'admin', scopes: ['admin:read'] }, 's');
  // Standard Luhn test number (4111...) and non-Luhn control number
  const testCard = '4111-1111-1111-' + '1111';
  const nonCardId = '4111-1111-1111-1112';
  assert.equal(passesLuhn(testCard.replaceAll('-', '')), true);
  assert.equal(passesLuhn(nonCardId.replaceAll('-', '')), false);
  assert.equal(passesLuhn('short'), false);

  const sample = [
    `Authorization: Bearer ${synthJwt}`,
    'Backup Bearer rawtok_987654321',
    'SSN 123-45-6789',
    'Email alice.qa@example.org',
    `Card ${testCard} vs ID ${nonCardId}`,
    'Phone (415) 555-0199',
  ].join(' | ');

  const auditBefore = auditPiiLeakage(sample);
  assert.equal(auditBefore.clean, false);
  assert.deepEqual(
    auditBefore.findings.map((f) => f.type).sort(),
    ['bearer', 'card', 'email', 'jwt', 'phone', 'ssn'],
  );

  const cleaned = redactFreeText(sample);
  assert.equal(auditPiiLeakage(cleaned).clean, true);
  assert.ok(cleaned.includes('[REDACTED:JWT]'));
  assert.ok(cleaned.includes('[REDACTED:SSN]'));
  assert.ok(cleaned.includes('[REDACTED:EMAIL]'));
  assert.ok(cleaned.includes('[REDACTED:CARD]'));
  assert.ok(cleaned.includes('[REDACTED:PHONE]'));
  assert.ok(cleaned.includes(nonCardId));
  assert.equal(redactFreeText(''), '');

  const circular = { password: 'p', note: 'contact bob@example.com', list: ['555-444-3333', 7] };
  circular.self = circular;
  const redactedObj = redactStructuredValue(circular);
  assert.equal(redactedObj.password, '[REDACTED]');
  assert.equal(redactedObj.note, 'contact [REDACTED:EMAIL]');
  assert.equal(redactedObj.list[0], '[REDACTED:PHONE]');
  assert.equal(redactedObj.list[1], 7);
  assert.equal(redactedObj.self, '[Circular]');
});

test('OpenAPI schema fuzzer deterministically generates adversarial cases across all strategies', () => {
  const schema = { required: ['title'], properties: { title: { type: 'string', maxLength: 80 } } };
  const a = generateSchemaFuzzCases(schema, 777);
  const b = generateSchemaFuzzCases(schema, 777);
  const c = generateSchemaFuzzCases(schema, 778);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const strategies = new Set(a.map((x) => x.strategy));
  assert.deepEqual(
    [...strategies].sort(),
    ['boundary', 'deep-nesting', 'encoding', 'oversized', 'prototype-pollution', 'type-confusion'],
  );
  assert.throws(() => generateSchemaFuzzCases({ properties: {} }));
});
