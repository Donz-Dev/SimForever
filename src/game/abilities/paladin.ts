import type { Ability, AuraDefinition, Combatant, SimulationContext } from '../../engine';
import { applyHealing, dealDamage, seconds, spellPowerAgainst } from '../../engine';
import { areaTargets } from '../combat/multiTarget';
import { baseManaFor } from '../character/baseStatLookup';
import { inExecutePhase } from '../combat/executePhase';
import {
  CONSECRATED_GROUND_FLAG,
  DIVINE_FAVOR,
  ILLUMINATION_CHANCE_KEY,
  ILLUMINATION_REFUND_KEY,
  IMPROVED_RIGHTEOUS_FURY_FLAG,
  INFUSION_OF_LIGHT_KEY,
  LIGHTS_VIGIL,
  OATH_OF_LIGHT_HEALING,
  oathOfLight,
  infusionOfLight,
  HOLY_SHIELD,
  JUDGEMENT_OF_THE_CRUSADER,
  SEAL_AURA_IDS,
  SEAL_OF_COMMAND,
  SEAL_OF_FURY,
  SEAL_OF_RIGHTEOUSNESS,
  SEAL_OF_THE_CRUSADER,
  TEMPLARS_BULWARK,
  TEMPLARS_BULWARK_COOLDOWN_MS,
  TEMPLARS_BULWARK_FORBEARANCE_MS,
  activeSeal,
  FURY_DAMAGE_MULTIPLIER,
  consecrationGround,
  righteousFury,
} from '../auras/paladin';
import {
  HAMMER_OF_WRATH_SP_COEFFICIENT,
  HOLY_SHOCK_SP_COEFFICIENT,
  HOLY_STRIKE_SP_COEFFICIENT,
  JUDGEMENT_OF_COMMAND_SP_COEFFICIENT,
  JUDGEMENT_OF_FURY_SP_COEFFICIENT,
  JUDGEMENT_OF_RIGHTEOUSNESS_SP_COEFFICIENT,
  PLACEHOLDER_FLASH_OF_LIGHT_HEAL_COEFFICIENT,
  PLACEHOLDER_HOLY_LIGHT_HEAL_COEFFICIENT,
  PLACEHOLDER_HOLY_SHOCK_HEAL_COEFFICIENT,
  PLACEHOLDER_LIGHTS_VIGIL_COEFFICIENT,
} from '../combat/coefficients';

/**
 * Paladin abilities, from the WoW Forever beta client (build 1.60.1.69876).
 *
 * ----------------------------------------------------------------------------
 * THE FIRST CLASS WITH A SPELL POWER COEFFICIENT. The ruleset owner supplied
 * the seal formula directly:
 *
 *     damage = base + baseWeaponSpeed x (0.022 x attackPower + 0.044 x spellPower)
 *
 * Every caster before this -- Druid, Shaman, Mage -- states flat damage and no
 * coefficient, and each says so on its results page. A Paladin's seal is the
 * one place in the project where gear reaches a Holy number, which is worth
 * knowing before comparing a Paladin figure with a Moonkin one.
 *
 * A SEAL IS EXCLUSIVE, like a stance: casting one removes the rest. Judgement
 * spends its effect WITHOUT consuming it, which the spellbook states outright
 * and which is a Forever change from Classic.
 *
 * SEAL DAMAGE IS NOT A WEAPON USE, on the owner's ruling. Every seal hit below
 * is dealt with NO `weaponSlot`, so `isWeaponUse` refuses it and Windfury,
 * Crusader and Hand of Justice see only the swing that carried it.
 *
 * NOT HERE, AND EACH FOR A STATED REASON:
 *
 *   EXORCISM       "to an Undead or Demon target", and the training dummy is
 *   HOLY WRATH     neither. Two spells that do literally nothing here.
 *   (THE HEALS     Holy Light, Flash of Light and Light's Vigil were here until
 *                  the Holy Pal healed, rounds 52 and 61.)
 *   BLESSINGS      Raid buffs, selected in the buff panel rather than cast.
 *   AURAS          Devotion, Retribution, Concentration and the resistances.
 *                  Retribution Aura is real damage for a Paladin that is struck
 *                  and the owner has left it undeclared on purpose; the rest do
 *                  nothing that is modelled.
 *   CLEANSE        Dispels, and nothing here applies anything dispellable.
 *   PURIFY
 *
 * HAMMER OF WRATH WAS ON THAT LIST WITH THE REASON "the target never drops below
 * full", and it is declared below -- its health gate is the CLOCK, by the same
 * ruling Execute runs on. The entry outlived the truth of it, which is the fourth
 * time a stale caveat has been found in this project by re-reading one.
 * ----------------------------------------------------------------------------
 */

const MAIN_HAND = 'mainHand' as const;
const HOLY = 'holy' as const;
const PHYSICAL = 'physical' as const;

/** The midpoint of a stated range. The combat table supplies the spread. */
const midpoint = (low: number, high: number) => (low + high) / 2;

/** A Paladin's base mana, which a "% of base mana" cost is a share of. */
export const PALADIN_BASE_MANA = baseManaFor('human', 'paladin');

/** Costs stated as a share of base mana, resolved once. */
const shareOfBase = (fraction: number) => Math.round(PALADIN_BASE_MANA * fraction);

/**
 * Cast a seal, removing whichever one is already up.
 *
 * "Only one Seal can be active on the Paladin at any one time." Handled here
 * rather than by each seal, so a new seal cannot forget the rule -- the same
 * reason the global cooldown is derived rather than declared per ability.
 *
 * TWIST OF LIGHT USED TO READ THE REPLACEMENT HERE, granting an Echo of the seal
 * replaced. Its successor Unsealed Wrath (1.60.1.70707) is granted by ATTACKS
 * rather than by a swap, so it lives on a reaction and this is a seal again.
 */
function castSeal(simulation: SimulationContext, caster: Combatant, seal: AuraDefinition): void {
  for (const id of SEAL_AURA_IDS) {
    if (id !== seal.id) caster.auras.remove(simulation, id);
  }
  simulation.applyAura(caster, seal, caster.id);
}

// ---------------------------------------------------------------------------
// Seals
// ---------------------------------------------------------------------------

const sealAbility = (
  id: string,
  name: string,
  cost: number,
  aura: AuraDefinition,
  unmodelled?: string,
): Ability => ({
  id,
  name,
  cost: { resource: 'mana', amount: cost },
  requiresTarget: false,
  onCast: ({ simulation, caster }) => {
    castSeal(simulation, caster, aura);
  },
  ...(unmodelled ? { unmodelled } : {}),
});

export const SEAL_OF_RIGHTEOUSNESS_ABILITY = sealAbility(
  'seal_of_righteousness',
  'Seal of Righteousness',
  200,
  SEAL_OF_RIGHTEOUSNESS,
);

export const SEAL_OF_COMMAND_ABILITY = sealAbility(
  'seal_of_command',
  'Seal of Command',
  210,
  SEAL_OF_COMMAND,
);

export const SEAL_OF_THE_CRUSADER_ABILITY = sealAbility(
  'seal_of_the_crusader',
  'Seal of the Crusader',
  160,
  SEAL_OF_THE_CRUSADER,
);

export const SEAL_OF_FURY_ABILITY = sealAbility(
  'seal_of_fury',
  'Seal of Fury',
  200,
  SEAL_OF_FURY,
);

// ---------------------------------------------------------------------------
// Judgement
// ---------------------------------------------------------------------------

/**
 * Judgement: "Unleash the energy of a Seal spell upon an enemy. DOES NOT
 * CONSUME THE SEAL."
 *
 * ----------------------------------------------------------------------------
 * ONE ABILITY WITH FOUR EFFECTS, chosen by whichever seal is up. That is the
 * spellbook's own structure -- "Refer to individual Seals for Judgement
 * effect" -- so the dispatch lives here and each seal's number lives beside
 * the seal.
 *
 * AND IT DOES NOT CONSUME THE SEAL, which is a Forever change and removes the
 * whole reason a Classic paladin re-casts a seal after every judgement. It is
 * stated in the spellbook in capitals for that reason.
 *
 * WITH NO SEAL UP IT DOES NOTHING, rather than dealing some default damage.
 * `canCast` refuses, so a priority list skips it instead of wasting the
 * cooldown.
 * ----------------------------------------------------------------------------
 */
/*
 * TWO JUDGEMENTS AND HOLY STRIKE MOVED, and Holy Strike moved for two reasons
 * at once -- read `docs/source-cross-checks.md` before changing any of these.
 *
 * Judgement of Righteousness is 162 to 178 and Judgement of Fury 146 to 160 on
 * foreverchanges.pro, against our capture's 170-186 and 153-167 at the same
 * build. Judgement of Command agrees on both sides.
 */
export const JUDGEMENT_OF_RIGHTEOUSNESS = midpoint(162, 178);
export const JUDGEMENT_OF_COMMAND = midpoint(169, 187);
export const JUDGEMENT_OF_FURY = midpoint(146, 160);

/*
 * ----------------------------------------------------------------------------
 * ONE ABILITY, THREE COEFFICIENTS, because Judgement "unleashes the energy of a
 * Seal spell" and the seal decides what lands.
 *
 * The sheet gives Judgement of Command, of Fury and of Righteousness their own
 * rows -- 0.43, 0.45 and 0.5 -- where this simulator has a single `judgement`
 * that reads the active seal. It already chose its BASE DAMAGE that way; it now
 * chooses its coefficient by the same lookup, so the two cannot drift apart.
 *
 * The Crusader's judgement is absent from the sheet and from this table because
 * it deals no damage at all: it applies a debuff.
 * ----------------------------------------------------------------------------
 */
export const JUDGEMENT_COEFFICIENT_BY_SEAL: Readonly<Record<string, number>> = {
  seal_of_command: JUDGEMENT_OF_COMMAND_SP_COEFFICIENT,
  seal_of_fury: JUDGEMENT_OF_FURY_SP_COEFFICIENT,
  seal_of_righteousness: JUDGEMENT_OF_RIGHTEOUSNESS_SP_COEFFICIENT,
};

/** What a seal's judgement is scaled by: Fury's 0.82, and 1 for the rest. */
function judgementScale(seal: string): number {
  return seal === 'seal_of_fury' ? FURY_DAMAGE_MULTIPLIER : 1;
}

export const JUDGEMENT: Ability = {
  id: 'judgement',
  name: 'Judgement',
  cost: { resource: 'mana', amount: shareOfBase(0.06) },
  cooldownMs: seconds(10),
  /*
   * OFF THE GLOBAL COOLDOWN, by the owner's instruction: "Verify that
   * Judgement does not trigger the global cooldown for all Paladin profiles."
   * It had no declaration, so it took the engine's default and every Judgement
   * cost the 1.5s after it. The 10 second cooldown above is what
   * `freeCastChain.test.ts` asks of an off-GCD ability, so it cannot win the
   * list twice in one instant. SWIFT_JUDGEMENT spreads this definition and
   * already said the same.
   */
  triggersGcd: false,
  /*
   * THE MELEE TABLE, by the Judgement balance pass: "42.9% Spell Power
   * Coefficient. 2x Crit Multiplier. Melee Combat Table." It was `spell`, so it
   * missed on the 17% spell miss, crit at spell crit for 1.5x, and procced
   * Revelation as a spell. `melee-special` -- a special, so no glancing blow --
   * gives it the melee miss, dodge and crit and the table's 2x multiplier.
   * The Crusader judgement deals no damage and rolls nothing either way.
   */
  attackTable: 'melee-special',
  canCast: ({ caster }) => activeSeal(caster) !== undefined,
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    const seal = activeSeal(caster);
    if (!seal) return;

    if (seal === 'seal_of_the_crusader') {
      // The only judgement that deals no damage: it applies a debuff instead.
      simulation.applyAura(target, JUDGEMENT_OF_THE_CRUSADER, caster.id);
      return;
    }

    const amount =
      seal === 'seal_of_command'
        ? JUDGEMENT_OF_COMMAND
        : seal === 'seal_of_fury'
          ? JUDGEMENT_OF_FURY
          : JUDGEMENT_OF_RIGHTEOUSNESS;

    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: HOLY,
      // The flat judgement damage, which the coefficient is added TO -- both
      // cut by about 18% for Fury's (`FURY_DAMAGE_MULTIPLIER`, 2026-12-04).
      baseAmount: amount * judgementScale(seal),
      // ...and the coefficient of the SAME seal, from the same lookup.
      powerCoefficient:
        (JUDGEMENT_COEFFICIENT_BY_SEAL[seal] ?? JUDGEMENT_OF_RIGHTEOUSNESS_SP_COEFFICIENT) *
        judgementScale(seal),
      attackTable: ability.attackTable,
    });
  },
  /*
   * NO `unmodelled` ANY MORE. It used to read "Its Crusader judgement is tracked
   * and adds no damage", which was true and is the thing this change fixed: the
   * debuff grants 161 Holy spell power to whoever hits the target, and every
   * Paladin list opens by putting it up. See `JUDGEMENT_OF_THE_CRUSADER`.
   */
};

/**
 * Swift Judgement, granted by the Protection talent -- REWORKED at 1.60.1.70707:
 *
 *   "Unleash the energy of a Seal spell upon an enemy. Does not consume the
 *    Seal. Refer to individual Seals for Judgement effect. Does not share a
 *    cooldown with your Judgement ability."
 *
 * ----------------------------------------------------------------------------
 * A SECOND JUDGEMENT, so it is Judgement's own definition with three things
 * changed: its id and name, NO COST (the spellbook entry gives none, where
 * Judgement's is 6% of base mana), and a ONE MINUTE cooldown of its own. The
 * damage, the table and the seal dispatch are Judgement's, so a judged seal
 * cannot drift between the two -- and the damage reports under its own row,
 * because `onCast` names whichever ability was cast.
 *
 * IT USED TO RESET JUDGEMENT'S COOLDOWN, and the owner ruled it OFF the global
 * cooldown so the two Judgements went out back to back. That ruling names this
 * ability, so it is kept through the rework -- though it was given about a
 * reset that dealt nothing, and whether a damaging Swift Judgement should take
 * one is worth re-asking.
 *
 * WHAT JUDGEMENT'S TALENTS REACH IS A READING OF THEIR OWN WORDS. Improved
 * Judgement shortens "your Judgement ability" and does not touch this one's
 * minute; Sanctified Judgement's refund names "your Judgement spell" too. Both
 * are keyed by the id `judgement`, so neither reaches it.
 * ----------------------------------------------------------------------------
 */
export const SWIFT_JUDGEMENT_COOLDOWN_MS = seconds(60);

export const SWIFT_JUDGEMENT: Ability = {
  ...JUDGEMENT,
  id: 'swift_judgement',
  name: 'Swift Judgement',
  cost: undefined,
  cooldownMs: SWIFT_JUDGEMENT_COOLDOWN_MS,
  triggersGcd: false,
};

// ---------------------------------------------------------------------------
// Strikes
// ---------------------------------------------------------------------------

/**
 * Holy Strike: "An instant strike that causes 40% weapon damage plus an
 * additional 32 to 42 as Holy damage."
 *
 * A WEAPON USE, and therefore able to trigger Windfury, Crusader and Hand of
 * Justice -- it goes through a melee table and needs the weapon, which is the
 * ruleset owner's own rule. That is the opposite of the seal damage it can
 * carry, and the two sit one line apart on purpose.
 *
 * ONE DAMAGE EVENT, not two. The Holy half is stated as part of the same
 * strike, so it is added to the weapon-scaled amount rather than rolled
 * separately -- a second roll would give it its own chance to miss.
 */
/*
 * HOLY STRIKE CHANGED IN THE CLIENT AND THE TWO SOURCES THEN DISAGREED.
 *
 * Our own capture moved between builds 69876 and 70009 -- 40% weapon damage on
 * a 12-second cooldown became 50% on a 10-second one -- so the fraction and the
 * cooldown here were STALE rather than wrong, and both sources now agree on
 * them. They disagree on the Holy damage: 40 to 53 in our capture, 81 to 105 on
 * foreverchanges.pro, which the standing rule prefers. That is a doubling, and
 * it is the largest single correction of the five-class cross-check.
 */
export const HOLY_STRIKE_WEAPON_FRACTION = 0.5;
export const HOLY_STRIKE_HOLY_DAMAGE = midpoint(81, 105);

export const HOLY_STRIKE: Ability = {
  id: 'holy_strike',
  name: 'Holy Strike',
  cost: { resource: 'mana', amount: 20 },
  cooldownMs: seconds(10),
  attackTable: 'melee-special',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: PHYSICAL,
      /*
       * ITS FLAT HOLY DAMAGE, PLUS THE SHEET'S SPELL POWER TERM, and the flat
       * figure is not replaced by it -- "many spells have a base damage that
       * needs to be added to this".
       *
       * FOLDED INTO `baseAmount` RATHER THAN PASSED AS A COEFFICIENT, because
       * this is ONE damage event and `scaleByPower` picks a single power pool
       * from the school: physical reads attack power, which is what the weapon
       * half needs. A spell power coefficient on a physical request would be
       * read against attack power and silently scale with the wrong stat. The
       * seals resolve the same problem the same way.
       */
      /*
       * ======================================================================
       * AND ALL OF IT IS INSIDE THE 50%, by the owner's formula: "(weapon
       * damage + flat holy damage based on rank + 42.9% spell power) * 50%".
       * The spell power half already came out at 21.45%; the FLAT Holy damage
       * did not, and landed whole beside a halved weapon. This is the owner
       * ruling the exception to "an ability's flat damage is added outside its
       * weapon percentage" for this one strike -- so the halving is written
       * here rather than by changing that rule for everyone.
       * ======================================================================
       */
      baseAmount:
        (HOLY_STRIKE_HOLY_DAMAGE +
          HOLY_STRIKE_SP_COEFFICIENT * spellPowerAgainst(caster, target, HOLY)) *
        HOLY_STRIKE_WEAPON_FRACTION,
      weaponScaling: {
        slot: MAIN_HAND,
        fraction: HOLY_STRIKE_WEAPON_FRACTION,
        normalized: true,
      },
      attackTable: ability.attackTable,
      weaponSlot: MAIN_HAND,
    });
  },
  unmodelled:
    'Its Holy half is dealt as part of the same physical strike rather than ' +
    'as a separate Holy hit, so armor applies to all of it.',
};

/**
 * Holy Shock, granted by the Holy talent.
 *
 * The damage half only. Its heal is real and no Paladin profile here heals.
 */
export const HOLY_SHOCK_DAMAGE = midpoint(334, 362);
export const HOLY_SHOCK_COEFFICIENT = HOLY_SHOCK_SP_COEFFICIENT;

export const HOLY_SHOCK: Ability = {
  id: 'holy_shock',
  name: 'Holy Shock',
  heals: true,
  cost: { resource: 'mana', amount: 325 },
  cooldownMs: seconds(10),
  attackTable: 'spell',
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    /*
     * A FRIENDLY TARGET IS HEALED, an enemy is struck (round 52): "causing 334
     * to 362 Holy damage to an enemy, or 307 to 333 healing to an ally". Which
     * one is the target's side, so the entry that picked the target decides.
     */
    if (!target.isHostileTo(caster)) {
      const vigil = spendLightsVigil(simulation, caster, target);
      paladinHeal(simulation, caster, target, ability, HOLY_SHOCK_HEAL, PLACEHOLDER_HOLY_SHOCK_HEAL_COEFFICIENT);
      if (vigil) lightsVigilPartyHeal(simulation, caster, target);
      return;
    }
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      school: HOLY,
      baseAmount: HOLY_SHOCK_DAMAGE,
      powerCoefficient: HOLY_SHOCK_COEFFICIENT,
      attackTable: ability.attackTable,
    });
  },
};

/**
 * Light's Vigil, the Holy capstone (round 61). Rank 3, the capture's: 1,340
 * mana, a 1.5 second cast, a 6 second cooldown.
 *
 * ----------------------------------------------------------------------------
 * "Applies Light's Vigil to the target for 30 sec. Your next Holy Shock cast on
 * them triggers no cooldown and causes enemy targets to suffer 380 to 410 Holy
 * damage and refund 75% of Light's Vigil's Mana cost, or allied targets to
 * heal their party for 684 to 724. You may only have one Light's Vigil active
 * per party."
 *
 * THE SHOCK IS ON TOP OF THE SHOCK. "Your next Holy Shock ... causes allied
 * targets to heal their party" adds to what Holy Shock already does, so the
 * target takes its own Holy Shock heal and then the party heal with everybody
 * else in its party -- the target included, since it is in the party.
 *
 * "TRIGGERS NO COOLDOWN" IS A RESET AT THE CAST. Holy Shock is instant and its
 * charge is spent before `onCast` runs, so giving the charge straight back is
 * the cooldown never having started. The global cooldown is untouched.
 *
 * ONE PER PARTY: casting it on a member takes the caster's own Light's Vigil
 * off anybody else in that party. A target with no party -- the enemy -- holds
 * one of its own.
 *
 * WOWHEAD'S TOOLTIP SAYS 700 TO 740 for the party heal where the capture says
 * 684 to 724; the capture is what is used, and the difference is recorded
 * rather than resolved.
 * ----------------------------------------------------------------------------
 */
/**
 * Oath of Light, granted by the Holy talent (1.60.1.70707): 8% of base mana,
 * instant, on one ally for five minutes, "one Oath at a time" -- so swearing it
 * takes the caster's Oath off anybody else. Everything it does is on the aura
 * and in `paladinHeal`.
 */
export const OATH_OF_LIGHT_ABILITY: Ability = {
  id: 'oath_of_light',
  name: 'Oath of Light',
  // NOT `heals`: it is a buff on an ally, and a heal-only clause must not take it.
  cost: { resource: 'mana', amount: shareOfBase(0.08) },
  canCast: ({ caster, target }) => target !== undefined && !target.isHostileTo(caster),
  onCast: ({ simulation, caster, target }) => {
    if (!target) return;
    for (const other of simulation.combatants) {
      if (other !== target && other.auras.get('oath_of_light')?.sourceId === caster.id) {
        other.auras.remove(simulation, 'oath_of_light');
      }
    }
    // Boundless Light's crit, which the Oath target does not get.
    const boundless = caster.abilityModifierFor('holy_shock')?.healingCritBonus ?? 0;
    simulation.applyAura(target, oathOfLight(boundless), caster.id);
  },
};

export const LIGHTS_VIGIL_PARTY_HEAL = midpoint(684, 724);
export const LIGHTS_VIGIL_MANA_COST = 1340;

export const LIGHTS_VIGIL_ABILITY: Ability = {
  id: 'lights_vigil',
  name: "Light's Vigil",
  heals: true,
  cost: { resource: 'mana', amount: LIGHTS_VIGIL_MANA_COST },
  castTimeMs: seconds(1.5),
  cooldownMs: seconds(6),
  /*
   * FRIENDLY TARGETS ONLY SINCE 1.60.1.70707: "Applies Light's Vigil to a
   * friendly target". Its enemy half -- 380 to 410 Holy damage and 75% of the
   * cost back off the next Holy Shock -- is gone from the tooltip and from here.
   */
  canCast: ({ caster, target }) => target !== undefined && !target.isHostileTo(caster),
  onCast: ({ simulation, caster, target }) => {
    if (!target) return;
    if (target.party !== undefined) {
      for (const other of simulation.combatants) {
        if (other === target || other.party !== target.party) continue;
        if (other.auras.get(LIGHTS_VIGIL.id)?.sourceId === caster.id) {
          other.auras.remove(simulation, LIGHTS_VIGIL.id);
        }
      }
    }
    simulation.applyAura(target, LIGHTS_VIGIL, caster.id);
  },
};

/** Take the caster's Light's Vigil off a target, saying whether there was one. */
function spendLightsVigil(simulation: SimulationContext, caster: Combatant, target: Combatant): boolean {
  if (target.auras.get(LIGHTS_VIGIL.id)?.sourceId !== caster.id) return false;
  target.auras.remove(simulation, LIGHTS_VIGIL.id);
  caster.abilities.resetCooldown(HOLY_SHOCK.id);
  return true;
}

/** "Allied targets ... heal their party for 684 to 724." */
function lightsVigilPartyHeal(simulation: SimulationContext, caster: Combatant, target: Combatant): void {
  const party =
    target.party === undefined
      ? [target]
      : simulation.combatants.filter(
          (member) => member.party === target.party && member.isAlive && !member.isHostileTo(caster),
        );
  /*
   * THE CASTER'S OWN COPY OF THE ABILITY, which is where a talent's bonuses
   * live (`applyTalentChanges`). The module constant carries none, so passing
   * it -- as this did -- meant no talent riding on `bonuses` could ever reach
   * the party heal, whatever the effect table declared.
   */
  const vigil = caster.abilities.get(LIGHTS_VIGIL_ABILITY.id) ?? LIGHTS_VIGIL_ABILITY;
  let anyCrit = false;
  for (const member of party) {
    const critical = paladinHeal(
      simulation,
      caster,
      member,
      vigil,
      LIGHTS_VIGIL_PARTY_HEAL,
      PLACEHOLDER_LIGHTS_VIGIL_COEFFICIENT,
      { illumination: false },
    );
    anyCrit ||= critical;
  }
  /*
   * ILLUMINATION ONCE PER VIGIL, NOT ONCE PER MEMBER WHO CRITS -- the owner's
   * ruling on Revelation (round 80), "one roll per cast, not per target hit",
   * applied to an area heal. A FLAGGED reading: per crit, a five-member party
   * at a 32% crit rate would hand back about 80% of the Vigil's cost.
   */
  if (anyCrit) rollIllumination(simulation, caster, vigil);
}

/** Holy Shock's heal: "307 to 333 healing to an ally". */
/*
 * "ITS BASE HEALING IS INCREASED BY 20%", the owner's 2026-12-04 notes and the
 * client at 1.60.1.71139, which still prints 307 to 333 beside the sentence. The
 * base, not the spell power share.
 */
export const HOLY_SHOCK_HEAL_MULTIPLIER = 1.2;
export const HOLY_SHOCK_HEAL = midpoint(307, 333) * HOLY_SHOCK_HEAL_MULTIPLIER;

/**
 * A Paladin heal, and the two Holy talents that ride on its crit.
 *
 * ----------------------------------------------------------------------------
 * ILLUMINATION: "after getting a critical effect from your Flash of Light, Holy
 * Light, Light's Vigil, or Holy Shock heal spell you have a {0}% chance to gain
 * Mana equal to {1}% of the base cost of the spell". BASE cost, so the declared
 * `cost` rather than whatever a reduction left of it.
 *
 * INFUSION OF LIGHT: a Holy Shock or Flash of Light crit takes {1} seconds off
 * the next Holy Light within 15.
 *
 * BOTH ARE READ OFF THE ABILITY COPY'S `bonuses`, which `applyTalentChanges`
 * fills per character -- so a Paladin without the talent heals plainly.
 * ----------------------------------------------------------------------------
 */
export function paladinHeal(
  simulation: SimulationContext,
  caster: Combatant,
  target: Combatant,
  ability: Ability,
  amount: number,
  coefficient: number,
  /** False when the caller rolls Illumination itself, once for several heals. */
  options: { readonly illumination?: boolean } = {},
): boolean {
  /*
   * OATH OF LIGHT: "up to" N more healing on the Oath target, scaled by this
   * heal's own coefficient as power is -- and only from the Paladin who swore
   * it. See `oathOfLight`.
   */
  const oath =
    target.auras.get('oath_of_light')?.sourceId === caster.id
      ? (OATH_OF_LIGHT_HEALING[ability.id] ?? 0) * coefficient
      : 0;
  const result = applyHealing(simulation, {
    source: caster,
    target,
    abilityId: ability.id,
    abilityName: ability.name,
    baseAmount: amount + oath,
    powerCoefficient: coefficient,
    threatens: true,
  });
  if (!result.critical) return false;

  if (options.illumination ?? true) rollIllumination(simulation, caster, ability);

  const infusion = ability.bonuses?.[INFUSION_OF_LIGHT_KEY] ?? 0;
  if (infusion > 0) simulation.applyAura(caster, infusionOfLight(infusion), caster.id);
  return true;
}

/** Illumination's roll on a heal that crit: {1}% of the BASE cost, {0}% of the time. */
function rollIllumination(simulation: SimulationContext, caster: Combatant, ability: Ability): void {
  const chance = ability.bonuses?.[ILLUMINATION_CHANCE_KEY] ?? 0;
  const refund = ability.bonuses?.[ILLUMINATION_REFUND_KEY] ?? 0;
  if (chance > 0 && refund > 0 && ability.cost?.resource === 'mana') {
    if (simulation.rng.rollChance(chance / 100)) {
      simulation.grantResource(caster, 'mana', (ability.cost.amount * refund) / 100, {
        id: 'illumination',
        name: 'Illumination',
      });
    }
  }
}

/**
 * Holy Light: "Heals a friendly target for 1,495 to 1,665." 660 mana, a 2.5
 * second cast. Rank 9, the capture's.
 */
export const HOLY_LIGHT_HEAL = midpoint(1495, 1665);

export const HOLY_LIGHT: Ability = {
  id: 'holy_light',
  name: 'Holy Light',
  heals: true,
  cost: { resource: 'mana', amount: 660 },
  castTimeMs: seconds(2.5),
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target || target.isHostileTo(caster)) return;
    paladinHeal(simulation, caster, target, ability, HOLY_LIGHT_HEAL, PLACEHOLDER_HOLY_LIGHT_HEAL_COEFFICIENT);
  },
};

/**
 * Flash of Light: "Heals a friendly target for 291 to 325." 140 mana, a 1.5
 * second cast. Rank 6, the capture's.
 */
export const FLASH_OF_LIGHT_HEAL = midpoint(291, 325);

export const FLASH_OF_LIGHT: Ability = {
  id: 'flash_of_light',
  name: 'Flash of Light',
  heals: true,
  cost: { resource: 'mana', amount: 140 },
  castTimeMs: seconds(1.5),
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target || target.isHostileTo(caster)) return;
    paladinHeal(
      simulation,
      caster,
      target,
      ability,
      FLASH_OF_LIGHT_HEAL,
      PLACEHOLDER_FLASH_OF_LIGHT_HEAL_COEFFICIENT,
    );
  },
};

/**
 * Consecration: "96 Holy damage over 8 sec to enemies who enter the area. The
 * first 4 enemies will take an additional 216 damage over 8 sec."
 *
 * A GROUND EFFECT MODELLED AS A DEBUFF ON EVERY TARGET STANDING IN IT, which
 * is the only shape the engine has and is exactly right for targets that never
 * move (round 57). The first four in the fight -- the boss and three adds --
 * take both halves, 312 over eight seconds; a fifth and later take the 96.
 * Consecrated Ground's 10% is "against the first 4 enemies", so it rides on
 * the first four only. One target in the fight is the old single debuff.
 */
export const CONSECRATION_FULL_TARGETS = 4;
export const CONSECRATION_BASE_TOTAL = 96;
export const CONSECRATION_BONUS_TOTAL = 216;

export const CONSECRATION: Ability = {
  id: 'consecration',
  name: 'Consecration',
  cost: { resource: 'mana', amount: 565 },
  cooldownMs: seconds(8),
  targets: { maxTargets: Infinity },
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    /*
     * CONSECRATED GROUND'S PERCENTAGE ARRIVES ON THE ABILITY, the Twist of Light
     * pattern -- so reading it here is per character by construction and a
     * Paladin without the talent lays the plain version.
     */
    const percent = ability.bonuses?.[CONSECRATED_GROUND_FLAG] ?? 0;
    areaTargets(simulation, caster, target, ability).forEach((struck, index) => {
      simulation.applyAura(
        struck,
        index < CONSECRATION_FULL_TARGETS
          ? consecrationGround(percent)
          : consecrationGround(0, CONSECRATION_BASE_TOTAL),
        caster.id,
      );
    });
  },
};

/** Holy Shield, granted by the Protection capstone. */
export const HOLY_SHIELD_ABILITY: Ability = {
  id: 'holy_shield',
  name: 'Holy Shield',
  cost: { resource: 'mana', amount: 240 },
  cooldownMs: seconds(10),
  requiresTarget: false,
  onCast: ({ simulation, caster }) => {
    simulation.applyAura(caster, HOLY_SHIELD, caster.id);
  },
};

/**
 * Hammer of Wrath: "strikes an enemy for 474 to 522 Holy damage. Only usable
 * on enemies that have 20% or less health."
 *
 * ----------------------------------------------------------------------------
 * THE LAST ROW OF THE COEFFICIENT SHEET THAT COULD NOT BE APPLIED.
 *
 * `HAMMER_OF_WRATH_SP_COEFFICIENT` has been transcribed in
 * `combat/coefficients.ts` since the sheet arrived, carrying a comment saying
 * the ability did not exist. It does now, and the comment is corrected there.
 *
 * ITS HEALTH GATE IS THE CLOCK, the same ruling Execute runs on and for the
 * same reason: this encounter is a damage sink running for a fixed duration,
 * not something with a health bar to whittle down, so a 20%-health condition
 * could never once fire. `inExecutePhase` is the shared rule -- see
 * `combat/executePhase.ts`, which is where it moved when it stopped being the
 * Warrior's alone.
 *
 * A ONE SECOND CAST ON A MELEE CLASS IS A REAL COST. A cast interrupts the
 * swing in progress and resets the swing timer, so the Retribution and
 * Shockadin lists are trading part of an auto attack for it. That is not a
 * reason to leave it out; it is a reason the entry has to be MEASURED rather
 * than ranked by damage per cast alongside the instants around it.
 * ----------------------------------------------------------------------------
 */
export const HAMMER_OF_WRATH_DAMAGE = midpoint(474, 522);
export const HAMMER_OF_WRATH_COEFFICIENT = HAMMER_OF_WRATH_SP_COEFFICIENT;

/*
 * ============================================================================
 * AND AT 2/2 INSTRUMENT OF LAW MAKES IT AN INSTANT RANGED ATTACK.
 *
 * (Instrument of Law is gone since 1.60.1.70707 and Champion of the Light
 * carries the same second, 0.2 a rank; everything below holds of it at 5/5.)
 *
 * "Reduces the cast time of your Hammer of Wrath by 1 sec" at rank 2, against a
 * one-second cast -- so the cast is gone entirely, and the ruleset owner has
 * ruled what the ability then IS: an instant RANGED attack that scales with
 * SPELL POWER. Three separate facts, and each is wrong in a different way if
 * guessed:
 *
 *   INSTANT        no cast time AND therefore no swing timer reset. A cast
 *                  interrupts the swing in progress, which on a melee Paladin
 *                  is a real cost -- `castTimeMs: 0` removes both, because
 *                  `resetSwingTimers` is only reached by a cast with a length.
 *   RANGED TABLE   `ranged-special`, so it rolls against the ranged table:
 *                  no dodge, no parry, no glance, and a RANGED crit, which is
 *                  2x rather than a spell's 1.5x. It is no longer resisted the
 *                  way a spell is either.
 *   SPELL POWER    unchanged, and the thing most likely to be got wrong by
 *                  moving it to a ranged table. The school stays `holy`, and
 *                  `scaleByPower` picks its pool from the SCHOOL rather than
 *                  from the table -- so a non-physical school reads spell power
 *                  whatever table it rolls on. Stated in the owner's words
 *                  because the plausible reading of "ranged attack" is ranged
 *                  ATTACK POWER, and that is exactly what it is not.
 *
 * TWO ABILITIES OR ONE? One, and the talent moves it with `abilityCastTime` --
 * its own wording, "reduces the cast time by 1 sec", against a one-second cast.
 * **The table is then DERIVED from the cast time rather than declared beside
 * it**, so there is one fact on disk instead of two that can disagree: rank 1
 * takes half a second off and leaves a cast, rank 2 takes the whole second and
 * the ability becomes the ranged instant. A flag would have had to be kept in
 * step with the number by hand.
 *
 * THE RETRIBUTION LIST ASKS FOR THIS SPECIFICALLY. Its entry is gated on the
 * talent, because a Hammer of Wrath with a one-second cast is a different
 * ability with a different price and the owner wants the instant one.
 * ============================================================================
 */
export const HAMMER_OF_WRATH_CAST_MS = seconds(1);

export const HAMMER_OF_WRATH: Ability = {
  id: 'hammer_of_wrath',
  name: 'Hammer of Wrath',
  cost: { resource: 'mana', amount: 425 },
  castTimeMs: HAMMER_OF_WRATH_CAST_MS,
  cooldownMs: seconds(6),
  attackTable: 'spell',
  canCast: ({ simulation }) => inExecutePhase(simulation),
  onCast: ({ simulation, caster, target, ability }) => {
    if (!target) return;
    dealDamage(simulation, {
      source: caster,
      target,
      abilityId: ability.id,
      abilityName: ability.name,
      /*
       * HOLY, WHICHEVER TABLE IT ROLLS ON, and that is what keeps it on SPELL
       * power: `scaleByPower` picks its pool from the school and not from the
       * table. A ranged table does not make an ability read ranged attack power.
       */
      school: HOLY,
      baseAmount: HAMMER_OF_WRATH_DAMAGE,
      powerCoefficient: HAMMER_OF_WRATH_COEFFICIENT,
      attackTable: hammerOfWrathTable(ability),
    });
  },
};

/**
 * Whether this character's copy has had its cast removed entirely.
 *
 * Read off the ability rather than off the talent, so it is per character by
 * construction -- `applyTalentChanges` hands each build its own copy and has
 * already subtracted the reduction. Rank 1 leaves half a second and is NOT this.
 */
export function isInstantHammerOfWrath(ability: Ability): boolean {
  return (ability.castTimeMs ?? 0) <= 0;
}

/** `ranged-special` once Champion of the Light 5/5 has made it instant, else `spell`. */
export function hammerOfWrathTable(ability: Ability): 'spell' | 'ranged-special' {
  return isInstantHammerOfWrath(ability) ? 'ranged-special' : 'spell';
}

// ---------------------------------------------------------------------------
// Protection
// ---------------------------------------------------------------------------

/**
 * Templar's Bulwark. The first absorb shield in the project; everything about
 * how it is modelled is on `TEMPLARS_BULWARK`.
 */
export const TEMPLARS_BULWARK_ABILITY: Ability = {
  id: 'templars_bulwark',
  name: "Templar's Bulwark",
  cost: { resource: 'mana', amount: 110 },
  cooldownMs: TEMPLARS_BULWARK_COOLDOWN_MS,
  requiresTarget: false,
  onCast: ({ simulation, caster }) => {
    simulation.applyAura(caster, TEMPLARS_BULWARK, caster.id);
  },
  unmodelled:
    `Its Forbearance -- ${TEMPLARS_BULWARK_FORBEARANCE_MS / 1000} seconds, and ` +
    'it cannot be cast while that is up -- is not modelled. It exists to stop ' +
    'this being chained with the Paladin immunities, none of which are ' +
    'declared, and one minute sits well inside a five minute cooldown, so it ' +
    'can never be the binding constraint here.',
};

/**
 * Righteous Fury: threat, and the condition Improved Righteous Fury and Iron
 * Creed read. See `RIGHTEOUS_FURY`.
 */
export const RIGHTEOUS_FURY_ABILITY: Ability = {
  id: 'righteous_fury',
  name: 'Righteous Fury',
  cost: { resource: 'mana', amount: shareOfBase(0.3) },
  requiresTarget: false,
  canCast: ({ caster }) => !caster.auras.has('righteous_fury'),
  onCast: ({ simulation, caster, ability }) => {
    /*
     * IMPROVED RIGHTEOUS FURY'S PERCENTAGE ARRIVES ON THE ABILITY, so reading it
     * here is per character by construction and a Paladin without the talent
     * gets the plain buff. See `righteousFury`.
     */
    simulation.applyAura(
      caster,
      righteousFury(ability.bonuses?.[IMPROVED_RIGHTEOUS_FURY_FLAG] ?? 0),
      caster.id,
    );
  },
  // Its threat is the aura's: +33% on all of it and a further 90% on Holy,
  // since 1.60.1.70707. See `righteousFury`.
};

/**
 * Divine Favor, granted by the Holy talent: "gives your next Flash of Light,
 * Holy Light, or Holy Shock spell a 100% critical effect chance."
 *
 * ----------------------------------------------------------------------------
 * 4% OF BASE MANA AND A TWO MINUTE COOLDOWN, both from the spellbook capture.
 *
 * ALL OF ITS WORK IS ON THE AURA, which carries a `critBonus` of 100 for Holy
 * Shock alone and is spent by a cast reaction. The ability is only the button.
 *
 * IN THE SHOCKADIN LIST, ON THE RULESET OWNER'S CHOICE, sitting above Holy Shock
 * so the guaranteed crit is never wasted on a Holy Shock that would have gone
 * first. It is off the global cooldown for nothing -- it takes one like any
 * instant -- so the entry is paid for, and what it is worth is measured.
 * ----------------------------------------------------------------------------
 */
export const DIVINE_FAVOR_ABILITY: Ability = {
  id: 'divine_favor',
  name: 'Divine Favor',
  cost: { resource: 'mana', amount: shareOfBase(0.04) },
  cooldownMs: seconds(120),
  requiresTarget: false,
  /*
   * ==========================================================================
   * OFF THE GLOBAL COOLDOWN, BY THE OWNER'S RULING: "the Divine Favor
   * talent/cooldown doesn't trigger the global cooldown." Swift Judgement is
   * the other Paladin ability that says so, and for the same reason it is a
   * RULING rather than a measurement -- an ability wrongly taking a global
   * cooldown still has the right cost, the right cooldown and the right
   * effect, so the mistake is invisible everywhere except the figure.
   *
   * BEING OFF IT MEANS ONE THING -- the ability does not START a global
   * cooldown -- and it is still BLOCKED by one already running.
   *
   * IT RETIRES A ROTATION FINDING RATHER THAN CONFIRMING ONE. While this took
   * a global cooldown, moving the entry to the BOTTOM of the Shockadin list was
   * worth **+13.5** and deleting it **+9.9**, because once a fight it displaced
   * a Consecration or a Judgement. Off the global cooldown it costs one
   * `ROTATION_POLL_MS` -- 100ms of idle, the same price the racials and the
   * mid-fight consumables pay -- and the position stops mattering. The list
   * keeps it at the bottom anyway; see `rotations/paladin.ts` for why that is
   * now a free choice rather than a measured one.
   * ==========================================================================
   */
  triggersGcd: false,
  // Nothing to gain from a second one while the first is unspent.
  canCast: ({ caster }) => !caster.auras.has('divine_favor'),
  onCast: ({ simulation, caster }) => {
    simulation.applyAura(caster, DIVINE_FAVOR, caster.id);
  },
  unmodelled:
    'Two of its three spells are heals -- Flash of Light and Holy Light -- and ' +
    'no Paladin profile heals, so only its Holy Shock clause does anything.',
};

export const PALADIN_ABILITIES: readonly Ability[] = [
  SEAL_OF_RIGHTEOUSNESS_ABILITY,
  SEAL_OF_COMMAND_ABILITY,
  SEAL_OF_THE_CRUSADER_ABILITY,
  SEAL_OF_FURY_ABILITY,
  JUDGEMENT,
  SWIFT_JUDGEMENT,
  HOLY_STRIKE,
  HOLY_SHOCK,
  LIGHTS_VIGIL_ABILITY,
  OATH_OF_LIGHT_ABILITY,
  HOLY_LIGHT,
  FLASH_OF_LIGHT,
  DIVINE_FAVOR_ABILITY,
  CONSECRATION,
  HOLY_SHIELD_ABILITY,
  HAMMER_OF_WRATH,
  TEMPLARS_BULWARK_ABILITY,
  RIGHTEOUS_FURY_ABILITY,
];
