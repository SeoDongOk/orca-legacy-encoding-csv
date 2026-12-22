import { assert, test } from 'orca/testing'
import { matchesIn } from './highlight'

test('finds every match, case ignored, up to the limit', () => {
  assert.deepEqual(matchesIn('Kim kim KIM', 'kim', 10), [0, 4, 8])
  assert.deepEqual(matchesIn('Kim kim KIM', 'kim', 2), [0, 4])
  assert.deepEqual(matchesIn('재무팀 재무', '재무', 10), [0, 4])
})

test('finds nothing for an empty query or when lower-casing moves the offsets', () => {
  assert.deepEqual(matchesIn('abc', '  ', 10), [])
  assert.deepEqual(matchesIn('İstanbul', 'stan', 10), [])
})
