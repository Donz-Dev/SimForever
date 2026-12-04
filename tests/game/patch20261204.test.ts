import { describe, expect, it } from 'vitest';
import type { TelemetryEvent } from '../../src/engine';
import { blendThreat, castAbility, resolveCast, seconds } from '../../src/engine';
import { createPlayer } from '../../src/game/actors/createPlayer';
import { AIMED_SHOT, MULTI_SHOT, STRIDER_KICK } from '../../src/game/abilities/hunter';
import { EVISCERATE, SINISTER_STRIKE } from '../../src/game/abilities/rogue';
import { LACERATE } from '../../src/game/auras/druid';
import { bootKnifeAura, ROGUE_FINISHER_IDS } from '../../src/game/auras/rogue';
import {
  MAELSTROM_POWER_AURA_ID,
  MAELSTROM_WEAPON_MAX_STACKS,
  maelstromWeaponAura,
} from '../../src/game/auras/shaman';
import {
  LACERATE_BLEED_THREAT_MULTIPLIER,
  LACERATE_WEAPON_THREAT_MULTIPLIER,
  MAUL_THREAT_MULTIPLIER,
  PRIMAL_BITE_THREAT_MULTIPLIER,
} from '../../src/game/combat/threat';
import { talentNumber } from '../../src/game/talents/talentValues';
import { buildSimulation } from '../helpers/buildSimulation';
import { makeAttacker, makeTarget } from '../helpers/actors';
import { legalise } from '../helpers/legalTalents';

/*
 * The owner's 2026-12-04 notes, read against client 1.60.1.71139. Each test
 * pins a MECHANISM the notes added; the plain figures are pinned beside the
 * constants they changed, in their own classes' test files.
 */

describe('Lacerate threat: 2.3 on the bleed, 1.5 on the weapon damage', () => {
  it('states the figures, and the other two Bear abilities', () => {
    expect(LACERATE_BLEED_THREAT_MULTIPLIER).toBe(2.3);
    expect(LACERATE_WEAPON_THREAT_MULTIPLIER).toBe(1.5);
    expect(MAUL_THREAT_MULTIPLIER).toBe(1.2);
    expect(PRIMAL_BITE_THREAT_MULTIPLIER).toBe(2.1);
  });

  it('blends the two by each half of the hit, written out by hand', () => {
    const shares = { base: 2.3, weapon: 1.5 };
    expect(blendThreat(shares, 4, 0)).toBeCloseTo(2.3, 12);
    expect(blendThreat(shares, 0, 100)).toBeCloseTo(1.5, 12);
    // 4 of bleed beside 96 of weapon: (4 x 2.3 + 96 x 1.5) / 100.
    expect(blendThreat(shares, 4, 96)).toBeCloseTo((4 * 2.3 + 96 * 1.5) / 100, 12);
  });

  it('puts the blend on every tick, between the two and nearer the weapon at stacks', () => {
    const events: TelemetryEvent[] = [];
    const bear = makeAttacker({
      autoAttack: 'none',
      stats: { attackPower: 1000 },
      weapons: { mainHand: { name: 'Paw', swingTimerMs: 2500, baseDamage: 200, damageVariance: 0 } },
    });
    const target = makeTarget({ maxHealth: 10_000_000 });
    const simulation = buildSimulation([bear, target], {}, { emit: (e) => events.push(e) });
    simulation.begin();
    for (let i = 0; i < 5; i += 1) simulation.applyAura(target, LACERATE, bear.id);
    simulation.advanceTo(seconds(4));

    const ticks = events.filter(
      (e): e is Extract<TelemetryEvent, { type: 'damage' }> =>
        e.type === 'damage' && e.abilityId === 'lacerate' && e.amount > 0,
    );
    expect(ticks.length).toBeGreaterThan(0);
    for (const tick of ticks) {
      expect(tick.threatMultiplier).toBeDefined();
      expect(tick.threatMultiplier!).toBeGreaterThan(1.5);
      expect(tick.threatMultiplier!).toBeLessThan(2.3);
      // A whole swing of weapon damage against 4 of bleed: far nearer 1.5.
      expect(tick.threatMultiplier!).toBeLessThan(1.6);
    }
  });
});

describe('Strider Kick shares a cooldown with Aimed Shot and Multi-Shot', () => {
  const hunter = () =>
    makeAttacker({
      autoAttack: 'none',
      abilities: [AIMED_SHOT, MULTI_SHOT, STRIDER_KICK],
      resources: [{ type: 'mana', maximum: 100_000 }],
    });

  it('puts the two shots on 8 seconds', () => {
    const actor = hunter();
    actor.abilities.consumeCharge('strider_kick', 0);
    expect(actor.abilities.groupRemaining('aimed_shot', 0)).toBe(8000);
    expect(actor.abilities.groupRemaining('multi_shot', 0)).toBe(8000);
  });

  it('and either shot puts Strider Kick on 6', () => {
    for (const shot of ['aimed_shot', 'multi_shot']) {
      const actor = hunter();
      actor.abilities.consumeCharge(shot, 0);
      expect(actor.abilities.groupRemaining('strider_kick', 0), shot).toBe(6000);
    }
  });
});

describe("Boot Knife: 10 energy off the next finishing move", () => {
  it('reads index 2 of the talent row', () => {
    expect(talentNumber('rogue', 'boot_knife', 5, 2)).toBe(10);
  });

  it('takes 10 off a finisher and nothing off a builder', () => {
    const rogue = makeAttacker({
      autoAttack: 'none',
      abilities: [EVISCERATE, SINISTER_STRIKE],
      resources: [{ type: 'energy', maximum: 100 }],
    });
    const simulation = buildSimulation([rogue, makeTarget()]);
    simulation.applyAura(rogue, bootKnifeAura(10), rogue.id);

    expect(resolveCast(rogue, EVISCERATE).costAmount).toBe(EVISCERATE.cost!.amount - 10);
    expect(resolveCast(rogue, SINISTER_STRIKE).costAmount).toBe(SINISTER_STRIKE.cost!.amount);
    expect(ROGUE_FINISHER_IDS).toContain('eviscerate');
    expect(ROGUE_FINISHER_IDS).not.toContain('sinister_strike');
  });
});

describe("Maelstrom Weapon's hit and per-stack damage, for the bolt that spends it", () => {
  it('reads the client row: 1/3/5/7/9 hit and 3/6/9/12/15 damage', () => {
    expect([1, 2, 3, 4, 5].map((rank) => talentNumber('shaman', 'maelstrom_weapon', rank, 4))).toEqual([
      1, 3, 5, 7, 9,
    ]);
    expect([1, 2, 3, 4, 5].map((rank) => talentNumber('shaman', 'maelstrom_weapon', rank, 5))).toEqual([
      3, 6, 9, 12, 15,
    ]);
    // And the rate the patch-note layer used to carry, now from the client.
    expect(talentNumber('shaman', 'maelstrom_weapon', 5, 3)).toBe(10);
  });

  it('carries the stacks it was spent at onto the bolt, and leaves with the bolt', () => {
    const shaman = makeAttacker({
      autoAttack: 'none',
      abilities: createPlayer({ race: 'troll', characterClass: 'shaman' }).abilities.all,
      resources: [{ type: 'mana', maximum: 50_000 }],
    });
    const target = makeTarget({ maxHealth: 10_000_000 });
    const simulation = buildSimulation([shaman, target]);
    simulation.begin();
    simulation.applyAura(shaman, maelstromWeaponAura(20, 9, 15), shaman.id);
    shaman.auras.get('maelstrom_weapon')!.stacks = MAELSTROM_WEAPON_MAX_STACKS - 2;

    const bolt = shaman.abilities.get('lightning_bolt')!;
    expect(castAbility(simulation, shaman, bolt, target)).toEqual({ ok: true });
    // Spent at the START of the cast: three stacks, so +45% and +9 hit.
    expect(shaman.auras.has('maelstrom_weapon')).toBe(false);
    const power = shaman.abilityModifierFor('lightning_bolt');
    expect(power.damageMultiplier).toBeCloseTo(1.45, 10);
    expect(power.hitBonus).toBe(9);
    expect(shaman.auras.has(MAELSTROM_POWER_AURA_ID)).toBe(true);

    simulation.advanceTo(seconds(5));
    expect(shaman.auras.has(MAELSTROM_POWER_AURA_ID)).toBe(false);
  });
});

describe('Call of Thunder halves Lightning Bolt and Chain Lightning', () => {
  it('reads its hand-filled 50 at index 1, beside the 5', () => {
    expect(talentNumber('shaman', 'call_of_thunder', 1, 0)).toBe(5);
    expect(talentNumber('shaman', 'call_of_thunder', 1, 1)).toBe(50);
  });

  it('halves the cost on a built character, and only of those two', () => {
    // A talent's cast modifier arrives as an OPENING aura, so the fight has to begin.
    const shaman = (talents: Record<string, number>) => {
      const player = createPlayer({ race: 'troll', characterClass: 'shaman', talents });
      buildSimulation([player, makeTarget()]).begin();
      return player;
    };
    /*
     * THE SAME ALLOCATION EITHER SIDE, the one point apart. The padding that
     * makes the talent legal carries a cost cut of its own, and two cuts on one
     * ability SUBTRACT FROM THE BASE additively -- so the difference is half the
     * BASE cost, not half of what is left.
     */
    const allocation = legalise({ call_of_thunder: 1 }, 'shaman');
    const withIt = shaman(allocation);
    const without = shaman({ ...allocation, call_of_thunder: 0 });
    expect(withIt.auras.has('talent_call_of_thunder')).toBe(true);
    expect(without.auras.has('talent_call_of_thunder')).toBe(false);
    for (const id of ['lightning_bolt', 'chain_lightning']) {
      const base = withIt.abilities.get(id)!.cost!.amount;
      const plain = resolveCast(without, without.abilities.get(id)!).costAmount;
      expect(resolveCast(withIt, withIt.abilities.get(id)!).costAmount, id).toBeCloseTo(plain - base / 2, 6);
    }
    const shock = 'earth_shock';
    expect(resolveCast(withIt, withIt.abilities.get(shock)!).costAmount).toBeCloseTo(
      resolveCast(without, without.abilities.get(shock)!).costAmount,
      6,
    );
  });
});
