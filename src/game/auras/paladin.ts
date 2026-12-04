import type { AuraDefinition, Combatant } from '../../engine';
import { RATING_PER_PERCENT, dealDamage, flat, seconds, spellPowerFor } from '../../engine';
import {
  CONSECRATION_TICK_SP_COEFFICIENT,
  SEAL_OF_FURY_SP_COEFFICIENT,
  SEAL_OF_RIGHTEOUSNESS_SP_COEFFICIENT_ONE_HAND,
  SEAL_OF_RIGHTEOUSNESS_SP_COEFFICIENT_TWO_HAND,
} from '../combat/coefficients';
import { linearBySpeed } from '../combat/speedRow';

/**
 * Paladin auras, from the WoW Forever beta client (build 1.60.1.69876).
 *
 * Captured in `src/data/abilities/forever-paladin-spellbook.json` at MAX RANK.
 *
 * ----------------------------------------------------------------------------
 * A SEAL IS A STANCE THAT DEALS DAMAGE. "Only one Seal can be active on the
 * Paladin at any one time" is the same exclusivity rule a Warrior's stances
 * already follow, and it is modelled the same way: casting one removes the
 * others. Nothing new in the engine was needed for that.
 *
 * WHAT IS NEW IS THAT A SEAL PAYS OUT TWICE. It rides on every melee swing for
 * thirty seconds, AND it can be spent by Judgement for a one-off effect -- and
 * in Forever, unlike Classic, JUDGEMENT DOES NOT CONSUME THE SEAL. The
 * spellbook says so outright, which removes the whole reason Classic paladins
 * re-cast a seal after every judgement.
 *
 * SEAL DAMAGE IS NOT A WEAPON USE, by the ruleset owner's ruling. The swing
 * that carried it is one and triggers Windfury, Crusader and Hand of Justice
 * normally; the Holy damage the seal adds is not a second use and triggers
 * nothing. Every seal effect here therefore deals its damage with NO
 * `weaponSlot`, which is exactly what `isWeaponUse` reads.
 * ----------------------------------------------------------------------------
 */

/** Every seal lasts half a minute, and the spellbook says so for each. */
export const SEAL_DURATION_MS = seconds(30);

/**
 * The seals that are mutually exclusive, by aura id.
 *
 * Written out rather than derived from a prefix, so that adding a seal is a
 * visible change here rather than a silent consequence of naming.
 */
export const SEAL_AURA_IDS = [
  'seal_of_righteousness',
  'seal_of_command',
  'seal_of_the_crusader',
  'seal_of_fury',
] as const;

/** Which seal a Paladin currently carries, if any. */
export function activeSeal(actor: Combatant): string | undefined {
  return SEAL_AURA_IDS.find((id) => actor.auras.has(id));
}

// ---------------------------------------------------------------------------
// The seals
// ---------------------------------------------------------------------------

/**
 * Seal of Righteousness: "granting each melee attack an additional 21 to 75
 * Holy damage. Slower weapons cause more Holy damage per swing."
 *
 * ----------------------------------------------------------------------------
 * A FLAT SPELL POWER COEFFICIENT PER STRIKE, CHOSEN BY WHAT IS HELD: 20% with a
 * one-hander, 22% with a two-hander, and NO attack power term at all.
 *
 * THIS SUPERSEDED A FORMULA, and the difference is a change of shape rather
 * than a refinement. The owner's earlier one was
 *
 *     damage = base + baseWeaponSpeed x (0.022 x attackPower + 0.044 x spellPower)
 *
 * which read attack power as well, and scaled CONTINUOUSLY with weapon speed --
 * so "slower weapons cause more Holy damage per swing" fell out of the
 * arithmetic. Under the sheet the weapon reaches the seal by TYPE instead, in
 * two steps, and attack power does not reach it. `WoWSimWorksheet.xlsx` wins,
 * being the document handed over as authoritative; what the old constants were
 * is recorded in docs/spell-coefficients.md so that meeting `0.022` in this
 * project's history leads somewhere.
 *
 * THE BASE SURVIVED THE CHANGE. "21 to 75" still supplies a flat term that the
 * coefficient is added TO, and which half of the range is the base is still the
 * same interpretation it always was -- see the constant below.
 * ----------------------------------------------------------------------------
 */

/*
 * ============================================================================
 * THE SEAL BALANCE PASS PUT WEAPON SPEED BACK, in the owner's own formula:
 *
 *     base(speed) x baseSpeed x handMultiplier + coefficient x spellPower
 *
 *   base(speed)     23 at a 1.3 base speed and 77 at 4.0, linear between
 *   handMultiplier  1.2 two-handed; 0.85 - 0.2 x max(0, 2.0 - speed) one-handed
 *   coefficient     12% two-handed, 10% one-handed
 *
 * It replaces the flat 20.5 read off the low end of "21 to 75". The base row is
 * a per-SECOND-like figure multiplied by the speed again, so a slow weapon gains
 * twice -- which is what "slower weapons cause more Holy damage per swing" reads
 * as, and it is the owner's arithmetic rather than a derivation.
 *
 * OUTSIDE 1.3 TO 4.0 THE BASE IS CLAMPED to the nearer end -- see
 * `combat/speedRow.ts`, which Flametongue shares.
 * ============================================================================
 */
export const SEAL_OF_RIGHTEOUSNESS_BASE_AT_MIN_SPEED = 23;
export const SEAL_OF_RIGHTEOUSNESS_BASE_AT_MAX_SPEED = 77;
export const SEAL_OF_RIGHTEOUSNESS_TWO_HAND_MULTIPLIER = 1.2;

/** The owner's speed-scaled base row, before the speed and hand multipliers. */
export function sealOfRighteousnessBaseRow(speedSeconds: number): number {
  return linearBySpeed(
    speedSeconds,
    SEAL_OF_RIGHTEOUSNESS_BASE_AT_MIN_SPEED,
    SEAL_OF_RIGHTEOUSNESS_BASE_AT_MAX_SPEED,
  );
}

/** 1.2 two-handed; `0.85 - 0.2 x max(0, 2.0 - speed)` one-handed. */
export function sealOfRighteousnessHandMultiplier(
  speedSeconds: number,
  twoHanded: boolean,
): number {
  if (twoHanded) return SEAL_OF_RIGHTEOUSNESS_TWO_HAND_MULTIPLIER;
  return 0.85 - 0.2 * Math.max(0, 2.0 - speedSeconds);
}

/** The flat half of a Seal of Righteousness hit, which spell power adds to. */
export function sealOfRighteousnessBase(speedSeconds: number, twoHanded: boolean): number {
  if (speedSeconds <= 0) return 0;
  return (
    sealOfRighteousnessBaseRow(speedSeconds) *
    speedSeconds *
    sealOfRighteousnessHandMultiplier(speedSeconds, twoHanded)
  );
}


/**
 * A seal's damage: its flat base, PLUS its spell power coefficient.
 *
 * THE BASE IS NOT PART OF THE COEFFICIENT and is added to it, which is the
 * owner's instruction given with the sheet -- "many spells have a base damage
 * that needs to be added to this". A seal with 20% of 450 spell power deals
 * 20.5 + 90, never 90.
 */
export function sealDamage(base: number, spellPower: number, coefficient: number): number {
  return base + coefficient * spellPower;
}

/**
 * Seal of Righteousness scales by WHAT IS HELD: 12% with a two-hander, 10%
 * otherwise (the balance pass; it was 22% and 20%).
 *
 * The sheet's two rows read "(1H + Shield)" and "(2H)", so the one-hander
 * figure is the default and the two-hander is the exception -- which is also
 * the safe way round, since a style holding no weapon at all falls to the
 * commoner case rather than to the better one.
 */
export function sealOfRighteousnessCoefficient(twoHanded: boolean): number {
  return twoHanded
    ? SEAL_OF_RIGHTEOUSNESS_SP_COEFFICIENT_TWO_HAND
    : SEAL_OF_RIGHTEOUSNESS_SP_COEFFICIENT_ONE_HAND;
}

export const SEAL_OF_RIGHTEOUSNESS: AuraDefinition = {
  id: 'seal_of_righteousness',
  name: 'Seal of Righteousness',
  durationMs: SEAL_DURATION_MS,
  refreshBehaviour: 'reset',
};

/**
 * Seal of Command: "a chance to deal additional Holy damage equal to 70% of
 * normal weapon damage."
 *
 * PROCS PER MINUTE, on the ruleset owner's ruling -- the same normalisation
 * Crusader and Vis'kag already use, so a slow weapon and a fast one proc the
 * same number of times a minute. **AND THE RATE IS REAL NOW**: 7, confirmed by
 * the owner, so `SEAL_OF_COMMAND_PPM` in `reactions/paladin.ts` is data rather
 * than the named placeholder it used to be. This comment said it was still a
 * placeholder for one commit after it stopped being one.
 */
export const SEAL_OF_COMMAND_WEAPON_FRACTION = 0.7;

export const SEAL_OF_COMMAND: AuraDefinition = {
  id: 'seal_of_command',
  name: 'Seal of Command',
  durationMs: SEAL_DURATION_MS,
  refreshBehaviour: 'reset',
};

/**
 * Seal of the Crusader: "granting 325 melee attack power. The Paladin also
 * attacks 40% faster, but deals less damage with each attack."
 *
 * THE THIRD CLAUSE HAS NO NUMBER, AND THE RULESET OWNER CHOSE WHICH READING IT
 * GETS: Classic's, where the reduction exactly cancels the haste so that damage
 * per second is unchanged.
 *
 * ----------------------------------------------------------------------------
 * AN INTERPRETATION, NOT A PLACEHOLDER, and the difference matters. There is no
 * missing number to go and find: the source says "deals less damage with each
 * attack" and states no figure, so somebody has to say what that means. The
 * owner did, so the figure below is DERIVED from the haste rather than invented
 * beside it -- change the haste and the penalty follows.
 *
 * FOR AS LONG AS IT WAS UNAPPLIED THIS SEAL WAS GENEROUS, and the ability said
 * so on the results page. Both Retribution and Protection open with it, so the
 * overstatement was real if small: the seal is replaced within a global cooldown
 * or two in all three lists, which is what bounds what this change is worth.
 *
 * `melee-auto` ONLY, which is the clause doing its stated work. Haste in this
 * engine shortens a SWING and a CAST and reaches nothing else -- Judgement, Holy
 * Shock and Consecration are all on cooldowns the haste never touched, so
 * penalising them would take away damage the seal never sped up. A whole
 * character `damageDoneMultiplier` would have done exactly that.
 * ----------------------------------------------------------------------------
 */
// 306 from foreverchanges.pro against our capture's 325, same build, same rank 6.
export const SEAL_OF_THE_CRUSADER_ATTACK_POWER = 306;
export const SEAL_OF_THE_CRUSADER_HASTE_PERCENT = 40;

/**
 * "Deals less damage with each attack", read as exactly cancelling the haste.
 *
 * 40% faster swings land 1.4 times as many, so each has to be worth 1/1.4 of
 * itself for the rate to come out unchanged. Written as the reciprocal rather
 * than as 0.714 so that the two numbers cannot drift apart.
 */
export const SEAL_OF_THE_CRUSADER_SWING_MULTIPLIER =
  1 / (1 + SEAL_OF_THE_CRUSADER_HASTE_PERCENT / 100);

export const SEAL_OF_THE_CRUSADER: AuraDefinition = {
  id: 'seal_of_the_crusader',
  name: 'Seal of the Crusader',
  durationMs: SEAL_DURATION_MS,
  refreshBehaviour: 'reset',
  statModifiers: [
    flat('attackPower', SEAL_OF_THE_CRUSADER_ATTACK_POWER),
    // "Attacks 40% faster" is swing speed, not haste (round 75).
    flat('attackSpeedRating', SEAL_OF_THE_CRUSADER_HASTE_PERCENT * RATING_PER_PERCENT.haste),
  ],
  // The third clause, on the owner's reading. See above for why it is the swing
  // table alone and not the whole character.
  damageDoneByTable: { 'melee-auto': SEAL_OF_THE_CRUSADER_SWING_MULTIPLIER },
};

/**
 * Seal of Fury: "causing melee attacks to deal an additional 35 Holy damage.
 * While a shield is equipped, each attack also grants an absorb shield equal to
 * 50% of the Holy damage dealt."
 *
 * Both clauses now. The shield is live only for the Protection profile, which is
 * the only Paladin holding a shield and the only one that is hit back.
 */
export const SEAL_OF_FURY_DAMAGE = 35;
/*
 * 100% SINCE THE OWNER'S 2026-12-04 NOTES (was 50%): "each attack also grants an
 * absorb shield equal to 100% of the Holy damage dealt", as the client reads at
 * 1.60.1.71139.
 */
export const SEAL_OF_FURY_ABSORB_FRACTION = 1;

/*
 * ----------------------------------------------------------------------------
 * SEAL OF FURY, ITS JUDGEMENT AND HOLY SHIELD DEAL ABOUT 18% LESS, by the
 * owner's 2026-12-04 notes, and the client says it in the same words at
 * 1.60.1.71139: "The damage of the Seal and of unleashing it is reduced by about
 * 18%" and, on Holy Shield, "Its damage is reduced by about 18%". The tooltips'
 * own figures did not move, so the cut is a multiplier on the whole hit -- flat
 * damage AND the spell power share.
 *
 * "ABOUT" 18% IS READ AS EXACTLY 0.82. A flagged reading: the client gives no
 * other number, and the true factor could be any rounding of one.
 * ----------------------------------------------------------------------------
 */
export const FURY_DAMAGE_MULTIPLIER = 0.82;

/** One Seal of Fury hit: its flat 35 plus 10% of Holy spell power, cut to 82%. */
export function sealOfFuryDamage(spellPower: number): number {
  return FURY_DAMAGE_MULTIPLIER * sealDamage(SEAL_OF_FURY_DAMAGE, spellPower, SEAL_OF_FURY_SP_COEFFICIENT);
}

export const SEAL_OF_FURY: AuraDefinition = {
  id: 'seal_of_fury',
  name: 'Seal of Fury',
  durationMs: SEAL_DURATION_MS,
  refreshBehaviour: 'reset',
};

/*
 * ============================================================================
 * SEAL OF FURY'S SHIELD: "each attack also grants an absorb shield equal to 50%
 * of the Holy damage dealt", while a shield is equipped.
 *
 * A SEPARATE AURA FROM THE SEAL, because the two have separate lifetimes: the
 * seal runs thirty seconds whatever happens, and the shield is spent by the next
 * thing that hits hard enough. Putting the absorb on the seal itself would end
 * the seal the first time the shield was consumed.
 *
 * THE AMOUNT IS RE-EVALUATED ON EVERY SWING, which is what `AuraCollection`'s
 * refresh path was changed to do. "Each attack grants" a shield; a refresh that
 * left the old pool alone would cap it at one swing's worth for the whole thirty
 * seconds, which reads as a working shield and is worth a fraction of one.
 *
 * ITS DURATION IS NOT STATED ANYWHERE, so it takes the seal's own thirty
 * seconds -- the only duration the source gives. An interpretation with almost
 * nothing resting on it: the shield is re-granted every swing, so it can only
 * ever expire on a Paladin who has stopped attacking.
 *
 * "50% OF THE HOLY DAMAGE DEALT" IS READ AS 50% OF THE SEAL'S OWN FIGURE --
 * before the swing's crit, and without the Holy power a Judgement of the
 * Crusader on the target would add. The alternative is to thread the resolved
 * damage of the seal hit back out of `dealDamage`, which nothing else needs;
 * said here because the shield is then slightly smaller than the largest
 * defensible reading rather than larger.
 * ============================================================================
 */
export const SEAL_OF_FURY_SHIELD_ID = 'seal_of_fury_shield';

export function sealOfFuryShield(): AuraDefinition {
  return {
    id: SEAL_OF_FURY_SHIELD_ID,
    name: 'Seal of Fury (shield)',
    durationMs: SEAL_DURATION_MS,
    refreshBehaviour: 'reset',
    absorb: (target) =>
      SEAL_OF_FURY_ABSORB_FRACTION * sealOfFuryDamage(spellPowerFor(target, 'holy')),
    /*
     * SPENT TO PREVENT DAMAGE, so a revive drops it, exactly as Templar's
     * Bulwark and the Warrior's Last Stand do.
     */
    removedOnDeath: true,
    /*
     * IMPROVED SEAL OF FURY IS GONE (1.60.1.70707), and with it the mana this
     * shield returned when it was fully absorbed -- the `onExpire` that told
     * "fully absorbed" from "expired" by the pool left with the talent.
     */
  };
}

// ---------------------------------------------------------------------------
// Judgements
// ---------------------------------------------------------------------------

/**
 * The Crusader's judgement: "increasing Holy damage taken by up to 161. Your
 * melee strikes will refresh the spell's duration."
 *
 * ----------------------------------------------------------------------------
 * "UP TO 161" IS SPELL POWER, ON THE RULESET OWNER'S RULING, and that one word
 * is what decides the arithmetic. Each Holy ability scales it by its OWN
 * coefficient -- a seal at 20% gains about 32, Consecration 9.5% of it a tick,
 * Judgement of Righteousness half of it -- which is how every other "increases
 * damage by up to N" line in this ruleset reads.
 *
 * IT WAS INERT FOR THE WHOLE PROJECT AND THE REASON WAS AN ARITHMETIC ERROR
 * RATHER THAN A MISSING CAPABILITY. The note here used to say that a FLAT
 * per-school bonus had no declaration, having ruled out the two things it could
 * have been:
 *
 *   `damageTakenBySchool`         rejected, correctly -- it MULTIPLIES, and
 *                                reading 161 as +161% would be absurd
 *   `SchoolModifier.spellPower`   rejected because it sits on the ATTACKER, and
 *                                this debuff sits on the target
 *
 * The second rejection is the mistake. Which SIDE carries the number is a
 * plumbing question and is now answered by `spellPowerTakenBySchool`; what the
 * number MEANS is the question that mattered, and both lines mean the same thing
 * because they are worded the same way. Every Paladin list opens by putting this
 * debuff up, so the class spent the project paying a global cooldown for nothing.
 *
 * AND ITS OWN REFRESH CLAUSE IS MODELLED TOO -- "your melee strikes will refresh
 * the spell's duration", which `judgementOfTheCrusaderRefresh` does. Once judged,
 * a Paladin who keeps swinging keeps it, which is what makes the one opening cast
 * worth a whole fight.
 * ----------------------------------------------------------------------------
 */
export const JUDGEMENT_OF_THE_CRUSADER_BONUS = 161;
export const JUDGEMENT_OF_THE_CRUSADER_DURATION_MS = seconds(40);

export const JUDGEMENT_OF_THE_CRUSADER: AuraDefinition = {
  id: 'judgement_of_the_crusader',
  name: 'Judgement of the Crusader',
  durationMs: JUDGEMENT_OF_THE_CRUSADER_DURATION_MS,
  isDebuff: true,
  refreshBehaviour: 'reset',
  /*
   * ON THE TARGET, READ BY WHOEVER HITS IT. `spellPowerAgainst` is the one
   * function both the damage pipeline and the seals ask, so the debuff reaches
   * an ability scaling through `powerCoefficient` and one computing its own
   * damage in `game` by the same route.
   */
  spellPowerTakenBySchool: { holy: JUDGEMENT_OF_THE_CRUSADER_BONUS },
};

// ---------------------------------------------------------------------------
// Talents
// ---------------------------------------------------------------------------

/**
 * Unsealed Wrath, the Retribution capstone since 1.60.1.70707 -- Twist of
 * Light renamed and reworked:
 *
 *   "Your melee attacks store a copy of your active Seal for 15 sec, stacking
 *    up to 3 times. Landing an attack with a different Seal consumes all
 *    stacks, giving the stored Seal its normal chance to activate once per
 *    stack."
 *
 * ----------------------------------------------------------------------------
 * ONE AURA PER SEAL, holding the copies as STACKS, so a reaction reads which
 * seal is stored off the id and how many off the count. Only one is ever up:
 * an attack under a different seal spends the stored one before it stores its
 * own -- see `unsealedWrathProc`.
 *
 * WHAT IT REPLACED: Twist of Light's single Echo, granted when a seal was
 * REPLACED and spent by the next attack. Unsealed Wrath is granted by the
 * ATTACKS and spent by a change of seal, so the cycle it rewards is three
 * swings under one seal and then a swap, rather than a swap every swing.
 * ----------------------------------------------------------------------------
 */
export const UNSEALED_WRATH_DURATION_MS = seconds(15);
export const UNSEALED_WRATH_MAX_STACKS = 3;

/*
 * NAMED FOR THE SEAL IT STORES, by the owner's instruction: the stacks need an
 * identifier in the APL so a list can say "Seal of Command if Unsealed Wrath -
 * Righteousness >= 3". The four auras always had their own ids; what they
 * shared was the NAME, and the APL panel's buff dropdown is labelled by name --
 * so it offered four identical "Unsealed Wrath" rows and the only way to tell
 * them apart was to pick one and read the id back.
 */
const UNSEALED_WRATH_SEAL_NAMES: Readonly<Record<string, string>> = {
  seal_of_righteousness: 'Righteousness',
  seal_of_command: 'Command',
  seal_of_the_crusader: 'Crusader',
  seal_of_fury: 'Fury',
};

export function unsealedWrathAura(storedSealId: string): AuraDefinition {
  return {
    id: `unsealed_wrath_${storedSealId}`,
    name: `Unsealed Wrath - ${UNSEALED_WRATH_SEAL_NAMES[storedSealId] ?? storedSealId}`,
    durationMs: UNSEALED_WRATH_DURATION_MS,
    refreshBehaviour: 'reset',
    maxStacks: UNSEALED_WRATH_MAX_STACKS,
  };
}

/** Every stored-seal aura, so a reaction can find whichever one is up. */
export const UNSEALED_WRATH_AURA_IDS = SEAL_AURA_IDS.map((id) => `unsealed_wrath_${id}`);

/**
 * Vengeance: "Increases your Physical and Holy damage dealt by {0}% for 30 sec
 * after landing a non-periodic critical strike. Stacks up to 3 times."
 *
 * TWO SCHOOLS BY NAME, so it is a pair of school modifiers rather than a
 * blanket one -- except that a Paladin deals only physical and Holy damage, so
 * for these three profiles the two readings agree. Expressed as the tooltip
 * writes it anyway, because being right for the wrong reason does not survive
 * a fourth profile.
 *
 * A SCHOOL MODIFIER CANNOT COME AND GO, which is the catch: `SchoolModifiers`
 * is built once when the character is. So this is an aura with a blanket
 * `damageDoneMultiplier`, and the difference only shows on a Paladin dealing
 * damage of some third school -- which none of them do.
 */
export const VENGEANCE_DURATION_MS = seconds(30);
/**
 * "Stacks up to 3 times."
 *
 * FIVE UNTIL CLIENT BUILD 1.60.1.70170, which the patch notes do not mention at
 * all -- the tooltip went from "after landing a critical strike. Stacks up to 5
 * times" to "after landing a NON-PERIODIC critical strike. Stacks up to 3
 * times". Two changes in one sentence, and this is the one worth a figure: at 3%
 * a stack the ceiling went from 1.15x to 1.09x.
 *
 * THE "NON-PERIODIC" HALF NEEDS NO CODE and is recorded on the reaction, because
 * `dealDamage` never offers a periodic tick to a reaction at all. It is a real
 * narrowing of the tooltip and a no-op here, which is worth saying rather than
 * leaving a reader to wonder which of the two changes was implemented.
 */
/*
 * AND BACK TO FIVE AT 1.60.1.70755: "Vengeance changed to stacking up to 5
 * times (Was stacking up to 3 times)". The row carries it -- `[percent, 30,
 * stacks]` -- so the reaction reads index 2 and this is only the default.
 */
export const VENGEANCE_MAX_STACKS = 5;

export function vengeanceAura(percentPerStack: number, maxStacks = VENGEANCE_MAX_STACKS): AuraDefinition {
  return {
    id: 'vengeance',
    name: 'Vengeance',
    durationMs: VENGEANCE_DURATION_MS,
    maxStacks,
    refreshBehaviour: 'reset',
    modifiersScaleWithStacks: true,
    damageDoneMultiplier: 1 + percentPerStack / 100,
  };
}

/**
 * Holy Shield: "Increases chance to block by 30% for 10 sec, and deals 221
 * Holy damage for each attack blocked while active. Each block expends a
 * charge. 4 charges."
 *
 * FOUR BLOCKS OR TEN SECONDS, WHICHEVER ENDS FIRST, which is exactly what
 * `consumedByBlock` and `chargesOnApply` were built for -- Shield Block is the
 * same shape and came first.
 *
 * ----------------------------------------------------------------------------
 * THE BLOCK CHANCE WENT 20% TO 30% at client build 1.60.1.70170 -- "Holy
 * Shield's chance to Block changed to 30% (was 20%)" -- while REDOUBT, the other
 * Protection block talent, was cut from 30% to 20% in the same patch. The two
 * moved in opposite directions, which is the shape to be careful about: reading
 * one note and applying it to both numbers would have been a wash and looked
 * deliberate.
 *
 * IT RAISES THE ABILITY'S OWN DAMAGE AS WELL AS THE TANK'S MITIGATION, because
 * the 221 is "for each attack BLOCKED": more blocks means the four charges are
 * spent sooner and more often. That damage was 14.9% of the Protection profile
 * when its reaction was first wired up.
 *
 * THE CHARGE COUNT DID NOT MOVE -- still four -- and the charge is spent AFTER
 * the reactions run, which is load-bearing: spending first drops the aura on the
 * fourth block and the last of the four deals nothing.
 * ----------------------------------------------------------------------------
 */
export const HOLY_SHIELD_BLOCK_CHANCE = 30;
/** The tooltip's 221, cut by about 18% (`FURY_DAMAGE_MULTIPLIER`), 2026-12-04. */
export const HOLY_SHIELD_DAMAGE = 221 * FURY_DAMAGE_MULTIPLIER;
export const HOLY_SHIELD_DURATION_MS = seconds(10);
export const HOLY_SHIELD_CHARGES = 4;

export const HOLY_SHIELD: AuraDefinition = {
  id: 'holy_shield',
  name: 'Holy Shield',
  durationMs: HOLY_SHIELD_DURATION_MS,
  chargesOnApply: HOLY_SHIELD_CHARGES,
  consumedByBlock: true,
  statModifiers: [flat('blockChance', HOLY_SHIELD_BLOCK_CHANCE)],
};


/*
 * ============================================================================
 * TEMPLAR'S BULWARK: "grants you an absorb shield equal to 100% of your maximum
 * health for 8 sec. Applies Forbearance for 1 min. Cannot be cast while
 * Forbearance is active." 110 mana, five minute cooldown, new in Forever.
 *
 * THE FIRST ABSORB IN THE PROJECT, and `DamageResolution.absorbed` has been
 * hard-coded to zero since the damage pipeline was written -- with a comment
 * saying the field existed so adding absorbs later would not change the
 * function's shape. It did not.
 *
 * A SHARE OF MAXIMUM HEALTH, READ ONCE WHEN IT IS CAST. Maximum health here is
 * itself computed once from a stats snapshot, so this is a fixed number for the
 * fight -- but the evaluation still happens at apply time rather than per hit,
 * because a shield that grew with a buff landing after it would be the wrong
 * number and would look entirely reasonable.
 *
 * FORBEARANCE IS NOT MODELLED AND DOES NOT NEED TO BE. It stops this being
 * chained with the Paladin's other immunities, none of which are declared here,
 * and its one minute is well inside a five minute cooldown -- so on this
 * encounter it can never be the binding constraint. Said rather than dropped.
 * ============================================================================
 */
export const TEMPLARS_BULWARK_DURATION_MS = seconds(8);
export const TEMPLARS_BULWARK_COOLDOWN_MS = seconds(300);
export const TEMPLARS_BULWARK_FORBEARANCE_MS = seconds(60);
/** "100% of your maximum health". */
export const TEMPLARS_BULWARK_HEALTH_SHARE = 1;

export const TEMPLARS_BULWARK: AuraDefinition = {
  id: 'templars_bulwark',
  name: "Templar's Bulwark",
  durationMs: TEMPLARS_BULWARK_DURATION_MS,
  absorb: (target) => target.health.maximum * TEMPLARS_BULWARK_HEALTH_SHARE,
  /*
   * SPENT TO PREVENT A DEATH, so it goes with the ones a revive drops --
   * Last Stand and Shield Wall declare the same. Carrying an exhausted or
   * running shield through a death would switch the assumed healer off at the
   * moment it is most needed.
   */
  removedOnDeath: true,
};

/*
 * ============================================================================
 * RIGHTEOUS FURY: "Increases the threat generated by your Holy attacks by 90%.
 * Lasts 30 min." 90 in Forever's own spellbook capture, where Classic says 60;
 * both Forever simulators read 90 off the client.
 *
 * PURELY THREAT, AND THREAT IS TRACKED SINCE ROUND 47 -- this file used to say
 * it was permanently out of scope. The aura multiplies Holy threat by 1.9.
 *
 * IT IS DECLARED AND CAST ANYWAY, by the ruleset owner's ruling, and that is
 * the honest model rather than a generous one. A Protection Paladin really
 * does spend 30% of its base mana and a global cooldown on this at the pull, so
 * the profile pays what it pays. Dropping the ability instead would hand the
 * build back a cast it does not get to keep.
 *
 * A VISIBLY INERT BUFF IS THE HONEST FAILURE MODE -- the Talent and Results
 * panels print the reason beside it, which is the whole point of carrying an
 * effect's own words rather than guessing at a number for it.
 * ============================================================================
 */
export const RIGHTEOUS_FURY_THREAT_PERCENT = 90;

/*
 * AND 33% ON ALL THREAT SINCE 1.60.1.70707: "Increases all threat generated by
 * 33%, and all threat generated by your Holy attacks by an additional 90%." Two
 * modifiers rather than one, because the second is scoped to a school and the
 * first is not -- and they MULTIPLY, on the owner's standing ruling that every
 * threat factor does, so Holy threat is 1.33 x 1.9. "An additional 90%" read as
 * ADDING to the 33 would be 2.23 rather than 2.527; flagged where the threat
 * rule lives rather than decided on the wording.
 */
// 80 since the owner's 2026-12-04 notes (was 33), as the 1.60.1.71139 client reads.
export const RIGHTEOUS_FURY_ALL_THREAT_PERCENT = 80;

/**
 * The percentage Improved Righteous Fury carries to the ability, as a key.
 *
 * ----------------------------------------------------------------------------
 * THE TALENT'S RANK REACHING AN AURA, and the ability is the only place the two
 * meet -- the Consecrated Ground pattern. `applyTalentChanges` writes the number
 * onto the character's own copy of Righteous Fury, and `onCast` builds the buff
 * with it. A module-level aura carrying the reduction would hand it to every
 * Paladin who casts the spell, talent or not.
 * ----------------------------------------------------------------------------
 */
export const IMPROVED_RIGHTEOUS_FURY_FLAG = 'improvedRighteousFury';

/**
 * Righteous Fury, with Improved Righteous Fury's damage reduction when taken.
 *
 * ----------------------------------------------------------------------------
 * "WHILE RIGHTEOUS FURY IS ACTIVE, ALL DAMAGE TAKEN IS REDUCED BY 6%" at 3/3,
 * which the Protection build takes -- and which was `unmodelled` with the reason
 * that "Righteous Fury is a threat buff and nothing here tracks threat, so no
 * profile casts it and the condition is never met".
 *
 * THE FIRST HALF IS STILL TRUE AND THE SECOND HALF STOPPED BEING TRUE. The
 * Protection list casts Righteous Fury at the pull, on the owner's own ruling,
 * precisely so the profile pays the mana and the global cooldown it really
 * pays -- so the condition is met for the whole fight and the reduction was
 * simply missing. **A reason with two clauses expires when EITHER one does**,
 * and this one kept reading as true because its first clause still was.
 *
 * AND THE THREAT HALF IS LIVE NOW TOO (round 47): +90% on Holy threat.
 * ----------------------------------------------------------------------------
 */
export function righteousFury(damageTakenReductionPercent = 0): AuraDefinition {
  return {
    id: 'righteous_fury',
    name: 'Righteous Fury',
    durationMs: 0,
    threatModifiers: [
      { multiplier: 1 + RIGHTEOUS_FURY_ALL_THREAT_PERCENT / 100 },
      { multiplier: 1 + RIGHTEOUS_FURY_THREAT_PERCENT / 100, schools: ['holy'] },
    ],
    ...(damageTakenReductionPercent > 0
      ? { damageTakenMultiplier: 1 - damageTakenReductionPercent / 100 }
      : {}),
  };
}

/** The untalented buff, which is what a Paladin without the talent gets. */
export const RIGHTEOUS_FURY: AuraDefinition = righteousFury();

/*
 * ============================================================================
 * IRON CREED: "Increases the threat generated by your Holy Strike ability 25%.
 * While Righteous Fury is active, Holy Strike ALSO reduces your damage taken by
 * 10% for 6 sec." at 5/5, which the Protection build takes.
 *
 * ITS REASON WAS THREAT PLUS "its damage-reduction half needs Righteous Fury,
 * which no profile casts" -- the same two-clause reason Improved Righteous Fury
 * carried, and wrong in the same half. Protection casts Righteous Fury at the
 * pull and casts Holy Strike every ten seconds, so this is a 6-second window
 * opened roughly every ten.
 *
 * TRIGGERED BY HOLY STRIKE, NOT BY ACTIVATING ANYTHING. There is no Iron Creed
 * button; the talent hangs a rider on an ability the build already casts, which
 * is why it is a CAST reaction rather than an aura the Paladin keeps up.
 *
 * THE RIGHTEOUS FURY CONDITION IS CHECKED WHEN HOLY STRIKE IS CAST, which is
 * what "while Righteous Fury is active" says. It is up all fight for the one
 * build that takes this, so the gate never refuses -- declared anyway, because a
 * condition nobody declared is a bonus being paid.
 * ============================================================================
 */
export const IRON_CREED_DURATION_MS = seconds(6);

export function ironCreedAura(damageTakenReductionPercent: number): AuraDefinition {
  return {
    id: 'iron_creed',
    name: 'Iron Creed',
    durationMs: IRON_CREED_DURATION_MS,
    refreshBehaviour: 'reset',
    damageTakenMultiplier: 1 - damageTakenReductionPercent / 100,
  };
}

/**
 * Divine Favor: "When activated, gives your next Flash of Light, Holy Light, or
 * Holy Shock spell a 100% critical effect chance."
 *
 * ----------------------------------------------------------------------------
 * ONE OF THE THREE IS DAMAGE AND IT IS THE ONE THAT MATTERS HERE. Flash of Light
 * and Holy Light are heals and no Paladin profile heals, so what this buys the
 * Shockadin is a guaranteed Holy Shock crit every two minutes.
 *
 * ITS REASON USED TO BE THAT A ONE-SHOT PER-ABILITY CRIT MODIFIER DID NOT EXIST,
 * "which `CastModifier` does not carry -- it covers cast time and cost". True of
 * `CastModifier`, and the wrong place to look: an AURA has carried
 * `abilityModifiers` since Shatter, and `critBonus` on one is exactly this.
 *
 * NO DURATION, AND NO `consumedByCast` EITHER -- both deliberate. The tooltip
 * gives the buff no lifetime, so it is permanent until spent, and it is spent by
 * a CAST REACTION rather than by the cast-charge machinery. That ordering is the
 * whole reason it works: `consumeCastCharges` runs BEFORE `runCast`, so a charge
 * spent that way would drop the aura before the spell rolled its crit and the
 * talent would do nothing at all. Cast reactions run AFTER `onCast`, so the
 * crit is already rolled when the aura goes.
 * ----------------------------------------------------------------------------
 */
export const DIVINE_FAVOR_CRIT_BONUS = 100;

export const DIVINE_FAVOR: AuraDefinition = {
  id: 'divine_favor',
  name: 'Divine Favor',
  // Permanent: "your next" is a count, and the count is spent by the reaction.
  durationMs: 0,
  /*
   * ALL THREE SPELLS SINCE ROUND 52, when Flash of Light and Holy Light were
   * declared: "gives your next Flash of Light, Holy Light, or Holy Shock spell
   * a 100% critical effect chance". The heal path reads ability modifiers, so a
   * Holy Shock heal and a Holy Shock bolt both collect it.
   */
  abilityModifiers: {
    holy_shock: { critBonus: DIVINE_FAVOR_CRIT_BONUS },
    holy_light: { critBonus: DIVINE_FAVOR_CRIT_BONUS },
    flash_of_light: { critBonus: DIVINE_FAVOR_CRIT_BONUS },
  },
};

/**
 * Infusion of Light: "Your Holy Shock and Flash of Light critical hits reduce
 * the cast time of your next Holy Light cast within {0} sec by {1} sec."
 *
 * A FACTORY because the reduction is the RANK's: 1 second at 2/2. The duration
 * is constant across ranks in the values row, and is the talent's stated 15.
 */
export const INFUSION_OF_LIGHT_DURATION_MS = seconds(15);
export function infusionOfLight(reductionSeconds: number): AuraDefinition {
  return {
    id: 'infusion_of_light',
    name: 'Infusion of Light',
    durationMs: INFUSION_OF_LIGHT_DURATION_MS,
    refreshBehaviour: 'reset',
    castModifier: {
      abilityIds: ['holy_light'],
      castTimeReductionMs: seconds(reductionSeconds),
      consumedByCast: 'all',
    },
  };
}

/**
 * The ability-bonus keys the two crit-triggered Holy talents set on the heals
 * that can trigger them, read by `paladinHeal`. The Twist of Light pattern:
 * each character's ability copy carries its own rank's number.
 */
export const ILLUMINATION_CHANCE_KEY = 'illuminationChance';
export const ILLUMINATION_REFUND_KEY = 'illuminationRefund';
export const INFUSION_OF_LIGHT_KEY = 'infusionOfLight';

/**
 * Vindication: "Gives your damaging melee attacks a chance to reduce the
 * target's Attack Power by 200, and increase your Attack Power by 3% for 30
 * sec."
 *
 * ----------------------------------------------------------------------------
 * ITS CHANCE IS 10%, ON THE RULESET OWNER'S ANSWER. Nothing in the client data
 * states one -- the values file gives the attack power taken, the attack power
 * gained and the duration, and no rate -- so the talent sat inert rather than
 * take an invented one. It is real data now, not a placeholder.
 *
 * ONLY THE SELF BUFF DOES ANYTHING, AND THAT IS THE TARGET'S FAULT RATHER THAN
 * THE ENGINE'S. The 200 attack power it strips is real and reaches nothing: the
 * training dummy's damage is a flat placeholder that reads no attack power at
 * all, so debuffing it changes no number. Modelled anyway -- `statModifiers` on
 * a debuff costs nothing and the day the encounter grows an attack power it is
 * already right.
 * ----------------------------------------------------------------------------
 */
export const VINDICATION_CHANCE = 10;
export const VINDICATION_DURATION_MS = seconds(30);

export function vindicationDebuff(attackPowerTaken: number): AuraDefinition {
  return {
    id: 'vindication_debuff',
    name: 'Vindication',
    durationMs: VINDICATION_DURATION_MS,
    isDebuff: true,
    refreshBehaviour: 'reset',
    statModifiers: [flat('attackPower', -attackPowerTaken)],
  };
}

/**
 * Shield Specialization's mana clause: "gives your blocks a 100% chance to
 * restore 6% of your maximum Mana. May only occur once every 3 sec."
 *
 * THE INTERNAL COOLDOWN IS AN AURA RATHER THAN A CLOSURE, which is the shape
 * this project settled on after a shared closure silently stopped Windfury
 * proccing past the first iteration of a batch. An aura is per character by
 * construction and shows up in the log when the window is shut.
 */
export const SHIELD_SPECIALIZATION_COOLDOWN_MS = seconds(3);

export const SHIELD_SPECIALIZATION_USED: AuraDefinition = {
  id: 'shield_specialization_used',
  name: 'Shield Specialization (cooldown)',
  durationMs: SHIELD_SPECIALIZATION_COOLDOWN_MS,
  refreshBehaviour: 'reset',
};

/**
 * Reckoning's stored charges, which the patch gave it.
 *
 * ============================================================================
 * "This talent has been adjusted so you gain a CHARGE of Reckoning each time
 * it triggers. Your next melee swing (auto attack) will trigger all
 * accumulated charges for 1 extra attack each. You may have a maximum of 4
 * charges. This restores the Classic Era functionality of storing up to 4
 * charges and DELAYS all the triggers until your next swing so that it does
 * not cause the auto attack timer to be reset by instant attacks."
 *
 * THE RATIONALE IS THE SPECIFICATION, which is unusual and worth reading
 * closely: the note explains WHY as well as what, and the why names the engine
 * behaviour being avoided. `extraAttack` restarts the slot's swing timer -- it
 * is documented as doing exactly that -- so the old implementation reset a
 * Paladin's swing every time it blocked or was crit, at moments that have
 * nothing to do with its swing. Storing the charges and spending them ON a
 * swing means the only reset happens where the timer was being set anyway.
 *
 * AN AURA RATHER THAN A CLOSURE COUNTER, and that is not a style choice: the
 * charges are per-CHARACTER state, a `TalentBuild` is a VALUE a Monte Carlo
 * batch reuses, and one shared closure is what silently stopped Windfury
 * proccing after the first iteration of a batch. Shield Specialization's own
 * internal cooldown is an aura for the same reason. It also means the charges
 * show up in the combat log and on the buff-uptime table, so a release that
 * never happens is visible rather than silent.
 *
 * `durationMs: 0` IS UNTIL SPENT. The note states no duration and none would
 * mean anything -- a tank blocks within a swing or two of gaining a charge,
 * and inventing a window would be inventing data.
 *
 * NOT `consumedBySwing`. `AuraCollection.consumeSwingCharges` spends ONE
 * charge per swing, and this spends ALL of them -- "your next melee swing will
 * trigger all accumulated charges". Reading the field name as close enough
 * would cap Reckoning at one extra attack a swing, which is a smaller number
 * and no error.
 * ============================================================================
 */
export const RECKONING_MAX_CHARGES = 4;

export const RECKONING_CHARGES: AuraDefinition = {
  id: 'reckoning_charges',
  name: 'Reckoning',
  // Until spent, which is what the next melee auto-attack does to all of them.
  durationMs: 0,
  maxStacks: RECKONING_MAX_CHARGES,
};

/**
 * Redoubt: "Damaging melee attacks against you have a 10% chance to increase
 * your chance to block by 30%. Lasts 10 sec or 5 blocks."
 *
 * The same charge-and-duration shape again, and the third effect in the
 * project to use it.
 */
export const REDOUBT_DURATION_MS = seconds(10);
export const REDOUBT_CHARGES = 5;

export function redoubtAura(blockChance: number): AuraDefinition {
  return {
    id: 'redoubt',
    name: 'Redoubt',
    durationMs: REDOUBT_DURATION_MS,
    chargesOnApply: REDOUBT_CHARGES,
    consumedByBlock: true,
    refreshBehaviour: 'reset',
    statModifiers: [flat('blockChance', blockChance)],
  };
}

/**
 * Consecration's ground effect: "96 Holy damage over 8 sec ... an additional
 * 216 damage over 8 sec" to the first four enemies in it.
 *
 * BOTH HALVES, because there is one target and it is certainly among the first
 * four -- 312 over eight seconds. A two-second cadence divides it into four
 * ticks of 78, which is the reading that leaves whole ticks.
 *
 * A DEBUFF ON THE TARGET rather than a patch of ground, which is the only
 * shape the engine has and is exactly right for a target that never moves.
 */
export const CONSECRATION_TOTAL = 96 + 216;
export const CONSECRATION_DURATION_MS = seconds(8);
export const CONSECRATION_TICK_INTERVAL_MS = seconds(2);

/** A pure periodic effect: the cast deals nothing. 9.5% a tick. */
export const CONSECRATION_TICK_COEFFICIENT = CONSECRATION_TICK_SP_COEFFICIENT;

/**
 * The percentage Consecrated Ground carries to the ability, as a named key.
 *
 * ----------------------------------------------------------------------------
 * A TALENT'S RANK REACHING AN AURA, and the ability is the only place the two
 * meet: `applyTalentChanges` writes the number onto the character's own copy of
 * Consecration, and `onCast` builds the ground effect with it. The alternative --
 * a module-level aura carrying the bonus -- would hand it to every Paladin,
 * talent or not, which is the Focused Fire mistake in a different tree.
 * ----------------------------------------------------------------------------
 */
export const CONSECRATED_GROUND_FLAG = 'consecratedGround';

/**
 * `total` is the damage over the eight seconds: both halves for the first four
 * enemies, and the 96 alone beyond them (round 57). The coefficient per tick is
 * the same either way, by the owner's ruling: Consecration "retains the same
 * Spell Power coefficient, but loses a substantial amount of base damage on the
 * 5th-8th targets".
 */
export function consecrationGround(
  holyDamageTakenPercent = 0,
  total: number = CONSECRATION_TOTAL,
): AuraDefinition {
  return {
  id: 'consecration',
  name: 'Consecration',
  durationMs: CONSECRATION_DURATION_MS,
  isDebuff: true,
  refreshBehaviour: 'reset',
  /*
   * CONSECRATED GROUND, when the Paladin has it: "gives your Holy spells 10%
   * increased damage against the first 4 enemies that enter your Consecration."
   *
   * ON THE TARGET'S SIDE, which is where "against enemies standing in it" puts
   * it, and which is why it reaches Judgement, Holy Shock and every seal rather
   * than only Consecration's own ticks. The talent used to be modelled as a flat
   * bonus to Consecration, which is a different effect wearing the same number.
   *
   * Strictly this raises Holy damage from ANYONE rather than from the Paladin who
   * placed it; with one Paladin and one enemy the readings agree.
   */
  ...(holyDamageTakenPercent > 0
    ? { damageTakenBySchool: { holy: 1 + holyDamageTakenPercent / 100 } }
    : {}),
  periodic: {
    intervalMs: CONSECRATION_TICK_INTERVAL_MS,
    onTick: (context, aura) => {
      const source = context.combatant(aura.sourceId);
      const target = context.combatant(aura.targetId);
      if (!source || !target || !target.isAlive) return;

      dealDamage(context, {
        source,
        target,
        abilityId: aura.id,
        abilityName: aura.name,
        school: 'holy',
        baseAmount: total / (CONSECRATION_DURATION_MS / CONSECRATION_TICK_INTERVAL_MS),
        // A pure periodic effect: 8 seconds over 15, spread across its ticks.
        powerCoefficient: CONSECRATION_TICK_COEFFICIENT,
        periodic: true,
        critFrom: 'spell',
        appliesArmor: false,
      });
    },
  },
  };
}

/** The untalented ground effect, which is what a Paladin without the talent lays. */
export const CONSECRATION_GROUND: AuraDefinition = consecrationGround();

/**
 * Oath of Light (1.60.1.70707), the owner's figures: "swear an Oath on one ally
 * for 5 minutes. On that ally, your Holy Light heals for up to 400 more, Flash of
 * Light for up to 115 more and Holy Shock for up to 229 more. One Oath at a time,
 * and it costs 8% of base mana."
 *
 * ----------------------------------------------------------------------------
 * "UP TO" IS HEALING POWER, AND EACH HEAL SCALES IT BY ITS OWN COEFFICIENT --
 * the reading the owner's ruling on Judgement of the Crusader's "up to 161" gave
 * the phrase, applied to the healing side. So Holy Light at 2.5 / 3.5 takes 286
 * of its 400. THE OWNER HAS RULED IT: "Keep Oath of Light scaled by each heal's
 * coefficient." Added outright the three would be the full 400, 115 and 229 --
 * which is the reading this ruling closes, so do not re-ask it. The heal
 * coefficients themselves are still placeholders, and the Oath moves with them.
 *
 * "YOUR" HEALS: only the Paladin who swore it collects, which is why the bonus is
 * read in `paladinHeal` against the aura's source rather than off the target.
 *
 * AND IT CARRIES BOUNDLESS LIGHT'S EXCEPTION. "+30% critical strike chance for
 * Holy Shock on allies NOT affected by your Oath of Light": the talent is a
 * standing modifier on the caster, so the Oath target hands it back as a
 * negative one, sized at the cast from what the caster actually has.
 * ----------------------------------------------------------------------------
 */
// An hour at 1.60.1.71139 -- "for 1 hr" -- where it read five minutes. Not in
// the notes; applied from the client, and outlasts every fight either way.
export const OATH_OF_LIGHT_DURATION_MS = seconds(3600);

/*
 * "ITS BENEFITS ARE INCREASED BY ABOUT 50%", the owner's 2026-12-04 notes and
 * the client's own words. The client's figures render as 0 at 1.60.1.71139, so
 * the 50% is applied to the figures this file already carried, read as exactly
 * 1.5 -- the same flagged reading as `FURY_DAMAGE_MULTIPLIER`.
 */
export const OATH_OF_LIGHT_BENEFIT_MULTIPLIER = 1.5;

/** "Up to" this much more healing on the Oath target, per ability. */
export const OATH_OF_LIGHT_HEALING: Readonly<Record<string, number>> = {
  holy_light: 400 * OATH_OF_LIGHT_BENEFIT_MULTIPLIER,
  flash_of_light: 115 * OATH_OF_LIGHT_BENEFIT_MULTIPLIER,
  holy_shock: 229 * OATH_OF_LIGHT_BENEFIT_MULTIPLIER,
};

export function oathOfLight(boundlessLightPercent = 0): AuraDefinition {
  return {
    id: 'oath_of_light',
    name: 'Oath of Light',
    durationMs: OATH_OF_LIGHT_DURATION_MS,
    refreshBehaviour: 'reset',
    ...(boundlessLightPercent > 0
      ? { attackerAbilityModifiers: { holy_shock: { healingCritBonus: -boundlessLightPercent } } }
      : {}),
  };
}

/**
 * Light's Vigil (round 61): "Applies Light's Vigil to the target for 30 sec.
 * Your next Holy Shock cast on them triggers no cooldown and ..." The aura is
 * the mark and nothing else; what it does is read by Holy Shock, which spends
 * it. See `LIGHTS_VIGIL_ABILITY`.
 */
export const LIGHTS_VIGIL_DURATION_MS = seconds(30);
export const LIGHTS_VIGIL: AuraDefinition = {
  id: 'lights_vigil',
  name: "Light's Vigil",
  durationMs: LIGHTS_VIGIL_DURATION_MS,
  refreshBehaviour: 'reset',
};

/*
 * ----------------------------------------------------------------------------
 * THE AURAS THIS MODULE BUILDS WITH A FACTORY, LISTED SO THE PANEL CAN OFFER
 * THEM.
 *
 * `auraCatalog` finds an aura by walking a module's exports and keeping
 * whatever looks like an `AuraDefinition`. That finds every aura declared as a
 * constant and NONE built by a function -- which silently cost the dropdowns 20
 * auras across nine classes, Rip and Deep Wounds and Ignite among them. Rip is
 * how it was noticed: a Druid could not gate Rip on Rip already being up, which
 * is the single most ordinary thing a feral rotation does.
 *
 * THE ARGUMENT IS REPRESENTATIVE AND ONLY THE ID, NAME AND `isDebuff` ARE READ,
 * none of which depends on it. It lives here rather than in the catalog because
 * what a sensible argument IS belongs next to the factory -- the catalog would
 * otherwise be guessing, and a factory that gained a required argument would
 * break it from a distance.
 * ----------------------------------------------------------------------------
 */
export const CATALOG_AURAS: readonly AuraDefinition[] = [
  vengeanceAura(0),
  ironCreedAura(0),
  vindicationDebuff(0),
  redoubtAura(0),
  infusionOfLight(1),
  oathOfLight(),
  ...SEAL_AURA_IDS.map(unsealedWrathAura),
];
