import { describe, expect, it } from 'vitest';
import { daysBetween, parseNumber, todayIso } from './numbers';

describe('parseNumber', () => {
  it.each([
    ['42.5', 42.5],
    ['42,5', 42.5],
    [' 38,52 ', 38.52],
    ['152 340', 152340],
    ['152 340', 152340],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['7', 7],
    ['.5', 0.5],
    [12, 12],
  ])('reads %j as %d', (input, expected) => {
    expect(parseNumber(input)).toBe(expected);
  });

  it.each(['', '  ', 'abc', '12a', '1,2,3x', null, undefined, NaN])('rejects %j', (input) => {
    expect(parseNumber(input as string)).toBeNull();
  });
});

describe('dates', () => {
  it('formats today as a local ISO date', () => {
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('counts days between two dates', () => {
    expect(daysBetween('2026-03-01', '2026-03-31')).toBe(30);
  });
});
