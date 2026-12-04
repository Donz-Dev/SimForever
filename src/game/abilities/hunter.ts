import type { Ability, AuraDefinition, Combatant, SimulationContext } from '../../engine';
import { dealDamage, seconds } from '../../engine';
import { areaTargets } from '../combat/multiTarget';
import { VOLLEY_TICK_RAP_COEFFICIENT } from '../combat/coefficients';
import { baseManaFor } from '../character/baseStatLookup';
import {
  ASPECT_AURA_IDS,
  ASPECT_OF_THE_BEAST,
  ASPECT_OF_THE_HAWK,
  HUNTERS_MARK,
  BESTIAL_WRATH,
  HAWK_ABILITY_ID,
  HAWK_AURAS,
  HAWK_DAMAGE_NAME,
  HAWK_UNMODELLED,
  hawkStrikeDamage,
  EXPLOSIVE_TRAP,
  IMMOLATION_TRAP,
  RAPID_FIRE,
  SERPENT_STING,
  rapidRecuperationAura,
} from '../auras/hunter';

/** The midpoint of a stated range. The combat table supplies the spread. */
const midpoint = (low: number, high: number) => (low + high) / 2;

/** Both traps deal Fire. Declared here as it is in `auras/hunter.ts`. */
const FIRE = 'fire' as const;

/**
 * Hunter abilities, from the WoW Forever beta client and the Forever Hunter
 * wiki.
 *
 * ----------------------------------------------------------------------------
 * ALMOST EVERY NUMBER HERE IS A FOREVER NUMBER RATHER THAN A CLASSIC ONE, and
 * the wiki lists them side by side. A few examples, Classic first:
 *
 *   Arcane Shot r8      183 -> 217, and it now scales with 10% RAP
 *   Aimed Shot r6       600 -> 166 bonus, and the cast is 2s rather than 3
 *   Serpent Sting r9    490 -> 555 total, and it now scales with 15% RAP
 *   Raptor Strike r8    140 -> 70 bonus
 *
 * Reading any of these from Classic would have been badly wrong in both
 * directions at once. The spellbook agrees with the wiki on every one.
 *
 * THE FIRST ATTACK POWER COEFFICIENTS ON ABILITIES. Arcane Shot takes 10% of
 * ranged attack power and Serpent Sting 15% over its duration -- which is the
 * Hunter's whole identity as a scaling class and is why these two are the ones
 * Forever bothered to give coefficients to.
 *
 * MELEE RESETS THE RANGED SWING TIMER, which the wiki reports as current
 * behaviour and flags as possibly unintended. Not modelled: it would make
 * melee weaving a loss, and acting on a sentence that says a behaviour may be
 * a bug is worse than recording it. See `docs/`.
 * ----------------------------------------------------------------------------
 */

const MAIN_HAND = 'mainHand' as const;
const RANGED = 'ranged' as const;
const PHYSICAL = 'physical' as const;

/** A Hunter's base mana, which a "% of base mana" cost is a share of. */
export const HUNTER_BASE_MANA = baseManaFor('orc', 'hunter');
const shareOfBase = (fraction: number) => Math.round(HUNTER_BASE_MANA * fraction);

/**
 * Cast an aspect, removing whichever one is up.
 *
 * "Only one Aspect can be active at a time" -- the same exclusivity a stance
 * and a seal already have, handled in one place so a new aspect cannot forget
 * it.
 */
function castAspect(
  simulation: SimulationContext,
  caster: Combatant,
  aspect: AuraDefinition,
): void {
  for (const id of ASPECT_AURA_IDS) {
    if (id !== aspect.id) caster.auras.remove(simulation, id);
  }
  simulation.applyAura(caster, aspect, caster.id);
}

// ---------------------------------------------------------------------------
// Aspects
// ---------------------------------------------------------------------------

export const ASPECT_OF_THE_HAWK_ABILITY: Ability = {
  id: 'aspect_of_the_hawk',
  name: 'Aspect of the Hawk',
  cost: { resource: 'mana', amount: 120 },
  requiresTarget: false,
  canCast: ({ caster }) => !caster.auras.has('aspect_of_the_hawk'),
  onCast: ({ simulation, caster }) => castAspect(simulation, caster, ASPECT_OF_THE_HAWK),
};

/**
 * Hunter’s Mark. One instant cast on the pull, and it lasts the fight.
 *
 * The aura carries the caveat: it is really a debuff on the TARGET that helps
 * every attacker, and with one attacker a buff on the Hunter is the same
 * number. See `HUNTERS_MARK`.
 */
export const HUNTERS_MARK_ABILITY: Ability = {
  id: 'hunters_mark',
  name: "Hunter’s Mark",
  cost: { resource: 'mana', amount: 60 },
  requiresTarget: true,
  canCast: ({ caster }) => !caster.auras.has('hunters_mark'),
  onCast: ({ simulation, caster }) => {
    simulation.applyAura(caster, HUNTERS_MARK, caster.id);
  },
  unmodelled:
    'It is really a debuff on the TARGET, raising the ranged attack power of ' +
    'every attacker against it. With one attacker that is the same number, so ' +
    'it is applied to the Hunter -- the difference would only show in a raid.',
};

export const ASPECT_OF_THE_BEAST_ABILITY: Ability = {
  id: 'aspect_of_the_beast',
  name: 'Aspect of the Beast',
  cost: { resource: 'mana', amount: 110 },
  requiresTarget: false,
  canCast: ({ caster }) => !caster.auras.has('aspect_of_the_beast'),
  onCast: ({ simulation, caster }) => castAspect(simulation, caster, ASPECT_OF_THE_BEAST),
};

// ---------------------------------------------------------------------------
// Shots
// ---------------------------------------------------------------------------

/**
 * Arcane Shot: "causes 217 Arcane damage", and in Forever it scales.
 *
 * "NOW SCALES WITH 10% OF RANGED ATTACK POWER. Classic Spell Power scaling
 * removed." Both halves of that matter: the coefficient is new AND the old one
 * is gone, so reading this from Classic would have scaled it off a stat a
 * Hunter does not stack.
 */
/*
 * 280, NOT THE CAPTURE'S 217: foreverchanges.pro's Hunter diff, pasted by the ruleset owner (2026-11-02) --
 * "Deals 25, 35, 50, 85, 120, 175, 220 and 280 Arcane damage by rank instead
 * of 20, 26, 39, 65, 94, 134, 170 and 217." foreverchanges.pro wins where the
 * two sources disagree, by the owner's standing rule.
 */
/*
 * 196 SINCE THE OWNER'S 2026-12-04 NOTES, "Arcane Shot damage reduced by 30%",
 * which the client reads at 1.60.1.71139: "causes 196 Arcane damage". 280 x 0.7.
 */
export const ARCANE_SHOT_DAMAGE = 196;
// 0.15 since 1.60.1.70755: "Attack Power coefficient raised from 0.1 to 0.15".
export const ARCANE_SHOT_RAP_COEFFICIENT = 0.15;

/**
 * 11% OF BASE MANA, AT EVERY RANK, by the owner's 2026-11-11 note -- and
 * foreverchanges.pro's 1.60.1.70888 diff already reads "Costs 11% of base mana
 * instead of 190 Mana". Summon Hawk costs the same share, "same as Arcane
 * Shot", so the two read one constant.
 */
export const ARCANE_SHOT_BASE_MANA_FRACTION = 0.11;

export const ARCANE_SHOT: Ability = {
  id: 'arcane_shot',
  name: 'Arcane Shot',
  cost: { resource: 'mana', amount: shareOfBase(ARCANE_SHOT_BASE_MANA_FRACTION) },
  cooldownMs: seconds(6),
  /*
   * SIX SECONDS ON THE GROUP WHATEVER A TALENT DOES TO THIS ABILITY, which is
   * Improved Arcane Shot's second sentence: "Does not affect the cooldown of
   * abilities which share a cooldown with Arcane Shot." Summon Hawk shares one.
   *
   * WRITTEN AS THE SAME CONSTANT THE COOLDOWN USES, so the two cannot drift --
   * what differs is that `abilityCooldown` reduces `cooldownMs` on this
   * character's copy and leaves this alone.
   */
  cooldownGroupMs: seconds(6),
  // Shares its cooldown with Summon Hawk, which the wiki states.
  cooldownGroup: 'arcane_shot',
  attackTable: 'ranged-special',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: 'arcane',
      baseAmount:
        ARCANE_SHOT_DAMAGE +
        caster.stats.effective.rangedAttackPower * ARCANE_SHOT_RAP_COEFFICIENT,
      powerCoefficient: 0,
      attackTable: ability.attackTable,
      weaponSlot: RANGED,
    });
  },
};

/**
 * AUTO SHOT IS NOT SUSPENDED BY ANY OF THE THREE CAST SHOTS, which is the
 * ruleset owner's ruling and reverses the one every Hunter list here was
 * written against.
 *
 * ----------------------------------------------------------------------------
 * THEIR WORDS: "a previous ruling where ranged auto-attack on hunters is paused
 * while casting sniper shot, aimed shot, and multi-shot. This is no longer the
 * case. The ranged auto-attack is not paused or suspended. It will trigger
 * DURING the cast of the named skills above."
 *
 * SO IT IS `swingTimer: 'continue'` AND NOT `'hold'`. The suspension had TWO
 * halves and the ruling removes both: the cast no longer resets the ranged
 * timer, AND a shot that comes due inside the cast lands inside the cast
 * rather than waiting for it. `hold` only removes the first, which would have
 * left a four-second Sniper Shot deferring a shot by over a second on a
 * 2.8-second hasted bow -- most of the loss, kept, with nothing to show it.
 *
 * DECLARED ON THESE THREE AND NOT DERIVED FROM "it is a shot", because a
 * ruling covers what it says and is not extended by analogy -- the rule that
 * made Immolation Trap wait to be named rather than following Explosive Trap
 * in. Every other cast in the game still interrupts the swing in progress.
 *
 * WHAT IT MAKES STALE IS THE REASONING IN `rotations/hunter.ts`, not its
 * entries. All three of the owner's shot casts are gated there on "a ranged
 * auto-attack has fired in the last 0.5 seconds", and the whole argument for
 * that gate was the bow cycle a badly-timed cast threw away. The gate is the
 * owner's and stays; that it now costs rather than saves is a question for
 * them, recorded where the condition is declared.
 * ----------------------------------------------------------------------------
 */

/**
 * Aimed Shot: "increases ranged damage by 166", a 2-second cast.
 *
 * A TALENT IN CLASSIC AND A TRAINER ABILITY IN FOREVER, learned at 20 by every
 * Hunter -- so all three profiles have it whatever they spent. Its bonus was
 * also cut by more than two thirds, 600 to 166, which is the largest single
 * change in the class.
 */
/*
 * 350, NOT THE CAPTURE'S 166: foreverchanges.pro's Hunter diff, pasted by the ruleset owner (2026-11-02) --
 * "Increases ranged damage by 40, 70, 115, 185, 260 and 350 by rank instead of
 * 20, 34, 55, 89, 125 and 166."
 */
export const AIMED_SHOT_BONUS = 350;

export const AIMED_SHOT: Ability = {
  id: 'aimed_shot',
  name: 'Aimed Shot',
  cost: { resource: 'mana', amount: 310 },
  castTimeMs: seconds(2),
  // Ranged attack speed shortens the cast too, the owner's (round 77).
  castSpedByRangedAttackSpeed: true,
  // Auto shot runs straight through it -- see the note above Aimed Shot.
  swingTimer: 'continue',
  cooldownMs: seconds(6),
  // "Aimed Shot cooldown starts AFTER cast completion", the owner's (round 92).
  cooldownStartsOnCompletion: true,
  // "Aimed Shot shares its cooldown with Multi-Shot."
  cooldownGroup: 'aimed_shot',
  attackTable: 'ranged-special',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: PHYSICAL,
      baseAmount: AIMED_SHOT_BONUS,
      weaponScaling: { slot: RANGED, normalized: true },
      attackTable: ability.attackTable,
      weaponSlot: RANGED,
    });
  },
};

/**
 * Multi-Shot: "Fires several missiles, hitting 3 targets."
 *
 * ONE RANK IN FOREVER, down from five. It was a 0.5-second cast until the
 * owner ruled "Multi-Shot no longer has a 0.5 second cast time" (round 92), so
 * it is instant again, as Classic's was. It lands on the one target this project has, so what is shown
 * is a third of what it is worth in a pull of three -- and it shares a
 * cooldown with Aimed Shot, which is the better single-target spell.
 */
export const MULTI_SHOT_TARGETS = 3;

export const MULTI_SHOT: Ability = {
  id: 'multi_shot',
  name: 'Multi-Shot',
  cost: { resource: 'mana', amount: shareOfBase(0.139) },
  cooldownMs: seconds(6),
  cooldownGroup: 'aimed_shot',
  attackTable: 'ranged-special',
  // "hitting 3 targets", each a full shot with its own roll (round 57).
  targets: { maxTargets: MULTI_SHOT_TARGETS },
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    for (const struck of areaTargets(simulation, caster, target, ability)) {
      dealDamage(simulation, {
        source: caster,
        target: struck,
        abilityId: ability.id,
        abilityName: ability.name,
        school: PHYSICAL,
        baseAmount: 0,
        weaponScaling: { slot: RANGED, normalized: true },
        attackTable: ability.attackTable,
        weaponSlot: RANGED,
      });
    }
  },
};

/**
 * Serpent Sting: a pure damage-over-time effect on the ranged table.
 *
 * ----------------------------------------------------------------------------
 * IT ROLLS ITS TABLE, AND FOR MOST OF ITS LIFE IT DID NOT. The ability declared
 * `ranged-special` and applied its aura unconditionally, so the sting could
 * never miss -- the only DoT in the project that could not. Every other one
 * either gates the aura on `dealDamage`'s own outcome (Moonfire, Immolate,
 * Flame Shock) or rolls explicitly (Rip, Rend, Rupture, Lacerate).
 *
 * THE RULESET OWNER'S RULE IS WHAT MAKES THE SHAPE RIGHT: a DoT APPLICATION
 * rolls to hit, and once applied the effect never checks hit again. A pure DoT
 * has no damage event to carry the roll, so it has to ask for one -- which is
 * exactly what Insect Swarm and Rip already do.
 *
 * INVISIBLE BECAUSE A MISSING MISS IS NOT AN ERROR. The sting landed every
 * cast, its ticks were the right size, the damage table summed to 100%, and the
 * figure was simply high by the ranged miss chance -- about 10% of the ability
 * for a profile at 7% hit.
 *
 * NOT A SPELL, so it rolls the RANGED table rather than the spell one: the
 * ability declares `ranged-special` and keeps it, which is the table a Hunter's
 * shots resolve on and has no dodge or parry.
 * ----------------------------------------------------------------------------
 */
/** Rapid Recuperation's two numbers, handed to Serpent Sting by the talent. */
export const RAPID_RECUPERATION_BYPASS = 'rapidRecuperationBypass';
export const RAPID_RECUPERATION_SECONDS = 'rapidRecuperationSeconds';

export const SERPENT_STING_ABILITY: Ability = {
  id: 'serpent_sting',
  name: 'Serpent Sting',
  cost: { resource: 'mana', amount: 250 },
  attackTable: 'ranged-special',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target || !ability.attackTable) return;
    const roll = simulation.rollAttack(ability.attackTable, caster, target, { slot: RANGED });
    if (roll.avoided) return;
    simulation.applyAura(target, SERPENT_STING, caster.id);
    /*
     * RAPID RECUPERATION: "AFFLICTING a target with Serpent Sting" -- so only
     * a sting that LANDED opens the window, which is why this is after the
     * miss check. A build without the talent reads 0 and opens nothing.
     */
    const bypass = ability.bonuses?.[RAPID_RECUPERATION_BYPASS] ?? 0;
    const duration = ability.bonuses?.[RAPID_RECUPERATION_SECONDS] ?? 0;
    if (bypass > 0 && duration > 0) {
      simulation.applyAura(caster, rapidRecuperationAura(bypass, seconds(duration)), caster.id);
    }
  },
};

/**
 * Sniper Shot, granted by the Marksmanship talent.
 *
 * ----------------------------------------------------------------------------
 * THIS WAS WRONG IN FOUR WAYS AND ITS OWN CAPTURE HELD EVERY ANSWER, at both
 * builds. `forever-hunter-spellbook.json` has said
 * `"rank": 3, "cost": "365 Mana", "cast": "4 sec cast",
 *  "cooldown": "15 sec cooldown", "A steady snipe that increases ranged damage
 *  by 295."` since it was first captured.
 *
 * | | was | is |
 * | damage  | 160        | **295** |
 * | cost    | 200, a PLACEHOLDER | **365 mana**, stated |
 * | cast    | instant    | **4 seconds** |
 * | cooldown| 6 seconds  | **15 seconds** |
 *
 * THE RANK-1 RULE WAS APPLIED TO A CAPTURE THAT IS ALREADY MAX RANK. The old
 * comment reasoned that "the spellbook opens on rank 1, and a talent shows the
 * rank it grants" -- true of the WEBSITE, and irrelevant here, because
 * `import_forever_spells.mjs` captures max rank by construction and this entry
 * says `rank: 3`. The rule is real and it was applied to the wrong artifact.
 *
 * AND THE PLACEHOLDER CAVEAT WAS FALSE. It said "the spellbook gives the
 * ability no cost line at all"; the capture's own `cost` field says 365 Mana.
 * That is one of the 19 placeholders gone, and it was never needed.
 *
 * A FOUR-SECOND CAST IS THE PART THAT MATTERS MOST. A cast resets the ranged
 * swing timer, and auto-shot is 42% of a Marksmanship Hunter's damage on a
 * 3.2-second cycle -- so the LW Ranged priority list was measured against an
 * instant and needs measuring again. See `docs/source-cross-checks.md`.
 * ----------------------------------------------------------------------------
 */
/*
 * 590, NOT THE CAPTURE'S 295: foreverchanges.pro's Hunter diff, pasted by the ruleset owner (2026-11-02) --
 * "Deals ranged damage plus 320, 450 and 590 by rank instead of 160, 225 and
 * 295."
 */
export const SNIPER_SHOT_BONUS = 590;
export const SNIPER_SHOT_CAST_MS = seconds(4);

export const SNIPER_SHOT: Ability = {
  id: 'sniper_shot',
  name: 'Sniper Shot',
  cost: { resource: 'mana', amount: 365 },
  castTimeMs: SNIPER_SHOT_CAST_MS,
  // Ranged attack speed shortens the cast too, the owner's (round 77).
  castSpedByRangedAttackSpeed: true,
  // Auto shot runs straight through it -- see the note above Aimed Shot.
  swingTimer: 'continue',
  cooldownMs: seconds(15),
  // "Sniper Shot cooldown starts AFTER cast completion", the owner's (round 92).
  cooldownStartsOnCompletion: true,
  attackTable: 'ranged-special',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: PHYSICAL,
      baseAmount: SNIPER_SHOT_BONUS,
      weaponScaling: { slot: RANGED, normalized: true },
      attackTable: ability.attackTable,
      weaponSlot: RANGED,
    });
  },
};

// ---------------------------------------------------------------------------
// Melee
// ---------------------------------------------------------------------------

/** Raptor Strike: "melee weapon damage plus 70". Forever cut it from 140. */
export const RAPTOR_STRIKE_BONUS = 70;

/**
 * Raptor Strike, and it is ON THE NEXT SWING rather than an instant.
 *
 * ----------------------------------------------------------------------------
 * ITS CAPTURE SAID SO ALL ALONG, in the field nothing was reading.
 * `forever-hunter-spellbook.json` gives it `"range": "Next melee"` where every
 * instant in the book gives a distance, and it was declared as an ordinary
 * `melee-special` for the whole life of the class. The ruleset owner settled it
 * in the same words: "an on-next-hit ability very similar to Heroic Strike,
 * therefore the APL queues it like Heroic Strike".
 *
 * TWO THINGS CHANGE AND ONLY ONE OF THEM IS THE DAMAGE. It now replaces a swing
 * instead of landing beside one, and it stops taking a global cooldown --
 * `triggersGcd ?? onNextSwing === undefined` derives that, so the rule arrives
 * with the field and is not declared twice. Neither was visible in a DPS figure
 * that looked entirely ordinary: an instant Raptor Strike cost the right mana,
 * dealt the right damage, and quietly spent a global cooldown the melee Hunter
 * did not have to give.
 *
 * The 6-second cooldown is the capture's and is unchanged. It runs from the
 * QUEUE, not from the swing that spends it, which is the same arrangement
 * Heroic Strike has with no cooldown at all to make the difference visible.
 * ----------------------------------------------------------------------------
 */
export const RAPTOR_STRIKE: Ability = {
  id: 'raptor_strike',
  name: 'Raptor Strike',
  cost: { resource: 'mana', amount: 100 },
  cooldownMs: seconds(6),
  attackTable: 'melee-special',
  onNextSwing: MAIN_HAND,
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: PHYSICAL,
      baseAmount: RAPTOR_STRIKE_BONUS,
      weaponScaling: { slot: MAIN_HAND },
      attackTable: ability.attackTable,
      weaponSlot: MAIN_HAND,
    });
  },
};

/**
 * Mongoose Bite: "Counterattack the enemy for melee weapon damage plus 57. Can
 * only be performed after you dodge."
 *
 * ITS CONDITION NEVER FIRES ON ITS OWN, because nothing in these profiles is
 * attacked -- so no dodge, so no window. What DOES open it is Expose Prey,
 * a Survival talent the Lone Wolf melee build takes: "your attacks against
 * targets with Hunter's Mark have a 10% chance to activate your Mongoose
 * Bite". That is the only route to it here, and `canCast` reads the aura that
 * talent applies.
 */
export const MONGOOSE_BITE_BONUS = 57;

export const MONGOOSE_BITE: Ability = {
  id: 'mongoose_bite',
  name: 'Mongoose Bite',
  cost: { resource: 'mana', amount: 65 },
  cooldownMs: seconds(5),
  attackTable: 'melee-special',
  canCast: ({ caster }) => caster.auras.has('expose_prey'),
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    caster.auras.remove(simulation, 'expose_prey');
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: PHYSICAL,
      baseAmount: MONGOOSE_BITE_BONUS,
      weaponScaling: { slot: MAIN_HAND, normalized: true },
      attackTable: ability.attackTable,
      weaponSlot: MAIN_HAND,
    });
  },
};

/** Strider Kick, granted by the Survival talent: 100% melee weapon damage. */
export const STRIDER_KICK: Ability = {
  id: 'strider_kick',
  name: 'Strider Kick',
  cooldownMs: seconds(8),
  /*
   * SHARES A COOLDOWN WITH AIMED SHOT AND MULTI-SHOT, by the owner's 2026-12-04
   * notes: Strider Kick puts the two on 8 sec, and either of them puts Strider
   * Kick on 6 sec. One group does both, because a group's lockout is what the
   * CASTER imposes -- Strider Kick's own 8, and Aimed Shot's or Multi-Shot's 6.
   */
  cooldownGroup: 'aimed_shot',
  attackTable: 'melee-special',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: PHYSICAL,
      baseAmount: 0,
      weaponScaling: { slot: MAIN_HAND, normalized: true },
      attackTable: ability.attackTable,
      weaponSlot: MAIN_HAND,
    });
  },
};

// ---------------------------------------------------------------------------
// Cooldowns
// ---------------------------------------------------------------------------

export const RAPID_FIRE_ABILITY: Ability = {
  id: 'rapid_fire',
  name: 'Rapid Fire',
  cost: { resource: 'mana', amount: 100 },
  cooldownMs: seconds(300),
  requiresTarget: false,
  // OFF THE GLOBAL COOLDOWN, by the owner: "Ensure Rapid Fire and Bestial Wrath
  // have no global cooldown." It was on one by default.
  triggersGcd: false,
  onCast: ({ simulation, caster }) => {
    simulation.applyAura(caster, RAPID_FIRE, caster.id);
  },
};

/** Bestial Wrath, granted by the Beast Mastery capstone. */
export const BESTIAL_WRATH_ABILITY: Ability = {
  id: 'bestial_wrath',
  name: 'Bestial Wrath',
  cost: { resource: 'mana', amount: shareOfBase(0.12) },
  cooldownMs: seconds(120),
  requiresTarget: false,
  // Off the global cooldown, by the same ruling as Rapid Fire above.
  triggersGcd: false,
  /*
   * IT BUFFS THE PET, NOT THE HUNTER. "Send your PET into a rage causing 50%
   * additional damage" -- so the aura goes on whichever combatant names this
   * one as its owner, which is what `ownerId` is for and the first thing to
   * use it.
   */
  onCast: ({ simulation, caster }) => {
    const pet = simulation.combatants.find((actor) => actor.ownerId === caster.id);
    if (!pet) return;
    simulation.applyAura(pet, BESTIAL_WRATH, caster.id);
  },
  unmodelled:
    'With no pet it does nothing at all, which is correct -- and a Lone Wolf ' +
    'build cannot take the talent that grants it in any case.',
};

/**
 * Summon Hawk, granted by the Beast Mastery talent.
 *
 * ----------------------------------------------------------------------------
 * THE DIVE IS THE FULL FIGURE AND THE ASSAULT IS A QUARTER OF IT. "108 + 5%
 * ranged attack power (RAP) on the initial hit BUT (108 + 5% RAP) / 4 every 2
 * seconds." So this deals `hawkStrikeDamage` once and `HAWK_AURAS` deals
 * `hawkTickDamage` nine times.
 *
 * THE TWO ARE NOT THE SAME NUMBER ANY MORE, which is the change from the
 * previous revision -- where both halves called one function and the comment
 * here said so. `hawkTickDamage` is DERIVED from `hawkStrikeDamage` rather than
 * written out, because a quarter of a changing number must not become a second
 * transcription of it.
 *
 * IT FILLS THE FIRST FREE SLOT AND OVERWRITES THE OLDEST WHEN THERE IS NONE,
 * the owner's rule: "casting a third summon hawk while hawk_1 and hawk_2 are
 * active WOULD cause an overwrite / refresh". NO `canCast` GATE -- the previous
 * version refused the third cast outright, which is the ability deciding
 * something the list should decide. `HUNTER_BEAST_MASTERY` carries the
 * `summoned_hawks < 2` clause instead.
 *
 * THE OLDEST IS THE ONE WITH LEAST TIME LEFT, which `remainingMs` answers
 * directly. Overwriting the hawk about to expire anyway loses the least, and it
 * is stated because "overwrite / refresh" does not say which of the two.
 * ----------------------------------------------------------------------------
 */
export const SUMMON_HAWK: Ability = {
  id: 'summon_hawk',
  name: 'Summon Hawk',
  // "Summon Hawk Mana cost changed to 11% of base Mana for all ranks of Summon
  // Hawk, same as Arcane Shot." The owner's 2026-11-11 note.
  cost: { resource: 'mana', amount: shareOfBase(ARCANE_SHOT_BASE_MANA_FRACTION) },
  cooldownMs: seconds(6),
  // "Shares cooldown with Arcane Shot", which the wiki states outright.
  cooldownGroup: 'arcane_shot',
  onCast: ({ simulation, caster, target }) => {
    const now = simulation.clock.now();
    const free = HAWK_AURAS.find((aura) => !caster.auras.has(aura.id));
    const slot =
      free ??
      [...HAWK_AURAS].sort(
        (a, b) => caster.auras.remainingMs(a.id, now) - caster.auras.remainingMs(b.id, now),
      )[0];
    simulation.applyAura(caster, slot, caster.id);

    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      /*
       * Credited to `summon_hawk` so the instant hit and the six strikes are
       * one row, and so Unleashed Fury and Ferocity reach both halves. The
       * AURAS are `hawk_1` and `hawk_2`; the DAMAGE is the ability's.
       */
      abilityId: HAWK_ABILITY_ID,
      abilityName: HAWK_DAMAGE_NAME,
      school: PHYSICAL,
      baseAmount: hawkStrikeDamage(caster.stats.effective.rangedAttackPower),
      // The 5% is already inside `baseAmount`.
      powerCoefficient: 0,
      critFrom: 'ranged-special',
      appliesArmor: false,
    });
  },
  unmodelled: HAWK_UNMODELLED,
};

/**
 * Immolation Trap, the one trap in scope.
 *
 * ----------------------------------------------------------------------------
 * THE OWNER PUT IT IN AND RULED AWAY THE PART THE ENGINE CANNOT DO: "Let's add
 * Immolation Trap. Assume it triggers instantly when cast." So the capture's
 * "burn the FIRST ENEMY TO APPROACH" and its one-minute lifetime on the ground
 * are both gone, and what is left is a 245-mana instant that applies a burn to
 * the current target. `IMMOLATION_TRAP` carries the damage and the ruling that
 * it takes no coefficient.
 *
 * IT IS THE ONLY TRAP DECLARED. Explosive Trap is the other damaging one and
 * the owner named this one, so Explosive stays undeclared rather than being
 * inferred from the same ruling.
 *
 * NO ATTACK TABLE. It rolls nothing: the trap does not miss, and "Only one Fire
 * trap can be active at a time" is what the 30-second cooldown already
 * enforces against a single target.
 * ----------------------------------------------------------------------------
 */
export const HUNTER_TRAP_COOLDOWN_GROUP = 'hunter_trap';

export const IMMOLATION_TRAP_ABILITY: Ability = {
  id: 'immolation_trap',
  name: 'Immolation Trap',
  cost: { resource: 'mana', amount: 245 },
  cooldownMs: seconds(30),
  // ONE COOLDOWN FOR EVERY TRAP since 1.60.1.70755: "All types of Hunter traps
  // now have the same shared 30 second cooldown, instead of separate cooldowns
  // for Fire-based and Frost-based traps."
  cooldownGroup: HUNTER_TRAP_COOLDOWN_GROUP,
  onCast: ({ simulation, caster, target }) => {
    if (!target) return;
    simulation.applyAura(target, IMMOLATION_TRAP, caster.id);
  },
  unmodelled:
    'It is placed on the ground and burns "the first enemy to approach", and ' +
    'the engine has no positions -- so on the ruleset owner’s ruling it ' +
    'triggers instantly when cast. Its one-minute life as an untriggered trap ' +
    'and its 10-yard radius are the two clauses that go with that. It scales ' +
    'with no SPELL power, which is still that ruling -- but it now takes 5% of ' +
    'ATTACK power over its duration, which the patch note added and which ' +
    'reverses the "no AP scaler" half of it.',
};

/**
 * Explosive Trap, the second trap the owner put in scope.
 *
 * ----------------------------------------------------------------------------
 * "Explosive trap can be implemented -- there isn't an AP or SP scaler, all the
 * information should be known already." That settled both open questions at once:
 * it is declared, and it takes no coefficient on either half.
 *
 * IT INHERITS IMMOLATION TRAP'S RULING RATHER THAN BEING INFERRED FROM IT. The
 * first trap's "assume it triggers instantly when cast" could not be extended by
 * analogy -- a ruling covers what it says -- so this one stayed undeclared until
 * the owner named it. Now that both are named, both lose their placement, their
 * one-minute life on the ground and their radius.
 *
 * THE ONE THING THAT MAKES IT DIFFERENT FROM THE FIRST TRAP is that it has an
 * INITIAL HIT. 208 to 264 on the cast, midpointed to 236, plus 330 over 20
 * seconds carried by `EXPLOSIVE_TRAP`. Immolation Trap is burn-only, so this is
 * the first trap in the project that deals damage from its own `onCast`.
 *
 * NO ATTACK TABLE on either half, for the reason Immolation Trap states: the
 * trap does not miss. The initial hit still CRITS, at ranged crit, which is the
 * same `critFrom` its burn uses and the wiki's own rule for Hunter effects.
 *
 * "TO ALL WITHIN 10 YARDS" IS THE CLAUSE THAT GOES UNMODELLED, and it is the
 * ordinary one-target limit rather than anything new -- the same reason Multi-Shot
 * and Blast Wave carry.
 *
 * ----------------------------------------------------------------------------
 * AND "ONLY ONE FIRE TRAP CAN BE ACTIVE AT A TIME" IS A CONSTRAINT THAT ONLY
 * EXISTS NOW THAT THERE ARE TWO. Both traps say it, and while Immolation Trap was
 * the only one declared its own 30-second cooldown enforced it for free against a
 * single target -- which is what the comment on that ability says. That stopped
 * being true the moment this one landed: the two have SEPARATE cooldowns, so a
 * list casting both would run two Fire burns at once and the ruleset allows one.
 *
 * NOTHING EXPLOITS IT TODAY, because no priority list casts Explosive Trap and
 * only the Lone Wolf melee list casts Immolation. **So this is a live hazard
 * rather than a live bug**, and the honest fix if a list ever wants both is a
 * shared cooldown group, which the engine has no form for. Said here because the
 * next person to add a trap to a list is the one who needs to know.
 *
 * ----------------------------------------------------------------------------
 * AND IT IS IN NO LIST BECAUSE IT MEASURED WORSE, not because nobody tried.
 * Swapped for Immolation Trap in the Lone Wolf melee list -- the one list that
 * casts a trap at all, and a swap rather than an addition because of the one-Fire-
 * trap rule above -- it came back **353.3 against 362.7**, 30 batches of 10.
 *
 * THE ARITHMETIC SAYS WHY, which is what makes it a finding rather than a
 * disappointment: Explosive is **520 mana for 236 + 330 = 566**, and Immolation is
 * **245 mana for 690**. More than twice the cost for less damage. The difference
 * is bought by "to all within 10 yards", and there is one target -- so on a single
 * target the cheaper trap is simply the better one, and no measurement was going
 * to say otherwise.
 *
 * A CORRECTLY IMPLEMENTED ABILITY CAN BE WORTH CASTING NEVER, and this is the
 * clearest case of it in the project: both halves are right, both are tested, and
 * one line re-measures it the day the encounter grows a second target.
 * ----------------------------------------------------------------------------
 */
export const EXPLOSIVE_TRAP_INITIAL_DAMAGE = midpoint(208, 264);

export const EXPLOSIVE_TRAP_ABILITY: Ability = {
  id: 'explosive_trap',
  name: 'Explosive Trap',
  cost: { resource: 'mana', amount: 520 },
  cooldownMs: seconds(30),
  cooldownGroup: HUNTER_TRAP_COOLDOWN_GROUP,
  // "to all within 10 yards", which is every target in the fight (round 57).
  targets: { maxTargets: Infinity },
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    for (const struck of areaTargets(simulation, caster, target, ability)) {
      dealDamage(simulation, {
        source: caster,
        target: struck,
        abilityId: ability.id,
        abilityName: ability.name,
        school: FIRE,
        baseAmount: EXPLOSIVE_TRAP_INITIAL_DAMAGE,
        // The owner's ruling, the same as the burn's: neither pool scales it.
        powerCoefficient: 0,
        critFrom: 'ranged-special',
      });
      simulation.applyAura(struck, EXPLOSIVE_TRAP, caster.id);
    }
  },
  unmodelled:
    'It is placed on the ground and explodes when an enemy approaches, and the ' +
    'engine has no positions -- so on the ruleset owner’s ruling it triggers ' +
    'instantly when cast, the same ruling Immolation Trap runs on. Its ' +
    'one-minute life as an untriggered trap goes with that; "to all within 10 ' +
    'yards" is every target in the fight. It scales with no SPELL power, ' +
    'which is still that ruling -- but its BURN now takes 5% of ATTACK power ' +
    'over its duration, which the patch note added. Its INITIAL HIT keeps the ' +
    'owner’s "no scaler", because the note names one figure for two ' +
    'abilities and does not say which half of this one carries it. ' +
    '"Only one Fire trap can be active at ' +
    'a time" is not enforced between the two traps either -- they have separate ' +
    'cooldowns and no list casts both.',
};

/**
 * Wing Clip: 50 damage, and the reason to press it is not the 50.
 *
 * ----------------------------------------------------------------------------
 * A FILLER THAT EXISTS TO BE A WEAPON USE. The ruleset owner: "even though it
 * only deals 50 base damage and has no attack power coefficient it can still
 * count as a melee use in order to trigger things like hand of justice,
 * windfury, and expose prey."
 *
 * SO `weaponSlot` IS SET AND `weaponScaling` IS NOT, AND THAT PAIR IS THE WHOLE
 * ABILITY. The two fields are different questions and this is the clearest case
 * of it in the project: `weaponScaling.slot` says which attack power pool the
 * damage reads, and `weaponSlot` says whose procs the attack triggers. Wing
 * Clip answers the second and declines the first -- 50 flat, forever, and every
 * main-hand effect rolls off it.
 *
 * WHAT IT ACTUALLY TRIGGERS, since that is the point: Hand of Justice (any
 * melee use), main-hand Crusader and Windfury (main hand only), and Expose
 * Prey, which is what opens Mongoose Bite for this build. It does NOT trigger
 * Deadly Aspects, whose melee half requires an AUTO-attack -- `abilityId`
 * being absent is that test, and this is an ability.
 *
 * `melee-special`, so it can miss, be dodged and be parried like any other
 * strike -- and a Wing Clip that does not connect triggers nothing, which is
 * the honest consequence of being a weapon use rather than a free proc.
 *
 * NO COOLDOWN AND 80 MANA, both from the capture. That makes it a true floor
 * under the melee list: ungated AND always castable, so nothing could sit below
 * it and ever be reached. It is last for exactly that reason.
 *
 * THE SLOW IS OUT OF SCOPE and the damage is not, which is why the ability is
 * declared rather than skipped. `unmodelled` carries the clause.
 * ----------------------------------------------------------------------------
 */
export const WING_CLIP_DAMAGE = 50;

export const WING_CLIP: Ability = {
  id: 'wing_clip',
  name: 'Wing Clip',
  cost: { resource: 'mana', amount: 80 },
  attackTable: 'melee-special',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: PHYSICAL,
      baseAmount: WING_CLIP_DAMAGE,
      /*
       * NO `weaponScaling`, which is the owner's "no attack power
       * coefficient" -- the 50 is the whole damage at any gear level, so Wing
       * Clip's share of a profile falls as the Hunter gears up.
       */
      attackTable: ability.attackTable,
      /*
       * AND YET IT IS A MAIN-HAND WEAPON USE. `isWeaponUse` reads this field
       * and nothing else, so Hand of Justice, Windfury, Crusader and Expose
       * Prey all roll off it.
       */
      weaponSlot: MAIN_HAND,
    });
  },
  unmodelled:
    'Its 60% movement slow for 10 sec does nothing: the target neither moves ' +
    'nor can be slowed. The DAMAGE and the main-hand weapon use are the ' +
    'reasons it is pressed here, and both are modelled.',
};

/**
 * Volley, rank 3: "Continuously fires a volley of ammo at the target area,
 * causing 112 Arcane damage to enemy targets within 8 yards every 1 sec for 6
 * sec." 490 mana, channelled (round 57).
 *
 * SIX TICKS, EACH STRIKING EVERY TARGET, on the ranged table Arcane Shot uses --
 * a Hunter's Arcane damage is a shot, not a spell. NOT A WEAPON USE, so it
 * procs nothing off the bow. A cast here resets the ranged swing like any
 * other: no ruling names Volley among the shots auto-attack continues through.
 *
 * 3% OF RANGED ATTACK POWER A TICK, the owner's figure -- added into the flat
 * damage the way Arcane Shot's is, because Forever moved a Hunter's Arcane
 * damage off spell power and onto the ranged pool.
 */
export const VOLLEY_TICK_DAMAGE = 112;
export const VOLLEY_TICKS = 6;

export const VOLLEY: Ability = {
  id: 'volley',
  name: 'Volley',
  cost: { resource: 'mana', amount: 490 },
  castTimeMs: seconds(6),
  channelTicks: VOLLEY_TICKS,
  /*
   * NOT HASTED, by the owner's 2026-11-15 ruling: "It's always a 6-sec channel
   * that ticks every 1 seconds for a total of 6 times." So no haste source --
   * gear, Rapid Fire, Berserking, the quiver -- shortens the channel or packs
   * its ticks closer together.
   */
  affectedByHaste: false,
  // "30 sec cooldown", the owner's 2026-12-04 notes and the client at 1.60.1.71139.
  cooldownMs: seconds(30),
  interruptibleChannel: true,
  attackTable: 'ranged-special',
  targets: { maxTargets: Infinity },
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    for (const struck of areaTargets(simulation, caster, target, ability)) {
      dealDamage(simulation, {
        source: caster,
        target: struck,
        abilityId: ability.id,
        abilityName: ability.name,
        school: 'arcane',
        baseAmount:
          VOLLEY_TICK_DAMAGE +
          caster.stats.effective.rangedAttackPower * VOLLEY_TICK_RAP_COEFFICIENT,
        powerCoefficient: 0,
        attackTable: ability.attackTable,
      });
    }
  },
};

export const HUNTER_ABILITIES: readonly Ability[] = [
  VOLLEY,
  HUNTERS_MARK_ABILITY,
  ASPECT_OF_THE_HAWK_ABILITY,
  ASPECT_OF_THE_BEAST_ABILITY,
  ARCANE_SHOT,
  AIMED_SHOT,
  MULTI_SHOT,
  SERPENT_STING_ABILITY,
  SNIPER_SHOT,
  RAPTOR_STRIKE,
  MONGOOSE_BITE,
  STRIDER_KICK,
  RAPID_FIRE_ABILITY,
  BESTIAL_WRATH_ABILITY,
  SUMMON_HAWK,
  IMMOLATION_TRAP_ABILITY,
  WING_CLIP,
  EXPLOSIVE_TRAP_ABILITY,
];
