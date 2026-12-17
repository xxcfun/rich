import { expect, test } from 'vitest'
import { qualifies, randomRate } from '../../src/engine/windows'

test('minimum matches agree for personal records and window reports', () => {
  expect(qualifies('ssq', 3, 0)).toBe(false)
  expect(qualifies('ssq', 4, 0)).toBe(true)
  expect(qualifies('ssq', 0, 1)).toBe(true)
  expect(qualifies('dlt', 1, 1)).toBe(false)
  expect(qualifies('dlt', 2, 1)).toBe(true)
  expect(qualifies('dlt', 0, 2)).toBe(true)
})

test('three independent tickets use the complement of three misses', () => {
  // SSQ: all blue hits plus red-only 4, 5 or 6 matches.
  const ssq = (1107568 + 15 * (15 * 351 + 6 * 27 + 1)) / (1107568 * 16)
  // DLT: no back hits and at most two front, or one back and at most one front.
  const dltMiss = (45 * (142506 + 5 * 27405 + 10 * 4060) + 20 * (142506 + 5 * 27405)) / (324632 * 66)
  expect(randomRate('ssq')).toBeCloseTo(1 - (1 - ssq) ** 3, 10)
  expect(randomRate('dlt')).toBeCloseTo(1 - dltMiss ** 3, 10)
})
