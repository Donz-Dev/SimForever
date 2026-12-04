import { describe, expect, it } from 'vitest';
import {
  HIT_POINTS_PER_LOW_STAMINA,
  STAMINA_LOW_POINTS,
  conversionsFor,
  hitPointsFromStamina,
} from '../../src/game/character/conversions';
import {
  LACERATE,
  LACERATE_DURATION_MS,
  LACERATE_TICK_INTERVAL_MS,
  LACERATE_TOTAL,
  LACERATE_MAX_STACKS,
} from '../../src/game/auras/druid';
import { LACERATE_TICK_WEAPON_FRACTION_PER_APPLICATION } from '../../src/game/combat/coefficients';
import { LACERATE_ABILITY } from '../../src/game/abilities/druid';

/*
 * ==============================================================================
 * THE OWNER'S 2026-12-04 CHANGES.
 *
 *   "Stamina now provides 15 health per point of Stamina above 20 points (was
 *    10 health per point)." The first 20 give 1 each -- their ruling, asked.
 *
 *   "Lacerate is https://www.wowhead.com/forever/spell=1328617/lacerate" --
 *    rank 1, the talent's own: 15 rage, 20 damage over 15 sec ("4 damage every
 *    3 sec"), plus 10% weapon damage per application, five stacks.
 * ==============================================================================
 */
describe('stamina is 1 health a point for the first 20 and 15 above', () => {
  it('reads the two rates from one rule', () => {
    expect(STAMINA_LOW_POINTS).toBe(20);
    expect(HIT_POINTS_PER_LOW_STAMINA).toBe(1);
    expect(conversionsFor('warrior').hitPointsPerStamina).toBe(15);
  });

  it('is linear either side of the threshold, and the threshold is where it bends', () => {
    expect(hitPointsFromStamina(0, 15)).toBe(0);
    expect(hitPointsFromStamina(10, 15)).toBe(10);
    expect(hitPointsFromStamina(20, 15)).toBe(20);
    expect(hitPointsFromStamina(21, 15)).toBe(35);
    expect(hitPointsFromStamina(100, 15)).toBe(20 + 80 * 15);
    // Every class shares it.
    for (const id of ['warrior', 'mage', 'druid', 'hunter', 'rogue', 'paladin', 'priest', 'shaman', 'warlock'] as const) {
      expect(conversionsFor(id).hitPointsPerStamina, id).toBe(15);
    }
  });
});

describe('Lacerate is spell 1328617', () => {
  it('bleeds 20 over 15 seconds, 4 a tick, plus 10% weapon damage a stack', () => {
    expect(LACERATE_TOTAL).toBe(20);
    expect(LACERATE_DURATION_MS).toBe(15_000);
    expect(LACERATE_TICK_INTERVAL_MS).toBe(3_000);
    expect(LACERATE_TOTAL / (LACERATE_DURATION_MS / LACERATE_TICK_INTERVAL_MS)).toBe(4);
    expect(LACERATE_TICK_WEAPON_FRACTION_PER_APPLICATION).toBe(0.2);
    expect(LACERATE_MAX_STACKS).toBe(5);
    expect(LACERATE.maxStacks).toBe(5);
    expect(LACERATE_ABILITY.cost).toEqual({ resource: 'rage', amount: 15 });
  });
});
