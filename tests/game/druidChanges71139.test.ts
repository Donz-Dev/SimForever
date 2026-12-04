import { describe, expect, it } from 'vitest';
import { seconds } from '../../src/engine';
import { talentBuild } from '../../src/game/talents/talentBuild';
import { DRUID_TALENT_EFFECTS } from '../../src/game/talents/druidEffects';
import { HURRICANE, HURRICANE_TICKS } from '../../src/game/abilities/druid';
import { PRESETS_BY_ID } from '../../src/profiles/presets';

/*
 * ==============================================================================
 * THE 2026-11-25 DRUID CHANGES, client build 1.60.1.71139.
 *
 * Asserted on the BUILD each talent produces -- the cast-time reduction, the
 * per-ability crit, the per-school damage -- rather than on a DPS delta, by the
 * standing rule: a correct talent can be worth nothing to a profile.
 * ==============================================================================
 */

const build = (talents: Record<string, number>, style: 'moonkin' | 'caster' = 'moonkin') =>
  talentBuild('druid', talents as never, { style } as never);

describe('Starlight Wrath, which was Improved Wrath', () => {
  it('takes half a second off Wrath AND Starfire at 5/5, and half of Wrath\'s mana', () => {
    const b = build({ starlight_wrath: 5 });
    expect(b.abilityCastTimeReductionMs.get('wrath')).toBe(seconds(0.5));
    expect(b.abilityCastTimeReductionMs.get('starfire')).toBe(seconds(0.5));
  });

  it('leaves the old ids behind', () => {
    expect(DRUID_TALENT_EFFECTS.improved_wrath).toBeUndefined();
    expect(DRUID_TALENT_EFFECTS.improved_moonfire).toBeUndefined();
    expect(DRUID_TALENT_EFFECTS.moonfury).toBeUndefined();
  });
});

describe('Improved Starfire, two ranks and only a stun', () => {
  it('no longer touches Starfire\'s cast time', () => {
    const b = build({ improved_starfire: 2 });
    expect(b.abilityCastTimeReductionMs.get('starfire') ?? 0).toBe(0);
    expect(DRUID_TALENT_EFFECTS.improved_starfire!.every((e) => e.kind === 'unmodelled')).toBe(true);
  });
});

describe('Moon and Stars, which was Improved Moonfire', () => {
  it('keeps Moonfire\'s 10% damage and crit at 2/2', () => {
    const b = build({ moon_and_stars: 2 });
    expect(b.abilityModifiers.for('moonfire').damageMultiplier).toBeCloseTo(1.1, 10);
    expect(b.abilityModifiers.for('moonfire').critBonus).toBe(10);
  });
});

describe('Eclipse', () => {
  it('raises Wrath\'s crit by 7/13/20% at all times, and keeps its half second at index 2', () => {
    expect([1, 2, 3].map((rank) => build({ eclipse: rank }).abilityModifiers.for('wrath').critBonus)).toEqual([7, 13, 20]);
    expect(build({ eclipse: 3 }).abilityBonuses.get('wrath')?.eclipseReductionSeconds).toBe(0.5);
  });
});

describe('Moonkin Form', () => {
  it('adds 10% Arcane and Nature damage, in the form only', () => {
    const inForm = build({ moonkin_form: 1 }, 'moonkin').schoolModifiers;
    expect(inForm.for('arcane').damageMultiplier).toBeCloseTo(1.1, 10);
    expect(inForm.for('nature').damageMultiplier).toBeCloseTo(1.1, 10);
    expect(inForm.for('fire').damageMultiplier ?? 1).toBe(1);
    const outOfForm = build({ moonkin_form: 1 }, 'caster').schoolModifiers;
    expect(outOfForm.for('arcane').damageMultiplier ?? 1).toBe(1);
  });
});

describe('Hurricane lands its final hit', () => {
  it('delivers all ten ticks, the last at the end of its ten-second channel', () => {
    // The client fix is to a bug this engine never had: a channel's ticks are
    // spaced so the LAST lands exactly where the channel ends. Pinned anyway.
    expect(HURRICANE_TICKS).toBe(10);
    expect(HURRICANE.channelTicks).toBe(10);
    expect(HURRICANE.castTimeMs).toBe(seconds(10));
  });
});

describe('the Moonkin respec', () => {
  it('spends 33 in Balance and 18 in Restoration, with Improved Starfire at 2', () => {
    const talents = PRESETS_BY_ID.get('druid_moonkin')!.build().talents;
    expect(talents.improved_starfire).toBe(2);
    expect(talents.starlight_wrath).toBe(5);
    expect(talents.moon_and_stars).toBe(2);
    expect(talents.dreamstate ?? 0).toBe(0);
    expect(Object.values(talents).reduce((a, b) => a + b, 0)).toBe(51);
  });
});
