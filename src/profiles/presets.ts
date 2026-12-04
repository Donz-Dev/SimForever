import {
  AGILITY_CONSUMABLES,
  RANGED_HUNTER_CONSUMABLES,
  STRENGTH_CONSUMABLES,
  casterConsumables,
  hybridConsumables,
} from '../game/buffs/consumables';
import {
  SM_RUIN_PRECOMBAT,
  SM_RUIN_SINGLE,
  SPELLHANCE_PRECOMBAT,
  SPELLHANCE_SINGLE,
  SURVIVAL_WEAVE_PRECOMBAT,
  SURVIVAL_WEAVE_SINGLE,
} from './ownerLists';
import { withMultiTargetDefault } from './multiTarget';
import { getCombatStyle } from '../game/character';
import { RAID_BUFFS } from '../game/buffs/raidBuffs';
import type { ClassId } from '../game/character';
import type { Equipment, EquippedSlot } from '../game/items/Item';
import { benchmarkEquipmentForName } from '../game/items/benchmarkSets';
import { PRESET_ENCHANTS } from '../game/items/presetEnchants';
import type { TalentAllocation } from '../game/talents/Talent';
import type { PrecombatAction } from '../engine';
import type { CharacterProfile } from './CharacterProfile';
import { createDefaultProfile } from './CharacterProfile';
import { syncDefaultRotation } from './rotation';

/**
 * Ready-made characters, chosen with one button.
 *
 * ----------------------------------------------------------------------------
 * WHAT THIS FORMALISES.
 *
 * "If 1H and shield is selected", "if Battle Stance is chosen", "if the target
 * attacks back is checked" -- the same three or four conditions have been
 * repeated in almost every instruction about how this simulator should behave,
 * and they have never been written down as one thing. They are not independent
 * settings: a Protection warrior is a shield AND Defensive Stance AND a target
 * that swings back AND a particular tree AND particular gear, and choosing
 * three of the five produces a character nobody meant.
 *
 * A preset is that whole answer, named. `isTankBuild` already had to infer one
 * of them from two fields; this is the same idea made explicit and complete.
 *
 * EVERY FIELD IS SET, none inherited. A preset that left the stance alone would
 * behave differently depending on what was on screen when it was pressed, which
 * is the opposite of what a named starting point is for. The only thing carried
 * over is the profile FORMAT -- these build on `createDefaultProfile`, so a
 * format change reaches them without anything here being edited.
 *
 * THE RAID IS THE SAME FOR ALL THREE, and it is the ruleset owner's own
 * selection rather than a guess -- see `PRESET_RAID_BUFFS`. A new profile still
 * starts with none, which is what keeps every figure measured without them
 * comparable; a preset is a stated character, and this is part of what it
 * states.
 * ----------------------------------------------------------------------------
 */

export interface ProfilePreset {
  /** Stable id. Not stored anywhere, but tests and buttons key on it. */
  readonly id: string;
  /** What the button says. Short, because several sit in a row. */
  readonly label: string;
  /** One line under the button: what this character is. */
  readonly detail: string;
  /**
   * WHOSE CLASS THIS IS, stated rather than derived.
   *
   * The profile rail colours each pill by class, and the alternative was
   * calling `build()` for all 23 just to read one field off the character it
   * assembles -- a full profile, gear and talents included, thrown away. It is
   * also the only part of a preset a reader could not already see at a glance:
   * `detail` names the race and the weapon, never the class.
   *
   * `presetClassMatchesBuild` in the tests asserts this against what `build()`
   * actually produces, so the two cannot drift.
   */
  readonly characterClass: ClassId;
  readonly build: () => CharacterProfile;
}

/**
 * The raid every preset assumes, chosen by the ruleset owner.
 *
 * ----------------------------------------------------------------------------
 * IDENTICAL FOR ALL THREE. One raid, so two presets differ by the character and
 * not by who else turned up -- which is the only way their numbers can be
 * compared to each other at all.
 *
 * WHAT IS ABSENT IS ABSENT ON PURPOSE. No Arcane Intellect, Blessing of Wisdom
 * or Mana Spring Totem, because a warrior has no mana; no Trueshot Aura,
 * because the ranged attack power reaches a bow that does not swing; no Grace
 * of Air Totem; no Moonkin Form, which is Leader of the Pack's other half and
 * cannot be taken alongside it -- except on the one profile that provides it,
 * see below; and neither curse.
 *
 * JUDGEMENT OF WISDOM JOINED LATER, on the owner's instruction, and it is the
 * second entry after Sunder Armor to change a resource economy rather than a
 * stat. It restores 59 mana on about half of the actions a character takes
 * against the target, so it is worth most to a build that runs dry and nothing
 * at all to one with no mana bar -- the five profiles that deal pure physical
 * damage do not move by a decimal, which is the containment check.
 *
 * SUNDER ARMOR IS THE INTERESTING ONE. The target starts at five stacks, so the
 * warrior's own list stops opening every fight by applying five of them and
 * only refreshes what the raid supplied. That was the ruleset owner's reason
 * for adding the list to the presets, and it is a large change to the rage
 * economy rather than a cosmetic one.
 *
 * In catalogue order, so the file matches what `withRaidBuff` writes back and
 * a preset can be compared to a hand-edited profile without a diff.
 *
 * ----------------------------------------------------------------------------
 * TWO PRESETS SUBSTITUTE ONE ENTRY AND IT USED TO BE THREE: the two ranged
 * Hunters take Grace of Air instead of Windfury, which a bow can never trigger.
 *
 * THE THIRD WAS THE MOONKIN, WHICH TOOK MOONKIN AURA INSTEAD OF LEADER OF THE
 * PACK, and that swap is gone because the thing it was for is gone. The two
 * were declared mutually exclusive when they were the same 3% global crit, so
 * the raid could only have whichever druid turned up -- and the owner has since
 * ruled: "Moonkin and Leader of the Pack are no longer exclusive. And all
 * profiles should have both enabled by default in the raid buffs." A patch had
 * already split them by attack TYPE, Moonkin Aura spell crit and Leader of the
 * Pack melee and ranged, so a raid with a feral druid and a moonkin has both
 * and they do two different things.
 *
 * SO EVERY PROFILE SELECTS BOTH and the list below is the whole of it -- the
 * Moonkin runs the same raid as everybody else now, with its own talent and the
 * raid entry sharing one aura id, which is what keeps that 3% from being 6%.
 * See `MOONKIN_AURA_ID` in `auras/druid.ts`.
 * ----------------------------------------------------------------------------
 */
const PRESET_RAID_BUFFS: readonly string[] = [
  'battle_shout',
  'thunder_clap',
  'sunder_armor',
  'arcane_intellect',
  'power_word_fortitude',
  'divine_spirit',
  'curse_of_the_elements',
  'judgement_of_wisdom',
  'blessing_of_wisdom',
  'blessing_of_kings',
  'blessing_of_might',
  // On every profile, by the owner's instruction.
  'devotion_aura',
  'judgement_of_the_crusader',
  'gift_of_arthas',
  'faerie_fire',
  'mark_of_the_wild',
  'strength_of_earth_totem',
  'grace_of_air_totem',
  'mana_spring_totem',
  'windfury_totem',
  'trueshot_aura',
  /*
   * ONE OF THE PAIR, because 1.60.1.70755 made them the same exclusive 3% again;
   * Leader of the Pack is the one kept. Both were selected while they were
   * separate buffs.
   */
  'leader_of_the_pack',
];

/**
 * THE THREE TANKS ADD THORNS AND RETRIBUTION AURA, by the owner's instruction:
 * "only on by default for Prot Warr, Prot Pally, and Bear". They deal damage to
 * whatever attacks the character, and nothing attacks any other profile, so
 * everywhere else they would be a ticked box worth exactly nothing. In
 * catalogue order, like the list above.
 */
const TANK_RAID_BUFFS: readonly string[] = presetRaidBuffsWith(['thorns', 'retribution_aura']);

function presetRaidBuffsWith(extra: readonly string[]): readonly string[] {
  const chosen = new Set([...PRESET_RAID_BUFFS, ...extra]);
  return RAID_BUFFS.map((buff) => buff.id).filter((id) => chosen.has(id));
}

/*
 * ==============================================================================
 * THE SWAP AND THE DROP ARE BOTH GONE, AND EVERY PROFILE NOW TAKES THE SAME
 * TWENTY-TWO.
 *
 * The owner's instruction: "For all profiles ensure that all raid buffs are
 * checked on except for Curse of Recklessness." So there is ONE list, it is the
 * whole catalogue minus one entry, and no profile differs from any other.
 *
 * WHAT WENT WITH IT:
 *
 *   `RANGED_HUNTER_RAID_BUFFS`  Grace of Air INSTEAD of Windfury on the two
 *                               ranged Hunters. Both are on now, so there is
 *                               nothing to substitute -- Windfury is simply
 *                               worth nothing to a bow, which a ticked box is
 *                               allowed to be
 *   the Enhancement DROP        Windfury Totem, which that build's own imbue
 *                               used to disable. The engine enforced it for a
 *                               while; since the owner's 2026-11-11 note the
 *                               imbue and the totem stack, so there is nothing
 *                               left to enforce
 *
 * AND A DROPPED BOX WAS NEVER THE RIGHT MECHANISM FOR THE SECOND ONE. "The
 * imbue disables any benefit you personally receive from Windfury Totem" WAS a
 * RULESET rule about a character, and expressing it as an unticked checkbox put
 * it in the one place a user can undo by accident -- the same mistake as
 * enforcing the Moonkin exclusivity at the chooser, which let a talent reach
 * the aura without passing through it and read +6% crit.
 * ==============================================================================
 */

/**
 * ==============================================================================
 * WHAT EACH PROFILE DID BEFORE THE PULL, AND IT IS THE OWNER'S OWN LIST.
 *
 * They specified an opener for all 28 profiles at once, each as a sequence of
 * "N seconds before <ability>". `before` is written so a preset's block reads
 * back in those words -- one call per lead time, the abilities in the order
 * they were named -- because the thing a reader has to be able to check is the
 * list against the message it came from.
 *
 *     ...before(10, 'bloodrage_cast', 'battle_shout_cast'),
 *     ...before(3, 'battle_stance_cast'),
 *     ...before(0, 'charge', 'mighty_rage_potion'),
 *
 * ------------------------------------------------------------------------------
 * ORDER WITHIN ONE LEAD TIME IS THE ORDER WRITTEN HERE. `runPrecombat` sorts
 * by `secondsBefore` DESCENDING and `Array.prototype.sort` is stable, so two
 * actions at the same instant happen in the order the preset lists them. That
 * matters on the Bear, whose whole 0s block is "Enrage + Mighty Rage Potion +
 * queue Maul + Primal Bite" -- Enrage first is the reading that gives the
 * queued swing the buff.
 *
 * ------------------------------------------------------------------------------
 * SEVEN OF THE OWNER'S LINES NAME A STATE RATHER THAN AN ABILITY, AND ALL SEVEN
 * ARE WRITTEN OUT ANYWAY -- ON THEIR INSTRUCTION.
 *
 *   "2s before Stealth"          x3  a Rogue's `openingAuras` carry `stealth`;
 *                                    there is no Stealth ABILITY, deliberately
 *   "2s before cat form"             a COMBAT STYLE on the profile
 *   "3s before Moonkin Form"         the same
 *   "1.5s before Dire Bear Form"     the same
 *
 * **THEY WERE LEFT OUT AT FIRST AND THE OWNER ASKED FOR THEM BACK**: "Even if
 * lines were already true, like Moonkin Form, just leave it in the pre-combat so
 * users know that." The argument for omitting them was that `runPrecombat` finds
 * no ability and skips in silence, so the entry does nothing -- which is true of
 * the ENGINE and misses what the list is for. It is also what a person reads to
 * see how the fight is opened, and a step missing from it reads as a step the
 * character does not take.
 *
 * SO `PRECOMBAT_STATES` CARRIES THE SEVEN, with what makes each one true, and
 * two readers that would otherwise misreport them use it: the APL panel, which
 * labelled them "(not in this build)" -- exactly backwards -- and the opener
 * guard, which asserts every declared action FIRES and must check the state
 * instead. See `game/abilities/precombatStates.ts`.
 * ==============================================================================
 */
const before = (
  secondsBefore: number,
  ...abilityIds: readonly string[]
): readonly PrecombatAction[] => abilityIds.map((abilityId) => ({ abilityId, secondsBefore }));


/**
 * 2H Arms: 39 in Arms, 10 in Fury, 2 in Protection. Fifty-one exactly.
 *
 * ----------------------------------------------------------------------------
 * ALL THREE WARRIOR BUILDS WERE RE-SPECIFIED AT CLIENT BUILD 1.60.1.70170 and
 * the owner supplied all three URLs with the patch notes. The class took the
 * largest reshuffle in the patch: Improved Cleave, Boundless Rage, Precision and
 * Toughness removed, Lingering Rage, Furious Precision and Gore Drinker added,
 * Iron Will moved out of Fury into Protection, and six Protection rows moved.
 *
 * SO THE THREE POINTS THAT USED TO SIT IN IMPROVED CLEAVE ARE GONE WITH IT, and
 * the note they carried goes with them. It read: the owner named Improved Cleave
 * when the list as first given came to forty-eight, and it did nothing, because
 * Cleave is in no priority list and every encounter here is one target. Three
 * points of a real talent that changed no number in a result. Kept here because
 * "a talent the owner chose can be worth literally zero" is the lesson, and it
 * now has a successor: Improved Tactical Mastery's five points retain rage
 * through a stance change and this list never changes stance after the pull.
 *
 * THE REPLACEMENT IS NOT A STRAIGHT SWAP. A second point of Improved Charge and
 * two of Improved Bloodrage, which puts a 2H Arms warrior in the PROTECTION tree
 * for the first time -- and both are rage at the pull rather than throughput.
 * ----------------------------------------------------------------------------
 */
/*
 * 1.60.1.70755 SHRANK TWO OF ITS TALENTS, and this is OUR edit, flagged for the
 * owner to replace: Improved Tactical Mastery 5 -> 3 ranks and Bloodthrill
 * 5 -> 2, so five points came free. They went to LINGERING RAGE 5/5, the one
 * reachable talent worth anything here -- rage decay starts ten seconds later
 * between the Dungeon Route's pulls; on a single target it is inert. Arms
 * 39 -> 34 still reaches Mortal Strike with 33 above it. Spread 34/15/2.
 */
const TWO_HAND_ARMS_TALENTS: TalentAllocation = {
  // Arms, 34
  improved_heroic_strike: 3,
  improved_rend: 3,
  improved_charge: 2,
  improved_tactical_mastery: 3,
  improved_overpower: 2,
  anger_management: 1,
  deep_wounds: 3,
  spearing_strike: 1,
  two_handed_weapon_specialization: 3,
  impale: 2,
  bloodthrill: 2,
  sweeping_strikes: 1,
  weaponmaster: 5,
  improved_slam: 2,
  mortal_strike: 1,
  // Fury, 15
  cruelty: 5,
  lingering_rage: 5,
  unbridled_wrath: 5,
  // Protection, 2
  improved_bloodrage: 2,
};

/**
 * DW Fury: 17 in Arms, 34 in Fury. Fifty-one exactly.
 *
 * The ruleset owner's list, decoded from their URL. It is a legal allocation as
 * given -- every tier is reached and every prerequisite met -- which is checked
 * by a test rather than assumed.
 *
 * ----------------------------------------------------------------------------
 * SPEARING STRIKE IS OUT, AND NOT BECAUSE THE BUILD GOT WORSE AT IT. The patch
 * replaced its two-handed requirement with a Battle Stance one -- so a
 * dual-wielding Fury warrior can now hold the weapons for it and cannot hold the
 * stance, and the point went to Improved Execute instead. The old build spent
 * that point on an ability the profile could never cast, which a test asserted;
 * see `abilitiesForBuild`.
 *
 * ENRAGE DROPS TO 4/5 AND FLURRY IS STILL FULL, which the patch made possible:
 * Flurry required Enrage 5 and now requires Death Wish 1. Gore Drinker, the new
 * talent that DOES require Enrage 5, is not taken.
 * ----------------------------------------------------------------------------
 */
/*
 * 1.60.1.70755 TOOK FIVE POINTS OUT, and where they went is OUR edit, flagged
 * for the owner to replace: Improved Tactical Mastery 5 -> 3, Flurry 5 -> 3 at
 * 30% (more haste for fewer points), and Raging Blows removed. Anger
 * Management and Impale then sat two points short of their rows, so IMPROVED
 * CHARGE 2 holds the Arms side up (and adds rage to the opening Charge). The
 * rest went to the patch's two new Fury talents -- RECKLESS SWINGS 1 (twenty
 * rage a cast, and the list casts it) and IMPROVED WHIRLWIND 2 (a second off
 * Whirlwind and +30% on its main target). Spread 17/34/0.
 */
const DW_FURY_TALENTS: TalentAllocation = {
  // Arms, 17
  improved_heroic_strike: 3,
  improved_rend: 3,
  improved_charge: 2,
  improved_tactical_mastery: 3,
  anger_management: 1,
  deep_wounds: 3,
  impale: 2,
  // Fury, 34
  cruelty: 5,
  lingering_rage: 2,
  unbridled_wrath: 5,
  furious_precision: 3,
  dual_wield_specialization: 5,
  reckless_swings: 1,
  improved_whirlwind: 2,
  /*
   * ENRAGE 4 -> 2, AND THE TWO POINTS BUY IMPROVED BERSERKER RAGE.
   *
   * --------------------------------------------------------------------------
   * ENRAGE IS WORTH NOTHING TO THIS PROFILE AND ALWAYS WAS. "A 30% chance to
   * deal 10% increased Physical damage for 12 sec AFTER BEING THE VICTIM OF ANY
   * DAMAGING ATTACK", and this preset sets `targetAttacks: false` -- so the
   * aura reports no uptime at all. It is the `target` cause of inert rather
   * than an engine gap, and it expires the day somebody hits this warrior.
   *
   * ALL FOUR POINTS CANNOT LEAVE, WHICH IS WHY THIS IS 2 AND NOT 0.
   * Bloodthirst needs thirty points below tier 30 of Fury and there are
   * thirty-three, so three is the most that can move -- and every other talent
   * at or below tier 20 is already maxed or equally dead. Two is what the
   * destination costs.
   *
   * AND THE THREE DEAD DESTINATIONS MEASURE BIT-IDENTICAL TO EACH OTHER.
   * Enrage 2, Blood Craze 2 and Booming Voice 2 all ran IDENTICAL FIGHTS
   * holding the leftover pair, so the choice is legibility rather than DPS:
   * two of Enrage's points stay where the owner put them.
   * --------------------------------------------------------------------------
   */
  enrage: 2,
  improved_execute: 2,
  /*
   * IMPROVED BERSERKER RAGE, AND IT IS HALF A FIX RATHER THAN HALF A TALENT.
   *
   * --------------------------------------------------------------------------
   * `abilities/warrior.ts` HAS SAID FOR SEVERAL RELEASES THAT THIS TALENT WAS
   * BUILT AND THAT NO PROFILE COULD SHOW IT -- "the talent is built and no
   * profile can show it", the fourth cause of inert, which is a LIST and not
   * the engine. Berserker Rage was in the book of every Warrior build and in
   * none of their lists.
   *
   * SO THE TALENT ALONE IS STILL WORTH NOTHING: taking it without an entry ran
   * BIT-IDENTICAL FIGHTS, because the ten rage it grants on activation has
   * nowhere to arrive. With the entry at the bottom of the list it is
   * **+6.02 +/- 5.43** over the same build without either. Both halves or
   * neither, which is why they ship together -- see `WARRIOR_DUAL_WIELD_BERSERKER`.
   *
   * THE BASE ABILITY IS STILL INERT AND THAT IS THE SOURCE'S DOING; its own
   * `unmodelled` entry says so. What the talent adds is a stated number.
   * --------------------------------------------------------------------------
   */
  improved_berserker_rage: 2,
  death_wish: 1,
  flurry: 3,
  bloodthirst: 1,
};

/**
 * Prot Warr: 17 in Arms, 34 in Protection. Fifty-one exactly.
 *
 * ----------------------------------------------------------------------------
 * AS GIVEN THIS WAS FIFTY-TWO, one over the cap, and the point that came out
 * is ANGER MANAGEMENT -- the ruleset owner's choice when asked.
 *
 * It is called out here because the alternative was silent. `legalAllocation`
 * strips whatever it reaches last when a build overflows, and left alone it
 * would have dropped this very talent on its own -- producing exactly the
 * right build by accident, with nobody aware that a point had been thrown
 * away or which one.
 *
 * RE-SPECIFIED AT CLIENT BUILD 1.60.1.70170 and still 17/0/34, which is why the
 * paragraph above still reads true: Anger Management is still the point not
 * taken. The Protection tree moved six rows under it and the one real swap is
 * IMPROVED BLOODRAGE OUT, IMPROVED THUNDER CLAP IN -- the former moved to row 1
 * where this build no longer reaches past it, and the latter is two points of
 * Thunder Clap damage on the one profile whose rotation leans on the ability.
 * ----------------------------------------------------------------------------
 */
const PROT_WARR_TALENTS: TalentAllocation = {
  // Arms, 17. Anger Management is the point the owner gave up; see above.
  improved_heroic_strike: 3,
  deflection: 5,
  improved_rend: 3,
  improved_charge: 1,
  deep_wounds: 3,
  impale: 2,
  /*
   * Fury, 2 -- ROUND 78, out of Improved Shield Wall's two points. Shield Wall
   * fires about 0.2 times a fight, so its cooldown never comes back inside any
   * fight the report runs and the talent was dead. Cruelty 2 is **+19.21 +/-
   * 2.75 TPS** at 120s, one target (deaths +0.04 +/- 0.13), and +21.9 at five.
   */
  cruelty: 2,
  // Protection, 32
  shield_specialization: 5,
  anticipation: 5,
  improved_revenge: 3,
  improved_thunder_clap: 2,
  last_stand: 1,
  master_of_defense: 2,
  defiance: 3,
  vanguard: 1,
  concussion_blow: 1,
  bastion: 5,
  focused_rage: 3,
  shield_slam: 1,
};

/**
 * Fury Prot: 5 in Arms, 31 in Fury, 15 in Protection. Fifty-one exactly.
 *
 * ----------------------------------------------------------------------------
 * DECODED FROM THE OWNER'S URL by `tools/decode_talent_build.mjs`, not
 * transcribed -- build 70425, and it decodes to 51 with nothing dropped.
 *
 * A SHIELD TANK THAT REACHES BLOODTHIRST AND NOT SHIELD SLAM, which is what
 * picks its list: `warriorRotation` sends a Defensive shield warrior with the
 * Bloodthirst capstone to `WARRIOR_FURY_PROT` and every other one to the Prot
 * list. Death Wish, Flurry and Enrage come with the Fury depth; the Protection
 * fifteen are the survival tier -- Shield Specialization, Anticipation,
 * Improved Revenge, Last Stand and Defiance -- and nothing past it, so no
 * Vanguard and therefore NO CHARGE OUT OF DEFENSIVE STANCE, which the owner's
 * opener agrees with by not having one.
 * ----------------------------------------------------------------------------
 */
const FURY_PROT_TALENTS: TalentAllocation = {
  /*
   * Arms, 0 -- ROUND 80 MOVED DEFLECTION'S FIVE INTO PROTECTION: Improved
   * Thunder Clap 3 and Master of Defense 2 (5 rage on every dodge or parry with
   * a shield). Deflection's 5% parry was the defensive half of the owner's
   * build; the rage is worth **+122.0 +/- 11.1** on the weighted TPS score
   * (t1 +48.9, t3 +124.8, t5 +169.3, t8 +282.7), deaths +0.18 at 120s on a
   * baseline of 0.42 now that the boss ramp is capped at 2x. Spread 0/31/20.
   */
  /*
   * Fury, 31. ROUND 78 MOVED THREE POINTS: Improved Berserker Rage 2 (no list
   * here casts Berserker Rage -- it would drag a Defensive tank into Berserker
   * Stance) and one of Booming Voice's five into Unbridled Wrath 5/5, the only
   * live sink in Fury rows 0-4. **+9.93 +/- 7.66 TPS** at 120s over 1000
   * paired fights (deaths -0.08 +/- 0.27), +12.2 at five targets.
   */
  booming_voice: 4,
  cruelty: 5,
  unbridled_wrath: 5,
  blood_craze: 3,
  enrage: 5,
  improved_execute: 2,
  death_wish: 1,
  /*
   * 1.60.1.70755: Flurry is three ranks (30%), which left Bloodthirst two
   * points short of its thirty, and GORE DRINKER moved under Blood Craze --
   * which this build already holds at 3/3. Our edit, flagged for the owner: the
   * two points buy Gore Drinker, the one Fury sink with value to a tank (it
   * heals on the triggers this list casts). Fury stays 31.
   */
  gore_drinker: 2,
  flurry: 3,
  bloodthirst: 1,
  // Protection, 15
  shield_specialization: 5,
  anticipation: 3,
  improved_revenge: 3,
  last_stand: 1,
  defiance: 3,
  improved_thunder_clap: 3,
  master_of_defense: 2,
};


/**
 * ----------------------------------------------------------------------------
 * THE THREE ROGUE BUILDS, decoded from the ruleset owner's talentsforever.com
 * URLs by `tools/decode_talent_build.mjs` rather than transcribed.
 *
 * Each decodes to exactly 51 points, which the decoder checks: the encoding is
 * one digit per talent IN TREE ORDER, so a tree of the wrong length lands every
 * digit after it on a different talent and produces a legal-looking build
 * nobody chose. See docs/class-implementation.md.
 * ----------------------------------------------------------------------------
 */

/** Venom -- Assassination 37 / Combat 12 / Subtlety 2. Mutilate and poisons. */
/*
 * THE ROGUES' SECONDARY POTION (round 80), the owner's round 79 rule that every
 * profile carries a Primary and a Secondary Potion. A Rogue spends no mana, and
 * the only potion that raises its damage is the Major Frenzy Potion it already
 * drinks as its Primary -- the two rows share one two-minute cooldown, and the
 * Primary is drunk in the opening seconds, so no second damage potion can land
 * inside a 120s fight either. So the Secondary is the Major Healing Potion: it
 * sits behind the health-gated heal entries, fires 0.00 times against a target
 * that never swings, and is there for the fight where something does.
 */
const ROGUE_SECONDARY_POTION = 'secondary_major_healing_potion';

/*
 * 1.60.1.70755 REMADE THE ROGUE TREES -- Murder, Quietus, Cutthroat, Thousand
 * Cuts and Improved Distract gone; Lethality, Seal Fate, Dual Wield
 * Specialization and Camouflage shrunk; Relentless Strikes five ranks; Venom a
 * Shank passive; Mutilate under Venom. So THIS BUILD IS OURS, the smallest
 * legal edit keeping the profile's identity, and flagged for the owner to
 * replace with their own URL.
 */
const ROGUE_VENOM_TALENTS: TalentAllocation = {
  // Assassination, 36. Vigor holds the poison row up: it needs 15 above it.
  malice: 5,
  ruthlessness: 3,
  improved_slice_and_dice: 3,
  lethality: 2,
  vigor: 2,
  vile_poisons: 5,
  cold_blood: 1,
  improved_poisons: 5,
  relentless_strikes: 5,
  venom: 1,
  seal_fate: 3,
  mutilate: 1,
  // Combat, 11: row 1 needs five above it.
  coup_de_grace: 3,
  efficient_strikes: 2,
  puncturing_wounds: 3,
  precision: 3,
  // Subtlety, 4: Opportunity is 4% a rank to Mutilate now.
  opportunity: 4,
};

/** Combat -- Assassination 18 / Combat 33. Sinister Strike and the cooldowns. */
/*
 * 1.60.1.70755 REMADE THE ROGUE TREES -- Murder, Quietus, Cutthroat, Thousand
 * Cuts and Improved Distract gone; Lethality, Seal Fate, Dual Wield
 * Specialization and Camouflage shrunk; Relentless Strikes five ranks; Venom a
 * Shank passive; Mutilate under Venom. So THIS BUILD IS OURS, the smallest
 * legal edit keeping the profile's identity, and flagged for the owner to
 * replace with their own URL.
 */
const ROGUE_COMBAT_TALENTS: TalentAllocation = {
  // Assassination, 16
  malice: 5,
  ruthlessness: 3,
  improved_slice_and_dice: 3,
  lethality: 2,
  vigor: 2,
  cold_blood: 1,
  // Combat, 35: Adrenaline Rush with Flash of Steel under it.
  coup_de_grace: 3,
  efficient_strikes: 2,
  lightning_reflexes: 5,
  precision: 3,
  composure: 2,
  flawless_execution: 1,
  weapon_expertise: 2,
  aggression: 3,
  dual_wield_specialization: 2,
  blade_flurry: 1,
  hack_and_slash: 5,
  flash_of_steel: 5,
  adrenaline_rush: 1,
};

/** Rupture -- Assassination 12 / Combat 8 / Subtlety 31. Hemorrhage and bleeds. */
/**
 * Combat Mut -- Assassination 30 / Combat 21 / Subtlety 0.
 *
 * ============================================================================
 * A NEW PROFILE, AND THE OWNER'S FRAMING IS WHAT KEEPS IT SMALL: "this profile
 * copies everything from Venom except the APL and Talents which I'll provide."
 * So the preset below spreads the Venom one and replaces two fields.
 *
 * READ OFF THE TALENT PANEL, and the per-tree totals it prints -- 30, 21, 0 --
 * are what made the decode checkable. **THEY ARE ALSO WHAT CAUGHT A MISREAD**:
 * the Combat icons summed to 18 against a stated 21, and exactly two single
 * talents could close a three-point gap. The owner answered Precision, which
 * is the one that matters -- +3% hit against Lightning Reflexes' dodge, worth
 * nothing to a build nothing attacks. **A tree total is the cheap check that a
 * decode is right**, and it is the one thing a screenshot states in words.
 *
 * IT IS A VENOM BUILD THAT SPENDS ON EVISCERATE. Both take Mutilate and Seal
 * Fate, so both gain about two points a cast and four on a double crit; what
 * the twenty-one Combat points buy is what the two daggers DO -- Dual Wield
 * Specialization, Precision, Puncturing Wounds, Blade Flurry -- rather than a
 * finisher. The Venom capstone is NOT taken, which is what `rogueRotation`
 * reads to tell the two apart.
 * ============================================================================
 */
/*
 * 1.60.1.70755 REMADE THE ROGUE TREES -- Murder, Quietus, Cutthroat, Thousand
 * Cuts and Improved Distract gone; Lethality, Seal Fate, Dual Wield
 * Specialization and Camouflage shrunk; Relentless Strikes five ranks; Venom a
 * Shank passive; Mutilate under Venom. So THIS BUILD IS OURS, the smallest
 * legal edit keeping the profile's identity, and flagged for the owner to
 * replace with their own URL.
 */
const ROGUE_COMBAT_MUT_TALENTS: TalentAllocation = {
  // Assassination, 33: Mutilate sits under Venom now, and Vigor holds row 3 up.
  malice: 5,
  ruthlessness: 3,
  improved_slice_and_dice: 3,
  lethality: 2,
  vigor: 2,
  vile_poisons: 2,
  improved_poisons: 5,
  cold_blood: 1,
  relentless_strikes: 5,
  venom: 1,
  seal_fate: 3,
  mutilate: 1,
  // Combat, 18. Blade Flurry is out of reach, so its entry is inert.
  coup_de_grace: 3,
  efficient_strikes: 1,
  lightning_reflexes: 3,
  puncturing_wounds: 3,
  precision: 3,
  composure: 2,
  aggression: 3,
};

/**
 * Pure Hemo -- Assassination 21 / Combat 8 / Subtlety 22.
 *
 * ============================================================================
 * A NEW PROFILE AND THE SECOND HEMORRHAGE BUILD, and the owner's framing is
 * "the same as Hemo Dagger except it's gonna use the Main Hand weapon from the
 * Combat templates" -- plus its own talents and its own list.
 *
 * ALL THREE TREE TOTALS SUM EXACTLY from the icons, which is the first talent
 * panel in this series that needed no question asked. The totals the panel
 * prints are the check.
 *
 * IT SPENDS NO POINTS BELOW TIER FOUR OF SUBTLETY, which is what makes it
 * "pure": no Cutthroat, so no in-combat Ambush window, and no Quietus or
 * Thousand Cuts. The twenty-two points buy Hemorrhage, Serrated Blades and
 * Preparation and stop. What the other twenty-nine buy is the five-point
 * Eviscerate its list is built around -- Lethality, Improved Eviscerate,
 * Relentless Strikes, Ruthlessness, Cold Blood and Precision.
 * ============================================================================
 */
/*
 * 1.60.1.70755 REMADE THE ROGUE TREES -- Murder, Quietus, Cutthroat, Thousand
 * Cuts and Improved Distract gone; Lethality, Seal Fate, Dual Wield
 * Specialization and Camouflage shrunk; Relentless Strikes five ranks; Venom a
 * Shank passive; Mutilate under Venom. So THIS BUILD IS OURS, the smallest
 * legal edit keeping the profile's identity, and flagged for the owner to
 * replace with their own URL.
 */
const ROGUE_PURE_HEMO_TALENTS: TalentAllocation = {
  // Assassination, 19
  malice: 5,
  ruthlessness: 3,
  improved_slice_and_dice: 3,
  lethality: 2,
  vigor: 2,
  cold_blood: 1,
  improved_poisons: 3,
  // Combat, 8: Efficient Strikes takes 5 energy off every Hemorrhage.
  coup_de_grace: 3,
  efficient_strikes: 2,
  precision: 3,
  // Subtlety, 24
  opportunity: 5,
  camouflage: 3,
  dirty_deeds: 2,
  initiative: 3,
  premeditation: 1,
  serrated_blades: 3,
  ghostly_strike: 1,
  elusiveness: 2,
  preparation: 1,
  hemorrhage: 1,
  heightened_senses: 2,
};

/**
 * Hemo -- Assassination 20 / Subtlety 31 (the owner's 17 / 3 / 31 until round 78).
 * Hemorrhage without Backstab.
 *
 * ----------------------------------------------------------------------------
 * THE OWNER'S URL, decoded to 51 points:
 * talentsforever.com/rogue/60/005303105-3-5320003301013211501-kjoCFD2I2Ri2pi1uti1wxirvy4GDIy0-6
 *
 * IT IS THE RUPTURE BUILD WITH THE BACKSTAB ENGINE TAKEN OUT, and that is what
 * makes it a different list rather than a variant of the same one. Ten talents
 * differ, and three of them are the point:
 *
 *   CUTTHROAT 5 -> 0. Backstab's proc is what let the Rupture list cast Ambush
 *     at all outside a stealth window, so Ambush here has ONE route to its gate
 *     -- the pull and Vanish -- rather than two.
 *   PUNCTURING_WOUNDS 3 -> 0. Backstab's extra combo point and its crit.
 *   GHOSTLY_STRIKE 1 -> 0, so the ability is absent from the book entirely.
 *
 * The rest is a shift of five points from Combat into Assassination: Lethality
 * 2 -> 5, Ruthlessness 2 -> 3, Relentless Strikes 1, Quietus 5 and Dirty Deeds
 * 2 arriving, Lightning Reflexes 2 going.
 *
 * QUIETUS IS FIVE POINTS AND ONLY ITS HEMORRHAGE CLAUSE IS LIVE HERE -- it also
 * names Sinister Strike and Ghostly Strike, and this build takes neither in its
 * list or its tree. That is the right clause for it to have: Hemorrhage is this
 * profile's maintenance strike.
 *
 * DIRTY DEEDS' TWO POINTS DO NOTHING, and that is a RULING rather than a gap:
 * both its abilities are stealth openers the owner has ruled out for good.
 * ----------------------------------------------------------------------------
 */
/*
 * 1.60.1.70755 REMADE THE ROGUE TREES -- Murder, Quietus, Cutthroat, Thousand
 * Cuts and Improved Distract gone; Lethality, Seal Fate, Dual Wield
 * Specialization and Camouflage shrunk; Relentless Strikes five ranks; Venom a
 * Shank passive; Mutilate under Venom. So THIS BUILD IS OURS, the smallest
 * legal edit keeping the profile's identity, and flagged for the owner to
 * replace with their own URL.
 */
const ROGUE_HEMO_TALENTS: TalentAllocation = {
  // Assassination, 20
  malice: 5,
  ruthlessness: 3,
  improved_slice_and_dice: 3,
  lethality: 2,
  vigor: 2,
  cold_blood: 1,
  improved_poisons: 4,
  // Subtlety, 31: Death Mark, with Boot Knife on Shank beneath it.
  opportunity: 5,
  improved_ambush: 3,
  camouflage: 3,
  dirty_deeds: 2,
  initiative: 3,
  premeditation: 1,
  serrated_blades: 3,
  ghostly_strike: 1,
  elusiveness: 2,
  preparation: 1,
  hemorrhage: 1,
  boot_knife: 5,
  death_mark: 1,
};

/** Venom and Rupture: two daggers, which is what those builds are written for. */
/** Combat: two swords, the owner's own second set. */

/**
 * THE THREE DRUID BUILDS, decoded from the owner's URLs. 41/0/10, 9/34/8 and
 * 9/42/0, each exactly 51 points.
 *
 * MOONKIN READ 38/0/13 HERE while the comment seventeen lines below correctly
 * said "41 Balance / 10 Restoration, was 38/0/13" -- a header restating
 * figures that are also stated beside the thing they describe is a figure
 * written twice, and the one nobody edits is the one that drifts.
 *
 * ----------------------------------------------------------------------------
 * CAT AND BEAR WERE RE-SPECIFIED AT CLIENT BUILD 1.60.1.70170, Moonkin was not.
 * The patch removed King of the Jungle and Tiger's Fury, added Shifting Power
 * and Improved Shifting Power, moved Shredding Attacks up a row and renamed
 * Primal Fury to Blood Frenzy -- so neither feral URL decoded any more, and the
 * owner supplied both new ones with the notes.
 *
 * THE CAT LOST A TALENT IT WAS SPENDING FOUR POINTS ON and gained three: King
 * of the Jungle's three points and Feral Charge's one pay for Shifting Power 1,
 * Improved Shifting Power 2 and a third point of Naturalist.
 * ----------------------------------------------------------------------------
 */
/*
 * ============================================================================
 * MOONKIN -- 41 Balance / 10 Restoration AGAIN (round 80), was 38/0/13.
 *
 * ROUND 80 CHOSE ON THE OWNER'S WEIGHTED SCORE (49% single target at 120 s,
 * 17% each at 3/60 s, 5/60 s and 8/30 s), and Genesis 5 without Reflection is
 * **+2.58 +/- 1.65** on it (t1 +3.2, t3 +6.1, t5 and t8 bit-identical: the
 * Multi Target list opens on Hurricane, a channel Genesis does not reach). With
 * Wind Blessed's 2% haste and the round 79 rules the 120 s fight is no longer
 * mana-bound (9% spare), so the paragraph below about 120 s has expired.
 * Genesis 4/3 with Reflection 1/2 and Moonglow traded for Reflection all lose
 * or are noise.
 *
 * WHAT FOLLOWS IS ROUND 78'S RECORD:
 *
 * ROUND 78 PUT REFLECTION BACK, AND THE CLOCK IS WHY. The paragraph below
 * priced Genesis over Reflection at **60s**, where this build ends with ~20% of
 * its mana spare. At **120s** it ends with 0.8% spare, and Genesis 5 -> 2 plus
 * Reflection 3 measures **+41.3 +/- 3.7** at 120s and **+100.3 +/- 4.2** at
 * 180s, against **-6.2** at 60s. The owner's report measures 120s, and the
 * owner's rule is that rotations are built for longer than a minute.
 *
 * AND ONCE INNERVATE (10%) AND SKYBORNE SHIPPED BESIDE IT, THE 120s ANSWER
 * MOVED: Genesis 5 without Reflection is **+5.1 +/- 2.8** at 120s on the
 * finished build, because Innervate now covers the mana -- and **-46.8** at
 * 180s and **-97.2** at 300s. Reflection is kept on the owner's
 * longer-than-a-minute rule; the 120s figure is the price, and a question.
 *
 * WHAT FOLLOWS IS THE ROUND THAT WENT THE OTHER WAY, KEPT AS ITS RECORD:
 *
 * REFLECTION'S THREE POINTS BUY GENESIS 2 -> 5, worth **+5.7**. Reflection is
 * "50% of your Mana regeneration continues while casting" and this build ends a
 * fight with about **2,800 of 8,237 mana unspent** -- so it is regeneration on
 * a pool that never empties. Genesis is +1% periodic damage a rank, on the 28%
 * of this profile that is Moonfire and Insect Swarm.
 *
 * MOONGLOW STAYS, WHICH IS THE SAME ARGUMENT POINTING THE OTHER WAY and was
 * measured rather than assumed: it is also mana, and moving ITS three as well
 * came out **worse** (+4.4 against +5.7), because Genesis caps at 5 and the
 * spare three have nowhere to go but Improved Entangling Roots.
 *
 * RESTORATION'S TEN ARE FIVE REAL AND FIVE FORCED. Naturalist is +1% of
 * EVERYTHING a rank and sits at tier 5, so five points have to be under it --
 * and every tier-0 Restoration talent is healing, threat or cast pushback.
 * Nature's Focus is those five and does nothing at all.
 *
 * NATURE'S REACH IS NOT SPARE, which is worth saying because its first clause
 * is range: its second is +4% hit, and this build sits at exactly the 16%
 * usable spell cap WITH it.
 * ============================================================================
 */
/*
 * ============================================================================
 * RESPECCED AT THE 2026-11-25 CHANGES (client 1.60.1.71139), AND THE SPREAD IS
 * OURS. Improved Starfire went 5 ranks to 2 ("if you had 3 or more points in
 * it, all your talent points are reset") and Moonfury left the tree for
 * Dreamstate, which needs a friendly Innervate target no fight here has.
 *
 * BALANCE IS THE SAME CORE AT 33, renamed where the client renamed it:
 * Starlight Wrath was Improved Wrath, Moon and Stars was Improved Moonfire.
 * Moonfury's +10% Arcane and Nature now comes from Moonkin Form itself, and
 * Starfire's half second from Starlight Wrath rather than Improved Starfire.
 *
 * THE EIGHTEEN FREED POINTS GO TO RESTORATION, which is what is left that a
 * Moonkin can read: Heart of the Wild 5 (+10% Intellect) and Reflection 3 (50%
 * of mana regeneration while casting, for the owner's longer-than-a-minute
 * rule), beside the Nature's Focus 5 and Naturalist 5 it already carried. The
 * Balance alternatives -- Improved Entangling Roots, Overgrowth, Dreamstate --
 * do nothing here. A question for the owner, not a ruling.
 * ============================================================================
 */
const DRUID_MOONKIN_TALENTS: TalentAllocation = {
  // Balance, 33
  starlight_wrath: 5,
  genesis: 5,
  moonglow: 3,
  moon_and_stars: 2,
  nature_s_majesty: 2,
  nature_s_reach: 2,
  nature_s_splendor: 1,
  insect_swarm: 1,
  vengeance: 5,
  improved_starfire: 2,
  nature_s_grace: 1,
  eclipse: 3,
  moonkin_form: 1,
  // Restoration, 18
  nature_s_focus: 5,
  heart_of_the_wild: 5,
  naturalist: 5,
  reflection: 3,
};

/**
 * The Cat's 9/32/10 at client build 1.60.1.70707, the owner's URL:
 * https://foreverchanges.pro/talents/druid?b=050022-5023002023032211050001-055&o=111115544DDDDDEEEEEgggggiijjjmmpppBoossrrruttxxxxxv
 *
 * ----------------------------------------------------------------------------
 * READ OFF THE CALCULATOR'S OWN NODES, not decoded: foreverchanges.pro's `b=`
 * runs its digits in a different talent order from talentsforever.com's, so
 * `decode_talent_build.mjs` cannot read it. The page prints 9 / 32 / 10 and
 * this sums to it.
 *
 * WHAT MOVED FROM THE ROUND 80 BUILD: Berserk and Improved Shifting Power left
 * the tree (three points), Furor and Heart of the Wild swapped trees -- so
 * Heart of the Wild is the five Restoration points under Naturalist now, and
 * Furor is gone from the build -- and the points went to Feral Swiftness 2,
 * Feral Instinct 3, PREDATORY DISCIPLINE 1 and Naturalist's last two ranks.
 * Feral Swiftness and Feral Instinct are dodge and Swipe, which is to say the
 * tier-5 filler the deeper talents need beneath them.
 * ----------------------------------------------------------------------------
 */
const DRUID_CAT_TALENTS: TalentAllocation = {
  // Balance, 9
  genesis: 5,
  nature_s_majesty: 2,
  nature_s_reach: 2,
  // Feral Combat, 32
  ferocity: 5,
  feral_swiftness: 2,
  feral_instinct: 3,
  shredding_attacks: 3,
  savage_fury: 2,
  sharpened_claws: 2,
  predatory_strikes: 3,
  predatory_discipline: 1,
  blood_frenzy: 2,
  leader_of_the_pack: 1,
  natural_instinct: 2,
  rend_and_tear: 5,
  shifting_power: 1,
  // Restoration, 10
  heart_of_the_wild: 5,
  naturalist: 5,
};

/*
 * ROUND 80: FERAL CHARGE 1 -> FEROCITY 5, **+15.05 +/- 4.95** weighted TPS at
 * 800 fights a column (t1 +10.2, t3 +39.2, t5 +21.0). Feral Charge is a root
 * and an interrupt, both out of scope; Ferocity's fifth rank takes a rage off
 * Maul, Primal Bite and Swipe. Deaths at 120 s -0.007 +/- 0.040.
 */
const DRUID_BEAR_TALENTS: TalentAllocation = {
  genesis: 5,
  nature_s_majesty: 2,
  nature_s_reach: 2,
  ferocity: 5,
  heart_of_the_wild: 5,
  feral_swiftness: 2,
  feral_instinct: 3,
  thick_hide: 3,
  savage_fury: 2,
  sharpened_claws: 2,
  primal_bite: 1,
  predatory_strikes: 3,
  blood_frenzy: 2,
  natural_instinct: 2,
  leader_of_the_pack: 1,
  natural_reaction: 5,
  rend_and_tear: 5,
  /*
   * BERSERK'S POINT, MOVED HERE AT 1.60.1.70707, which is a decision of ours
   * and not the owner's. Berserk left the tree and LACERATE became a talent in
   * the same build, so without the point the Bear would have lost the ability
   * its list casts third. This keeps the book exactly as it was; the owner has
   * not specified the Bear's new build.
   */
  lacerate: 1,
};

/**
 * THE TWO SHAMAN BUILDS, decoded from the owner's URLs. 38/13/0 and 17/34/0,
 * each exactly 51 points.
 *
 * ----------------------------------------------------------------------------
 * ELEMENTAL FURY AND ELEMENTAL ALACRITY SWAPPED TIERS at client build
 * 1.60.1.70170 -- Fury from row 3 to row 6 (tier 10 to tier 25), Alacrity the
 * other way -- and Call of Thunder now requires Alacrity 3 where it required
 * Fury 5. The patch notes do not mention it.
 *
 * THAT BROKE ONE BUILD AND NOT THE OTHER, which is the whole reason the two are
 * handled differently below. ELEMENTAL takes both talents, so the swap only
 * moved its digits and the allocation is byte-for-byte what the owner's original
 * URL decoded to; `tools/decode_talent_build.mjs` carries the re-encoded string
 * and says so. ENHANCEMENT spent 19 points in Elemental and five of them were
 * Elemental Fury, which is now unreachable below 25 -- so there is no re-encoding
 * of it, and the owner supplied a new URL when asked.
 * ----------------------------------------------------------------------------
 */
/**
 * Elemental -- 32 Elemental / 6 Enhancement / 13 Restoration, respecified.
 *
 * ----------------------------------------------------------------------------
 * IT WAS 38/13/0 AND THE THIRTEEN MOVED OUT OF ENHANCEMENT INTO RESTORATION.
 * Convection, Reverberation, Earthbound, Improved Ghost Wolf and Shamanistic
 * Focus are gone; Elemental Warding, Improved Fire Nova, Totemic Focus,
 * Mindfulness and Tidal Focus arrive.
 *
 * ALL THREE TREE TOTALS SUM FROM THE ICONS, which the panel prints and which
 * is the check: 32, 6 and 13 is 51.
 * ----------------------------------------------------------------------------
 */
const SHAMAN_ELEMENTAL_TALENTS: TalentAllocation = {
  /*
   * ==========================================================================
   * MINDFULNESS 3 AND CONVECTION 5, WORTH **+84.08 +/- 2.84** AT A 180 SECOND
   * FIGHT AND **+1.01 +/- 2.09, NOISE,** AT SIXTY.
   *
   * THE PREVIOUS SPREAD RESTED ON A FINDING THAT WAS TRUE ONLY AT ONE CLOCK.
   * It read, in capitals, that "the build is CAST-bound and not MANA-bound" --
   * measured, correctly, at the sixty seconds every profile here carries. Run
   * longer, the same build has **1.3% mana headroom at 180s and at 300s** and
   * its DPS falls 802 -> 546 -> 465: it spends the whole pool in the first
   * minute and then stands still. `tools/probe_clock.ts` prints it.
   *
   * SO EVERY MANA TALENT IN THIS TREE WAS PRICED IN THE ONE REGIME WHERE MANA
   * IS FREE. Convection 5/5 is 10% off Shock, Lightning Bolt, Lava Burst and
   * Chain Lightning: **-0.18 noise** then, **+19.05 +/- 2.35** now at 180s.
   *
   * ------------------------------------------------------------------------------
   * AND MINDFULNESS WAS NOT A CHOICE AT ALL -- IT WAS A BROKEN DECLARATION.
   * The owner's own spread spends 3 points there. The round that moved them out
   * recorded "`mindfulness` is threat" and measured **+2.95 +/- 0.63** for the
   * move, which was correct arithmetic on a talent that did nothing: it was
   * declared `scope: 'threat'` carrying `natural_grace`'s tooltip, one talent
   * across in the same tier. What it says is "Allows 17/33/50% of your Mana
   * regeneration to continue while casting", and this build regenerated **ZERO**
   * mana in a fight -- 163.65 MP5 suppressed by the five second rule from the
   * pull to the end. See `shamanEffects.ts`.
   *
   * THE RANK LADDER IS MONOTONE AND THE PAIR IS SUPER-ADDITIVE, which is what
   * says the figure is the mechanism and not a boundary artefact: 1/2/3 ranks
   * measure **+12.84 / +28.01 / +43.98** at 180s, and Convection on top takes
   * +43.98 and +19.05 to **+84.08** rather than to their 63.03 sum -- both buy
   * mana, and enough mana lifts the build out of the dry regime altogether.
   * Mana gained goes 12,317 -> 13,597 and Lightning Bolt 41.4 -> 51.0 casts a
   * fight, with Searing Totem's damage going slightly DOWN.
   *
   * ------------------------------------------------------------------------------
   * THE FIVE POINTS LEFT IN `elemental_warding` AND `trial_by_fire` ARE FORCED,
   * not filler by choice. The Elemental tree sits exactly on every tier gate
   * it needs -- and with Convection and Concussion both maxed there are only
   * seventeen points of LIVE talent below tier 20, against the twenty that
   * Lava Burst and Lightning Overload demand. So three dead points are the
   * price of reaching tier 20 and a fourth is the price of tier 25. Moving a
   * point DOWN a tree is always legal, which is why Convection could be bought
   * with `eye_of_the_storm` 3 and `elemental_reach` 2.
   *
   * REVERBERATION IS THE ONE REMAINING DESTINATION AND IT IS WORTH NOTHING:
   * **+0.03 +/- 0.47** for five points. It takes a second off a shock cooldown
   * that Call of Flame has already made irrelevant -- Flame Shock lasts
   * twenty-one seconds and the cooldown is six.
   *
   * ------------------------------------------------------------------------------
   * TIDAL FOCUS IS NOT FILLER AND MUST NOT BE MOVED. This build sits at exactly
   * **16.00** points of hit, which WAS the usable spell cap of 16 -- 17% miss
   * floored at 1% -- and five of those sixteen are this talent. THE OWNER HAS
   * SINCE REMOVED THE FLOOR, so the cap is 17 and this build misses 1%; the
   * point is on the benchmark template's hit row, which is the owner's. It is the only one of
   * the six profiles whose hit is school-BLIND; the three Mages and the Priest
   * sit at 11 and make it up with a school-scoped talent.
   * ==========================================================================
   */
  // Elemental, 32
  concussion: 5, convection: 5, elemental_warding: 3, call_of_flame: 3,
  elemental_focus: 1, elemental_alacrity: 3, trial_by_fire: 2,
  // 1.60.1.70755: Lava Burst's point to Call of Thunder in its slot, Elemental
  // Mastery's to Lightning Mastery, its rename. Ours, flagged for the owner.
  lightning_mastery: 1, lightning_overload: 3, elemental_fury: 5, call_of_thunder: 1,
  // Enhancement, 10
  thundering_strikes: 5, ancestral_knowledge: 5,
  // Restoration, 9
  // Totemic Focus's point moved to Shamanistic Focus, by the owner (round 37).
  tidal_focus: 5, mindfulness: 3, shamanistic_focus: 1,
};

/*
 * ============================================================================
 * FIVE DEAD POINTS BECAME REVERBERATION 5/5, worth **+16.19 +/- 3.61** paired
 * over 3000 iterations. 17/34/0 -> **19/32/0**, and Enhancement is still the
 * majority tree.
 *
 * WHAT CAME OUT, AND ALL THREE WERE RULED OUT RATHER THAN MERELY SMALL:
 *
 *   elemental_warding 3    reduces Fire, Frost and Nature damage TAKEN, and
 *                          this profile sets `targetAttacks: false`
 *   improved_ghost_wolf 1  `scope: 'positioning'` -- a travel form
 *   spirit_weapons 1       `scope: 'threat'` -- an unquantified parry chance
 *                          plus two threat clauses (live since round 47, and
 *                          still worth no DPS, so the point stays out)
 *
 * WHAT IT BUYS IS A SHOCK CHARGE. All three shocks share one `cooldownGroup`,
 * so 1.0 second off takes the group from 6.0s to 5.0s -- 12 charges in a 60
 * second fight where there were 10 -- and the build was already spending 9.1 of
 * the 10 (5.90 Earth Shocks plus 3.22 Flame Shocks). Flame Shock is
 * duration-bound at 21 seconds, so the extra charges all go to Earth Shock.
 *
 * ----------------------------------------------------------------------------
 * THE TIER ARITHMETIC IS WHY THESE THREE DESTINATIONS AND NOT OTHERS, and it
 * bounds the search in both trees at once.
 *
 * ELEMENTAL's seventeen sat exactly on `trial_by_fire`'s tier-15 gate -- 5 + 6 +
 * 4 below it is 15 -- so Elemental Warding's three could not LEAVE the tree
 * without stranding Fire Nova's cooldown reduction. They could move DOWN a row,
 * which is what makes Reverberation reachable and Restoration's Tidal Focus not.
 *
 * ENHANCEMENT held every gate with slack -- 17 below tier 15 where 15 is wanted,
 * 33 below tier 30 where 30 is wanted -- so at most THREE points could leave it
 * and at most TWO of those from rows 0-2. `mental_dexterity` 3 and
 * `mental_quickness` 2 are locked by `requiresRanks` on Flurry and on the
 * capstone.
 *
 * ----------------------------------------------------------------------------
 * EVERY OTHER DESTINATION WAS MEASURED AND THREE OF THEM ARE WORTH EXACTLY
 * NOTHING, which is a statement about the tree rather than a gap in the search:
 *
 *   convection 3           **IDENTICAL FIGHTS.** 10% off the shocks and the
 *                          bolt, on a build ending the fight with 1,984 mana of
 *                          headroom. The containment check that this build is
 *                          NOT mana-bound, which `docs/handoff/shaman.md` still
 *                          says it is
 *   elemental_alacrity 3   **IDENTICAL FIGHTS.** Cast time on Lightning Bolt,
 *                          which this list only ever casts at five Maelstrom
 *                          stacks, where it is already instant
 *   improved_stormstrike 1 +0.50 +/- 3.89, noise. Its live clause is 50% mana
 *                          regeneration while casting, which is the same
 *                          nothing Convection buys
 *
 * And two are real and smaller: `tidal_focus` 2 is **+3.46 +/- 1.51** (spell
 * miss 9% -> 7%; melee and specials are already capped) and the fifth rank of
 * `ancestral_knowledge` is **+1.47 +/- 0.15**. Reverberation 5 plus either of
 * them is inside Reverberation 5's own interval -- +17.28 and +16.48 against
 * +16.19 -- so the smallest edit wins and both live clauses stay whole.
 *
 * ----------------------------------------------------------------------------
 * AND THE OWNER'S OWN URL DISAGREED WITH THIS PRESET ABOUT EXACTLY THESE THREE
 * POINTS BEFORE ANY OF IT: `decode_talent_build.mjs --presets` reports
 * `elemental_alacrity 0->3, elemental_warding 3->0`, so the stored link spends
 * them on Alacrity where the preset spends them on Warding. **Both measure
 * zero**, which is why the drift cost nothing and why it is worth recording
 * rather than quietly resolving -- which of the two is stale is the owner's.
 * ============================================================================
 */
/*
 * ROUND 80, ON THE WEIGHTED SCORE (49/17/17/17, 800 paired fights a column):
 * Elemental Focus 1 and the fourth rank of Ancestral Knowledge into **Tidal
 * Focus 2** -- +2% spell hit on a build whose spells miss 9% -- for **+11.15
 * +/- 3.00**, positive in every encounter (t1 +5.0, t3 +11.7, t5 +12.4, t8
 * +27.2). Elemental Focus alone into the fifth Ancestral Knowledge is +3.14,
 * so the Clearcasting proc is worth about nothing here. Every other tidal
 * source lost or was smaller: Devastation (+8.04 with a third tidal point),
 * Reverberation (+9.65), Call of Flame (-31.3), Trial by Fire (-83.6).
 * 18 / 31 / 2: Enhancement stays the majority, and only one point can leave
 * it (Rage of the Farseer's tier-30 gate holds 31 below it).
 */
const SHAMAN_ENHANCEMENT_TALENTS: TalentAllocation = {
  // Elemental, 18
  concussion: 5,
  call_of_flame: 3,
  elemental_devastation: 3,
  reverberation: 5,
  // Trial by Fire is Improved Fire Nova renamed, same row and same two clauses.
  trial_by_fire: 2,
  // Enhancement, 31
  thundering_strikes: 5,
  ancestral_knowledge: 3,
  mental_dexterity: 3,
  elemental_weapons: 3,
  shamanistic_focus: 1,
  flurry: 5,
  stormstrike: 1,
  mental_quickness: 2,
  improved_stormstrike: 2,
  maelstrom_weapon: 5,
  rage_of_the_farseer: 1,
  // Restoration, 2
  tidal_focus: 2,
};

/**
 * THE THREE MAGE BUILDS, decoded from the owner's URLs. 0/29/22, 47/4/0 and
 * 10/39/2, each exactly 51 points.
 *
 * FROSTFIRE HAS NO CAPSTONE IN EITHER TREE, which is why the rotation is
 * chosen by points spent rather than by a 31-point talent the way the Rogue's
 * is.
 */
/** Frost Mage, 14 Arcane / 3 Fire / 34 Frost: the owner's saved build (round 59). */
const MAGE_FROST_TALENTS: TalentAllocation = {
  /*
   * 1.60.1.70707 REMAP, OURS AND NOT THE OWNER'S: the client tree removed
   * Arcane Focus, Improved Fireball and Elemental Precision. Arcane Focus 5 -> Improved Channeling 5
   * (the five tier-0 Arcane points Arcane Concentration needs; both worth
   * nothing here), Elemental Precision 3 -> Precision 3. Keeps Ice Barrier.
   * Flagged for the owner to replace with their own build.
   */
  // Arcane, 14
  improved_channeling: 5,
  arcane_concentration: 5,
  arcane_subtlety: 2,
  missile_barrage: 2,
  // Fire, 3
  incineration: 3,
  // Frost, 34
  improved_frostbolt: 5,
  precision: 3,
  ice_shards: 5,
  frost_channeling: 3,
  ice_lance: 1,
  improved_blizzard: 1,
  ice_block: 1,
  shatter: 3,
  improved_cone_of_cold: 3,
  cold_snap: 1,
  fingers_of_frost: 2,
  winter_s_chill: 5,
  ice_barrier: 1,
};

/**
 * Piss Beam, 0 / 12 / 39 (round 60), decoded from the owner's URL:
 * https://talentsforever.com/shaman/60/-055002-5333023315013151-RViknqportvuwxSlj-8?b=70425h&d=261024
 */
const SHAMAN_RESTORATION_TALENTS: TalentAllocation = {
  // Enhancement, 12. Improved Ghost Wolf moved to row 4 at 1.60.1.70755, out of
  // reach; its two points go to Guardian Totems in row 2, equally inert. Ours.
  thundering_strikes: 5,
  ancestral_knowledge: 5,
  guardian_totems: 2,
  // Restoration, 39
  improved_healing_wave: 5,
  tidal_focus: 3,
  mindfulness: 3,
  natural_grace: 3,
  improved_reincarnation: 2,
  ancestral_healing: 3,
  healing_focus: 3,
  water_shield: 1,
  tidal_mastery: 5,
  mana_tide_totem: 1,
  healing_way: 3,
  nature_s_swiftness: 1,
  purification: 5,
  riptide: 1,
};

/**
 * The Holy Priest's 18/33/0 since round 78 -- the owner's 17/34/0 (round 73)
 * with Holy Reach's two points moved, see below. The owner's URL:
 * https://talentsforever.com/priest/60/00500500033001-32505003230101531--USWZabfdghiCFJKNT-8?b=70425h&d=261025
 */
const PRIEST_HOLY_TALENTS: TalentAllocation = {
  // Discipline, 18
  twin_disciplines: 5,
  mental_strength: 5,
  improved_power_word_shield: 3,
  meditation: 3,
  soul_warding: 1,
  /*
   * ROUND 78: Holy Reach's two points -- `positioning`, nothing here has a
   * range -- buy Inner Focus here and Improved Renew 3/3 below: 18/33/0, Holy
   * still the majority. The pair is +4.4 in the raid healer fight (Improved
   * Renew alone) and Inner Focus then pays through its Multi Target entry,
   * which casts it ahead of a Prayer of Healing: +83.8 with that entry.
   */
  inner_focus: 1,
  // Holy, 33
  twilight_focus: 3,
  improved_renew: 3,
  holy_specialization: 5,
  divine_fury: 5,
  inspiration: 3,
  improved_healing: 3,
  // Holy Binding in Binding Heal's slot (1.60.1.70755). Ours, flagged.
  holy_binding: 1,
  spirit_of_redemption: 1,
  spiritual_guidance: 5,
  spiritual_healing: 3,
  prayer_of_mending: 1,
};

/**
 * The Disc Priest's 29/22/0 since round 78 -- the owner's 31/20/0 (round 73)
 * with three dead points moved, see below. The owner's URL:
 * https://talentsforever.com/priest/60/005305001330011531-33505103--CFJKNID2OPQDRUTSWZX-8?b=70425h&d=261025
 */
const PRIEST_DISCIPLINE_TALENTS: TalentAllocation = {
  // Discipline, 29
  twin_disciplines: 5,
  silent_resolve: 2,
  mental_strength: 5,
  inner_focus: 1,
  improved_power_word_shield: 3,
  meditation: 3,
  soul_warding: 1,
  penance: 1,
  renewed_hope: 5,
  divine_aegis: 3,
  /*
   * ROUND 78: Power Infusion (its "and healing done" is not applied by the
   * engine, so the point bought nothing on a healer), one Silent Resolve point
   * (threat) and one Twilight Focus point (`castPushback`) buy Improved Healing
   * 3/3 -- Penance 15% cheaper. 29/22/0, Discipline still the majority, with
   * 20 points below Penance's tier and 26 below Divine Aegis's. +7.4 HPS in the
   * tank healer fight at 120s and +11.3 in the raid healer fight.
   */
  // Holy, 22
  twilight_focus: 2,
  improved_renew: 3,
  holy_specialization: 5,
  divine_fury: 5,
  holy_nova: 1,
  inspiration: 3,
  improved_healing: 3,
};

/**
 * The Resto Drood's 11/0/40 (round 71), decoded from the owner's URL:
 * https://talentsforever.com/druid/60/05022101--5053035143113051-kmpq2ruqwvtyzBEDFHns-8?b=70425h&d=261025
 */
const DRUID_RESTORATION_TALENTS: TalentAllocation = {
  // Balance, 11
  genesis: 5,
  // Moon and Stars was Improved Moonfire until 1.60.1.71139.
  moon_and_stars: 2,
  nature_s_majesty: 2,
  nature_s_reach: 1,
  nature_s_splendor: 1,
  // Restoration, 40
  nature_s_focus: 5,
  naturalist: 5,
  subtlety: 3,
  reflection: 3,
  gift_of_nature: 5,
  /*
   * GIFT OF THE EARTHMOTHER WAS HERE, ONE POINT, AND LEFT THE TREE AT
   * 1.60.1.70707. BLOOM TOOK ITS ROW AND TAKES ITS POINT, which is our
   * placement rather than the owner's and moves no figure: Bloom is not
   * declared, so the point is inert until it is or until the owner moves it.
   */
  bloom: 1,
  tranquil_spirit: 4,
  improved_rejuvenation: 3,
  swiftmend: 1,
  nature_s_swiftness: 1,
  living_spirit: 3,
  improved_regrowth: 5,
  wild_growth: 1,
};

const MAGE_FROSTFIRE_TALENTS: TalentAllocation = {
  /*
   * 1.60.1.70707 REMAP, OURS AND NOT THE OWNER'S: the client tree removed
   * Arcane Focus, Improved Fireball and Elemental Precision. Improved Fireball 5 -> Accelerant 5,
   * Elemental Precision 3 -> Precision 3. No Ice Barrier, so no Frost buff.
   * Flagged for the owner to replace with their own build.
   */
  /*
   * ==========================================================================
   * FOUR DEAD POINTS TRADED FOR FOUR LIVE ONES, worth **+28.5 +/- 9.5** paired
   * over 400 iterations.
   *
   * `burning_soul` was three points of cast pushback and threat and
   * `flame_throwing` one of range -- all four permanent rulings, so they could
   * never do anything. What replaces them:
   *
   *   INCINERATION 3        +6% crit on Fire Blast, Ice Lance, Arcane Blast and
   *                         Scorch. This build casts three of the four.
   *   IMPROVED FIRE BLAST 1 a second off a cooldown it presses six times a
   *                         fight, which is Wake of Fire renamed.
   *
   * THEY WERE ALSO TIER TAX, WHICH IS WHY THE REPLACEMENTS ARE IN ROWS 0-2.
   * The Fire tree needs fifteen points above row three to reach Improved
   * Scorch, Heating Up and Master of Elements, and those four were part of the
   * fifteen -- so deleting them would have cost three talents. **A dead point
   * can be load-bearing**, and the only question is what else can hold the tier
   * up.
   *
   * CRITICAL MASS IS 4/5 AND NOT 5/5 for the same reason the Fire Mage's is
   * 5/5: the client took it from three ranks to five and took Fire Power from
   * five to three in the same patch, so this build's lost Fire Power rank paid
   * for one Critical Mass rank and the Fire Mage's two paid for Combustion's
   * new 5/5 prerequisite.
   * ==========================================================================
   */
  /*
   * ROUND 51: THE OWNER'S NEW BUILD, 0/29/22, from
   * https://talentsforever.com/mage/60/-2355000013013303-2235000301013002-TUVWbefcgimkntrlwvz-8?b=70425h
   * -- decoded against the refreshed tree, which removed Piercing Ice and made
   * Elemental Precision 3/3 at 6% a rank. Its three points become Frost
   * Warding 2 and Improved Frostbolt 2 with Ice Block; Critical Mass 4 -> 3
   * pays for Improved Fire Blast 2. The note above is the build it replaces.
   */
  /*
   * ==========================================================================
   * ROUND 80: IMPROVED FIRE BLAST 2 AND ONE INCINERATION RANK BUY IMPROVED
   * FLAMESTRIKE 3/3 -- **+108.4 +/- 5.4 on the weighted score** (t1 -2.1
   * noise, t3 +25.0, t5 +294.0, t8 +324.8). Flamestrike is this build's area
   * spell and it had no Fire talent behind it.
   *
   * WHERE THE THREE COME FROM, weighted: all of Incineration +103.2 (t1
   * -11.8), Incineration 2 + Improved Fire Blast 1 +101.3, Master of Elements 3
   * +54.2 (the area fights run dry without the refund), Critical Mass 3 +27.0
   * (t1 -71.6), Improved Scorch 3 +23.1 (t1 -135.7). Only two ranks, from
   * Incineration, +72.6. The Frost tier tax (Frost Warding 2, Improved
   * Frostbolt 2, Ice Block 1) holds up Shatter and Fingers of Frost and has no
   * live destination -- Improved Blizzard runs bit-identical fights.
   * ==========================================================================
   */
  // Fire, 29
  incineration: 2,
  accelerant: 5,
  ignite: 5,
  improved_flamestrike: 3,
  pyroblast: 1,
  improved_scorch: 3,
  heating_up: 1,
  master_of_elements: 3,
  critical_mass: 3,
  fire_power: 3,
  // Frost, 22
  frost_warding: 2,
  improved_frostbolt: 2,
  precision: 3,
  ice_shards: 5,
  frost_channeling: 3,
  ice_lance: 1,
  ice_block: 1,
  shatter: 3,
  fingers_of_frost: 2,
};

/**
 * Arcane -- 35 Arcane / 11 Fire / 5 Frost, respecified.
 *
 * ----------------------------------------------------------------------------
 * IT WAS 47/4/0, so TWELVE POINTS LEFT THE ARCANE TREE. What goes is the
 * defensive and utility filler -- Wand Specialization, Magic Absorption,
 * Arcane Resilience, Arcane Geometry, Arcane Shielding, Improved Counterspell
 * -- and what arrives is IGNITE, PYROBLAST and ELEMENTAL PRECISION, which is
 * the list's new Pyroblast entry paid for in talents.
 *
 * THE LIST AND THE ALLOCATION ARE ONE CHANGE, the shape these respecifications
 * keep taking: the APL gained a Pyroblast and the build had no Pyroblast
 * talent, and a list naming an ability the build cannot cast is skipped IN
 * SILENCE.
 *
 * All three tree totals sum from the icons: 35, 11 and 5 is 51.
 * ----------------------------------------------------------------------------
 */
const MAGE_ARCANE_TALENTS: TalentAllocation = {
  /*
   * 1.60.1.70707 REMAP, OURS AND NOT THE OWNER'S: the client tree removed
   * Arcane Focus, Improved Fireball and Elemental Precision. Arcane Focus 5 -> Improved Channeling 5,
   * Elemental Precision 3 -> Precision 3, and Improved Fire Blast 2 ->
   * Incineration 5/5: Improved Fire Blast moved to the Fire tree's third row,
   * which needs 10 points above it and this build had 8 there.
   * Flagged for the owner to replace with their own build.
   */
  /*
   * ==========================================================================
   * ROUND 80: 32 ARCANE / 16 FIRE / 3 FROST, FOR FIRE BLAST INTO HEATING UP
   * INTO PYROBLAST -- worth **+145.4 +/- 5.4 on the weighted score** with the
   * two list entries that cast it (t1 +65.4, t3 +114.8, t5 +183.4, t8 +368.8).
   *
   * The owner's 48/3/0 (https://talentsforever.com/mage/60/1552225223122311531-03--UDCBEFGHKONMJILPQRSA-7)
   * carried SIXTEEN points that do nothing here: Wand Specialization 1,
   * Improved Channeling 5 (cast pushback), Magic Absorption 2 (resistances),
   * Arcane Resilience 2 (armor), Arcane Geometry 2 (range), Arcane Shielding 2
   * and Improved Counterspell 2. The 32 live Arcane points still reach Arcane
   * Power -- 31 below tier 30 -- so Arcane stays the majority, 32 to 16.
   *
   * WHAT THE SIXTEEN BUY: Heating Up (tier 15, behind Pyroblast) with
   * Improved Fire Blast 2 and Ignite 5 under it; Improved Flamestrike 3 for the
   * area fights; Burning Soul 1 is tier tax (every other tier-0-to-10 Fire
   * point left is equally dead); and ELEMENTAL PRECISION 3 in Frost, because
   * Arcane Focus covers Arcane spells only and Fire Blast, Pyroblast and
   * Flamestrike missed 5% more than everything else. Master of Elements 3 in
   * Elemental Precision's place is **-24.4** weighted (the area fights want the
   * hit more than the refund). Pyroblast alone, spent by Presence of Mind and
   * no Heating Up, is -2.9 noise at 120s.
   * ==========================================================================
   */
  // Arcane, 32
  improved_channeling: 5,
  missile_barrage: 2,
  arcane_subtlety: 2,
  arcane_concentration: 5,
  arcane_impact: 3,
  arcane_blast: 1,
  arcane_meditation: 3,
  arcane_wrath: 1,
  presence_of_mind: 1,
  arcane_mind: 5,
  arcane_instability: 3,
  arcane_power: 1,
  // Fire, 16
  incineration: 5,
  ignite: 5,
  burning_soul: 1,
  improved_flamestrike: 3,
  pyroblast: 1,
  heating_up: 1,
  // Frost, 3
  precision: 3,
};

/**
 * Fire -- 16 Arcane / 31 Fire / 4 Frost, respecified.
 *
 * ----------------------------------------------------------------------------
 * IT WAS 10/39/2. The Fire tree LOSES eight -- Flame Throwing, Impact, Burning
 * Soul, Blast Wave and one of Wake of Fire -- and Arcane gains six, which buys
 * ARCANE SUBTLETY, ARCANE IMPACT and MISSILE BARRAGE. The list's Arcane
 * Missiles entry is gated on Missile Barrage, and this build did not have the
 * talent: the list and the allocation are one change again.
 *
 * MASTER OF ELEMENTS GOES 1 -> 3, which is the other half of the mana story --
 * this is the build whose Evocation the owner has also loosened.
 *
 * All three tree totals sum from the icons: 16, 31 and 4 is 51.
 * ----------------------------------------------------------------------------
 */
const MAGE_FIRE_TALENTS: TalentAllocation = {
  /*
   * 1.60.1.70707 REMAP, OURS AND NOT THE OWNER'S: the client tree removed
   * Arcane Focus, Improved Fireball and Elemental Precision. Arcane Focus 5 -> Improved Channeling 5,
   * Improved Fireball 5 -> Accelerant 5, Elemental Precision 3 -> Precision 3,
   * and Critical Mass 5 -> 3 (its new maximum) with the two points finishing
   * Incineration at 5/5.
   * Flagged for the owner to replace with their own build.
   */
  /*
   * ==========================================================================
   * ARCANE SUBTLETY'S TWO DEAD POINTS BUY THE LAST POINT OF HIT AND MISSILE
   * BARRAGE'S SECOND RANK, worth **+28.8 +/- 8.2** together.
   *
   * `arcane_subtlety` is threat plus target spell resistance, which the owner
   * has ruled has no effect on an enemy target -- so both points were permanent
   * rulings. The two halves measure separately:
   *
   *   MISSILE BARRAGE 1 -> 2        **+19.8**  every chance doubles, and the
   *                                 Fireball trigger goes 10% -> 20% on a spell
   *                                 cast eleven times a fight
   *   ELEMENTAL PRECISION 4 -> 5    **+10.8**  the only hit gap in the three
   *                                 Mages
   *
   * THE HIT POINT IS THE ONE WORTH EXPLAINING. All three Mages sit at 11 points
   * of school-BLIND hit where the usable spell cap is 16, and the missing five
   * arrive as SCHOOL-scoped hit from a talent. Frostfire's Elemental Precision
   * 5/5 and the Arcane build's Arcane Focus 5/5 close it for everything those
   * builds cast; this one was at 4/5, so its Fire spells missed 2% where the
   * floor is 1%. **One point, on 90% of the profile's damage.**
   *
   * AND THE TWO DO NOT SUM: 19.8 + 10.8 is 30.6 against a measured 28.8,
   * because both buy casts and the casts come out of the same global cooldowns.
   * Marginal values, not addends.
   * ==========================================================================
   */
  /*
   * ==========================================================================
   * ONE POINT OF CLEARCASTING WOULD BUY FIRE BLAST'S SECOND COOLDOWN RANK --
   * 7 seconds to 6 -- AND IT IS **NOT TAKEN**, because it is worth +2.92 at a
   * one-minute fight and **-33.76 +/- 7.52 at a five-minute one.**
   *
   * ==========================================================================
   * THE CLOCK IS WHAT DECIDES IT, AND A 60-SECOND MEASUREMENT SAID THE
   * OPPOSITE. Against the pre-round build the swap measured **+8.00 +/- 3.10**
   * at 1500 paired iterations, and on the finished list it is +2.92 +/- 2.81 --
   * both real, both positive, and both answers about a one-minute clock.
   *
   * AT 300s IT IS THE LARGEST SINGLE LOSS THIS ROUND MEASURED. Reverting it on
   * the shipped build is +33.76 +/- 7.52, and reverting the whole package is
   * +34.12 -- so essentially all of the long-fight loss is this one point.
   *
   * AND THE MECHANISM WAS PREDICTED BEFORE IT WAS MEASURED, which is the only
   * reason it was looked for. This build is GLOBAL-COOLDOWN bound at 60s with
   * 2,615 mana spare and MANA bound by 300s with 196 -- and Fire Blast costs
   * 340 mana for about 1,347, where the filler costs 410 for about 1,781. More
   * Fire Blasts is more damage per global cooldown and LESS damage per mana, so
   * the change is worth something exactly as long as the global cooldown is
   * what binds.
   *
   * THE OWNER'S STANDING INSTRUCTION IS WHY THIS IS A REVERT RATHER THAN A
   * FOOTNOTE: "rotations need to be built for longer than 1 minute ... ensure
   * that variable combat time is taken into account." A change that buys 2.9
   * DPS at one minute and gives back 33.8 at five is not a change.
   *
   * THE SCORCH WINDOW THAT SHIPPED ALONGSIDE IT HOLDS AT BOTH LENGTHS, which
   * is what makes this a statement about the talent rather than about the
   * round: +5.03 +/- 3.20 at 60s and -1.57 +/- 7.59 at 300s, which is noise.
   * ==========================================================================
   *
   * WHAT IS BELOW IS STILL TRUE AND IS KEPT, because it is the map of this
   * tree's whole design space and the next round should not re-derive it.
   *
   * THE FIRE TREE IS FORCED AND THE ARCANE ONE IS NOT, which is the whole of
   * why the donor is the question. Combustion sits at tier 30 and
   * `pointsBelowTier` counts STRICTLY below it, so all 30 Fire points under the
   * capstone are load-bearing -- take one out anywhere and the capstone is
   * refunded. What is not forced is WHICH of them, and the Fire tree has
   * exactly TWO unspent slots that are not a declared `OutOfScope` member:
   * this one, and Blast Wave.
   *
   * FIRE BLAST IS THE DESTINATION TO WANT FOR TWO REASONS RATHER THAN ONE. It
   * is 898 damage a second of global cooldown against the filler's 712, AND it
   * is the Heating Up engine -- "Fire Blast grants an additional stack every
   * time it deals damage", so a crit gives two and a miss still gives one.
   * More Fire Blasts is more Pyroblasts.
   *
   * CLEARCASTING IS THE DONOR BECAUSE IT IS WORTH NOTHING HERE, and that was
   * measured rather than argued: `arcane_concentration 0/5` with all five
   * points parked in `improved_channeling` -- pure cast pushback, a declared
   * `OutOfScope` member -- is **+10.02 +/- 5.68**. Five points of Clearcasting
   * are worth NEGATIVE ten DPS.
   *
   * AND THE REASON IS NOT THE MANA, IT IS THE FIRE BLAST GATE. `fire_blast` is
   * gated on `selfLacks('clearcasting')` by the owner's own instruction, so
   * every proc HOLDS the instant above -- and `fire_blast ungated` measures
   * **+7.68 +/- 3.22** by itself, which accounts for nearly all of the 10.02.
   * With the gate removed as well, dropping the talent entirely is still
   * +10.02 and the two builds run bit-identical fights, because a 0/5 talent
   * makes `selfLacks('clearcasting')` permanently true.
   *
   * SO THE DONOR CHOICE SURVIVES WHATEVER THE OWNER RULES ABOUT THAT GATE,
   * which is why this ships and the gate does not: with the gate gone,
   * Clearcasting's own contribution is 10.02 - 7.68 = about 2.3 on an interval
   * of 6.5, which is nothing. This build ends a 60 second fight with 2,782 mana
   * unspent and `manaPer5` weighs 0.0000, so a mana saving has nothing to buy.
   *
   * THE TWO ALTERNATIVE DONORS BOTH MEASURE WORSE AND NEITHER IS SEPARABLE
   * FROM THIS ONE: `master_of_elements` 3 -> 2 is +4.63 +/- 2.69 and
   * `arcane_impact` 3 -> 2 is +3.54 +/- 2.69, against +8.00 +/- 3.10 here. The
   * gaps are inside the combined intervals, so what chose this one is the
   * mechanism above rather than the ranking.
   *
   * `elemental_precision` IS NOT A CANDIDATE. Its fifth point is the Fire hit
   * cap and measured +10.8 when it was bought: all three Mages sit at 11 points
   * of school-blind hit against what was a usable spell cap of 16 (17 since the
   * owner removed the 1% floor), and the missing five
   * arrive as school-scoped hit from a talent.
   *
   * BLAST WAVE IS THE OTHER SLOT AND IS WORTH EXACTLY NOTHING, which took two
   * measurements that agreed to the decimal to establish. Taking it measured
   * +2.59 +/- 1.70 -- and so did taking it AND giving it a list entry, the same
   * figure with the same spread, which is this project's own tell for a patch
   * that did not apply. It applied: an ungated `fireball` sits at the bottom of
   * the list and an unconditional entry is a FLOOR under everything below it,
   * so a new entry there can never be reached. Every point of that +2.59 was
   * the OTHER half of the variant -- one fewer rank of Clearcasting. The
   * arithmetic agrees: 493 base plus a 0.129 coefficient is about 594 before
   * multipliers, which is 582 damage a second of global cooldown against the
   * filler's 712.
   * ==========================================================================
   */
  /*
   * ==========================================================================
   * ROUND 51: THE OWNER'S NEW BUILD, 14/34/3, decoded from
   * https://talentsforever.com/mage/60/0502205-23550020130135031-003-TUVWbefcgijBGEDmZ-8?b=70425h
   *
   * DECODED AGAINST THE REFRESHED TREE, which it needed: the client has since
   * removed Piercing Ice and made Elemental Precision THREE ranks at 6% a rank
   * where it was five at 1%, and the Frostfire URL does not decode against the
   * old tree at all. Everything above is the record of the build this
   * replaces -- Arcane Impact is gone, Arcane Subtlety is back at 2, Burning
   * Soul 2 and Improved Fire Blast 2 are in, Combustion is taken.
   * ==========================================================================
   */
  /*
   * ==========================================================================
   * ROUND 80: TWO CLEARCASTING RANKS BUY BLAST WAVE AND MASTER OF ELEMENTS 3/3
   * -- 12 / 36 / 3, worth **+44.4 +/- 4.6 on the weighted score** with Blast
   * Wave at the top of the Multi Target area entries (t1 -0.6 noise, t3 +53.5,
   * t5 +76.2, t8 +133.0).
   *
   * BLAST WAVE WAS "WORTH EXACTLY NOTHING" ABOVE, AND THAT WAS A SINGLE TARGET
   * FINDING: an instant that strikes every target is a Multi Target spell, and
   * the report has three area columns now. Where the point comes from is the
   * whole question, priced weighted: Clearcasting 1 +40.0, Incineration 1
   * +35.5, Improved Fire Blast 1 +34.9, Improved Fireball 1 +30.8, Missile
   * Barrage 1 +30.7, Master of Elements 1 +23.3, Arcane Subtlety 1 +23.1,
   * Improved Flamestrike 1 +8.6; Critical Mass 1 strands Combustion. The second
   * Clearcasting rank into Master of Elements is +4.3 more; Clearcasting 0/5
   * (the last three into Burning Soul, dead) falls back to +31.8.
   * ==========================================================================
   */
  // Arcane, 12
  improved_channeling: 5,
  missile_barrage: 2,
  arcane_subtlety: 2,
  arcane_concentration: 3,
  // Fire, 36
  improved_fire_blast: 2,
  incineration: 5,
  accelerant: 5,
  ignite: 5,
  /*
   * ROUND 78: BURNING SOUL 2 AND ONE MASTER OF ELEMENTS RANK BUY IMPROVED
   * FLAMESTRIKE 3/3 -- Flamestrike is this build's area spell now (see
   * `profiles/multiTarget/mage.ts`). Burning Soul is cast pushback and threat,
   * worth nothing here (BIT-IDENTICAL single target fights), and Master of
   * Elements 3 -> 2 is +1.15 +/- 2.97 at 120s single target over 1500 paired
   * fights. At 5 targets/60s the package is +193.7 +/- 7.2.
   */
  pyroblast: 1,
  improved_flamestrike: 3,
  improved_scorch: 3,
  heating_up: 1,
  master_of_elements: 3,
  critical_mass: 3,
  blast_wave: 1,
  fire_power: 3,
  combustion: 1,
  // Frost, 3
  precision: 3,
};

/**
 * THE FOUR PALADIN BUILDS AT CLIENT BUILD 1.60.1.70707, the owner's, read off
 * their foreverchanges.pro URLs -- 12/8/31, 21/0/30, 10/31/10 and 32/11/8, each
 * exactly 51 points. Read off the calculator page rather than decoded, because
 * that site's `b=` is one digit per GRID CELL and not per talent, which
 * `decode_talent_build.mjs` does not speak:
 *
 *   Seal Twist Ret  b=0500050000000000002-00300000000000005-0520303120103315011
 *   Shockadin 2H    b=0500050120201210002--0520303120103305002
 *   Prot Pally      b=050005-0532213221001531-5020003
 *   Holy Pal        b=00035001222512105102-00120000200010005-05003
 *
 * EACH STILL HAS A DIFFERENT CAPSTONE, which is what lets the rotation tell
 * them apart: Unsealed Wrath (Seal Twist), Holy Shock (Shockadin, which stops
 * at 30 Retribution points), Holy Shield (Protection) and Light's Vigil (Holy).
 */
const PALADIN_RETRIBUTION_TALENTS: TalentAllocation = {
  // Holy, 12
  divine_strength: 5,
  improved_seals: 5,
  holy_conduit: 2,
  // Protection, 8
  divine_intellect: 5,
  precision: 3,
  // Retribution, 31
  benediction: 5,
  improved_judgement: 2,
  conviction: 3,
  sanctified_judgement: 3,
  unyielding_faith: 1,
  seal_of_command: 1,
  pursuit_of_justice: 2,
  sacred_arbiter: 1,
  two_handed_weapon_specialization: 3,
  repentance: 1,
  vengeance: 3,
  champion_of_the_light: 5,
  unsealed_wrath: 1,
};

/*
 * ============================================================================
 * THE TWO SHOCKADIN TREES, AND THE TIER RULE THAT SHAPES BOTH OF THEM.
 *
 * A TALENT'S TIER COUNTS POINTS IN STRICTLY LOWER TIERS -- not its own ranks,
 * and not its neighbours' in the same row. That is `pointsBelowTier`, and it
 * was measured against talentsforever.com after a generated build URL was
 * pasted in and came back with six points refunded. It is the entire shape of
 * what follows, so it is written out as tiers rather than as one flat object:
 *
 *   Holy Shock, Divine Precision, Consecrated Ground   tier 20
 *   Vengeance, Two-Handed Weapon Specialization        tier 20 (Retribution)
 *   Champion of the Light                              tier 25 (Retribution)
 *
 * SO ALMOST THE WHOLE TREE IS FORCED. Twenty below tier 20 in Holy to reach
 * Holy Shock, twenty below tier 20 in Retribution to reach Vengeance, and
 * twenty-five below tier 25 to reach Champion of the Light -- which leaves the
 * SHIELD build two free points and the TWO-HANDER one.
 *
 * AND THE TWO-HANDER HAS FEWER BECAUSE ITS TIER 20 IS FULLER. Vengeance and
 * Two-Handed Weapon Specialization are both tier 20 and both wanted, which is
 * six points there: twenty-five below tier 25 minus six leaves nineteen below
 * tier 20, one short of what tier 20 needs. So Retribution goes to 29 and Holy
 * to 22. That is not a preference, it is arithmetic, and it is the kind of
 * thing a flat allocation hides.
 * ----------------------------------------------------------------------------
 * WHAT CHANGED FROM THE OWNER'S 23/0/28, measured on the two-hander over 600
 * to 3,000 paired iterations:
 *
 *   Consecrated Ground            the free points. +10% Holy damage carried by
 *                                 the Consecration debuff, on a build that is
 *                                 three-quarters Holy
 *   Two-Handed Weapon Spec 3/3    the two-hander only, and it is what pushes
 *                                 Retribution to 29
 *   Vindication 2 -> 3            inside the forced twenty
 *
 * AND MANA IS NOT WHAT BINDS THIS BUILD, which is what makes the filler
 * genuinely filler: swapping Benediction 5/5 for Deflection 5/5 measured
 * **bit-identical fights** -- the same rolls in the same order, which is the
 * strongest statement the harness can make. The profile ends a fight with
 * about 3,200 mana unspent.
 * ============================================================================
 */

/**
 * 1H AND SHIELD -- 23 Holy / 28 Retribution.
 *
 * Twenty-two below Retribution's tier 20 rather than twenty, because Champion
 * of the Light needs twenty-five below tier 25 and Vengeance alone only brings
 * it to twenty-three. The two spare go into Holy Conduit and Pursuit of
 * Justice, which is where Retribution's dead points live.
 */
/**
 * HOLY PAL -- 31 Holy / 13 Protection / 7 Retribution, the owner's healer
 * (round 52), decoded from
 * https://talentsforever.com/paladin/60/05320213025101051-500051002-0502-BDCHGF1LKNJFPQRVZikW-8?b=70425h
 *
 * Healing Light, Illumination, Infusion of Light, Divine Favor and Holy Power
 * are the five that reach a heal; Light's Vigil is the capstone and the list
 * does not cast it. The Protection points are Toughness, Anticipation, Sacred
 * Duty and Improved Seal of Fury -- a healer standing in a raid, not a tank.
 */
const HOLY_PAL_TALENTS: TalentAllocation = {
  // Holy, 32
  spiritual_focus: 5,
  healing_light: 3,
  reverence: 2,
  purifying_power: 2,
  divine_favor: 1,
  illumination: 5,
  divine_precision: 2,
  infusion_of_light: 2,
  oath_of_light: 1,
  holy_shock: 1,
  boundless_light: 2,
  holy_power: 5,
  light_s_vigil: 1,
  // Protection, 11
  divine_intellect: 5,
  precision: 1,
  guardian_s_favor: 2,
  sacred_duty: 2,
  templar_s_bulwark: 1,
  // Retribution, 8
  benediction: 5,
  conviction: 3,
};

/**
 * THE FAST TWO-HANDER -- 22 Holy / 29 Retribution.
 *
 * Two-Handed Weapon Specialization is the only talent in the class that reads
 * the weapon this profile is named for, and taking it beside Vengeance fills
 * Retribution's tier 20 with six points. That forces the twenty below it to be
 * exactly twenty, pushes the tree to 29, and leaves Holy one free point where
 * the shield build has two -- so Consecrated Ground is 1/2 here and 2/2 there.
 */
const PALADIN_SHOCKADIN_2H_TALENTS: TalentAllocation = {
  // Holy, 21
  divine_strength: 5,
  reverence: 2,
  improved_seals: 5,
  divine_favor: 1,
  holy_conduit: 2,
  divine_precision: 2,
  infusion_of_light: 2,
  oath_of_light: 1,
  holy_shock: 1,
  // Retribution, 30
  benediction: 5,
  improved_judgement: 2,
  conviction: 3,
  sanctified_judgement: 3,
  unyielding_faith: 2,
  seal_of_command: 1,
  pursuit_of_justice: 2,
  sacred_arbiter: 1,
  two_handed_weapon_specialization: 3,
  vengeance: 3,
  champion_of_the_light: 5,
};

const PALADIN_PROTECTION_TALENTS: TalentAllocation = {
  // Holy, 10
  divine_strength: 5,
  improved_seals: 5,
  // Protection, 31
  redoubt: 5,
  precision: 3,
  guardian_s_favor: 2,
  sacred_duty: 2,
  templar_s_bulwark: 1,
  shield_specialization: 2,
  swift_judgement: 1,
  improved_righteous_fury: 3,
  anticipation: 2,
  holy_shield: 1,
  reckoning: 5,
  iron_creed: 3,
  shieldsworn: 1,
  // Retribution, 10
  deflection: 5,
  improved_judgement: 2,
  sanctified_judgement: 3,
};

/**
 * PROTRIBUTION, 0/21/30, read off the owner's foreverchanges.pro URL (its
 * aria-labels, as the four 1.60.1.70707 Paladin builds were). Protection to
 * Holy Shield, then Retribution to Champion of the Light 5/5. Exactly 51.
 */
const PALADIN_PROTRIBUTION_TALENTS: TalentAllocation = {
  // Protection, 21
  redoubt: 5,
  precision: 3,
  guardian_s_favor: 2,
  sacred_duty: 2,
  templar_s_bulwark: 1,
  shield_specialization: 2,
  swift_judgement: 1,
  improved_righteous_fury: 3,
  anticipation: 1,
  holy_shield: 1,
  // Retribution, 30
  deflection: 5,
  improved_judgement: 2,
  conviction: 3,
  sanctified_judgement: 3,
  vindication: 3,
  unyielding_faith: 2,
  seal_of_command: 1,
  pursuit_of_justice: 2,
  sacred_arbiter: 1,
  vengeance: 3,
  champion_of_the_light: 5,
};

/**
 * THE THREE HUNTER BUILDS, decoded from the owner's URLs. 31/20/0, 5/41/5 and
 * 5/13/33, each exactly 51 points. (There are four Hunter presets now; Hawk
 * Melee arrived later and has its own block.)
 *
 * TWO OF THE THREE WERE STALE HERE -- 7/39/5 and 7/13/31 -- while the blocks
 * below state both correctly with their own "was" values. Same drift as the
 * Druid header above: the restatement is what rots.
 *
 * ONLY THE FIRST BRINGS A PET. Both Lone Wolf builds take the talent that
 * reads "while you do not have an active pet", which is what makes it a
 * choice rather than an oversight -- and it is worth 20% damage for making it.
 */
const HUNTER_BEAST_MASTERY_TALENTS: TalentAllocation = {
  deadly_aspects: 5,
  endurance_training: 3,
  focused_fire: 2,
  bestial_swiftness: 1,
  unleashed_fury: 5,
  ferocity: 5,
  summon_hawk: 1,
  intimidation: 1,
  bestial_discipline: 2,
  frenzy: 5,
  bestial_wrath: 1,
  /*
   * ==========================================================================
   * MARKSMANSHIP IS TWENTY POINTS AND EIGHTEEN OF THEM ARE FORCED.
   *
   * Bestial Wrath is tier 30 of Beast Mastery, so thirty-one of the fifty-one
   * are spoken for before Marksmanship starts; Mortal Shots is tier 15, so
   * fifteen have to sit below it and its own five go on top. Hawk Eye, Lethal
   * Attacks and Careful Aim come to thirteen -- **so this build's entire talent
   * design space is TWO points, and they must be below tier 15.**
   *
   * IMPROVED STINGS RATHER THAN EFFICIENCY, worth **+11.2** on its own and
   * **+41.7** beside the Arcane Shot entry the list was missing. Efficiency is
   * mana, and this profile ends a fight with about 3,100 of 7,961 unspent.
   *
   * IMPROVED ARCANE SHOT WAS THE OTHER CANDIDATE AND LOSES, which is worth
   * saying because it looks like the obvious partner to the new list entry: at
   * 2/2 it measured **+25.0** against Improved Stings' **+41.7**, because more
   * Arcane Shots crowd out Aimed Shots, which hit for about half as much again.
   * Measured before the entry existed it was BIT-IDENTICAL -- a talent whose
   * ability no list casts.
   * ==========================================================================
   */
  /*
   * ROUND 78: HAWK EYE 3 -> EFFICIENCY 3, **+21.7 +/- 2.5** at 120s (400
   * paired fights). Hawk Eye is range and was the filler that let Improved
   * Stings sit below tier 15; Efficiency at tier 5 fills the same tier gate,
   * and at two minutes this build is mana-bound (1.1% headroom), which it was
   * not at one. Mortal Shots still has its fifteen below it.
   *
   * ROUND 80: STINGS 2 + EFFICIENCY 3 -> STINGS 3 + EFFICIENCY 2, **+4.74 +/-
   * 1.19 on the weighted score** (49% one target/120s, 17% each 3, 5 and 8
   * targets): -1.4 on one target, +15.9 at three and five, where the Multi
   * Target list keeps three stings up.
   */
  lethal_attacks: 5,
  improved_stings: 3,
  efficiency: 2,
  careful_aim: 5,
  mortal_shots: 5,
};

/**
 * LONE WOLF RANGED -- 5 Beast Mastery / 39 Marksmanship / 7 Survival.
 *
 * ============================================================================
 * TWO POINTS OUT OF FOCUSED FIRE AND INTO SURVIVALIST, by the owner, and
 * **BOTH ENDS OF THAT MOVE ARE WORTH EXACTLY NOTHING TO THIS PROFILE.** Said
 * plainly because a talent change that cannot move a figure reads as a
 * measurement that failed to apply.
 *
 *   FOCUSED FIRE   "increases all damage you and your pet deal by 2% WHILE
 *                  YOUR PET IS ACTIVE". `bringsPet` is exactly
 *                  `lone_wolf === 0`, so this build has no pet and the clause
 *                  has never paid -- it was a cheap route to Careful Aim and
 *                  nothing else. (It DID pay once, wrongly: the talent shipped
 *                  with `requires: {}` and both Lone Wolf builds collected the
 *                  2% for a pet that is never built. That is fixed, which is
 *                  what makes these two points genuinely free to move.)
 *   SURVIVALIST    "+10% total Health" at 5/5, so +4% here. This profile sets
 *                  `targetAttacks: false` and is never hit, so health is a
 *                  number nothing reads.
 *
 * SO THE EXPECTED MEASUREMENT IS 0.0 TO THE DECIMAL, which is a prediction
 * and is checked rather than assumed. What the move DOES change is the tree
 * totals a person reads on the panel, and those are the owner's to set.
 * ============================================================================
 */
/*
 * ============================================================================
 * LONE WOLF RANGED -- 5 Beast Mastery / 41 Marksmanship / 5 Survival, was
 * 5/39/7.
 *
 * WHAT MOVED: Survivalist's two points and two of Marksmanship's dead ones
 * (Rapid Killing, Scatter Shot) buy **Improved Stings 3/3**, worth **+20.8**.
 * Serpent Sting is 11.4% of this build's damage and the talent is +20% of it.
 *
 * AND THE THINGS THAT MOVED OUT MEASURED BIT-IDENTICAL FIGHTS, which is the
 * strongest statement this harness makes: swapping Survivalist for Efficiency
 * ran the same rolls in the same order. Survivalist is +10% health on a profile
 * nothing attacks; Rapid Killing takes Rapid Fire's cooldown from five minutes
 * to three, and the fight is sixty seconds; Scatter Shot is a disorient.
 *
 * THE FOUR POINTS LEFT IN EFFICIENCY ARE FILLER AND ARE SAID SO. Marksmanship
 * needs thirty below Sniper Shot's tier 30, which is more than its useful
 * talents come to -- and this build ends a fight with about 1,570 of 8,071 mana
 * unspent, so a cost reduction buys nothing. They are in a mana talent because
 * there is nowhere better, not because they pay.
 * ============================================================================
 */
const HUNTER_LONE_WOLF_RANGED_TALENTS: TalentAllocation = {
  // Beast Mastery, 5
  deadly_aspects: 5,
  /*
   * ROUND 78: Efficiency 4 -> Rapid Killing 2 + Rapid Recuperation 2, and
   * Hawk Eye 3 -> Efficiency 3 -- **+56.3 +/- 3.4** at 120s, 400 paired
   * fights. At two minutes this build is mana-bound (0.8% headroom, and its
   * Serpent Sting uptime falls to 80%), and Rapid Recuperation is 100% of mana
   * regeneration continuing while casting once Rapid Killing is taken. Rapid
   * Killing's own clause (Rapid Fire 5 min -> 3) is worth nothing at 120s; it is
   * the prerequisite. Alone, the swap is +7.1; Hawk Eye's three range points
   * were the rest.
   */
  // Marksmanship, 41
  lethal_attacks: 5,
  improved_stings: 3,
  careful_aim: 5,
  /*
   * ROUND 80: IMPROVED ARCANE SHOT 5 -> 3 AND EFFICIENCY 3 -> 5, **+13.63 +/-
   * 2.97 weighted**, all of it on one target (+27.8 at 120s; the Multi Target
   * fights run identical rolls). The build is mana-bound at two minutes and
   * the last two ranks of a 0.3 s cooldown cut buy less than 10% off every
   * shot. The same move with Improved Arcane Shot at 2 and a dead point in
   * Hawk Eye measured +14.78, inside the interval.
   */
  efficiency: 5,
  rapid_killing: 2,
  improved_arcane_shot: 3,
  lone_wolf: 1,
  trueshot_aura: 1,
  mortal_shots: 5,
  rapid_recuperation: 2,
  barrage: 3,
  ranged_weapon_specialization: 5,
  sniper_shot: 1,
  // Survival, 5
  improved_tracking: 5,
};

/*
 * ----------------------------------------------------------------------------
 * HAWK MELEE -- 16/11/24. Sixteen points into Beast Mastery for Summon Hawk and
 * Unleashed Fury, and LONE WOLF KEPT. Decoded from the ruleset owner's build:
 *
 *   https://talentsforever.com/hunter/60/50032005001-005005001-5002500300501201-gjk3nkqstvAHSVYEDK-6
 *
 * IT TAKES BOTH LONE WOLF AND SUMMON HAWK, which is the combination the whole
 * profile rests on and the one that decides how `hunterRotation` tells the two
 * melee lists apart. `bringsPet` is exactly `lone_wolf === 0`, so this build has
 * NO PET -- it is Lone Wolf Melee's 20% with a hawk bolted on, not a pet build.
 *
 * THE OWNER MEASURED IT AGAINST A 16/10/25 ALTERNATIVE THAT DROPPED LONE WOLF
 * FOR THE PET, and this one won by 20.7 -- 824.4 against 803.8. The pet and its
 * Claw and Bite were 13.2% of that profile and did not cover the 20% they cost.
 * Both readings were live until they were measured; see docs/handoff/hunter.md.
 *
 * FIVE OF ITS FIFTY-ONE POINTS DO NOTHING HERE and it wins anyway. Improved
 * Aspect of the Monkey is dodge from an Aspect no damage profile uses, and
 * Pathfinding is `scope: 'positioning'`, which is a permanent ruling rather
 * than a gap. Recorded rather than quietly re-spent: the allocation is the
 * owner's, and a preset that improved on it would stop being the build they
 * specified.
 * ----------------------------------------------------------------------------
 */
const HUNTER_HAWK_MELEE_TALENTS: TalentAllocation = {
  deadly_aspects: 5,
  improved_aspect_of_the_monkey: 3,
  /*
   * PATHFINDING MOVED TO ROW 3 AT 1.60.1.70755 and stranded Unleashed Fury and
   * Summon Hawk under it; its two points go to Endurance Training in row 1,
   * which holds the tree up. Ours, flagged for the owner.
   */
  endurance_training: 2,
  unleashed_fury: 5,
  summon_hawk: 1,
  lethal_attacks: 5,
  careful_aim: 5,
  lone_wolf: 1,
  improved_tracking: 5,
  savage_strikes: 2,
  /*
   * ROUND 78: Survivalist 5 -> 3 and CLEVER TRAPS 2, **+17.4 +/- 0.1** at
   * 120s. Survivalist is health on a profile nothing attacks; three of its five
   * stay because Clever Traps (tier 10) and Resourcefulness (tier 20) both need
   * them below. The five Beast Mastery filler points stay: Summon Hawk's tier 15
   * needs fifteen below it and every alternative is equally dead.
   */
  survivalist: 3,
  clever_traps: 2,
  surefooted: 3,
  predator_s_edge: 5,
  resourcefulness: 1,
  expose_prey: 2,
  strider_kick: 1,
};

/**
 * LONE WOLF MELEE -- 5 Beast Mastery / 13 Marksmanship / 33 Survival.
 *
 * ============================================================================
 * THE SAME TWO POINTS OUT OF FOCUSED FIRE AS LW RANGED, and they land on
 * SURVIVALIST'S DISCIPLINE here. **Both ends are worth nothing again, and for
 * a different reason at the far end** -- which is worth separating, because
 * one of the two reasons expires and the other does not.
 *
 *   FOCUSED FIRE               no pet, so the clause cannot pay. A BUILD
 *                              cause, and it expires only if this build takes
 *                              a pet, which Lone Wolf forbids.
 *   SURVIVALIST'S DISCIPLINE   "reduces the cooldown of your Trap and
 *                              Deterrence abilities by 40%" -- declared
 *                              `unmodelled`, because `abilityCooldown`
 *                              subtracts a FLAT amount and has no fractional
 *                              form. **An ENGINE cause, and it expires the day
 *                              somebody adds one**, at which point this build
 *                              gains two points of real effect without
 *                              anybody touching it.
 *
 * SO THIS IS A LIVE GAP ARRIVING IN A PROFILE, which the census counts and a
 * DPS figure cannot see. Expected measurement: 0.0 to the decimal.
 * ============================================================================
 */
const HUNTER_LONE_WOLF_MELEE_TALENTS: TalentAllocation = {
  // Beast Mastery, 5
  deadly_aspects: 5,
  // Marksmanship, 13
  lethal_attacks: 5,
  careful_aim: 5,
  /*
   * ROUND 80: RAPID KILLING 2 -> IMPROVED STINGS 2, worth +8.5 weighted (+13.5
   * on one target) once the list casts Serpent Sting. Rapid Killing was a dead
   * tier filler (Rapid Fire 5 min -> 3, longer than any report fight).
   */
  improved_stings: 2,
  lone_wolf: 1,
  // Survival, 33
  improved_tracking: 5,
  savage_strikes: 2,
  survivalist: 4,
  surefooted: 3,
  deterrence: 1,
  predator_s_edge: 5,
  // ROUND 83: Resourcefulness 2 -> SURVIVALIST'S DISCIPLINE 2, now that its
  // trap cooldown cut is modelled (both traps 30 s -> 18 s): +62.71 +/- 3.42
  // weighted, 400 paired fights a cell. Round 78 had moved the Discipline's
  // points to Clever Traps while it did nothing; undoing THAT is -8.75.
  survivalist_s_discipline: 2,
  expose_prey: 2,
  /*
   * ROUND 78: Survivalist's Discipline 2 -> CLEVER TRAPS 2, **+17.9 +/- 0.2**
   * at 120s, 400 paired fights: +30% to Immolation and Explosive Trap. The
   * Discipline is `unmodelled` (a percentage cooldown cut the engine has no form
   * for), so it was worth nothing today. Rapid Killing 2 -> Clever Traps
   * measured identically to the decimal -- Rapid Fire's 5 min and 3 min are
   * both longer than the fight -- and the Discipline was moved so the build
   * keeps its 5/13/33 spread. If the engine gains fractional cooldowns, the
   * Discipline (trap 30s -> 18s) is worth re-pricing against Rapid Killing.
   */
  clever_traps: 2,
  strider_kick: 1,
  lightning_reflexes: 5,
  lacerating_strikes: 1,
};

/**
 * THE TWO WARLOCK BUILDS, decoded from the owner's URLs. 40/11/0 and 5/11/35,
 * each exactly 51 points.
 *
 * BOTH TAKE DEMONIC SACRIFICE, so neither keeps a demon: SM/DS sacrifices the
 * Imp for +15% Shadow and Firelock the Succubus for +15% Fire, which is what
 * those profile names mean. That makes the Warlock the second class running
 * whose builds opt out of the pet system, after both Lone Wolf hunters.
 */
/*
 * ONE POINT MOVED OUT OF SUPPRESSION AND INTO AMPLIFY CURSE, at the ruleset
 * owner's instruction. Suppression drops to 4/5, so the build keeps 4 points of
 * spell hit rather than 5, and gains a 50% opener on the first Bane of Agony
 * for free -- Amplify Curse is off the global cooldown, so the Bane it precedes
 * pays nothing for it.
 *
 * STILL EXACTLY 51 POINTS. The allocation is checked by the profile tests,
 * which is what catches a point going missing rather than moving.
 */
const WARLOCK_AFFLICTION_TALENTS: TalentAllocation = {
  suppression: 4,
  amplify_curse: 1,
  improved_corruption: 5,
  improved_drains: 3,
  improved_bane_of_agony: 2,
  pandemic: 3,
  malevolence: 5,
  nightfall: 2,
  siphon_life: 1,
  soul_siphon: 3,
  shadow_mastery: 5,
  wrack: 1,
  /*
   * ==========================================================================
   * MALEDICTION'S FIVE POINTS BECOME BANE, AND THE PROFILE'S OWN OPENER IS WHAT
   * CHOSE THAT -- not a measurement and not a preference.
   *
   * Malediction was deleted at client build 1.60.1.70425 and GRIM REACH took
   * its slot at two ranks, so five points needed a home. Nothing live was left
   * in Affliction: Grim Reach is `positioning`, Soul Harvest needs a kill, Fel
   * Concentration is `castPushback`, and the fifth point of Suppression is one
   * the OWNER moved out deliberately. Malediction was +% to every periodic
   * effect on the project's most DoT-heavy build, so what replaced it replaces
   * nothing -- that is the ruleset's change and not a hole to fill.
   *
   * WHAT POINTS AT BANE IS THIS PRESET'S `precombat`: the owner specified "2.5s
   * before start casting Shadow Bolt", and Shadow Bolt DECLARES three seconds.
   * `secondsBefore` is the cast time on the BUILD, so a 2.5 second lead says
   * this character casts Shadow Bolt in 2.5 seconds -- and Bane at 5/5 is
   * exactly 0.5 seconds off it. Nothing else in the Warlock's three trees
   * touches that cast.
   *
   * SO THE BUILD HAD BEEN MISSING A TALENT THE OWNER'S OPENER ASSUMED, AND THE
   * COMMENT BESIDE THAT OPENER SAID SO WITHOUT ANYBODY CHECKING. It reads "the
   * declaration says 3.0 and BANE takes half a second off it" and is cited in
   * CLAUDE.md as the sharpest evidence for how a lead is read -- on a build
   * that spent no points in Destruction at all. **A comment explaining a number
   * can be true of the ruleset and false of the profile it sits on**, and this
   * one was describing the Firelock, which does take Bane 5/5.
   *
   * IT COST NOTHING AT THE PULL AND THE REPAIR IS STILL REAL. `runPrecombat`
   * ages by the lead MINUS the cast time clamped at zero, so a 2.5 second lead
   * on a 3.0 second cast already finished at t=0; what was wrong was the fight
   * that followed, where every Shadow Bolt took three seconds instead of 2.5.
   *
   * UNMEASURED, AND SAID SO. This profile is not one of the six the owner asked
   * to have optimised, so the five points went where the evidence pointed
   * rather than where a measurement would put them.
   * ==========================================================================
   *
   * ROUND 78 MOVED THEM AGAIN, TO IMPROVED SHADOW BOLT, AND THE OPENER STILL
   * WORKS. Bane only shortens a CAST Shadow Bolt and this build casts almost
   * none: the filler sits under an ungated Wrack and fires zero times, and the
   * rest are Nightfall instants. The one cast Shadow Bolt is the opener, and a
   * 2.5 second lead on a 3.0 second cast still finishes at the pull, because
   * `runPrecombat` clamps the rewind at zero. Improved Shadow Bolt turns the
   * instants' crits into +20% Shadow damage taken: +12.58 +/- 1.18 at 120s,
   * 400 paired fights, against +0.72 for Improved Life Tap 2 + Bane 3.
   */
  improved_shadow_bolt: 5,
  demonic_embrace: 5,
  demonic_aegis: 2,
  fel_vitality: 3,
  demonic_sacrifice: 1,
};

/**
 * FIRELOCK -- 5 Affliction / 11 Demonology / 35 Destruction, respecified.
 *
 * ============================================================================
 * THREE POINTS OUT OF AFTERMATH AND INTO INTENSITY, and nothing else moves.
 * Both halves are worth reading, because they fail in opposite directions.
 *
 *   INTENSITY      "a 70% chance to resist interruption caused by damage while
 *                  casting or channeling any Destruction spell" -- which is
 *                  `castPushback`, a PERMANENT RULING rather than a gap. The
 *                  engine resolves a cast time once, before `onCast`, AND no
 *                  caster profile is attacked: blocked twice, which is this
 *                  project's own test for a ruling. So three points buy
 *                  exactly nothing here and will never buy anything.
 *   AFTERMATH 5->2 Immolate's initial damage falls from +50% to +20%.
 *
 * AND THE SECOND HALF IS WHY THIS COMMIT IS NOT JUST AN ALLOCATION EDIT.
 * `aftermath` declared `valueIndex: 2`, which is the MOVEMENT SPEED of its
 * daze clause -- constant at 50 across every rank. At 5/5 the correct figure
 * is also 50, so the wrong index was invisible; at 2/5 it would have paid 50
 * where the talent grants 20. **The owner's talent change is what turns a
 * dormant bug into a live one**, and `warlockEffects.ts` carries the table.
 *
 * All three tree totals sum from the icons: 5, 11 and 35 is 51.
 * ============================================================================
 */
/*
 * ============================================================================
 * ROUND 42 MOVED FIVE DEAD POINTS, AND THE BUILD IS 7/11/33 NOW.
 *
 *   DESTRUCTIVE REACH 2 -> IMPROVED LIFE TAP 2   range, which nothing here has,
 *                                                for +20% mana on every tap
 *   INTENSITY 3 -> AFTERMATH 5/5                 cast pushback, a permanent
 *                                                ruling, for +30% more on
 *                                                Immolate's opening hit
 *
 * Both were priced after Life Tap stopped costing health (round 41): the build
 * taps 33 times in five minutes now, so a fifth more mana a tap is worth a
 * global cooldown every few taps. Together, with a Bane of Agony opener:
 * +51.90 / +58.13 / +60.90 at 60 / 180 / 300s, paired, 400 iterations.
 *
 * AFTERMATH 2/5 WITH INTENSITY 3/3 WAS THE OWNER'S RESPECIFICATION, which the
 * comment above records; this reverses it on measurement. The owner's spread
 * is one edit away -- Intensity 3, Aftermath 2 -- if it was meant as a choice.
 * Destruction stays the majority at 33.
 * ============================================================================
 */
const WARLOCK_DESTRUCTION_TALENTS: TalentAllocation = {
  // Affliction, 7
  improved_life_tap: 2,
  suppression: 5,
  // Demonology, 11
  demonic_embrace: 5,
  demonic_aegis: 2,
  fel_vitality: 3,
  demonic_sacrifice: 1,
  // Destruction, 33
  bane: 5,
  cataclysm: 3,
  aftermath: 5,
  ruin: 5,
  shadowburn: 1,
  agonizing_flames: 3,
  conflagrate: 1,
  bane_of_havoc: 1,
  fire_and_brimstone: 3,
  shadow_and_flame: 5,
  incinerate: 1,
};

/**
 * DEMONOLOGY -- 5 Affliction / 31 Demonology / 15 Destruction.
 *
 * ============================================================================
 * THE OWNER'S FOUR FIXED POINTS: at least 31 in Demonology, Suppression 5/5,
 * Ruin 5/5, the Succubus sacrificed and the Imp summoned with Master
 * Demonologist. Everything else here was chosen, and the tree has almost no
 * freedom once those are placed:
 *
 *   SUPPRESSION 5   all five Affliction points.
 *   RUIN 5          tier 10 of Destruction, so ten points under it: Bane 5/5
 *                   (which the owner's Decimation figure of a 2.4s Soul Fire
 *                   assumes) and Aftermath 5/5. Fifteen in all, which is why
 *                   Agonizing Flames (tier 15) is out of reach.
 *
 * AFTERMATH 5/5 OVER CATACLYSM 3/3 + AFTERMATH 2/5, round 41. Cataclysm's 10%
 * off every Destruction spell's mana won past a minute only while the build
 * ran out of mana; once Life Tap stopped costing health the trade inverted,
 * and Aftermath 5/5 is +38.6 / +33.5 / +31.7 at 60 / 180 / 300s.
 *   DEMONIC PACT    the 31st Demonology point and FORCED: without it,
 *                   summoning the Imp cancels the Succubus sacrifice. It needs
 *                   Soul Link, which needs Demonic Sacrifice.
 *
 * THE LIVE DEMONOLOGY TALENTS ARE 23 POINTS: Unholy Power 5, Improved Imp 3,
 * Fel Vitality 3 (+15% maximum mana), Demonic Sacrifice 1, Demonic Brand 3,
 * Decimation 2, Soul Link 1, Demonic Knowledge 3, Master Demonologist 5.
 * Pact's tier wants 30 points under it, so FOUR more go where they do nothing
 * -- Demonic Embrace 4/5, the stamina talent the Firelock also carries, and
 * three of the four have to sit at tier 10 or below to open Decimation's tier.
 * ============================================================================
 */
/*
 * ROUND 44, THE OWNER'S: "Fire Demo", and three Suppression points moved to
 * Agonizing Flames 3/3 -- +10% to every Destruction spell and +10% crit on
 * Searing Pain, the filler. Fifteen Destruction points under it open its tier
 * exactly. The three points of hit they cost are bought back in the gear: the
 * profile's benchmark row asks for 40 more hit rating, paid out of crit.
 * The build is 2/31/18.
 */
const WARLOCK_DEMONOLOGY_TALENTS: TalentAllocation = {
  // Affliction, 2
  suppression: 2,
  // Demonology, 31
  unholy_power: 5,
  improved_imp: 3,
  demonic_embrace: 4,
  fel_vitality: 3,
  demonic_sacrifice: 1,
  demonic_brand: 3,
  decimation: 2,
  soul_link: 1,
  demonic_knowledge: 3,
  master_demonologist: 5,
  demonic_pact: 1,
  // Destruction, 18
  bane: 5,
  aftermath: 5,
  ruin: 5,
  agonizing_flames: 3,
};

/**
 * THE SHADOW PRIEST BUILD. 13/3/35, exactly 51 points, and the twenty-first
 * profile in the project.
 *
 * ----------------------------------------------------------------------------
 * THIS COMMENT SAID "decoded from the owner's URL. 16/3/32" AND BOTH HALVES WERE
 * WRONG. The allocation below is 13/3/35, and the URL recorded for it in
 * `tools/decode_talent_build.mjs` decoded to a DIFFERENT build: `spirit_tap: 5`
 * and `mental_agility: 3` where this has `improved_mind_blast: 5`,
 * `silence: 1` and `early_demise: 2`. Eleven points apart, both totalling 51.
 *
 * THE OWNER VERIFIED THIS ONE -- "I verified that it's using the correct
 * talents" -- so the URL was the stale half and has been re-encoded from this
 * allocation. The 16/3/32 in the old comment was the URL's spread, which is how
 * the two drifted without either looking wrong on its own.
 *
 * IT WAS FOUND BY DECODING ALL TWENTY-THREE AT ONCE AND DIFFING THEM AGAINST
 * THESE CONSTANTS, which nothing had done before the 1.60.1.70170 patch forced
 * it. A preset that no longer matches its URL is invisible: both decode to 51
 * points and both produce an ordinary DPS figure. **A number with a source named
 * beside it is not the same as a number that still matches its source.**
 * ----------------------------------------------------------------------------
 */
const PRIEST_SHADOW_TALENTS: TalentAllocation = {
  /*
   * ==========================================================================
   * THE DISCIPLINE THIRTEEN WERE REBUILT, because IMPROVED POWER WORD: SHIELD
   * MOVED DOWN A ROW -- tier 5 to tier 10 at client build 1.60.1.70425 -- and
   * this tree spends only seven points above it. So the talent became illegal
   * and took Meditation, at the same tier, with it.
   *
   * MENTAL STRENGTH MOVED THE OTHER WAY in the same patch, tier 15 up to tier
   * 5, which is what makes the repair a straight swap rather than a choice: the
   * ten points row two now demands are exactly Twin Disciplines and Mental
   * Strength, and Mental Strength is +% Intellect where the two talents it
   * replaces are a SHIELD nothing attacks and a THREAT ruling.
   *
   * SO THE REFRESH HANDED THIS BUILD FIVE LIVE POINTS FOR FIVE DEAD ONES and
   * the only thing it had to be told was which rows they sit in now. Meditation
   * keeps its three -- `manaRegenBypass` is a real stat, and mana RETURN is
   * explicitly not out of scope.
   * ==========================================================================
   */
  twin_disciplines: 5,
  mental_strength: 5,
  meditation: 3,
  /*
   * ==========================================================================
   * INNER FOCUS TAKES ONE POINT OFF TWILIGHT FOCUS -- **14 / 2 / 35**, worth
   * **+6.13 +/- 0.50** at 60s over 1200 paired iterations and **+2.40 +/-
   * 0.26** at 300s over 400.
   *
   * BOTH FIGURES ARE THE COST OF REMOVING IT FROM THE SHIPPED BUILD, which is
   * the direction that needs no trust in a stale baseline. Measured the other
   * way round before it shipped it read +6.67 +/- 0.90 and +2.29 +/- 0.30, so
   * the two agree -- and the quoted pair is the tighter one.
   *
   * IT IS WORTH LESS IN A LONGER FIGHT AND THAT IS ARITHMETIC, NOT DECAY: a
   * 180-second cooldown fires once in a 60-second fight and twice in a
   * 300-second one, so its fixed contribution is spread over five times the
   * clock. `tools/probe_fight_length.ts` prints the cast count per length.
   *
   * **ONLY WITH ITS LIST ENTRY. THE TALENT ALONE IS WORTH EXACTLY NOTHING** --
   * `probe_build.ts` reports `IDENTICAL FIGHTS` for the spread without the
   * entry, because `grantAbility` puts Inner Focus in the book and no stock
   * list cast it. That is the Berserker Rage shape: both halves or neither, and
   * measured one at a time both halves read as worthless. See
   * `rotations/priest.ts` for the entry.
   *
   * WHY TWILIGHT FOCUS IS THE DONOR. Its three points buy a `castPushback`
   * effect, which the ruleset owner has ruled permanently out of scope -- so
   * they can never become live. The two alternatives measured **exactly the
   * same +6.67**: one point off `meditation`, or all three off Twilight Focus
   * with two parked in `mental_agility`. Every donor is worth nothing, which
   * is the result rather than a disappointment -- so the tie is broken on
   * which donor is SAFEST, and a permanent ruling beats a live talent whose
   * value is zero only because this build is global-cooldown bound.
   *
   * AND IT IS ONE POINT RATHER THAN THREE, so the owner's stated 13/3/35 moves
   * as little as it can. Discipline still spends exactly 10 below tier 10,
   * which is what Inner Focus's tier requires; Shadow is untouched at 35 and
   * stays the majority tree.
   *
   * IT IS THE ONLY LIVE DESTINATION IN THE WHOLE SPREAD. Every live Shadow
   * talent this build can reach is already maxed, and the six soft points are
   * rulings (`twilight_focus` 3, `shadow_reach` 2, `silence` 1) or worth
   * nothing (`dark_inspiration`'s Spirit weighs **0.0000** here, and
   * `meditation`'s regen is mana on a build that leaves 52.5% of its mana
   * unspent). `shadow_reach 2 -> dark_inspiration 5/5` measured IDENTICAL
   * FIGHTS.
   * ==========================================================================
   */
  twilight_focus: 2,
  inner_focus: 1,
  shadow_focus: 5,
  /*
   * DARK INSPIRATION TAKES SHADOW AFFINITY'S THREE POINTS, and it is a live
   * talent where that one was a `threat` ruling -- so this is the second trade
   * of dead points for working ones in the same spread.
   *
   * IT IS TWO ROWS LOWER, tier 15 against tier 5, which the tier arithmetic
   * absorbs: the Shadow tree spends 17 points above row three where it needs
   * 15. Shadow Affinity's removal is what dropped Early Demise, Darkness and
   * Shadowform in the first place, because three points vanishing from row one
   * took the tree under three later gates at once.
   */
  dark_inspiration: 3,
  improved_shadow_word_pain: 2,
  shadow_reach: 2,
  improved_mind_blast: 5,
  mind_flay: 1,
  improved_mind_flay: 2,
  vampiric_embrace: 1,
  shadow_weaving: 3,
  silence: 1,
  devouring_contagion: 2,
  early_demise: 2,
  darkness: 5,
  shadowform: 1,
};

/**
 * Every preset, with its stock priority list filled in.
 *
 * ----------------------------------------------------------------------------
 * WRAPPED RATHER THAN WRITTEN INTO ALL 25, which is the same argument the
 * preset raid buff list already makes: twenty-five copies of a thing that can
 * be derived is twenty-five chances for one of them to be the wrong list, and
 * `rotationIds.test.ts` had to exist because exactly that happened -- the
 * Shockadin profile spent its whole life running a list built around a talent
 * it does not take.
 *
 * `syncDefaultRotation` READS THE BUILT PROFILE, so it sees the class, style,
 * stance and talents each preset actually sets and dispatches the same way the
 * engine did before this field existed. A preset's figure therefore cannot
 * move: it stores the list it was already running.
 * ----------------------------------------------------------------------------
 */

/*
 * ============================================================================
 * THE GEAR IS APPLIED BEFORE THE ROTATIONS, AND THE ORDER IS NOW LOAD-BEARING.
 *
 * IT WAS `withBenchmarkGear(withStockRotations(...))` -- rotations first --
 * which was fine while a list depended only on class, style, stance and
 * talents. The Rogue's two Hemorrhage builds are told apart by the WEAPON IN
 * THE MAIN HAND, so `stockListFor` has to see the gear, and at the old order
 * the equipment was still empty: Pure Hemo silently got the dagger list.
 *
 * SILENTLY IS THE WHOLE PROBLEM. `PriorityRotation` skips an entry whose
 * ability the character does not know, so a sword-wielding build running the
 * dagger list simply loses its Ambush and its Vanish and produces an ordinary
 * figure -- which is the failure this project has shipped twice already.
 *
 * THE OTHER DIRECTION IS SAFE: nothing about which GEAR a preset gets depends
 * on its rotation, so gearing first cannot change what any of the other 26
 * wear. `presets.test.ts` round-trips every one of them.
 * ============================================================================
 */
export const PROFILE_PRESETS: readonly ProfilePreset[] = withStockRotations(withBenchmarkGear([
  {
    id: 'two_hand_arms',
    label: '2H Arms',
    detail: 'Orc, two-hander, Battle Stance, standing target',
    characterClass: 'warrior',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: '2H Arms',
        race: 'orc',
        characterClass: 'warrior',
        level: 60,
        combatStyle: 'two_hander',
        stance: 'battle',
      },
      talents: { ...TWO_HAND_ARMS_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * THE ARMOUR ENCHANTS ARE APPLIED HERE RATHER THAN ON `SHARED_ARMOUR`,
       * because the three Warrior builds share every item and share none of
       * their enchants: Arms and Fury take strength and Protection takes dodge
       * and defense skill. The set is the items; the loadout is the build.
       */
      /*
       * STRENGTH FOOD RATHER THAN ATTACK POWER, AND ON THIS PRESET ALONE.
       *
       * ----------------------------------------------------------------------
       * THE OWNER'S RULING: "2H Arms warrior Food Consumable needs to be
       * changed from attack power to strength." It is +20 Strength against
       * +40 Attack Power, which for a plate build is the SAME 40 attack power
       * before anything scales it and more after -- strength goes through the
       * conversion, so every percentage multiplier on the primary reaches it
       * and none of them reaches a flat pool.
       *
       * AN OVERRIDE ON THE PRESET, NOT AN EDIT TO `MELEE_COMMON`. The ruling
       * names one profile, and a ruling covers what it says and is not
       * extended by analogy -- `STRENGTH_CONSUMABLES` is shared with DW Fury,
       * Prot Warr and both feral Druids, and `MELEE_COMMON` beneath it with
       * four Rogues and a Hunter besides. Changing the row would move eleven
       * published figures on one sentence about one of them.
       *
       * IT IS THEREFORE THE FIRST THING IN THIS FILE TO DISAGREE WITH ITS OWN
       * ARCHETYPE ROW, which is worth saying because the row's whole argument
       * is that twenty-five separate opinions is not something a reader can
       * check. The exception is the owner's, stated here, and if they want it
       * for the archetype the edit is one line up in `consumables.ts`.
       * ----------------------------------------------------------------------
       */
      /*
       * ROUND 80: THE SECONDARY POTION IS MAJOR HEALING, AND IT IS INERT BY
       * DESIGN. Both potions share the two-minute cooldown and every report
       * fight is 120 s or shorter, so one potion is drunk a fight -- Mighty
       * Rage -- and the second row can only matter if it PRE-EMPTS it. Frenzy
       * does (ungated, it is drunk first: -0.70 +/- 0.45 at 120 s); Healing is
       * gated under 50% health, which a damage Warrior never reaches, and runs
       * IDENTICAL FIGHTS. Moving Mighty Rage itself measured flat on DW Fury
       * (ungated +2.50 +/- 3.51, <=50 rage +1.50, <=10 rage -1.30 at 1500 fights).
       */
      consumables: { ...STRENGTH_CONSUMABLES, food: 'food_strength', potion_secondary: 'secondary_major_healing_potion' },
      /*
       * THE OWNER'S OPENER, and the three entries it replaces are gone from the
       * list: Charge, Battle Stance and Battle Shout. See `WARRIOR_TWO_HAND_BATTLE`.
       *
       * THE STANCE ENTRY IS A RE-CAST OF THE STANCE IT IS ALREADY IN -- the
       * preset declares `stance: 'battle'` and `openingAuras` applies it before
       * any pre-combat action runs. A stance ability has no `canCast` gate, so
       * the cast succeeds and the `already` guard inside it means NO RAGE IS
       * LOST; what it buys is that the panel says out loud which stance this
       * character pulls in, where before it was a field three screens away.
       *
       * AND IT IS WHY BLOODRAGE IS SAFE AT 10s. A stance CHANGE dumps rage
       * above the floor, so an opener that banked rage and then genuinely
       * swapped would throw it away -- this one does not swap.
       */
      precombat: [
        ...before(10, 'bloodrage_cast', 'battle_shout_cast'),
        ...before(3, 'battle_stance_cast'),
        ...before(0, 'charge', 'mighty_rage_potion'),
        /*
         * ROUND 78'S ONE ADDITION TO THE OWNER'S OPENER: Blood Fury, free and
         * off the global cooldown, claimed at the pull rather than at the
         * first decision. **+0.60 +/- 0.04** at 120s, one target -- small and
         * real, because the in-fight entry already fires at once.
         */
        ...before(0, 'blood_fury'),
      ],
      encounter: {
        ...createDefaultProfile().encounter,
        // A damage warrior is not the one being hit.
        targetAttacks: false,
      },
    }),
  },
  {
    id: 'dw_fury',
    label: 'DW Fury',
    detail: 'Orc, dual-wield, Berserker Stance, standing target',
    characterClass: 'warrior',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'DW Fury',
        race: 'orc',
        characterClass: 'warrior',
        level: 60,
        combatStyle: 'dual_wield',
        stance: 'berserker',
      },
      talents: { ...DW_FURY_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * STRENGTH FOOD, THE SECOND PROFILE TO TAKE IT, AND STILL AN OVERRIDE.
       *
       * ----------------------------------------------------------------------
       * THE OWNER NAMED 2H ARMS FIRST AND DW FURY SECOND, one profile at a
       * time, so this is a second RULING rather than the first one extended by
       * analogy -- which is the difference that kept the archetype row intact
       * when only one of them had been named.
       *
       * AND THE ROW STILL SHOULD NOT MOVE, because it would now take three
       * profiles with it that the owner has NOT named: Prot Warr and both
       * feral Druids. `MELEE_COMMON` beneath it would take four Rogues and a
       * melee Hunter as well. **Two of five is not a row** -- if the owner
       * names the Druids too, the honest edit is `STRENGTH_CONSUMABLES` and
       * these two overrides come out together.
       * ----------------------------------------------------------------------
       */
      /*
       * ROUND 80: THE SECONDARY POTION IS MAJOR HEALING, AND IT IS INERT BY
       * DESIGN. Both potions share the two-minute cooldown and every report
       * fight is 120 s or shorter, so one potion is drunk a fight -- Mighty
       * Rage -- and the second row can only matter if it PRE-EMPTS it. Frenzy
       * does (ungated, it is drunk first: -0.70 +/- 0.45 at 120 s); Healing is
       * gated under 50% health, which a damage Warrior never reaches, and runs
       * IDENTICAL FIGHTS. Moving Mighty Rage itself measured flat on DW Fury
       * (ungated +2.50 +/- 3.51, <=50 rage +1.50, <=10 rage -1.30 at 1500 fights).
       */
      consumables: { ...STRENGTH_CONSUMABLES, food: 'food_strength', potion_secondary: 'secondary_major_healing_potion' },
      /*
       * NO CHARGE HERE AND THE OWNER DID NOT ASK FOR ONE, which is the spec
       * agreeing with the engine: Charge lists Battle Stance only on this
       * build -- Vanguard is what adds Defensive, and a Fury warrior takes
       * neither -- so a Berserker opener cannot Charge at all. Its list has
       * never carried the entry either.
       */
      precombat: [
        ...before(10, 'bloodrage_cast', 'battle_shout_cast'),
        ...before(3, 'berserker_stance_cast'),
        // Round 78's addition, as on 2H Arms: **+0.42 +/- 0.03** at 120s.
        ...before(0, 'blood_fury'),
      ],
      encounter: {
        ...createDefaultProfile().encounter,
        // A damage warrior is not the one being hit.
        targetAttacks: false,
      },
    }),
  },
  {
    id: 'prot_warr',
    label: 'Prot Warr',
    detail: 'Undead, shield, Defensive Stance, target swings back',
    characterClass: 'warrior',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Prot Warr',
        /*
         * ROUND 80: UNDEAD, out of Tauren. Tauren Endurance is health only
         * since round 79, and Forever's rage-from-damage is `D x 10 / H`, so
         * a bigger pool makes every blow taken worth LESS rage: Undead is
         * **+18.1 +/- 9.4** weighted TPS and Orc +15.7. Fury Prot inherits it.
         */
        race: 'undead',
        characterClass: 'warrior',
        level: 60,
        combatStyle: 'one_hand_shield',
        stance: 'defensive',
      },
      talents: { ...PROT_WARR_TALENTS },
      raidBuffs: [...TANK_RAID_BUFFS],
      /*
       * STAMINA FOOD, AND IT IS THE THIRD FOOD RULING AND THE FIRST TO GIVE A
       * DIFFERENT ANSWER.
       *
       * ----------------------------------------------------------------------
       * 2H ARMS AND DW FURY TOOK +20 STRENGTH; A TANK TAKES +20 STAMINA. So the
       * five members of `STRENGTH_CONSUMABLES` now hold THREE different answers
       * between them, which settles the question these overrides kept raising:
       * **the row cannot be edited to satisfy them**, because a shared row has
       * one value and the owner has given three.
       *
       * THAT IS A STRONGER REASON THAN "a ruling covers what it says", which is
       * what the first two overrides rested on. It was a rule about caution;
       * this is a fact about the shape.
       *
       * AND IT IS THE ONE FOOD CHANGE THAT IS NOT A DPS DECISION. Stamina buys
       * health, health is what a tank's figure of merit is counted in, and
       * Forever's rage formula is `D x 10 / H` -- so a bigger pool also makes
       * every point of damage taken worth LESS rage. Read this change on
       * DEATHS, not on the DPS row, and expect the DPS to fall slightly.
       * ----------------------------------------------------------------------
       *
       * ROUND 51 REPLACES BOTH STAT ROWS WITH AGILITY, by the owner: "+25
       * Agility from Blasted Lands buff, and +20 Agility from food buff." The
       * stamina reasoning above is the decision being superseded and is kept
       * for the record; agility is crit, dodge and armor to a Warrior.
       */
      consumables: {
        ...STRENGTH_CONSUMABLES,
        blasted_lands: 'blasted_agility',
        food: 'food_agility',
        /*
         * ROUND 80: Frenzy as the Secondary Potion, inert: the owner's opener
         * drinks Mighty Rage at 0s, so the shared cooldown is back only at
         * 120 s. Frenzy runs IDENTICAL FIGHTS; Major Healing reads -0.22 +/-
         * 0.18 weighted, which is why it is not the one chosen.
         */
        potion_secondary: 'secondary_major_frenzy_potion',
      },
      /*
       * THE ONE OPENER THAT CHARGES OUT OF DEFENSIVE STANCE, and it works for
       * a reason that is in the data rather than in this list: VANGUARD adds
       * Defensive to this character's own copy of Charge, so the book reads
       * `stances battle_stance/defensive_stance` where every other warrior's
       * reads Battle only. A Protection warrior without that talent would have
       * this entry refused and skipped in silence.
       *
       * AND HEROIC STRIKE IS QUEUED RATHER THAN CAST. An on-next-swing ability
       * is ARMED by `castAbility` -- paid for now, delivered by the first swing
       * that lands -- so "queue Heroic Strike" is exactly what the engine does
       * with it, and it costs the rage Bloodrage just banked.
       */
      precombat: [
        ...before(10, 'bloodrage_cast', 'battle_shout_cast'),
        ...before(3, 'defensive_stance_cast'),
        ...before(0, 'charge', 'mighty_rage_potion', 'heroic_strike'),
      ],
      encounter: {
        ...createDefaultProfile().encounter,
        /*
         * ON, and it has to be. Half of what a Protection warrior does is
         * waiting on something swinging back: the attacks-received table,
         * rage from damage taken, Revenge, Shield Block, Last Stand, Shield
         * Wall and Blood Craze. A tank preset with this off would produce a
         * confident number about a character doing none of it.
         */
        targetAttacks: true,
      },
    }),
  },
  {
    id: 'fury_prot',
    label: 'Fury Prot',
    detail: 'Undead, shield, Defensive Stance, Bloodthirst, target swings back',
    characterClass: 'warrior',
    /*
     * PROT WARR WITH A FURY TREE, by the owner's word -- "in almost every other
     * case this profile will copy Prot Warr". So it DERIVES from that preset
     * and states only what differs: the name, the tree and the opener. Race,
     * gear, enchants, raid buffs, consumables and the encounter all come from
     * the Prot Warr build, which is the arrangement Pure Hemo uses with Hemo
     * Dagger -- a change to Prot Warr's consumables reaches this one too.
     */
    build: () => {
      const prot = PRESETS_BY_ID.get('prot_warr')!.build();
      return {
        ...prot,
        character: { ...prot.character, name: 'Fury Prot' },
        talents: { ...FURY_PROT_TALENTS },
        /*
         * THE OWNER'S OPENER: "T-10 Bloodrage, T-10 Battle Shout, T-3 Defensive
         * Stance, T-1.5 Death Wish, T-0 Mighty Rage Potion + Heroic Strike
         * Queue + Bloodthirst."
         *
         * NO CHARGE, where Prot Warr's opener has one: Charge reaches Defensive
         * Stance only through Vanguard, and this tree does not take it.
         *
         * BLOODTHIRST IS THE PULL -- the one damaging cast an opener may finish,
         * at exactly 0s. Death Wish deals nothing, and Heroic Strike is armed
         * rather than cast, so its blow lands on the first swing after the pull.
         */
        precombat: [
          ...before(10, 'bloodrage_cast', 'battle_shout_cast'),
          ...before(3, 'defensive_stance_cast'),
          ...before(1.5, 'death_wish'),
          ...before(0, 'mighty_rage_potion', 'heroic_strike', 'bloodthirst'),
        ],
      };
    },
  },
  {
    id: 'rogue_venom',
    label: 'Venom',
    detail: 'Undead, dual-wield, standing target. 37 Assassination / 12 Combat',
    characterClass: 'rogue',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Venom',
        race: 'undead',
        characterClass: 'rogue',
        level: 60,
        combatStyle: 'dual_wield',
        stance: 'battle',
      },
      talents: { ...ROGUE_VENOM_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * AGILITY FOOD, THE FOURTH FOOD RULING AND THE THIRD ANSWER.
       *
       * ----------------------------------------------------------------------
       * +20 Agility against +40 Attack Power, and for a Rogue that trade is NOT
       * the Warrior's. Agility is 1 attack power a point here, so the owner is
       * giving up HALF the attack power -- and buying crit with it, which
       * attack power does not touch. It is also a primary, so it goes through
       * the conversion and a percentage modifier reaches it.
       *
       * SO THE THREE ANSWERS ARE NOW STRENGTH, STAMINA AND AGILITY across two
       * shared rows, which is the argument these are overrides stated a third
       * time: `AGILITY_CONSUMABLES` is shared with the other three Rogues and
       * the melee Hunter, and `MELEE_COMMON` beneath it with the Warriors and
       * both feral Druids. A shared row holds one value.
       *
       * THIS PRESET ALREADY OVERRODE THE ROW for `other`, so the food is one
       * more key rather than a new shape -- the Rogue row carries no `other` at
       * all, because Thistle Tea is "(Rogue, Druid)" and the row is shared with
       * a Hunter that may not drink it.
       * ----------------------------------------------------------------------
       */
      consumables: {
        ...AGILITY_CONSUMABLES,
        other: 'thistle_tea',
        food: 'food_agility',
        potion_secondary: ROGUE_SECONDARY_POTION,
      },
      /*
       * "Venom: none" -- the owner's own word, and the only profile of the 28
       * with no opener. Left ABSENT rather than written as an empty array: the
       * field is optional, `absent` is what every saved profile before format
       * 16 carries, and `roundTrip.test.ts` compares the whole structure.
       */
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==========================================================================
     * COMBAT MUT, AND IT IS THE VENOM PRESET WITH TWO FIELDS REPLACED.
     *
     * The owner's own framing: "this profile copies everything from Venom
     * except the APL and Talents which I'll provide." So it SPREADS the Venom
     * build rather than restating it -- same race, same gear, same enchants,
     * same consumables, same encounter -- and the two things that differ are
     * the two things named.
     *
     * A SPREAD RATHER THAN A COPY, which is the rule this file already follows
     * for `ROGUE_HEMO` deriving from `ROGUE_RUPTURE`: a hand-written copy of
     * eight fields drifts from its original silently, and the copy is the one
     * nobody re-reads. `presets.test.ts` asserts every preset sets every field,
     * and a spread satisfies that by construction.
     *
     * THE APL IS NOT A FIELD HERE: `withStockRotations` fills each preset's
     * rotation from `aplFor`, which dispatches on the TALENTS. So replacing the
     * allocation is what gives this profile its own list, and `rogueRotation`
     * reads the Venom capstone to tell the two Mutilate builds apart.
     * ==========================================================================
     */
    id: 'rogue_combat_mut',
    label: 'Combat Mut',
    detail: 'Undead, dual-wield, standing target. 30 Assassination / 21 Combat',
    characterClass: 'rogue',
    build: () => {
      const venom = PRESETS_BY_ID.get('rogue_venom')!.build();
      return {
        ...venom,
        character: { ...venom.character, name: 'Combat Mut' },
        talents: { ...ROGUE_COMBAT_MUT_TALENTS },
        precombat: [
          ...before(1, 'blade_flurry'),
        ],
      };
    },
  },
  {
    id: 'rogue_combat',
    label: 'Combat',
    detail: 'Orc, dual-wield, standing target. 18 Assassination / 33 Combat',
    characterClass: 'rogue',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Combat',
        /*
         * ORC AGAIN SINCE ROUND 80, by the owner's round 79 rule that a preset
         * may be Orc, Undead, Troll or Windshaper Skyborne only. Round 78 had
         * moved it to Gnome (+6.16 at one target, most of its Multi Target
         * figure an engine double-count of Eureka! on Blade Flurry copies).
         * Priced on the weighted score against the Gnome build, 300 paired
         * fights a column: Orc -41.8, Undead -46.3, Windshaper -47.5, Troll
         * -48.7 -- so Orc, by Blood Fury's 10% attack power under Blade Flurry
         * (Undead is the best at one target, -4.3 against Orc's -10.8, and
         * loses 26 more at eight targets).
         */
        race: 'orc',
        characterClass: 'rogue',
        level: 60,
        combatStyle: 'dual_wield',
        stance: 'battle',
      },
      talents: { ...ROGUE_COMBAT_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * AGILITY FOOD, THE SECOND ROGUE TO TAKE IT AND THE FIFTH FOOD RULING.
       *
       * Two of the five members of `AGILITY_CONSUMABLES` are named now, which
       * is the same arithmetic the plate-and-fur row is at: a shared row holds
       * ONE value, and until the Rupture and Hemo Rogues and the melee Hunter
       * are named too, overriding is the only reading that does not move a
       * published figure on somebody else's behalf.
       */
      consumables: {
        ...AGILITY_CONSUMABLES,
        other: 'thistle_tea',
        food: 'food_agility',
        // +8 weapon damage on the main hand, by the owner.
        weapon_effect_main_hand: 'dense_sharpening_stone_main_hand',
        potion_secondary: ROGUE_SECONDARY_POTION,
      },
      precombat: [
        ...before(1, 'blade_flurry'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * THE ID STAYS `rogue_hemo` WHILE THE LABEL BECOMES "Hemo Dagger".
     *
     * A preset id is a STABLE KEY: saved profiles carry it, and the benchmark
     * gear templates, the enchant loadouts, the baseline table and six test
     * files are all keyed by it. Renaming it would silently unenchant and
     * un-gear this profile and drop it out of the table's set assertion --
     * which is the one thing that would NOT show up as an error.
     *
     * The label and the character name are what a person reads, and those are
     * what the owner asked to change.
     */
    id: 'rogue_hemo',
    label: 'Hemo Dagger',
    detail: 'Undead, dual-wield, standing target. 31 Subtlety, no Backstab',
    characterClass: 'rogue',
    /*
     * EVERY FIELD IS THE RUPTURE PRESET'S EXCEPT THE TALENTS, which is the
     * owner's specification -- same race, same style, same gear, same raid
     * buffs, same standing target. SET OUT IN FULL RATHER THAN SPREAD FROM
     * `rogue_rupture`: a preset that inherits behaves differently depending on
     * what it inherited from, and all five build settings have to agree.
     */
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Hemo Dagger',
        race: 'undead',
        characterClass: 'rogue',
        level: 60,
        combatStyle: 'dual_wield',
        stance: 'battle',
      },
      talents: { ...ROGUE_HEMO_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        ...AGILITY_CONSUMABLES,
        other: 'thistle_tea',
        // +8 weapon damage on the main hand, by the owner.
        weapon_effect_main_hand: 'dense_sharpening_stone_main_hand',
        potion_secondary: ROGUE_SECONDARY_POTION,
      },
      precombat: [
        ...before(2, 'stealth'),
        // Premeditation is off the opener and the Major Frenzy Potion is on it
        // at 0s, so it is drunk with the first Ambush -- the owner's round 37.
        // AMBUSH FIRST, THEN THE POTION, in the same instant: a potion is a
        // completed action and the owner's stealth rule ("almost every completed
        // cast or attack breaks stealth ... the only thing that doesn't is a
        // rogue's premeditation") would end Stealth before the Ambush. So the first
        // Ambush does not carry the potion's attack power -- a question for the owner.
        ...before(0, 'ambush', 'major_frenzy_potion'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==========================================================================
     * PURE HEMO, AND IT IS THE HEMO DAGGER PRESET WITH TWO FIELDS REPLACED.
     *
     * The owner's framing: "the same as Hemo Dagger - except it's gonna use the
     * Main Hand weapon from the Combat templates. And it has a different talent
     * spread, and APL." So it SPREADS that build and changes the name and the
     * allocation, the arrangement Combat Mut already uses.
     *
     * THE WEAPON IS NOT A FIELD HERE AND THE APL IS NOT EITHER, which is the
     * thing worth knowing about this preset: `withBenchmarkGear` gears it from
     * its OWN template -- keyed by preset id, and that template carries the
     * sword main hand -- and `withStockRotations` fills its rotation from
     * `aplFor`, which now reads that weapon to choose the list. So replacing
     * the id-keyed template is what gives this profile both its gear AND its
     * rotation, and the two cannot disagree.
     * ==========================================================================
     */
    id: 'rogue_pure_hemo',
    label: 'Pure Hemo',
    detail: 'Undead, sword and dagger, standing target. 21 Assassination / 22 Subtlety',
    characterClass: 'rogue',
    build: () => {
      const hemo = PRESETS_BY_ID.get('rogue_hemo')!.build();
      return {
        ...hemo,
        character: { ...hemo.character, name: 'Pure Hemo' },
        talents: { ...ROGUE_PURE_HEMO_TALENTS },
        /*
         * NO AMBUSH, WHICH IS THE OWNER'S SPEC AGREEING WITH AMBUSH'S OWN GATE.
         * Every other Rogue opener ends on it; this build holds a SWORD in its
         * main hand and `canCast` asks for a dagger, so an Ambush entry here
         * would be refused and skipped in silence. It has to be written out
         * because this preset DERIVES from Hemo Dagger, whose opener does ambush
         * -- inheriting the spread would have carried it.
         */
        precombat: [
          ...before(2, 'stealth'),
          // Premeditation off; the potion and a GARROTE at 0s, the owner's
          // opener for this build now Garrote is declared.
            // AMBUSH FIRST, THEN THE POTION, in the same instant: a potion is a
          // completed action and the owner's stealth rule ("almost every completed
          // cast or attack breaks stealth ... the only thing that doesn't is a
          // rogue's premeditation") would end Stealth before the Garrote. So the first
          // Garrote does not carry the potion's attack power -- a question for the owner.
          ...before(0, 'garrote', 'major_frenzy_potion'),
        ],
      };
    },
  },
  {
    id: 'druid_moonkin',
    label: 'Moonkin',
    detail: 'Windshaper Skyborne, Moonkin Form, standing target. 41 Balance / 10 Restoration',
    characterClass: 'druid',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Moonkin',
        /*
         * WINDSHAPER SKYBORNE SINCE ROUND 80 (High Order Skyborne is no longer
         * allowed): the two share Wind Blessed and run BIT-IDENTICAL fights.
         * Tauren is **-18.68 +/- 2.39** on the weighted score -- Endurance is
         * health only since round 79, worth nothing to a caster nothing hits.
         */
        race: 'windshaper_skyborne',
        characterClass: 'druid',
        level: 60,
        combatStyle: 'moonkin',
        stance: 'battle',
      },
      talents: { ...DRUID_MOONKIN_TALENTS },
      /*
       * ON `PRESET_RAID_BUFFS` LIKE EVERYBODY ELSE, WHICH IT WAS NOT FOR MOST
       * OF ITS LIFE. It took Moonkin Aura in Leader of the Pack's place, on the
       * ruling that the two were one exclusive 3% and the raid could only have
       * the druid it had -- and the owner has since ruled them not exclusive
       * with both selected by default everywhere. **Its own crit does not move
       * either way**: the Moonkin Form talent grants the same aura id the raid
       * entry does, so the two cannot add up. What it GAINS is Leader of the
       * Pack's MELEE AND RANGED 3%, which is worth whatever this build's
       * physical share is and nothing more -- see HANDOVER for the figure.
       */
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * THE SECONDARY POTION IS THE MAJOR MANA (round 80), and the list decides:
       * Spellblasting while mana is above half, Major Mana under half once a
       * minute has passed -- +35.8 at 180 s, +0.0 at 120 s. Nature school power
       * for Arcane is -2.18 weighted; Spirit for Intellect -4.84.
       */
      consumables: { ...casterConsumables('school_arcane'), potion_secondary: 'secondary_major_mana_potion' },
      /*
       * MOONKIN FORM IS A STATE RATHER THAN A CAST, AND IS LISTED ANYWAY -- on
       * the owner's instruction, and it is the example they used: "Even if lines
       * were already true, like Moonkin Form, just leave it in the pre-combat so
       * users know that." It is a COMBAT STYLE on this profile, so the character
       * is in it before a pre-combat action could be taken. See
       * `PRECOMBAT_STATES`.
       */
      precombat: [
        ...before(3, 'moonkin_form'),
        ...before(1.5, 'wrath'),
        /*
         * INSECT SWARM AT THE PULL (round 80), ours: a pure DoT at a 0s lead,
         * so its first tick is after the pull and the Wrath stays the one
         * damaging action (Gate B). **+5.46 +/- 4.52** at 120 s -- a global
         * cooldown the fight no longer spends.
         */
        ...before(0, 'insect_swarm'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'druid_cat',
    label: 'Cat',
    detail: 'Windshaper Skyborne, Cat Form, standing target. 32 Feral Combat',
    characterClass: 'druid',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Cat',
        // WINDSHAPER SKYBORNE SINCE ROUND 80, was Tauren: Wind Blessed's 2% haste
        // is +8.91 +/- 3.58 on the weighted score; Endurance is health only.
        race: 'windshaper_skyborne',
        characterClass: 'druid',
        level: 60,
        combatStyle: 'cat',
        stance: 'battle',
      },
      talents: { ...DRUID_CAT_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * ======================================================================
       * STRENGTH FOOD AND THE FRENZY POTION, BOTH THE OWNER'S -- and with them
       * FOUR of the five members of `STRENGTH_CONSUMABLES` are named, holding
       * THREE different food answers between them.
       *
       * 2H Arms and DW Fury eat strength, Prot Warr eats stamina, and this one
       * eats strength. Only the Bear is unnamed on food -- and it is named in
       * this same round, for stamina -- so after it the row supplies NOTHING to
       * anybody and every member overrides it.
       *
       * THAT IS WORTH SAYING RATHER THAN COLLAPSING. The honest edit at that
       * point is to delete the `food` key from the row and let each preset
       * state its own, and it is a question for the owner rather than a tidy-up
       * to do unasked: the row still carries nine other categories that all
       * five agree on, and a row that is right about nine of ten is not a row
       * to delete.
       *
       * AND THE POTION IS THE ROW'S OWN MIGHTY RAGE AGAIN, WHICH REVERSES A
       * SWAP THIS FILE ARGUED FOR AND NEVER MEASURED.
       *
       * ----------------------------------------------------------------------
       * THE ARGUMENT THAT MADE THE SWAP: "Mighty Rage is 60 strength and 45-75
       * RAGE, and a Cat gains no rage at all -- measured at zero over twenty
       * fights -- so half of it was always wasted here. The Frenzy Potion is 40
       * attack power with nothing wasted."
       *
       * BOTH FACTS ARE TRUE AND THE CONCLUSION DOES NOT FOLLOW. The half that is
       * wasted is the rage; the half that is NOT is 60 strength, and a Druid is
       * two attack power a point -- **120 against the Frenzy Potion's 40**. Over
       * the two durations that is 2,400 attack-power-seconds against 1,200.
       * Measured at 3,000 paired iterations: **+8.4**.
       *
       * AND HOLDING IT FOR BERSERK IS WORSE THAN DRINKING IT AT THE PULL, which
       * is the other half of the old entry and was also worth checking: the hold
       * measures **-4.9** against the pull, because twenty seconds of potion
       * spent waiting for a cooldown is twenty seconds not spent. The list's
       * generic Mighty Rage entry is gated on RAGE, which a Cat reads as zero,
       * so it fires at the pull by itself and the Cat's own exclusion is gone.
       *
       * FEROCIOUS BITE WAS THE OTHER CANDIDATE AND DOES NOT SURVIVE THIS ONE.
       * See `DRUID_CAT` in `rotations/druid.ts`.
       * ----------------------------------------------------------------------
       * ======================================================================
       */
      consumables: {
        ...STRENGTH_CONSUMABLES,
        other: 'thistle_tea',
        food: 'food_strength',
        // Major Frenzy Potion where Mighty Rage was, by the owner.
        potion: 'major_frenzy_potion',
        // Round 80: Mighty Rage as the Secondary Potion, on the second cooldown.
        potion_secondary: 'secondary_mighty_rage_potion',
        // +8 weapon damage on the main hand, by the owner.
        weapon_effect_main_hand: 'dense_sharpening_stone_main_hand',
      },
      /*
       * ======================================================================
       * THE STEALTH OPENER, AND IT IS THE ONE THE OWNER HAD TO RESTATE.
       *
       * "Cat Druid -- the precombat should be 2s before cat form, 1s before
       * prowl, 0s Ravage", with Ravage supplied outright: "60 energy, Instant
       * cast ... 350% damage plus 343 ... Must be prowling and behind the
       * target. Awards 1 combo points."
       *
       * IT WAS EMPTY, ON TWO READINGS THAT WERE BOTH WRONG. Cat Form was left
       * out as "already true" -- the owner wants the line shown -- and Ravage
       * was refused as unimplementable, because "must be prowling AND behind
       * the target" looked like `stealth` and `positioning` together. The
       * ruling: **"You do NOT need to scope in behind the target positioning.
       * Once again this should be assumed in all cases EXCEPT when 'Target
       * attacks back' is checked."** This profile sets `targetAttacks: false`.
       *
       * PROWL IS A REAL CAST HERE, unlike the form above it: it is declared,
       * costs nothing, has a ten second cooldown, and leaves the aura Ravage
       * reads. See `PROWL` and `RAVAGE` in the Druid files for the one clause
       * neither source states -- whether Ravage SPENDS the window -- which
       * follows Ambush.
       * ======================================================================
       */
      precombat: [
        ...before(2, 'cat_form'),
        ...before(1, 'prowl'),
        /*
         * BERSERK WAS FIRST, AT THE SAME INSTANT, by the owner (round 51), and
         * left the tree at 1.60.1.70707 -- so Ravage opens on its own.
         */
        ...before(0, 'ravage'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'druid_bear',
    label: 'Bear',
    detail: 'Windshaper Skyborne, Bear Form, target swings back. 42 Feral Combat',
    characterClass: 'druid',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Bear',
        // WINDSHAPER SKYBORNE SINCE ROUND 80, was Tauren: with Ferocity 5 and the
        // agility enchants, +9.7 weighted TPS on top (+35.37 against +25.66 for
        // the pair without it); Endurance's 5% health is worth little now the
        // ramp is capped and the Bear dies 0.09 times in two minutes.
        race: 'windshaper_skyborne',
        characterClass: 'druid',
        level: 60,
        combatStyle: 'bear',
        stance: 'battle',
      },
      talents: { ...DRUID_BEAR_TALENTS },
      raidBuffs: [...TANK_RAID_BUFFS],
      /*
       * STAMINA FOOD, THE OWNER'S, AND THE FIFTH AND LAST MEMBER OF THE ROW TO
       * BE NAMED. The three answers across the five are strength, stamina and
       * strength again -- see `druid_cat` for why the row is not collapsed.
       *
       * IT IS THE SECOND TANK TO TAKE IT and for the same reason: stamina buys
       * health, health is what a death count is counted in, and Forever's
       * `D x 10 / H` then makes each point of damage taken worth LESS rage. Read
       * this one on DEATHS, not on the DPS row, and expect the DPS to fall.
       *
       * ROUND 51: AGILITY ON BOTH ROWS, by the owner -- "+25 Agility from
       * Blasted Lands buff, and +20 Agility from food buff", for this and Prot
       * Warr. Fury Prot is a copy of Prot Warr's build and inherits its row,
       * which is the arrangement that profile declares on purpose.
       */
      consumables: {
        ...STRENGTH_CONSUMABLES,
        blasted_lands: 'blasted_agility',
        food: 'food_agility',
        // Round 80: the Major Healing Potion as the Secondary, on the stock half-health
        // gate; the owner's Mighty Rage is drunk at the pull, so this is the second
        // cooldown's. +0.13 TPS and -0.003 deaths, both noise; a Frenzy there is -2.30.
        potion_secondary: 'secondary_major_healing_potion',
      },
      /*
       * THE ONE DRUID PROFILE THAT IS HIT BACK, which is the whole point of
       * Bear Form: rage is earned by taking damage as well as dealing it, and
       * Natural Reaction, Primal Fury and Demoralizing Roar are all inert
       * against a target that never swings.
       */
      /*
       * EVERYTHING AT THE PULL, AND THE ORDER INSIDE THE 0s BLOCK IS THE
       * READING. Enrage first, then the potion, then the queued Maul, then
       * Primal Bite: a queued swing delivered after the pull collects both
       * buffs, where arming it first would be the same four actions in an order
       * that reads the same and pays less. `runPrecombat` sorts stably, so the
       * order written here is the order taken.
       *
       * DIRE BEAR FORM IS A STATE RATHER THAN A CAST and is listed anyway, on
       * the owner's instruction -- see `PRECOMBAT_STATES`. The profile is in the
       * Bear combat style, so it is already true when the opener runs.
       */
      precombat: [
        ...before(1.5, 'bear_form'),
        ...before(0, 'enrage', 'mighty_rage_potion', 'maul', 'mangle'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: true },
    }),
  },
  {
    id: 'shaman_elemental',
    label: 'Ele Shaman',
    /*
     * 32/10/9, WHICH THIS LINE SAID WAS 38/13 FOR SEVERAL REFRESHES. Step 0 of
     * `docs/profile-optimisation.md` reads `preset.detail` for the theme's
     * invariants, so a stale split here is the one place it misleads -- and the
     * figure it gave was not even a legal reading of this tree. Derive it from
     * `encode_talent_build.mjs --all` rather than editing this sentence.
     */
    detail: 'Orc, caster, standing target. 32 Elemental / 11 Enhancement / 8 Restoration',
    characterClass: 'shaman',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Ele Shaman',
        race: 'orc',
        characterClass: 'shaman',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...SHAMAN_ELEMENTAL_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * THE MAJOR MANA POTION FOR SPELLBLASTING (round 78): **+35.69 +/- 3.72** at
       * 1 target / 120 s, where this build ends the fight with 1% of its mana
       * spare, and **-9.37 +/- 4.04** at 5 targets / 60 s. The Single Target
       * answer is the larger and wins. At 60 s it was -13.33 (round 27).
       */
      /*
       * ROUND 80: AND SPELLBLASTING AS THE SECONDARY POTION. The two share one
       * cooldown; the Single Target list drinks Spellblasting only in the last
       * 30 s (so never, at 120 s, where the mana potion fires first) and the
       * Multi Target list at the pull: +17.10 at 5 targets, +51.21 at 8, +2.89
       * at 3.
       */
      consumables: {
        ...casterConsumables('school_nature'),
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_spellblasting_potion',
      },
      /*
       * THE ONE OPENER WHOSE CAST IS NOT LAST. Lightning Bolt occupies the two
       * seconds before the pull and LANDS at it; Flame Shock is then taken at
       * the pull itself. Both resolve at t=0 and the order here is the order
       * the owner wrote them in.
       *
       * ----------------------------------------------------------------------
       * TWO ACTIONS ADDED, WORTH **+27.5 +/- 5.0** TOGETHER, and both for the
       * same reason: a pre-combat action costs NO GLOBAL COOLDOWN, and this
       * build's global cooldowns are the thing it is short of -- the Convection
       * probe proved it is cast-bound rather than mana-bound.
       *
       *   ELEMENTAL MASTERY  **+13.9** on its own. A three minute cooldown
       *                      opening a fifteen second window, claimed at a 0s
       *                      lead for free. The lead is REAL, so 0s is what
       *                      gives the full fifteen seconds from the pull --
       *                      a longer lead would spend the window before the
       *                      fight and buy back a cooldown that cannot return
       *                      inside a hundred seconds. It keeps its list entry
       *                      as a safety net, which therefore reads 0.00 uses.
       *   SEARING TOTEM      **+11.0** on its own, and it is the ENHANCEMENT
       *                      opener's own line applied here. That profile has
       *                      pre-cast the totem at 1.5s all along and this one
       *                      spent two global cooldowns on a 55 second totem in
       *                      the fight; why the two differed was recorded
       *                      nowhere, and the answer is that it should not.
       *
       * AND THE PAIR IS LESS THAN THE SUM -- 13.9 + 11.0 = 24.9 against a
       * measured 27.5, which is slightly MORE, so they do not compete. Said
       * either way because marginal values normally overlap when both buy the
       * same scarce thing, and here the extra Lightning Bolts the window pays
       * for are what the totem's freed cooldown spends.
       * ----------------------------------------------------------------------
       */
      precombat: [
        // Lightning Bolt is off the opener, by the owner -- which also clears
        // this profile's Gate B failure: Flame Shock at 0s is the one cast.
        ...before(1.5, 'searing_totem'),
        ...before(0, 'lightning_mastery'),
        ...before(0, 'flame_shock'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'shaman_enhancement',
    label: 'Enh Shaman',
    /*
     * THIS LINE WAS WRONG FOR SEVERAL ROUNDS AND IS RIGHT AGAIN BY ACCIDENT,
     * which is worth a sentence rather than a silent edit.
     *
     * It read 19/32 while the tree was **17/34**: the client swap that moved
     * Elemental Fury to tier 25 cost this build five Elemental points, the owner
     * chose where they went, and the split moved with them while the description
     * did not. The Reverberation round has now taken the tree to 19/32, so the
     * stale sentence became true -- and a reader who checks it against the
     * allocation today learns nothing about how long it was wrong.
     *
     * SO DERIVE THE THEME, DO NOT RECALL IT. `encode_talent_build.mjs --all`
     * prints the split and a URL the owner can audit, which is Step 0 of
     * `docs/profile-optimisation.md` and is the only reading that cannot drift.
     */
    detail: 'Orc, two-hander, standing target. 18 Elemental / 31 Enhancement / 2 Restoration',
    characterClass: 'shaman',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Enh Shaman',
        race: 'orc',
        characterClass: 'shaman',
        level: 60,
        combatStyle: 'two_hander',
        stance: 'battle',
      },
      talents: { ...SHAMAN_ENHANCEMENT_TALENTS },
      /*
       * WINDFURY TOTEM IS SELECTED LIKE EVERYTHING ELSE, AND IT PAYS: the
       * owner's 2026-11-11 note lets the imbue and the totem stack, "granting
       * their attacks a chance to activate both".
       */
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * ========================================================================
       * TWO ROWS OVERRIDE THE SHARED HYBRID SELECTION, which is the arrangement
       * the three Paladins already use -- `hybridConsumables` hands all four of
       * its callers `flask_hit_points` and `food_attack_power`, and a preset that
       * wants otherwise says so here rather than moving the shared row under
       * three profiles nobody measured.
       *
       * THE FLASK IS +33.45 +/- 0.24 PAIRED OVER 400 ITERATIONS, which is the
       * largest single thing found on this profile and was never asked before:
       * +1200 Hit Points reaches NOTHING here (`targetAttacks` is false, so
       * health never leaves maximum, and a Shaman has no `D x 10 / H` rage rule
       * for a bigger pool to feed) and +150 Spell Power reaches 26.4% of the
       * damage table. The stat weight predicted 150 x 0.2227 = 33.4.
       *
       * AND SPELL POWER BEATS ATTACK POWER PER POINT ON A 73.5% PHYSICAL BUILD,
       * which reads like a contradiction and is not: attack power sits at 1,965
       * and spell power at 124, so a point of the second is a far larger share
       * of the smaller thing it reaches. It is also why the potion row does not
       * divide -- Spellblasting's +40 Spell Power beats Frenzy's +40 Attack
       * Power by 0.85, measured.
       *
       * THE FOOD IS +0.72 +/- 0.01, the same arithmetic that moved 2H Arms, DW
       * Fury, Venom and the Cat: +20 Strength is 7.91 against +40 Attack Power's
       * 7.19, because a Shaman makes 2 attack power from a point of strength.
       * ========================================================================
       */
      consumables: {
        ...hybridConsumables({
          school: 'school_fire',
          meleeWeaponEffect: true,
          blastedLands: 'blasted_strength',
        }),
        flask: 'flask_spell_power',
        /*
         * ROUND 78, AT 120 s WHERE THIS BUILD ENDS WITH 1% OF ITS MANA SPARE:
         * the Major Mana Potion for Spellblasting **+23.27 +/- 4.40** (and
         * **-11.87 +/- 3.09** at 5 targets / 60 s -- the Single Target answer
         * is the larger); +25 Intellect for +25 Strength **+8.01 / +4.34**;
         * +28 Spell Power food for +20 Strength **+1.72 / +8.30**.
         */
        potion: 'major_mana_potion',
        // Round 80: Spellblasting secondary -- last 30 s on one target, at the
        // pull from five targets up (+11.52 at 5, +34.71 at 8, -11.99 at 3).
        potion_secondary: 'secondary_major_spellblasting_potion',
        blasted_lands: 'blasted_intellect',
        food: 'food_spell_power',
        // +1% spell crit and +36 spell power on the main hand, by the owner
        // (round 37) -- the caster half of the row, where it was melee crit.
        weapon_effect_main_hand: 'weapon_spell_crit_main_hand',
      },
      /*
       * ========================================================================
       * THE OWNER'S THREE LINES, PLUS ONE ADDITION WORTH **+12.71 +/- 3.00**
       * paired over 5000 iterations -- declared separately in
       * `tests/profiles/precombatOpeners.test.ts` so a reader can tell whose
       * decision each line is.
       *
       * RAGE OF THE FARSEER PASSES GATE B TRIVIALLY: its `onCast` applies an
       * aura and calls `dealDamage` never, so it is not a damaging action and the
       * at-most-one rule does not reach it. A 0s lead on an instant is the
       * safest edit available -- it cannot fail B2 either.
       *
       * WHAT IT BUYS IS THE GLOBAL COOLDOWN, which `abilities/shaman.ts`
       * deliberately leaves it paying: the capture says "Instant" and says
       * nothing about the GCD, and guessing it off would be free uptime nobody
       * granted. Pre-combat mode skips the GCD the action would start, so the
       * whole 25 second window arrives for nothing -- and the cooldown is 180
       * seconds, three times the fight, so nothing is lost at the other end.
       *
       * ------------------------------------------------------------------------
       * AND IT MEASURED **-4.79, NOISE** EARLIER IN THIS SAME ROUND, which is
       * the knock-on the loop exists for rather than a contradiction.
       *
       * Before the talent and flask changes this list made about 33 casts in a
       * 60 second fight and had global cooldowns to spare, so a saved one bought
       * nothing -- which is the retraction `docs/profile-optimisation.md`
       * records in the other direction. Reverberation's two extra shock charges
       * took Earth Shock from 5.90 casts to 7.60 and Fire Nova to 9.40, and a
       * GCD that was free became worth something. **A figure can go stale inside
       * the round that produced it.**
       * ========================================================================
       */
      precombat: [
        // WINDFURY again, by the owner's 2026-11-11 ruling (round 93): the
        // imbue now stacks with Windfury Totem. Round 37 had chosen
        // Flametongue; the swap measured -7.08 +/- 5.68 at 60 s and
        // +11.23 +/- 3.40 at 180 s over 1500 paired fights.
        ...before(3, 'windfury_weapon'),
        ...before(1.5, 'searing_totem'),
        ...before(0, 'flame_shock'),
        ...before(0, 'rage_of_the_farseer'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * SPELLHANCE, THE OWNER'S SAVED 3-TARGET BUILD (round 82): their "1308
     * spellhance" file, an Elemental-majority Shaman swinging a two-handed
     * caster staff. The lists are in `ownerLists.ts`. THE STAFF IS AN E65
     * TEMPLATE STAFF by the owner's choice -- the file held Premier High
     * Warlord's War Staff, a real item, and presets wear template gear only.
     * ADDED: the Secondary Potion (Spellblasting, in the last 30 s).
     * ==================================================================
     */
    id: 'shaman_spellhance',
    label: 'Spellhance',
    detail: 'Orc, two-handed caster staff, standing target. 29 Elemental / 22 Enhancement',
    characterClass: 'shaman',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Spellhance',
        race: 'orc',
        characterClass: 'shaman',
        level: 60,
        combatStyle: 'two_hander',
        stance: 'battle',
      },
      talents: {
        concussion: 5, convection: 2, reverberation: 2, elemental_devastation: 3, elemental_alacrity: 3,
        // Lava Burst's point to Call of Thunder in its slot (1.60.1.70755, ours).
        call_of_flame: 3, elemental_focus: 1, trial_by_fire: 2, call_of_thunder: 1, lightning_overload: 3,
        elemental_fury: 4, thundering_strikes: 5, ancestral_knowledge: 3, mental_dexterity: 3,
        elemental_weapons: 3, shamanistic_focus: 1, flurry: 4, stormstrike: 1, mental_quickness: 2,
      },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        flask: 'flask_spell_power',
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_spellblasting_potion',
        other: 'demonic_rune',
        weapon_effect_main_hand: 'weapon_spell_crit_main_hand',
        strength: 'elixir_strength',
        agility: 'elixir_agility',
        attack_power: 'elixir_attack_power',
        blasted_lands: 'blasted_strength',
        mana_regen: 'mana_regen_12',
        hit_points: 'hit_points_120',
        armor: 'armor_450',
        spell_power: 'spell_power_35',
        school_spell_power: 'school_fire',
        food: 'food_spell_power',
      },
      rotation: { source: 'custom', name: SPELLHANCE_SINGLE.name, entries: [...SPELLHANCE_SINGLE.entries] },
      precombat: [...SPELLHANCE_PRECOMBAT],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'mage_frostfire',
    label: 'Frostfire',
    detail: 'Troll, caster, standing target. 29 Fire / 22 Frost',
    characterClass: 'mage',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Frostfire Mage',
        // Troll (round 80, Horde and Windshaper only): best weighted, +5.8 over Human with the round 80 build (t1 -11.1, t8 +67.4); Windshaper +4.3 (t1 +0.4), Orc -3.6, Undead -17.1.
        race: 'troll',
        characterClass: 'mage',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...MAGE_FROSTFIRE_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      // The Major Mana Potion in place of Spellblasting (round 78): -12.13 +/- 5.14 at a 120s single target fight, +112.6 at 5 targets/60s, where this build runs dry.
      // Round 80: Spellblasting as the Secondary Potion, drunk in the last 30s when the mana potion was not needed -- see MAGE_FROSTFIRE.
      consumables: {
        ...casterConsumables('school_fire'),
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_spellblasting_potion',
      },
      /*
       * ==================================================================
       * THE OWNER'S OPENER, AND NOTHING ELSE -- A PRE-PULL SCORCH REVERTED
       * FOR **-25.90 +/- 9.70** OVER 400 PAIRED ITERATIONS.
       *
       * **THE RULING: "Once you deal damage or finish casting a damaging
       * ability combat has started."** So a pre-combat list may finish AT
       * MOST ONE damaging ability, and it must finish at exactly t=0.
       *
       *   mage_armor       4.0s   not damaging, free at any lead
       *   frostfire_bolt   2.5s   DAMAGING, finishes -0.049s   the pull
       *   scorch           1.5s   DAMAGING, finishes -0.029s   REMOVED
       *
       * Both deficits are the haste artefact on a lead written as the
       * spell's declared cast time, which is not a violation to fix.
       * **B1 is the violation: there were two damaging casts**, so the
       * Scorch dealt its damage and put a Fire Vulnerability stack on the
       * boss before the clock started, and the +25.1 it was credited with
       * was bought with a fight that had already begun.
       *
       * THIS IS THE ARCANE MAGE'S FAILURE A SECOND TIME, in a profile
       * `docs/profile-optimisation.md`'s Appendix A had already flagged as
       * failing -- audited, written down, and still shipped. Nothing in the
       * engine enforces the rule, no fight reveals it, and `USES=1` prints
       * an illegal opener as cheerfully as a legal one.
       *
       * AND THE LEGAL DESIGN SPACE HERE IS EMPTY, which is why nothing
       * replaces it. An addition has to be a NON-damaging action, and this
       * build's only non-damaging castables are Mage Armor (already here),
       * Evocation (a channel, refused outright) and two things that are
       * ALREADY off the global cooldown -- the Spellblasting potion and the
       * Gnome racial. **Pre-casting is only worth the global cooldown it
       * saves**, and both were measured at a 0s lead: each ran a
       * BIT-IDENTICAL fight to this opener. That is the retracted Arcane
       * Power figure's lesson, measured rather than asserted.
       *
       * THE MAGE ARMOR LEAD IS LEFT ALONE. Moving it to 0s is **+0.49**
       * against an interval of 9.70, and REMOVING it was -26.2 -- so the
       * buff is load-bearing and its lead is not.
       * ==================================================================
       */
      /*
       * ICE BARRIER AT T-10 WAS THE OWNER'S (round 55) AND IS GONE: at
       * 1.60.1.70707 it is a talent this build does not take, and the owner
       * ruled that only a build taking it gets its Frost damage.
       */
      precombat: [
        ...before(4, 'mage_armor'),
        ...before(2.5, 'frostfire_bolt'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'mage_arcane',
    label: 'Arcane',
    detail: 'Troll, caster, standing target. 32 Arcane / 16 Fire / 3 Frost',
    characterClass: 'mage',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Arcane Mage',
        // Troll (round 80, Horde and Windshaper only): +8.1 weighted over High Order Skyborne with Berserking inside Arcane Power -- t1 -12.6, t8 +85.9. Windshaper -4.0, Orc -11.0, Undead -29.4.
        race: 'troll',
        characterClass: 'mage',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...MAGE_ARCANE_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      // The Major Mana Potion in place of Spellblasting (round 78): +11.30 +/- 3.40 at a 120s single target fight (1000 paired), -6.2 at 5 targets/60s.
      // Round 80: Spellblasting back as the Secondary Potion, drunk in the last 30s when the mana potion was not needed -- see MAGE_ARCANE.
      consumables: {
        ...casterConsumables('school_arcane'),
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_spellblasting_potion',
      },
      /*
       * ========================================================================
       * THE OPENER IS THE OWNER'S OWN TWO LINES PLUS ONE FREE WINDOW, AND THAT
       * IS A GATE RATHER THAN A MEASUREMENT.
       *
       * **THE RULING: "Once you deal damage or finish casting a damaging
       * ability combat has started."** So a pre-combat list may finish AT MOST
       * ONE damaging ability and it must finish at exactly t=0 -- that cast is
       * the pull. This list is:
       *
       *   mage_armor    instant at t-3     the owner's line. Deals nothing
       *   arcane_blast  t-1.5 -> t0        the owner's line. THE one damaging
       *                                    cast, and it IS the pull
       *   arcane_power  instant at t0      deals nothing; a 15s window claimed
       *                                    for no global cooldown (+24.9)
       *
       * ------------------------------------------------------------------------
       * **WHAT WAS HERE BEFORE DEALT ABOUT 1,200 TO 1,400 DAMAGE BEFORE THE
       * CLOCK STARTED, AND ITS +95.9 IS VOID.** A Pyroblast finishing at t-7.5
       * and three Arcane Blasts finishing at t-6, t-4.5 and t-3, for a
       * four-stack spell-power ramp bought for no global cooldown. Reverting it
       * costs **-96.5 +/- 9.4** over 600 paired iterations -- measured by
       * restoring it as a variant rather than by subtracting two figures taken
       * at different iteration counts. That is the honest price of the ruling
       * and not a regression: the build never legally had it.
       *
       * AND THE OWNER'S OWN SINGLE BLAST IS WORTH **+23.6 +/- 9.8** against no
       * damaging cast at all, so the pull being a real spell is most of what a
       * legal opener can buy here.
       *
       * **AND NOTHING IN THE ENGINE WOULD HAVE CAUGHT IT.** `runPrecombat`
       * resolves every action at timestamp zero, so the damage, the procs and
       * the auras all arrive free -- there is no zero anywhere to notice, the
       * suite was green at 3731, CI passed on Node 20 and 22, and `USES=1`
       * printed the illegal opener as cheerfully as this one. It passed a
       * self-authored OVERLAP check too, which is the instructive part: a
       * sequence can be perfectly non-overlapping and still deal damage four
       * times before the pull. **Finding a constraint was mistaken for finding
       * the constraint.** The gate is arithmetic on the declared leads and is
       * written down in docs/profile-optimisation.md as Gate B.
       *
       * ------------------------------------------------------------------------
       * **THE 0.029s IS THE OWNER'S TRANSCRIPTION MEETING HASTE, NOT A
       * VIOLATION.** `rewindFor` is `max(0, lead - hastedCastTime)`, and their
       * leads are each spell's DECLARED cast time -- so a 1.5s lead on an Arcane
       * Blast hasted to 1.471s finishes 29ms before the pull. Recorded rather
       * than "fixed", because the line is theirs; what may never happen is
       * ADDING a line that relies on that gap.
       *
       * ------------------------------------------------------------------------
       * **AND THE OPENER'S DESIGN SPACE UNDER THE GATE IS ALMOST EMPTY**, which
       * is worth stating so nobody re-derives it: one damaging cast, so it is
       * Arcane Blast OR Pyroblast and not both; a channel is refused outright,
       * so Arcane Missiles and Evocation cannot go here at all; and everything
       * else that may be added is a non-damaging instant at any lead. That
       * leaves Arcane Power, Presence of Mind, Eureka and the potion as the only
       * candidates, and only Arcane Power is worth anything -- see
       * `tools/arcaneVariants.ts`, group `arcGate`.
       * ========================================================================
       */
      precombat: [
        ...before(3, 'mage_armor'),
        ...before(1.5, 'arcane_blast'),
        // Arcane Power is off the opener: it is a step of the cooldown stack.
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'mage_fire',
    label: 'Fire',
    detail: 'Troll, caster, standing target. 12 Arcane / 36 Fire / 3 Frost',
    characterClass: 'mage',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Fire Mage',
        // Troll (round 80, Horde and Windshaper only), Berserking inside Combustion: +2.8 +/- 3.0 weighted over High Order Skyborne at 1000 paired fights (t1 -9.7, t8 +47.9); Windshaper -0.6, Orc and Undead lose more.
        race: 'troll',
        characterClass: 'mage',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...MAGE_FIRE_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      // Round 80: Spellblasting stays primary (drunk with Combustion); the Major Mana Potion is the Secondary, under 30% mana if the potion cooldown is free.
      consumables: { ...casterConsumables('school_fire'), potion_secondary: 'secondary_major_mana_potion' },
      /*
       * ========================================================================
       * THE PRE-PULL SCORCH IS GONE, AT A COST OF **-24.23 +/- 4.29**, AND IT
       * WAS NOT A CHOICE.
       *
       * THE OWNER'S RULING: "Once you deal damage or finish casting a damaging
       * ability combat has started." So a pre-combat list may finish AT MOST
       * ONE damaging ability and it must finish at exactly t=0 -- that cast is
       * the pull. This opener finished TWO: their own `fireball` at a 3s lead,
       * and a `scorch` at 1.5s that this project added and recorded here at
       * +15.2 +/- 10.2.
       *
       * NOTHING IN THE ENGINE ENFORCES IT AND NO FIGHT REVEALS IT.
       * `runPrecombat` resolves every action at timestamp zero, so the damage,
       * the procs and the auras all arrive free; there is no zero anywhere to
       * notice, the suite stays green, and `USES=1` printed it as cheerfully as
       * a legal opener. `docs/profile-optimisation.md` Appendix A had it as one
       * of three profiles still failing Gate B.
       *
       * WHAT THE REVERT ACTUALLY COST IS LESS THAN THAT FIGURE, because the
       * round recovered most of it legally: the whole package measures **-3.57
       * +/- 4.83 against the illegal build**, which is noise. See HANDOVER.md.
       *
       * THE OWNER'S TWO LINES ARE UNTOUCHED, which is what
       * `tests/profiles/precombatOpeners.test.ts` asserts: an optimisation may
       * ADD to their opener and may not reorder or replace it. This round
       * removed only the addition.
       *
       * AND THE OPENER HAS NOTHING LEFT TO ADD, WHICH THE COMBUSTION RULING
       * MADE MUCH MORE TRUE RATHER THAN LESS.
       *
       * A pre-cast is worth only the global cooldown it saves, so anything
       * already off the GCD is not a candidate -- which ruled out the potion,
       * the Demonic Rune and Eureka, and now rules out **Combustion**, the one
       * candidate that was left. The owner has ruled it off the global
       * cooldown, so a pre-cast of it saves nothing and only pays the cost.
       *
       * AND THE COST IS LARGE. It measured **-4.69 +/- 10.91** (noise) while
       * Combustion paid a GCD and **-36.38 +/- 5.52 (real)** once it stopped.
       * The window is spent by four Fire crits rather than by a clock, and a
       * three-minute cooldown pre-cast at t=0 can never be reached again inside
       * a one-minute fight -- so the whole window is burned on a target with
       * ZERO Fire Vulnerability stacks instead of at the five-stack cap about
       * eight seconds in.
       *
       * THIS IS THE RETRACTED ARCANE POWER FIGURE POINTING THE OTHER WAY.
       * There, +24.9 for a pre-cast turned out to be mostly a global cooldown
       * the ability should never have paid, and once the flag was fixed the
       * pre-cast was worth nothing. Here the same fix took a pre-cast from
       * "noise" to a clear loss. **Check the GCD flag before pricing a
       * pre-cast**, in both directions.
       *
       * REMOVING THE OWNER'S OWN `fireball` IS **-42.68 +/- 10.93**, which is
       * what that line is worth and is here so nobody prices the opener by
       * removing it.
       * ========================================================================
       */
      /*
       * ROUND 51: FIRE BLAST AT T-0, by the owner -- "use Fire Blast in the
       * pre-combat APL at T-0. And then drop the conditional use in the APL.
       * Just use it on cooldown with no conditions."
       *
       * IT IS A SECOND DAMAGING ACTION AT THE PULL, beside the Fireball that
       * finishes there, and Gate B says an opener may finish ONE. The gate is
       * the owner's ruling and so is this line, and the later, more specific
       * instruction is the one implemented. Both land at t=0, so nothing is
       * dealt before the clock starts -- which is the half of Gate B that
       * this does not touch. Recorded in Appendix A rather than hidden.
       */
      precombat: [
        ...before(4.5, 'mage_armor'),
        ...before(3, 'fireball'),
        ...before(0, 'fire_blast'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'pally_ret',
    label: 'Seal Twist Ret',
    detail: 'Undead, two-hander, standing target. 13 Holy / 38 Retribution',
    characterClass: 'paladin',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Seal Twist Ret',
        // UNDEAD SINCE ROUND 80: the only race a Paladin may be under the round 79 rule.
        race: 'undead',
        characterClass: 'paladin',
        level: 60,
        combatStyle: 'two_hander',
        stance: 'battle',
      },
      talents: { ...PALADIN_RETRIBUTION_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * ======================================================================
       * THE SPELL POWER FLASK AND THE SPELL POWER FOOD, BOTH THE OWNER'S, AND
       * BOTH AS OVERRIDES RATHER THAN AS AN EDIT TO `hybridConsumables`.
       *
       * THE ROW SERVES FOUR BUILDS -- this one, the Shockadin, the Protection
       * Paladin and the Enhancement Shaman -- and the owner has now named
       * three of them with TWO DIFFERENT ANSWERS: Retribution and the Shockadin
       * take the Spell Power flask, and the Protection Paladin was given the
       * FOOD and not the flask. So no edit to the shared row satisfies the
       * rulings that exist, which is the same arithmetic that settled
       * `STRENGTH_CONSUMABLES` and is a fact about the SHAPE rather than a
       * reading of any one sentence.
       *
       * THE FLASK IS A REAL TRADE AND NOT A STRICT UPGRADE. +1200 Hit Points
       * against +150 Spell Power: this profile is 54% Holy by measured share,
       * so the spell power reaches rather more than half of what it does, and
       * the hit points reach a build that is never attacked. For the
       * PROTECTION Paladin the hit points reach a build that IS attacked,
       * which is the obvious reason the owner named its food and not its
       * flask -- recorded as the likely reason and not as an inference acted
       * on. A ruling covers what it says.
       * ======================================================================
       */
      consumables: {
        ...hybridConsumables({
          school: 'school_holy',
          meleeWeaponEffect: true,
          blastedLands: 'blasted_strength',
        }),
        flask: 'flask_spell_power',
        food: 'food_spell_power',
        /*
         * THE MAJOR MANA POTION, NOT SPELLBLASTING (round 78). At 120 s this
         * build ends the fight with 0.8% of its mana spare -- Consecration and
         * the twist's two seals are its three biggest bills -- so 2,250 mana
         * buys more than forty spell power for fifteen seconds: +42.45 +/-
         * 6.18 at 120 s, and +0.96 +/- 3.81 (noise) at 5 targets / 60 s.
         */
        potion: 'major_mana_potion',
        /*
         * ROUND 80: SPELLBLASTING AS THE SECONDARY. The list drinks it only in
         * the last 30 s of a single-target fight -- never, at 120 s, because
         * the mana potion takes the shared cooldown first -- and at the pull in
         * the Multi Target list, +17.00 +/- 0.15 at 8 targets / 30 s.
         */
        potion_secondary: 'secondary_major_spellblasting_potion',
      },
      /*
       * TWO SEALS IN SEQUENCE, WHICH IS THE SEAL TWIST OPENED BEFORE THE PULL.
       * Seal of Righteousness at 3s and Seal of Command at 1.5s means the
       * character pulls with Command up and Righteousness spent -- which is
       * the state the twist cycle expects to find, and the reason the list had
       * no entry point of its own when both seals were gated on each other.
       */
      precombat: [
        /*
         * SEAL OF RIGHTEOUSNESS LAST, so the fight opens under it: the Seal
         * Twist cycle is three attacks under Righteousness, then one under
         * Command (1.60.1.70707). The owner's opener had the two the other way
         * round, for the cycle that started under Command.
         */
        ...before(3, 'seal_of_command'),
        ...before(1.5, 'seal_of_righteousness'),
        ...before(0, 'judgement'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'pally_shockadin_2h',
    label: 'Shockadin 2H',
    detail: 'Undead, fast 2H mace, standing target. 23 Holy / 28 Retribution',
    characterClass: 'paladin',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Shockadin 2H',
        // UNDEAD SINCE ROUND 80: the only race a Paladin may be under the round 79 rule.
        race: 'undead',
        characterClass: 'paladin',
        level: 60,
        /*
         * THE FIELD THAT MAKES THIS A DIFFERENT CHARACTER FROM THE ROW ABOVE,
         * and it agrees with the gear rather than overriding it: this profile's
         * benchmark set contains the fast two-hander and NO one-hander and NO
         * shield, because the owner ruled that holding one excludes the other
         * -- "You cannot ever have the stats of both active. It's one or the
         * other." See `equipExclusive`, which is that ruling where the planner
         * enforces it.
         */
        combatStyle: 'two_hander',
        stance: 'battle',
      },
      talents: { ...PALADIN_SHOCKADIN_2H_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        ...hybridConsumables({
          school: 'school_holy',
          /*
           * THE SPELL-CRIT STONE ON BOTH ROWS, measured rather than assumed on
           * each: the melee option costs **-10.2** here and **-10.4** on the
           * shield build. A two-hander and a one-hander-plus-shield are each
           * ONE swinging weapon, so `ConsumableCategory.perWeapon` pays the
           * same once either way and the hands do not divide this row.
           */
          meleeWeaponEffect: false,
          blastedLands: 'blasted_intellect',
        }),
        flask: 'flask_spell_power',
        food: 'food_spell_power',
        // Frost Oil on the main hand, by the owner.
        weapon_effect_main_hand: 'frost_oil_main_hand',
        /*
         * ROUND 80: THE MANA POTION AS THE SECONDARY, a safety net under 20%
         * mana that a 120 s fight never reaches. What it changes is WHEN the
         * primary is drunk: the list holds Spellblasting for the last 45 s.
         */
        potion_secondary: 'secondary_major_mana_potion',
      },
      precombat: [
        ...before(1.5, 'seal_of_righteousness'),
        ...before(0, 'judgement'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'prot_pally',
    label: 'Prot Pally',
    detail: 'Undead, 1H and shield, target swings back. 36 Protection',
    characterClass: 'paladin',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Prot Pally',
        // UNDEAD SINCE ROUND 80: the only race a Paladin may be under the round 79 rule.
        race: 'undead',
        characterClass: 'paladin',
        level: 60,
        combatStyle: 'one_hand_shield',
        stance: 'battle',
      },
      talents: { ...PALADIN_PROTECTION_TALENTS },
      raidBuffs: [...TANK_RAID_BUFFS],
      /*
       * THE HEALTHSTONE RATHER THAN THE RUNE, which is the one place a hybrid
       * row is overridden and the reason is the same one that makes this
       * profile different from the other three: it is HIT BACK. Health is the
       * pool it empties, and the Rune is never drunk by it at all -- where the
       * Healthstone fires 0.96 times a fight and takes deaths 8.54 to 8.31,
       * the biggest survival figure any Other candidate produced here.
       *
       * IT COSTS 2.0 DPS TO DO THAT, which is the right trade for a build whose
       * figure of merit is a death count and the reason the DPS table is the
       * wrong measure for this row -- the same thing already recorded about the
       * tanks' enchants being dodge and defense skill.
       */
      /*
       * AND THE SPELL POWER FOOD, WITHOUT THE SPELL POWER FLASK, which is what
       * the owner named for this profile and is the one asymmetry in the three
       * Paladin rows. The other two took both. +1200 Hit Points is worth
       * something here that it is worth nowhere else in the row -- this is the
       * build that is HIT BACK -- so the asymmetry reads as deliberate, and it
       * is applied exactly as stated either way.
       */
      consumables: {
        ...hybridConsumables({
          school: 'school_holy',
          meleeWeaponEffect: false,
          blastedLands: 'blasted_strength',
        }),
        food: 'food_spell_power',
        other: 'healthstone',
        /*
         * ROUND 78: THIS TANK IS MANA-BOUND AT 120 s, so the mana potion
         * (+62.31 +/- 5.93 TPS, deaths -0.16) and +25 Intellect (+22.63 +/-
         * 4.96, deaths -0.11) both buy threat without costing survival.
         */
        potion: 'major_mana_potion',
        // Round 80: drunk at the pull in the Multi Target list, +8.8 to +28.4 TPS.
        potion_secondary: 'secondary_major_spellblasting_potion',
        blasted_lands: 'blasted_intellect',
      },
      precombat: [
        ...before(4.5, 'righteous_fury'),
        // Seal of Fury since round 90, the owner's: its absorb is a tank's seal.
        ...before(3, 'seal_of_fury'),
        ...before(1.5, 'holy_shield'),
        ...before(0, 'judgement'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: true },
    }),
  },
  {
    id: 'protribution',
    label: 'Protribution',
    detail: 'Undead, 1H and shield, target swings back. 21 Protection / 30 Retribution',
    characterClass: 'paladin',
    /*
     * PROT PALLY WITH A RETRIBUTION TREE, by the owner's word -- "to the maximum
     * extent possible copy from the Prot Pally profile with the exception of the
     * talent tree." So it DERIVES from that preset and states only the name and
     * the tree, the arrangement Fury Prot uses with Prot Warr: race, gear,
     * enchants, raid buffs, consumables, opener and encounter all come from the
     * Prot Pally build, and a change to any of them reaches this one too.
     *
     * THE LIST IS THE PROTECTION ONE, by dispatch rather than by declaration:
     * `paladinRotation` sends any build holding Holy Shield there. Entries for
     * talents this tree skips -- Reckoning, Iron Creed, Shieldsworn -- are
     * skipped in silence, which is what lets one list serve both builds.
     */
    build: () => {
      const prot = PRESETS_BY_ID.get('prot_pally')!.build();
      return {
        ...prot,
        character: { ...prot.character, name: 'Protribution' },
        talents: { ...PALADIN_PROTRIBUTION_TALENTS },
      };
    },
  },
  {
    id: 'bm_hunter',
    label: 'BM Hunter',
    detail: 'Orc, bow and a Cat, standing target. 31 Beast Mastery',
    characterClass: 'hunter',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'BM Hunter',
        /*
         * ORC SINCE ROUND 80 (High Order Skyborne in round 78, an Alliance race
         * the owner's round 79 rule no longer allows). Priced on the weighted
         * score, 600 paired fights a column, against High Order Skyborne:
         * Orc -2.8, Troll -2.8, Windshaper Skyborne -5.4, Tauren about -31.
         * Orc and Troll tie; Orc is the one that does not give up the single
         * target fight (-3.8 against Troll's -20.2), and Command's +5% pet
         * damage is the reason the Orc holds it.
         */
        race: 'orc',
        characterClass: 'hunter',
        level: 60,
        combatStyle: 'ranged',
        stance: 'battle',
        petFamily: 'cat',
      },
      talents: { ...HUNTER_BEAST_MASTERY_TALENTS },
      // Grace of Air rather than Windfury: a bow has no main-hand use.
      // See `RANGED_HUNTER_RAID_BUFFS`.
      raidBuffs: [...PRESET_RAID_BUFFS],
      // Round 80: + a Secondary Major Mana Potion, gated in the list (+1.1).
      consumables: { ...RANGED_HUNTER_CONSUMABLES, potion_secondary: 'secondary_major_mana_potion' },
      precombat: [
        ...before(5, 'hunters_mark'),
        ...before(3.5, 'aspect_of_the_hawk'),
        ...before(2, 'aimed_shot'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'lw_ranged',
    label: 'LW Ranged',
    detail: 'Troll, bow, no pet, standing target. 41 Marksmanship',
    characterClass: 'hunter',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'LW Ranged',
        // TROLL SINCE ROUND 80 (High Order Skyborne in round 78, no longer
        // allowed). On the weighted score with this round's tree, 600 paired
        // fights a column: Troll +7.5 over High Order Skyborne, Orc -2.9,
        // Windshaper Skyborne -5.8, Tauren about -31. Berserking rides the
        // cooldown stack.
        race: 'troll',
        characterClass: 'hunter',
        level: 60,
        combatStyle: 'ranged',
        stance: 'battle',
      },
      talents: { ...HUNTER_LONE_WOLF_RANGED_TALENTS },
      // Grace of Air rather than Windfury: a bow has no main-hand use.
      // See `RANGED_HUNTER_RAID_BUFFS`.
      raidBuffs: [...PRESET_RAID_BUFFS],
      // ROUND 78 took Blasted Lands +25 INTELLECT (+9.0 at 120 s, one target).
      // Round 80 scores the weighted fights, where agility wins.
      // Round 80: + a Secondary Major Mana Potion, gated in the list (+1.5).
      // Round 80: Blasted Lands back to +25 AGILITY (+9.3 weighted alone; the
      // round 78 intellect choice was a one-target, 120 s answer).
      consumables: {
        ...RANGED_HUNTER_CONSUMABLES,
        potion_secondary: 'secondary_major_mana_potion',
      },
      precombat: [
        ...before(7, 'hunters_mark'),
        ...before(5.5, 'aspect_of_the_hawk'),
        // AIMED SHOT AT 2s, where Sniper Shot was at 4s -- the owner's round 37.
        ...before(2, 'aimed_shot'),
        // ROUND 80 ADDITION: Serpent Sting at 0s, a pure DoT whose first tick
        // lands after the pull (Gate B), so the Aimed Shot is still the one
        // damaging action. Part of the +32.9 weighted with the agility rows;
        // +29.3 with Blasted Lands alone against +9.3 without it.
        ...before(0, 'serpent_sting'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'lw_melee',
    label: 'LW Melee',
    detail: 'Orc, dual wield, no pet, standing target. 31 Survival',
    characterClass: 'hunter',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'LW Melee',
        race: 'orc',
        characterClass: 'hunter',
        level: 60,
        /*
         * DUAL WIELD, on the ruleset owner's instruction, and it is the fifth
         * of the five settings a build has to agree on. The style decides which
         * slots auto-attack, which weapon set is legal, and -- through
         * Predator's Edge -- what a talent this build already took is worth.
         */
        combatStyle: 'dual_wield',
        stance: 'battle',
      },
      talents: { ...HUNTER_LONE_WOLF_MELEE_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      // A melee Hunter HAS a mana pool, so it takes the Rune where a Rogue on
      // the same row takes Thistle Tea -- which is Rogue-and-Druid only. It
      // fires 0.00 times at sixty seconds on both, and is kept for the reason
      // every rarely-fired safety net here is kept. See `casterConsumables`.
      consumables: {
        ...AGILITY_CONSUMABLES,
        mana_regen: 'mana_regen_12',
        other: 'demonic_rune',
        // Round 80: the Secondary Potion row. Gated under 50% mana past the
        // first minute; this build never gets there, so it measures 0.0.
        potion_secondary: 'secondary_major_mana_potion',
        // Round 80: +20 Agility food (was +40 Attack Power), with the main
        // hand +15 Agility enchant. See `presetEnchants.ts`.
        food: 'food_agility',
      },
      /*
       * ======================================================================
       * "QUEUE RAPTOR STRIKE + CAST MONGOOSE BITE", AND ONLY THE FIRST HALF IS
       * POSSIBLE.
       *
       * Raptor Strike is on-next-swing, so `castAbility` ARMS it -- paid for
       * now, delivered by the first swing that lands -- which is exactly what
       * the owner's word "queue" describes, and it is the distinction they drew
       * between the two halves of this line.
       *
       * AND MONGOOSE BITE WAS REPLACED BY STRIDER KICK, WHICH IS THE OWNER'S
       * ANSWER TO A PROBLEM THE OPENER GUARD FOUND.
       *
       * Their line was "queue Raptor Strike + cast Mongoose Bite", and Mongoose
       * Bite "can only be performed after you dodge" -- nothing attacks a
       * Hunter here, so its only route is EXPOSE PREY, the Survival talent this
       * build takes at 2/2: "your attacks against targets with Hunter's Mark
       * have a 10% chance to activate your Mongoose Bite". **Before the pull no
       * attack has landed, so the window cannot be open**, and the pre-combat
       * cast was refused and skipped in silence. `precombatOpeners.test.ts`
       * caught it the first time it ran; the owner: "good catch. Replace
       * Mongoose Bite with Strider kick instead for those pre-combat
       * instances."
       *
       * STRIDER KICK HAS NO GATE AT ALL -- 100% melee weapon damage, instant,
       * free, an eight second cooldown -- so it simply happens. Mongoose Bite
       * keeps its list entry and still fires when the proc lands; what it
       * cannot do is open.
       * ======================================================================
       */
      precombat: [
        ...before(3, 'hunters_mark'),
        ...before(1.5, 'aspect_of_the_beast'),
        ...before(0, 'raptor_strike', 'strider_kick'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'hawk_melee',
    label: 'Hawk Melee',
    detail: 'Orc, dual wield, no pet, two hawks, standing target. 16 Beast Mastery',
    characterClass: 'hunter',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Hawk Melee',
        race: 'orc',
        characterClass: 'hunter',
        level: 60,
        // Every setting is LW Melee's. The TALENTS are the whole difference.
        combatStyle: 'dual_wield',
        stance: 'battle',
        /*
         * NO `petFamily`, and that is correct rather than an omission: this
         * build takes Lone Wolf, so `bringsPet` is false and `petFor` never
         * reaches its Cat fallback. Naming a family here would be inert and
         * would read as a pet build -- which is what the first version of this
         * profile was, before the owner's two allocations were measured
         * against each other.
         */
      },
      talents: { ...HUNTER_HAWK_MELEE_TALENTS },
      // Everything below is LW Melee's, on the owner's instruction that race,
      // gear, raid buffs and consumables are the same.
      raidBuffs: [...PRESET_RAID_BUFFS],
      // A melee Hunter HAS a mana pool, so it takes the Rune where a Rogue on
      // the same row takes Thistle Tea -- which is Rogue-and-Druid only. It
      // fires 0.00 times at sixty seconds on both, and is kept for the reason
      // every rarely-fired safety net here is kept. See `casterConsumables`.
      consumables: {
        ...AGILITY_CONSUMABLES,
        mana_regen: 'mana_regen_12',
        other: 'demonic_rune',
        // Round 80: the Secondary Potion row. Gated under 50% mana past the
        // first minute; this build never gets there, so it measures 0.0.
        potion_secondary: 'secondary_major_mana_potion',
        // Round 80: +20 Agility food (was +40 Attack Power), with the main
        // hand +15 Agility enchant. See `presetEnchants.ts`.
        food: 'food_agility',
      },
      // The same opener as LW Melee, including Strider Kick in Mongoose Bite's
      // place -- the dodge window cannot be open before the pull. See there.
      precombat: [
        ...before(3, 'hunters_mark'),
        ...before(1.5, 'aspect_of_the_beast'),
        ...before(0, 'raptor_strike', 'strider_kick'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * SURVIVAL WEAVE, THE OWNER'S SAVED 3-TARGET BUILD (round 82): their
     * "1658 survival weave" file -- the race, the talents, the consumables,
     * both openers and both lists, the lists in `ownerLists.ts`. It wears the
     * LW Ranged template's gear and enchants, as the file did, under a template
     * row of its own. ADDED to the file: the Secondary Potion (Major Frenzy,
     * in the last 30 s).
     * ==================================================================
     */
    id: 'hunter_survival_weave',
    label: 'Survival Weave',
    detail: 'Orc, bow and a two-handed axe to weave with, no pet. 20 Marksmanship / 31 Survival',
    characterClass: 'hunter',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Survival Weave',
        race: 'orc',
        characterClass: 'hunter',
        level: 60,
        combatStyle: 'ranged',
        stance: 'battle',
      },
      talents: {
        improved_tracking: 5, savage_strikes: 2, deflection: 3, surefooted: 3, clever_traps: 2,
        predator_s_edge: 5, expose_prey: 2, strider_kick: 1, survivalist_s_discipline: 2,
        lightning_reflexes: 5, lacerating_strikes: 1, lethal_attacks: 5, careful_aim: 5,
        improved_stings: 3, lone_wolf: 1, efficiency: 1, trueshot_aura: 1, mortal_shots: 4,
      },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        flask: 'flask_hit_points',
        agility: 'elixir_agility',
        attack_power: 'elixir_attack_power',
        blasted_lands: 'blasted_agility',
        mana_regen: 'mana_regen_12',
        hit_points: 'hit_points_120',
        armor: 'armor_450',
        food: 'food_agility',
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_frenzy_potion',
        other: 'demonic_rune',
      },
      rotation: { source: 'custom', name: SURVIVAL_WEAVE_SINGLE.name, entries: [...SURVIVAL_WEAVE_SINGLE.entries] },
      precombat: [...SURVIVAL_WEAVE_PRECOMBAT],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'warlock_smds',
    label: 'SM/DS',
    detail: 'Troll, caster, Imp sacrificed, standing target. 35 Affliction',
    characterClass: 'warlock',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'SM/DS',
        // Round 80: Troll, the best of the three Horde races a Warlock can be,
        // on the weighted score -- +11.05 +/- 2.20 over the old Human (Orc
        // +2.06, Undead -0.65); Berserking pays at 8 targets in 30s.
        race: 'troll',
        characterClass: 'warlock',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
        // Sacrificed rather than kept: Demonic Sacrifice names which buff.
        petFamily: 'imp',
      },
      talents: { ...WARLOCK_AFFLICTION_TALENTS },
      /*
       * THE SPELLSTONE, BY THE RULESET OWNER'S CHOICE, and the measurement says
       * it was a free choice rather than an obvious one: over thirty batches of
       * ten the two stones were worth +7.3 EACH to this profile, a dead heat.
       *
       * They get there by different routes, which is why the tie is not a
       * coincidence. The Spellstone's 2% haste reaches every cast and its 21
       * Shadow power reaches all of this build's damage; the Firestone's 2%
       * spell crit is school-blind and also reaches all of it, while its 21
       * Fire power reaches none. See `docs/handoff/warlock.md`.
       */
      warlockStone: 'spellstone',
      raidBuffs: [...PRESET_RAID_BUFFS],
      // Round 80: Spellblasting (Primary, at the pull) and the Major Mana
      // Potion (Secondary) -- at 120s the Blast at the pull beats every mana
      // logic tried (-1.6 to -5.9), so the mana potion is the long-fight row.
      consumables: {
        ...casterConsumables('school_shadow'),
        potion_secondary: 'secondary_major_mana_potion',
      },
      /*
       * 2.5 SECONDS IS SHADOW BOLT'S CAST TIME ON THIS BUILD AND NOT ON THE
       * ABILITY, which is the sharpest evidence for how `secondsBefore` reads:
       * the declaration says 3.0 and BANE takes half a second off it. See
       * `PrecombatAction`.
       */
      /*
       * ROUND 78 ADDS FOUR ACTIONS AT 0s, AND THE SHADOW BOLT IS STILL THE PULL.
       * Amplify Curse is off the global cooldown; Bane of Agony, Corruption
       * (instant with Improved Corruption 5/5) and Siphon Life are pure DoTs,
       * whose first tick is after the pull -- Gate B's table makes each legal at
       * a 0s lead, and each saves the global cooldown the list would spend on
       * it: +24.9 at 120s and +94.5 at 5 targets over the same build without.
       */
      precombat: [
        ...before(2.5, 'shadow_bolt'),
        ...before(0, 'amplify_curse', 'bane_of_agony', 'corruption', 'siphon_life'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * SM RUIN, THE OWNER'S SAVED 3-TARGET BUILD (round 82): their "1614 sm
     * ruin" file -- Affliction with Ruin, a Succubus kept out rather than
     * sacrificed, the Spellstone, and Hellfire at several targets. The lists
     * are in `ownerLists.ts`; its Single Target Hellfire is gated to two or
     * more targets by the owner's ruling (675 -> 906 DPS at 1T/120s). ADDED:
     * the Secondary Potion (Spellblasting, in the last 30 s).
     * ==================================================================
     */
    id: 'warlock_sm_ruin',
    label: 'SM Ruin',
    detail: 'Orc, caster, Succubus out, standing target. 30 Affliction / 21 Destruction',
    characterClass: 'warlock',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'SM Ruin',
        race: 'orc',
        characterClass: 'warlock',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
        petFamily: 'imp',
        summonedDemon: 'succubus',
      },
      talents: {
        suppression: 5, amplify_curse: 1, improved_corruption: 5, improved_bane_of_agony: 2, pandemic: 3,
        malevolence: 5, shadow_mastery: 5, improved_shadow_bolt: 2, bane: 5, nightfall: 2, ruin: 5,
        improved_life_tap: 2, aftermath: 5, agonizing_flames: 3, bane_of_havoc: 1,
      },
      warlockStone: 'spellstone',
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        flask: 'flask_spell_power',
        weapon_effect_main_hand: 'weapon_spell_crit_main_hand',
        blasted_lands: 'blasted_intellect',
        mana_regen: 'mana_regen_12',
        hit_points: 'hit_points_120',
        armor: 'armor_450',
        spell_power: 'spell_power_35',
        food: 'food_spell_power',
        school_spell_power: 'school_shadow',
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_spellblasting_potion',
        other: 'demonic_rune',
      },
      rotation: { source: 'custom', name: SM_RUIN_SINGLE.name, entries: [...SM_RUIN_SINGLE.entries] },
      precombat: [...SM_RUIN_PRECOMBAT],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'warlock_firelock',
    label: 'Firelock',
    detail: 'Troll, caster, Succubus sacrificed, standing target. 33 Destruction',
    characterClass: 'warlock',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Firelock',
        // Round 80: Troll on the weighted score, +32.17 +/- 2.70 over the old
        // Human (Undead -2.04, Orc -2.79).
        race: 'troll',
        characterClass: 'warlock',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
        // Sacrificed rather than kept: Demonic Sacrifice names which buff.
        petFamily: 'succubus',
      },
      talents: { ...WARLOCK_DESTRUCTION_TALENTS },
      /*
       * THE FIRESTONE, BY THE RULESET OWNER'S CHOICE, and here the measurement
       * agreed emphatically: +20.0 REAL against the Spellstone's +2.4, inside
       * the interval, over thirty batches of ten.
       *
       * BOTH HALVES LAND ON THIS BUILD, which is the whole of the difference.
       * ~93% of its damage is Fire, so the 21 Fire power reaches nearly all of
       * it and the school-blind crit reaches all of it -- where a Spellstone's
       * 21 Shadow power would reach only Shadowburn.
       */
      warlockStone: 'firestone',
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * THE MAJOR MANA POTION OVER SPELLBLASTING, round 78: at 120s the build
       * Life Taps eleven times, and 2,250 mana is worth more than forty spell
       * power for fifteen seconds -- +11.25 +/- 3.41 at 120s, -5.5 at 5 targets.
       * The Single Target answer wins, per the round's brief. The list's
       * Spellblasting entry is dropped by the selection; the mana potion's own
       * entry, drunk under 30% mana, takes its place.
       */
      // Round 80: the Major Mana Potion (Primary) and Spellblasting (Secondary),
      // and the lists decide: mana under 30% at one target, else the Blast in
      // the last 30s; the Blast at the pull on several targets.
      consumables: {
        ...casterConsumables('school_fire'),
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_spellblasting_potion',
      },
      /*
       * BANE OF AGONY AT 0s IS THIS ROUND'S ADDITION (round 42): a pure DoT
       * deals nothing before the pull, so it is free of Gate B and saves the
       * global cooldown -- +10.30 / +4.46 / +4.71 at 60 / 180 / 300s alone.
       */
      precombat: [
        ...before(2, 'incinerate'),
        ...before(0, 'bane_of_agony'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    // The id keeps its first name, so a saved profile still finds it.
    id: 'warlock_demonology',
    label: 'Fire Demo',
    detail: 'Troll, caster, Imp summoned, Succubus sacrificed, standing target. 31 Demonology',
    characterClass: 'warlock',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Fire Demo',
        // Round 80: Troll on the weighted score, +23.13 +/- 2.49 over the old
        // Human (Orc +3.91 -- Command's +5% Imp damage -- Undead -1.31).
        race: 'troll',
        characterClass: 'warlock',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
        // Sacrificed, and Demonic Pact keeps the sacrifice when the Imp is out.
        petFamily: 'succubus',
        summonedDemon: 'imp',
      },
      talents: { ...WARLOCK_DEMONOLOGY_TALENTS },
      // The Firelock's stone, consumables and raid: the owner's "everything
      // else ... the same as the Firelock profile" -- and round 78 gives both
      // the Major Mana Potion: +14.41 +/- 3.29 here at 120s, -4.5 at 5 targets.
      warlockStone: 'firestone',
      raidBuffs: [...PRESET_RAID_BUFFS],
      // Round 80: Mana (Primary) and Spellblasting (Secondary); see the list.
      consumables: {
        ...casterConsumables('school_fire'),
        potion: 'major_mana_potion',
        potion_secondary: 'secondary_major_spellblasting_potion',
      },
      /*
       * SEARING PAIN IS THE PULL AND BANE OF AGONY GOES OUT WITH IT. The Searing
       * Pain finishes at t=0 and brands the target, so the Imp's first Firebolt
       * already carries a brand charge; it is the one damaging cast, which is
       * what Gate B allows. Bane of Agony at a 0s lead deals nothing before
       * the pull -- its first tick is after it -- and buys the DoT for no
       * global cooldown: +13.88 +/- 4.87 at 60s, noise at 180s and 300s.
       */
      precombat: [
        ...before(1.5, 'searing_pain'),
        ...before(0, 'bane_of_agony'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    id: 'shadow_priest',
    label: 'Shadow',
    detail: 'Troll, caster, Shadowform, standing target. 35 Shadow',
    characterClass: 'priest',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Shadow Priest',
        /*
         * TROLL SINCE ROUND 80 (Human from round 78 is no longer allowed: a
         * Priest may be Undead or Troll). Against Human on the old staff,
         * Undead was -1.22 +/- 2.09 and Troll -4.18 +/- 2.03 on the weighted
         * score; once the staff took Revelation, Troll over Undead is
         * +8.48 +/- 2.25 (800 paired fights a column: +0.1 at one target,
         * +38.3 at eight over 30s), with Berserking at the pull. Holding it
         * 10s, 30s or for five Shadow Weaving stacks all lose to that.
         */
        race: 'troll',
        characterClass: 'priest',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...PRIEST_SHADOW_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      /*
       * THE POTION PAIR (round 80): Spellblasting first, the Major Mana Potion
       * second. They share the potion cooldown and the shared list asks for
       * the mana potion only under 30% mana, so Spellblasting is drunk at the
       * pull; the mana potion is the fall-back for a fight that runs dry, and
       * none measured here does (the build ends a 120s fight with ~5,000 mana
       * spare), so it runs the identical fight.
       */
      consumables: { ...casterConsumables('school_shadow'), potion_secondary: 'secondary_major_mana_potion' },
      /*
       * ==================================================================
       * BOTH DoTs MOVED BEFORE THE PULL, WORTH **+35.5 +/- 4.1** TOGETHER --
       * and **+77.4 +/- 4.7** with the Vampiric Embrace entry removed, which
       * is 9% of the profile and the largest change in the six-profile pass
       * after the Arcane Mage's Missile Barrage rank.
       *
       * Shadow Word: Pain is 20% of this build's damage and Devouring Plague
       * 12.4%, both pure DoTs with nothing to roll at the pull -- so applying
       * them before it costs NO GLOBAL COOLDOWN, where in the fight they cost
       * two. It is the Enhancement Shaman's own Flame Shock line applied to a
       * caster.
       *
       * THE PAIR IS WORTH LESS THAN THE SUM OF ITS HALVES: 26.8 + 26.7 = 53.5
       * against a measured 35.5, because both buy the same scarce thing. The
       * fight only has so many global cooldowns at the pull, and the second
       * DoT moved there is competing with the first for what fills the gap.
       * **Marginal values, not addends** -- which is why the pair was measured
       * as a pair rather than added.
       *
       * AND WITH VAMPIRIC EMBRACE OUT IT GOES SLIGHTLY SUPER-ADDITIVE, 39.5 +
       * 35.5 = 75.0 against 77.4: the freed cooldowns at the pull and the freed
       * cooldowns in the fight are not the same cooldowns.
       *
       * AT A 0s LEAD, so each aura is at full duration when the fight starts.
       * A longer lead would hand the fight a DoT already partly expired, which
       * is the one thing a real lead costs.
       * ==================================================================
       */
      precombat: [
        ...before(3, 'shadowform'),
        ...before(1.5, 'mind_blast'),
        // Shadow Word: Pain is off the opener, by the owner (round 37).
        ...before(0, 'devouring_plague'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * HOLY PAL, THE FIRST HEALER (round 52). Run with "Run Healer
     * Simulation": a Tank Healer fight and a Raid Healer fight, both
     * reported in HPS. A DPS run of it measures a Paladin hitting a dummy
     * with nothing it can cast, which is why the list is heals and nothing
     * else.
     *
     * CASTER STYLE, so no auto-attack: the mace and the shield are stat
     * sticks, as the Elemental Shaman's are. The gear is the same four
     * benchmark sets every profile wears, from its own `healer` template.
     *
     * CONSUMABLES ARE THE HEALING ROW: the +150 Spell Power flask (Spell
     * Power heals), the +44 Healing Power food, a mana potion and the
     * Demonic Rune for the pool. No weapon effect -- every option raises
     * damage or crit on a weapon that never swings.
     * ==================================================================
     */
    id: 'holy_pal',
    label: 'Holy Pal',
    detail: 'Undead, caster mace and shield, a healer. 31 Holy / 13 Protection / 7 Retribution',
    characterClass: 'paladin',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Holy Pal',
        // UNDEAD SINCE ROUND 80: the only race a Paladin may be under the round 79 rule.
        race: 'undead',
        characterClass: 'paladin',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...HOLY_PAL_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        ...casterConsumables('school_holy'),
        flask: 'flask_spell_power',
        food: 'food_healing_power',
        potion: 'major_mana_potion',
        // Round 80: the pair's secondary, for the last 30 s of a fight that never ran dry.
        potion_secondary: 'secondary_major_spellblasting_potion',
        other: 'demonic_rune',
      },
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * FROST MAGE, THE OWNER'S OWN BUILD (round 59) -- their saved
     * "frost st 975" profile, transcribed: the race, the talents, the
     * consumables, the opener and the list (`MAGE_FROST`, which adds the
     * Mana Ruby they asked for). It wears the Frostfire template's gear, as
     * the saved file did, through a template row of its own so the test-set
     * buttons find it by this character's name.
     * ==================================================================
     */
    id: 'mage_frost',
    label: 'Frost Mage',
    detail: 'Troll, caster, standing target. 14 Arcane / 3 Fire / 34 Frost',
    characterClass: 'mage',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Frost Mage',
        // Troll (round 80): +8.0 weighted over Windshaper (t1 -8.2, t8 +73.6); Orc -13.8, Undead -19.6.
        race: 'troll',
        characterClass: 'mage',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...MAGE_FROST_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        flask: 'flask_spell_power',
        weapon_effect_main_hand: 'weapon_spell_crit_main_hand',
        blasted_lands: 'blasted_intellect',
        mana_regen: 'mana_regen_12',
        hit_points: 'hit_points_120',
        armor: 'armor_450',
        spell_power: 'spell_power_35',
        food: 'food_spell_power',
        school_spell_power: 'school_frost',
        potion: 'major_mana_potion',
        other: 'demonic_rune',
      },
      precombat: [
        ...before(60, 'mage_armor'),
        ...before(3.5, 'ice_barrier'),
        ...before(2, 'frostbolt'),
      ],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * PISS BEAM, THE SHAMAN HEALER (round 60): the owner's talents and
     * design, Holy Pal's gear rules in Mail, and Water Shield before the
     * pull. THE RACE IS OURS -- the owner named none, and Troll's
     * Berserking is haste on a caster -- so it is the first thing to change
     * if the owner meant another.
     * ==================================================================
     */
    id: 'shaman_resto',
    label: 'Piss Beam',
    detail: 'Windshaper Skyborne, caster mace and shield, a healer. 12 Enhancement / 39 Restoration',
    characterClass: 'shaman',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Piss Beam',
        race: 'windshaper_skyborne',
        characterClass: 'shaman',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...SHAMAN_RESTORATION_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        ...casterConsumables('school_nature'),
        flask: 'flask_spell_power',
        food: 'food_healing_power',
        potion: 'major_mana_potion',
        other: 'demonic_rune',
      },
      precombat: [...before(3, 'water_shield')],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * RESTO DROOD, THE DRUID HEALER (round 71): the owner's talents,
     * spells, coefficients and two lists, Holy Pal's gear rules in Leather
     * with a caster staff. THE RACE IS OURS -- the owner named none, and no
     * Druid race has a healing trait the engine reads -- so it is the first
     * thing to change if the owner meant another.
     * ==================================================================
     */
    id: 'druid_resto',
    label: 'Resto Drood',
    detail: 'Tauren, caster staff, a healer. 11 Balance / 40 Restoration',
    characterClass: 'druid',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Resto Drood',
        /*
         * TAUREN SINCE ROUND 80 (Night Elf is no longer allowed). Tauren is
         * -7.76 +/- 3.04 weighted HPS against the old Night Elf build and
         * Windshaper Skyborne -19.52 +/- 6.33: Wind Blessed's haste is +5.0 in
         * the tank fight and **-44.1** in the raid fight, which is mana-bound,
         * so casting faster empties the pool sooner.
         */
        race: 'tauren',
        characterClass: 'druid',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...DRUID_RESTORATION_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        ...casterConsumables('school_nature'),
        flask: 'flask_spell_power',
        food: 'food_healing_power',
        potion: 'major_mana_potion',
        // Round 80: the Secondary names the Major Mana again, one ability. No second
        // potion heals: Spellblasting is spell power, which a heal does not read, and
        // Mender's is unmodelled. The mana gate swept 20-50% is noise in both fights.
        potion_secondary: 'secondary_major_mana_potion',
        other: 'demonic_rune',
      },
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * HOLY PRIEST, A PRIEST HEALER (round 73): the owner's talents, spells, coefficients and
     * two lists, Holy Pal's gear rules in Cloth with a caster staff. THE
     * RACE IS OURS -- the owner named none, and Troll's Berserking is haste
     * on a caster, Piss Beam's reason -- so it is the first thing to change.
     * ==================================================================
     */
    id: 'priest_holy',
    label: 'Holy Priest',
    detail: 'Troll, caster staff, a healer. 18 Discipline / 33 Holy',
    characterClass: 'priest',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Holy Priest',
        /*
         * TROLL SINCE ROUND 80 (Gnome is no longer allowed: a Priest may be
         * Undead or Troll). Berserking is held for the first raid pulse in the
         * raid list. See docs/handoff/priest.md, round 80.
         */
        race: 'troll',
        characterClass: 'priest',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...PRIEST_HOLY_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        ...casterConsumables('school_holy'),
        flask: 'flask_spell_power',
        food: 'food_healing_power',
        potion: 'major_mana_potion',
        other: 'demonic_rune',
      },
      /*
       * INNER FOCUS BEFORE THE PULL (round 80), the tank fight's opener: the
       * first heal of the fight is free and carries +25% crit, and the Holy
       * tank list has no Inner Focus entry of its own. +14.1 +/- 2.3 HPS in the
       * tank healer fight at 120s; an Inner Focus -> Prayer of Mending entry in
       * the list instead is +11.3. The raid list keeps its own Inner Focus ->
       * Prayer of Healing, so the raid section has no opener (see
       * multiTarget/priest.ts).
       */
      precombat: [...before(0, 'inner_focus')],
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
  {
    /*
     * ==================================================================
     * DISC PRIEST, THE OTHER PRIEST HEALER (round 73): the owner's talents, spells, coefficients and
     * two lists, Holy Pal's gear rules in Cloth with a caster staff. THE
     * RACE IS OURS -- the owner named none, and Troll's Berserking is haste
     * on a caster, Piss Beam's reason -- so it is the first thing to change.
     * ==================================================================
     */
    id: 'priest_disc',
    label: 'Disc Priest',
    detail: 'Troll, caster staff, a healer. 29 Discipline / 22 Holy',
    characterClass: 'priest',
    build: () => ({
      ...createDefaultProfile(),
      character: {
        name: 'Disc Priest',
        /*
         * TROLL SINCE ROUND 80 (Gnome is no longer allowed: a Priest may be
         * Undead or Troll). Berserking is held for the first raid pulse in the
         * raid list. See docs/handoff/priest.md, round 80.
         */
        race: 'troll',
        characterClass: 'priest',
        level: 60,
        combatStyle: 'caster',
        stance: 'battle',
      },
      talents: { ...PRIEST_DISCIPLINE_TALENTS },
      raidBuffs: [...PRESET_RAID_BUFFS],
      consumables: {
        ...casterConsumables('school_holy'),
        flask: 'flask_spell_power',
        food: 'food_healing_power',
        potion: 'major_mana_potion',
        other: 'demonic_rune',
      },
      encounter: { ...createDefaultProfile().encounter, targetAttacks: false },
    }),
  },
]));

/** Give every preset's `build` the stock list for the character it builds. */
function withStockRotations(presets: readonly ProfilePreset[]): readonly ProfilePreset[] {
  return presets.map((preset) => ({
    ...preset,
    build: () => {
      /*
       * THE MULTI TARGET LIST STARTS AS A COPY OF THIS PRESET'S OWN (round 64).
       * A preset built from another one -- Fury Prot from Prot Warr -- would
       * otherwise carry the other's Multi Target list and pre-combat.
       */
      const { multiTarget: _inherited, ...built } = withoutUnusedOffHandEffect(preset.build());
      void _inherited;
      // AND ITS OWN MULTI TARGET LIST, where it has been given one (round 78).
      return withMultiTargetDefault(preset.id, syncDefaultRotation(built));
    },
  }));
}

/**
 * The Off Hand weapon effect is EMPTY on every preset that swings no off-hand
 * weapon.
 *
 * ----------------------------------------------------------------------------
 * THE OWNER LISTED SEVENTEEN PROFILES BY NAME and every one of them is exactly
 * a build whose style has no second weapon -- the row already contributed
 * nothing there (`consumableReachesCharacter`), and the panel showed a stone on
 * a shield or a staff. So it is written as the rule the list describes rather
 * than as seventeen edits, and a new single-weapon preset gets it for free.
 * The dual-wielders -- DW Fury, the six Rogues, LW and Hawk Melee -- keep theirs.
 * ----------------------------------------------------------------------------
 */
function withoutUnusedOffHandEffect(profile: CharacterProfile): CharacterProfile {
  const style = profile.character.combatStyle ? getCombatStyle(profile.character.combatStyle) : undefined;
  if (style?.offHand === 'weapon') return profile;
  if (!('weapon_effect_off_hand' in profile.consumables)) return profile;
  const { weapon_effect_off_hand: _dropped, ...consumables } = profile.consumables;
  void _dropped;
  return { ...profile, consumables };
}

/**
 * Every preset wears the E65 benchmark set, on the ruleset owner's instruction.
 *
 * ==============================================================================
 * WRAPPED AND NOT EDITED, the same way `withStockRotations` fills the priority
 * list: twenty-five hand-written swaps would be twenty-five chances to put the
 * wrong set on a build, and the one that drifts is the one nobody measures.
 *
 * WHY: the real sets are Classic and Season of Discovery stand-ins at whatever
 * item level the owner's spreadsheets supplied -- item level 66 to 88, with
 * procs, and unevenly distributed between classes. Some of any gap between two
 * presets was therefore a gap in their GEAR. Every build now wears the same
 * quality at the same item level, targeting its own hit cap and its own
 * preferred stats, so a comparison between two rows is a comparison between
 * two BUILDS.
 *
 * IT MOVES EVERY PUBLISHED FIGURE AND IS MEANT TO. The benchmark set is leaner
 * than what the presets wore -- 2H Arms goes from 1829 attack power to 1055 --
 * because it is item level 65 flat against a set that reached 88, and because
 * a generated item has no proc. The baseline table was re-measured in full.
 *
 * THE REAL GEAR IS NOT GONE. `startingEquipmentFor` still returns it and the
 * Gear panel's "Starting set" button still installs it, which is the way back
 * to the figures every earlier commit was measured on.
 * ==============================================================================
 */
function withBenchmarkGear(presets: readonly ProfilePreset[]): readonly ProfilePreset[] {
  return presets.map((preset) => ({
    ...preset,
    build: () => {
      /*
       * THE TEMPLATE ID IS STAMPED ON HERE, where the preset id is in hand.
       *
       * ----------------------------------------------------------------------
       * IT REPLACES A JOIN ON THE CHARACTER'S NAME. `BENCHMARK_TEMPLATES_BY_LABEL`
       * matches `character.name` against the 25 template labels, because `game`
       * may not import `profiles` and the name was the only thing both layers
       * had. That join is on a string a user can edit: renaming the character
       * took away the four test-set buttons AND the default stat valuation.
       *
       * THIS IS THE ONE PLACE THAT KNOWS BOTH, which is why it is here rather
       * than in each of the 25 `build()` functions -- twenty-five hand-written
       * copies is the mistake `withStockRotations` already exists to avoid.
       * The name join is kept as the fallback for files saved before it.
       * ----------------------------------------------------------------------
       */
      const profile = { ...preset.build(), benchmarkTemplateId: preset.id };
      const benchmark = benchmarkEquipmentForName(profile.character.name, 'E65');
      if (!benchmark) return profile;

      /*
       * THE ENCHANTS COME ACROSS, on the owner's instruction: the gear changed
       * and the enchants were to stay exactly as they were. They are worth
       * +2.4 to +53.7 DPS a profile -- the figures `enchants.test.ts` records
       * -- so losing them inside a gear swap is the kind of change nobody
       * would think to look for.
       *
       * `withEnchants` could not be reused: it THROWS when a loadout names a
       * slot the set does not fill, and a benchmark set has no relic and gives
       * a ranged weapon only to the four Hunters.
       */
      const loadout = PRESET_ENCHANTS[preset.id] ?? {};
      const equipment: Record<string, { itemId: number; enchantId?: number }> = {};
      for (const [slot, equipped] of Object.entries(benchmark) as [
        string,
        EquippedSlot | undefined,
      ][]) {
        if (!equipped) continue;
        const enchantId = loadout[slot as keyof typeof loadout];
        equipment[slot] =
          enchantId === undefined
            ? { itemId: equipped.itemId }
            : { itemId: equipped.itemId, enchantId };
      }
      return { ...profile, equipment: equipment as Equipment };
    },
  }));
}

export const PRESETS_BY_ID: ReadonlyMap<string, ProfilePreset> = new Map(
  PROFILE_PRESETS.map((preset) => [preset.id, preset]),
);
