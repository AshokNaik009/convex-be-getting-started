import { describe, expect, it } from 'vitest';
import { normalize, score, isInitialismOf, NAME_MATCH_STRONG, NAME_MATCH_WEAK } from '../src/index.js';

/**
 * Under-matching and over-matching are weighted equally here, per the PRD. A
 * resolver that never matches is as broken as one that matches everything, and
 * only the negative cases catch the second failure.
 */

describe('normalize', () => {
  const suffixCases: Array<[string, string, string]> = [
    ['LLC vs FZE', 'Meridian Holdings LLC', 'Meridian Holdings FZE'],
    ['Ltd vs Limited', 'Navig8 Topco Ltd', 'Navig8 Topco Limited'],
    ['FZ-LLC vs FZ LLC', 'Gulf Trading FZ-LLC', 'Gulf Trading FZ LLC'],
    ['PJSC vs PSC', 'Emirates Steel PJSC', 'Emirates Steel PSC'],
    ['LLP vs LP', 'Baker Advisory LLP', 'Baker Advisory LP'],
    ['Holdings vs Group', 'Meridian Holdings', 'Meridian Group'],
    ['punctuation', 'A.B.C. Trading Co.', 'ABC Trading Co'],
    ['ampersand', 'Smith & Partners', 'Smith and Partners'],
    ['parenthetical qualifier', 'Investcorp Holdings (c)', 'Investcorp Holdings'],
  ];

  it.each(suffixCases)('%s canonicalises to the same entity', (_label, a, b) => {
    expect(normalize(a).canonical).toBe(normalize(b).canonical);
  });

  it('sheds several stacked suffixes, not just one', () => {
    expect(normalize('Acme Holdings Group Ltd').canonical).toBe(normalize('Acme').canonical);
  });

  it('records which suffixes were stripped', () => {
    expect(normalize('Meridian Holdings FZE').suffixes).toContain('fze');
  });

  it('flags non-Latin script rather than mangling it', () => {
    // Real: Investcorp's GLEIF legal name, verified 2026-08-29.
    const arabic = normalize('انفستكورب القابضة ش.م.ب (مقفلة)');
    expect(arabic.nonLatin).toBe(true);
    expect(arabic.canonical.length).toBeGreaterThan(0);
  });
});

describe('score — transliteration variance in Arabic-origin names', () => {
  const shouldMatch: Array<[string, string]> = [
    ['Al Tamimi Trading', 'Al-Tamimi Trading'],
    ['Al Tamimi Trading', 'AlTamimi Trading'],
    ['Al Tamimi Trading', 'El Tamimi Trading'],
    ['Mohammed Bin Rashid Holdings', 'Muhammad Bin Rashid Holdings'],
    ['Mohamed Ben Rashid Holdings', 'Mohammad Bin Rashid Holdings'],
    ['Abdul Aziz Group', 'Abdulaziz Group'],
    ['Sheikh Zayed Investments', 'Shaikh Zayed Investments'],
    ['Al Maktoum Enterprises', 'Al Makhtoum Enterprises'],
    ['Khalifa Industries', 'Kalifa Industries'],
  ];

  it.each(shouldMatch)('"%s" matches "%s"', (a, b) => {
    expect(score(a, b)).toBeGreaterThanOrEqual(NAME_MATCH_STRONG);
  });
});

describe('score — negative cases (over-matching is the silent failure)', () => {
  const shouldNotMatch: Array<[string, string]> = [
    // Genuinely different companies that share a common Gulf name element.
    ['Al Tamimi Trading', 'Al Futtaim Trading'],
    ['Emirates Steel', 'Emirates Airlines'],
    ['Navig8 Topco Holdings', 'Navigate Topco Holdings'],
    ['Gulf Petroleum', 'Gulf Petrochemicals'],
    ['Abu Dhabi National Oil Company', 'Abu Dhabi National Energy Company'],
    ['Meridian Capital', 'Meridian Logistics'],
  ];

  it.each(shouldNotMatch)('"%s" does NOT strongly match "%s"', (a, b) => {
    expect(score(a, b)).toBeLessThan(NAME_MATCH_STRONG);
  });

  it('unrelated names score below the weak threshold', () => {
    expect(score('Meridian Holdings', 'Bunker Fuels International')).toBeLessThan(NAME_MATCH_WEAK);
  });

  it('reports no similarity across scripts rather than a misleading low score', () => {
    // A low number here would read as "checked and different"; 0 means "cannot compare".
    expect(score('Investcorp Holdings BSC', 'انفستكورب القابضة')).toBe(0);
  });
});

describe('score — properties', () => {
  it('is symmetric', () => {
    expect(score('Meridian Holdings FZE', 'Meridian Holding LLC')).toBe(
      score('Meridian Holding LLC', 'Meridian Holdings FZE'),
    );
  });

  it('scores identity as 1', () => {
    expect(score('Navig8 Topco Holdings Inc', 'Navig8 Topco Holdings Inc')).toBe(1);
  });

  it('is monotonic: a strictly closer pair never scores lower than a more distant one', () => {
    const base = 'Meridian Holdings Limited';
    const near = score(base, 'Meridian Holdings Ltd');
    const far = score(base, 'Meridian Petroleum Ltd');
    const further = score(base, 'Sunrise Logistics Ltd');
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(further);
  });

  it('stays within 0..1', () => {
    for (const [a, b] of [
      ['', 'x'],
      ['x', ''],
      ['Ltd', 'Limited'],
      ['A', 'B'],
    ] as const) {
      const s = score(a, b);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
    }
  });
});

describe('isInitialismOf', () => {
  it('recognises ADNOC as an initialism of its expansion', () => {
    expect(isInitialismOf('ADNOC', 'Abu Dhabi National Oil Company')).toBe(true);
  });

  it('does not treat an unrelated short name as an initialism', () => {
    expect(isInitialismOf('MEDCO', 'Abu Dhabi National Oil Company')).toBe(false);
  });

  it('ignores single characters', () => {
    expect(isInitialismOf('A', 'Abu Dhabi National Oil Company')).toBe(false);
  });
});
