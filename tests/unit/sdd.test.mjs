import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSpecs,parseSpecs} from '../../src/sdd/spec.ts';
test('all requirements are schema-valid and traceable',()=>{const s=loadSpecs();assert.equal(s.length,3);assert.equal(new Set(s.map(x=>x.id)).size,s.length);assert.deepEqual(new Set(s.map(x=>x.channel)),new Set(['web','api','mobile-android']));});
test('rejects unknown action or extra field',()=>{const s=loadSpecs();s[0].steps[0].action='executeShell';assert.throws(()=>parseSpecs(JSON.stringify({version:1,scenarios:s})));});
test('rejects duplicate ID or action without assertion',()=>{const s=loadSpecs();assert.throws(()=>parseSpecs(JSON.stringify({version:1,scenarios:[s[0],s[0]]})));const x=s[1];x.steps=[{action:'open'}];assert.throws(()=>parseSpecs(JSON.stringify({version:1,scenarios:[x]})));});
