import { describe, expect, it } from 'vitest';
import { compareVersions, isValidRange, isValidVersion, latestVersion, satisfies } from '../src/lib/semver.js';

describe('semver', () => {
  it('parses strict versions only', () => {
    expect(isValidVersion('1.2.3')).toBe(true);
    expect(isValidVersion('1.2.3-alpha.1')).toBe(true);
    expect(isValidVersion('0.1')).toBe(false);
    expect(isValidVersion('1.2.3.4')).toBe(false);
    expect(isValidVersion('v1.2.3')).toBe(false);
    expect(isValidVersion('01.2.3')).toBe(false);
  });

  it('orders versions including prereleases', () => {
    expect(compareVersions('1.0.0', '1.0.1')).toBe(-1);
    expect(compareVersions('1.0.0-alpha', '1.0.0')).toBe(-1);
    expect(compareVersions('1.0.0-alpha.2', '1.0.0-alpha.10')).toBe(-1);
    expect(compareVersions('2.0.0', '2.0.0')).toBe(0);
  });

  it('matches POORIA ranges', () => {
    expect(satisfies('^1.2.3', '1.9.9')).toBe(true);
    expect(satisfies('^1.2.3', '2.0.0')).toBe(false);
    expect(satisfies('^0.2.3', '0.2.9')).toBe(true);
    expect(satisfies('^0.2.3', '0.3.0')).toBe(false);
    expect(satisfies('~1.2.3', '1.2.9')).toBe(true);
    expect(satisfies('~1.2.3', '1.3.0')).toBe(false);
    expect(satisfies('1.2', '1.2.7')).toBe(true);
    expect(satisfies('1.2', '1.3.0')).toBe(false);
    expect(satisfies('1', '1.4.0')).toBe(true);
    expect(satisfies('>=1.0.0 <2.0.0', '1.5.0')).toBe(true);
    expect(satisfies('>=1.0.0, <2.0.0', '2.0.0')).toBe(false);
    expect(satisfies('^1.0.0 || ^3.0.0', '3.1.0')).toBe(true);
    expect(satisfies('*', '9.9.9')).toBe(true);
    expect(satisfies('=1.2.3', '1.2.3')).toBe(true);
    expect(satisfies('>=0.1.0', '0.1.0')).toBe(true);
  });

  it('does not match prereleases unless named', () => {
    expect(satisfies('>=0.1.0', '0.2.0-beta')).toBe(false);
    expect(satisfies('>=0.2.0-beta', '0.2.0-beta')).toBe(true);
  });

  it('rejects malformed ranges', () => {
    expect(isValidRange('^')).toBe(false);
    expect(isValidRange('nonsense')).toBe(false);
    expect(isValidRange('>=1.0.0 <')).toBe(false);
    expect(isValidRange('>=1.0.0 <2.0.0')).toBe(true);
  });

  it('picks the highest release', () => {
    expect(latestVersion(['1.0.0', '2.0.0', '1.5.0'])).toBe('2.0.0');
    expect(latestVersion(['2.0.0-beta', '1.0.0'])).toBe('1.0.0');
    expect(latestVersion(['2.0.0-beta', '2.0.0-rc.1'])).toBe('2.0.0-rc.1');
    expect(latestVersion(['nope'])).toBe(null);
  });
});
