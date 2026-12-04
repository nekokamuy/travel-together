import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createId } from '../src/lib/id.ts';
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
test('uses randomUUID when browser supports it',()=>{const id='12345678-1234-4123-8123-123456789abc';assert.equal(createId({randomUUID:()=>id}),id)});
test('HTTP LAN browser without randomUUID generates valid UUID using secure random bytes',()=>{let called=false;const id=createId({getRandomValues(bytes){called=true;bytes.fill(255);return bytes}});assert.ok(called);assert.match(id,uuidPattern);assert.equal(id,'ffffffff-ffff-4fff-bfff-ffffffffffff')});
test('fallback generates distinct identifiers suitable for database UUID fields',()=>{const source={getRandomValues:crypto.getRandomValues.bind(crypto)};const ids=Array.from({length:100},()=>createId(source));assert.equal(new Set(ids).size,100);for(const id of ids)assert.match(id,uuidPattern)});
test('unsupported browser gets an actionable error instead of silent failure',()=>assert.throws(()=>createId({}),/localhost、HTTPS/));
