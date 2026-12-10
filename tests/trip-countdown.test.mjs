import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tripCountdown} from '../src/lib/tripCountdown.ts';
test('countdown uses calendar dates in trip timezone, including leap day',()=>{const result=tripCountdown('2028-03-01','2028-03-03','Asia/Tokyo',new Date('2028-02-28T14:30:00Z'));assert.equal(result.state,'upcoming');assert.equal(result.value,2)});
test('departure day and final day show inclusive trip day instead of zero countdown',()=>{const first=tripCountdown('2027-03-20','2027-03-24','Asia/Tokyo',new Date('2027-03-19T15:00:00Z'));assert.equal(first.state,'ongoing');assert.equal(first.value,1);const last=tripCountdown('2027-03-20','2027-03-24','Asia/Tokyo',new Date('2027-03-24T14:59:00Z'));assert.equal(last.state,'ongoing');assert.equal(last.value,5)});
test('after final local midnight countdown changes to completed trip',()=>{const result=tripCountdown('2027-03-20','2027-03-24','Asia/Tokyo',new Date('2027-03-24T15:00:00Z'));assert.equal(result.state,'finished');assert.equal(result.value,1)});
test('DST transition does not turn a one-day difference into a fractional day',()=>{const result=tripCountdown('2027-03-15','2027-03-18','America/New_York',new Date('2027-03-14T05:30:00Z'));assert.equal(result.value,1);assert.equal(result.state,'upcoming')});
