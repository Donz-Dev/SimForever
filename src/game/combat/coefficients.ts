/*
 * ============================================================================
 * THE RULESET OWNER'S COEFFICIENT TABLE.
 *
 * Source: `WoWSimWorksheet.xlsx`, supplied 2026-09-29 as the AUTHORITATIVE
 * document for attack power, weapon damage and spell power coefficients. It is
 * transcribed here row for row, in the sheet's own order, so refreshing it is a
 * diff against one file.
 *
 * ----------------------------------------------------------------------------
 * IT REPLACED A RULE WITH DATA, and that is the whole point of it.
 *
 * Every coefficient in this project used to be DERIVED -- `castTime / 3.5` for
 * a direct spell, `duration / 15` for a periodic one, and a share formula for
 * anything that did both. Three of those four were WoW Classic's, borrowed on
 * the owner's ruling because Forever had stated none, and each carried a
 * `PLACEHOLDER_` name saying so. The sheet states them outright, so the rule,
 * its three placeholders and the hybrid split are all gone: see
 * docs/spell-coefficients.md.
 *
 * The derivation and the sheet DISAGREE in both directions and by a lot --
 * Blast Wave fell from 0.43 to 0.129, Devouring Plague's tick halved, Siphon
 * Life's quartered, and Fireball's burn lost its share entirely. A derived
 * number that looks reasonable is exactly what this project is built not to
 * trust.
 *
 * ----------------------------------------------------------------------------
 * A COEFFICIENT IS ADDED TO THE BASE DAMAGE, NEVER INSTEAD OF IT. The owner's
 * instruction, given with the sheet: "many spells have a base damage that needs
 * to be added to this ... make sure that flat ability damage doesn't get lost."
 *
 * `scaleByPower` computes `baseAmount + coefficient x power`, so the pipeline
 * already does this -- what the instruction guards against is an EDIT that
 * drops a flat term while setting a coefficient. Mortal Strike is "weapon
 * damage plus 160" and the 160 is not part of any coefficient;
 * `tests/game/flatDamageSurvives.test.ts` fails if any of them goes missing.
 *
 * ----------------------------------------------------------------------------
 * WHAT `0` MEANS HERE. The sheet states zero for a damage source that does not
 * scale with that stat, and those zeros are transcribed rather than omitted --
 * an absent entry and a stated zero are different claims, and only the second
 * is the owner saying so.
 *
 * WEAPON-DAMAGE ROWS CARRY NO NUMBER. "weapon damage" is not a coefficient: the
 * ability deals the weapon's damage, so attack power reaches it through the
 * weapon at `speed / 14` and the fraction is the ability's own share of a
 * swing. Those rows are listed in `WEAPON_DAMAGE_SOURCES` below for the record,
 * and the fractions live with their abilities where they always have.
 * ============================================================================
 */

/**
 * A damage source that ticks states its coefficient PER TICK, and one that
 * lands once states it for the hit.
 *
 * Kept as separate named constants rather than one big object because an
 * ability importing its own number is how every other value in `game` works,
 * and because a typo in a key reads as `undefined` while a typo in an import
 * fails to compile.
 */

// ---------------------------------------------------------------------------
// Warrior
// ---------------------------------------------------------------------------

/**
 * Revenge: 22.5% of attack power, on top of its flat damage.
 *
 * THE OWNER'S LATER STATEMENT, NOT THE SHEET: `WoWSimWorksheet.xlsx` gives 22%,
 * and the owner has since given 22.5% directly -- the same shape as Rake's 5.5%
 * tick. A refresh of the sheet will not carry it, so a reader who knows the
 * sheet should not read 0.225 as drift.
 */
export const REVENGE_AP_COEFFICIENT = 0.225;

/** Rend: 2% of attack power PER TICK. */
export const REND_TICK_AP_COEFFICIENT = 0.02;

/** Thunder Clap: 7% of attack power. */
export const THUNDER_CLAP_AP_COEFFICIENT = 0.07;

/** Bloodthirst: 35% of attack power. Unchanged by the sheet. */
export const BLOODTHIRST_AP_COEFFICIENT = 0.35;

// ---------------------------------------------------------------------------
// Paladin
// ---------------------------------------------------------------------------

/**
 * Seal of Command: 70% of weapon damage, AND 20.3% spell power per strike.
 *
 * The weapon half was already right; the spell power half is new, and it is the
 * reason this row is not simply "weapon damage".
 */
export const SEAL_OF_COMMAND_SP_COEFFICIENT = 0.203;

/**
 * Seal of Righteousness, per strike, and IT DEPENDS ON WHAT IS HELD: 20% spell
 * power with a one-hander, 22% with a two-hander.
 *
 * ----------------------------------------------------------------------------
 * THIS SUPERSEDES THE FORMULA THE OWNER GAVE EARLIER, and the difference is not
 * a refinement. The old one was
 * `base + baseWeaponSpeed x (0.022 x AP + 0.044 x SP)`: it read ATTACK POWER as
 * well as spell power, and it scaled continuously with weapon speed. The sheet
 * gives NO attack power term at all and two flat figures chosen by weapon type.
 *
 * The later document wins, being the one handed over as authoritative. The
 * earlier formula is recorded in docs/spell-coefficients.md rather than deleted,
 * because a reader meeting `0.022` in this project's history should be able to
 * find out what happened to it.
 * ----------------------------------------------------------------------------
 */
/*
 * ----------------------------------------------------------------------------
 * AND THE SEAL BALANCE PASS SUPERSEDES BOTH: 10% one-handed and 12% two-handed,
 * beside a base that scales with weapon speed again -- see
 * `sealOfRighteousnessBase` in `auras/paladin.ts`. The owner's later statement
 * outranks the sheet, the same reading that gives Swipe 3% against 10%.
 * ----------------------------------------------------------------------------
 */
export const SEAL_OF_RIGHTEOUSNESS_SP_COEFFICIENT_ONE_HAND = 0.1;
export const SEAL_OF_RIGHTEOUSNESS_SP_COEFFICIENT_TWO_HAND = 0.12;

/** Seal of Fury: 10% spell power per strike. Was flat. */
export const SEAL_OF_FURY_SP_COEFFICIENT = 0.1;

/** Holy Shock: 42.857% spell power — three sevenths, i.e. 1.5 / 3.5. */
export const HOLY_SHOCK_SP_COEFFICIENT = 0.4285714285714286;

/*
 * ============================================================================
 * THE PALADIN'S HEALS, AND THE SHEET STATES NONE OF THEM (round 52).
 *
 * `WoWSimWorksheet.xlsx` has one Paladin row that a heal touches -- Holy Shock
 * at 1.5 / 3.5 -- and it does not say whether that is the damage half, the heal
 * half or both. Holy Light and Flash of Light are absent. So these are CLASSIC'S
 * cast-time rule, `castTime / 3.5`, which this file deleted for damage once the
 * owner stated every damage figure: borrowed, named `PLACEHOLDER_`, and the
 * first thing to replace when the owner gives the heal coefficients.
 *
 * A HEAL SCALES WITH `healingPower`, never with spell power -- see
 * `resolveHealing`.
 * ============================================================================
 */
/** Holy Light, a 2.5 second cast: 2.5 / 3.5. Classic's rule, unconfirmed. */
export const PLACEHOLDER_HOLY_LIGHT_HEAL_COEFFICIENT = 2.5 / 3.5;

/**
 * THE SHAMAN'S HEALS, THE OWNER'S FIGURES (round 60), given with the Piss Beam
 * profile -- healing power coefficients, so these are not placeholders:
 *
 *   Lesser Healing Wave   1.5 / 3.5
 *   Healing Wave          3 / 3.5
 *   Chain Heal            2.5 / 3.5, on the first target; each jump is half
 *   Riptide               21.4% on the hit, 10% on each of five ticks
 */
export const LESSER_HEALING_WAVE_HEAL_COEFFICIENT = 1.5 / 3.5;
export const HEALING_WAVE_HEAL_COEFFICIENT = 3 / 3.5;
export const CHAIN_HEAL_HEAL_COEFFICIENT = 2.5 / 3.5;
export const RIPTIDE_HEAL_COEFFICIENT = 0.214;
export const RIPTIDE_TICK_HEAL_COEFFICIENT = 0.1;

/**
 * THE DRUID'S HEALS, THE OWNER'S FIGURES (round 71), given with the Resto
 * Drood profile:
 *
 *   Healing Touch     100% of healing power
 *   Regrowth          28.6% on the hit, 7.1% on each 3-second tick
 *   Rejuvenation      20% on each 3-second tick
 *   Wild Growth       3.3% on each 1-second tick, before its falloff
 */
export const HEALING_TOUCH_HEAL_COEFFICIENT = 1;
export const REGROWTH_HEAL_COEFFICIENT = 0.286;
export const REGROWTH_TICK_HEAL_COEFFICIENT = 0.071;
export const REJUVENATION_TICK_HEAL_COEFFICIENT = 0.2;
export const WILD_GROWTH_TICK_HEAL_COEFFICIENT = 0.033;

/**
 * THE PRIEST'S HEALS, THE OWNER'S FIGURES (round 73), given with the Holy and
 * Disc Priest profiles:
 *
 *   Flash Heal            42.9%
 *   Greater Heal          85.7%
 *   Prayer of Healing     28.6%, the full amount on each target in the party
 *   Binding Heal          42.9%, on the target and on the Priest
 *   Renew                 20% on each 3-second tick
 *   Power Word: Shield    10%, added to the absorb
 *   Prayer of Mending     42.9% on each heal it makes
 *   Penance               85.7% across its three ticks
 */
export const FLASH_HEAL_HEAL_COEFFICIENT = 0.429;
export const GREATER_HEAL_HEAL_COEFFICIENT = 0.857;
export const PRAYER_OF_HEALING_HEAL_COEFFICIENT = 0.286;
export const BINDING_HEAL_HEAL_COEFFICIENT = 0.429;
export const RENEW_TICK_HEAL_COEFFICIENT = 0.2;
export const POWER_WORD_SHIELD_ABSORB_COEFFICIENT = 0.1;
export const PRAYER_OF_MENDING_HEAL_COEFFICIENT = 0.429;
export const PENANCE_HEAL_COEFFICIENT = 0.857;
/** Flash of Light, a 1.5 second cast: 1.5 / 3.5. Classic's rule, unconfirmed. */
export const PLACEHOLDER_FLASH_OF_LIGHT_HEAL_COEFFICIENT = 1.5 / 3.5;
/**
 * Holy Shock's HEAL: the sheet's one Holy Shock figure, read as covering both
 * halves. Unconfirmed for the heal.
 */
export const PLACEHOLDER_HOLY_SHOCK_HEAL_COEFFICIENT = HOLY_SHOCK_SP_COEFFICIENT;
/**
 * Light's Vigil's PARTY HEAL and its enemy damage, off the Holy Shock that
 * spends it (round 61): ZERO, because no source states one. The capture and
 * the client tooltip give the ranges and nothing about spell power, and the
 * sheet predates the spell. A question for the owner, not a figure.
 */
export const PLACEHOLDER_LIGHTS_VIGIL_COEFFICIENT = 0;

/**
 * Consecration: 4.2% spell power PER TICK.
 *
 * ---------------------------------------------------------------------------
 * THE PATCH NOTE'S FIGURE, NOT THE SHEET'S. "Consecration's Spell Power
 * Coefficient per tick has been changed to 4.2% (was 9.5%)" --
 * `WoWSimWorksheet.xlsx` says 9.5% and the note is later, which is the same
 * reading that gives Swipe 3% against a sheet saying 10%. Said here beside the
 * constant because a refresh of the sheet will not carry it and a reader who
 * knows the sheet would read 0.042 as drift.
 *
 * IT IS LESS THAN HALF, AND IT REACHES MORE THAN CONSECRATION. Consecration is
 * also the one ability whose TICKS can proc Touch of the Grave -- the owner's
 * own exception, because its cast deals nothing at all -- so an Undead Paladin
 * feels this twice. Neither of the two Paladin presets that cast it is Undead.
 * ---------------------------------------------------------------------------
 */
/*
 * AND THE OWNER HAS SINCE GIVEN 4.125%, which supersedes the note's 4.2% by the
 * same rule: a later statement outranks an earlier one.
 */
export const CONSECRATION_TICK_SP_COEFFICIENT = 0.04125;

/**
 * Holy Strike: 42.9% spell power, INSIDE the strike's 50% -- the owner's
 * "(weapon damage + flat holy damage based on rank + 42.9% spell power) * 50%".
 * So the effective share is 21.45%, which is the figure this constant used to
 * hold; what moved is that the FLAT Holy damage is halved too. See
 * `HOLY_STRIKE` in `abilities/paladin.ts`.
 */
export const HOLY_STRIKE_SP_COEFFICIENT = 0.429;

/**
 * Judgement, and its coefficient depends on the SEAL it unleashes.
 *
 * One ability in this simulator and three rows on the sheet, because Judgement
 * "unleashes the energy of a Seal spell" and the seal decides what lands. The
 * ability already reads which seal is up in order to choose its damage; it now
 * reads it for the coefficient too.
 */
/**
 * ===========================================================================
 * TWO OF THE THREE WERE WRONG AND THE PATCH NAMES BOTH: "Judgement of
 * Righteousness and Judegment of Fury now have the correct spell power
 * coefficients for INSTANT CAST SPELLS."
 *
 * WHAT "THE CORRECT COEFFICIENT FOR AN INSTANT" IS, DERIVED FROM THE DATA
 * RATHER THAN ASSUMED. The note names a convention without stating a number,
 * so the number has to come from somewhere -- and this ruleset states it nine
 * times over. Every instant-cast spell in `WoWSimWorksheet.xlsx` carries
 * `1.5 / 3.5`, written variously as 0.4285714285714286, 0.42857142857142855,
 * 0.429 and 0.43:
 *
 *   Holy Shock, Hammer of Wrath, Mind Blast, Shadow Word: Death, Fire Blast,
 *   Scorch, Conflagrate, Shadowburn, Searing Pain
 *
 * AND JUDGEMENT IS INSTANT, which is the premise the note rests on and is
 * worth checking rather than assuming: the spellbook capture reads "Instant"
 * for it at build 1.60.1.70291.
 *
 * SO 0.45 AND 0.5 WERE THE TWO OUTLIERS, AND THE NOTE NAMES EXACTLY THOSE TWO.
 * That is what makes this a derivation rather than a guess -- a convention
 * read off nine abilities, and a note that independently names the two rows
 * which do not follow it.
 *
 * KEPT AS AN EXPRESSION, because `1.5 / 3.5` does not terminate: the Ice Lance
 * work settled that 0.43 is already a rounding of 0.428571..., and rounding
 * twice compounds it.
 *
 * ---------------------------------------------------------------------------
 * JUDGEMENT OF COMMAND IS LEFT AT THE SHEET'S 0.43 AND THAT IS A QUESTION.
 *
 * It is the same figure rounded -- 0.43 against 0.4285714, a 0.33% difference
 * -- so all three judgements are now "the instant coefficient" while two of
 * them are exact and one is not. Tidier would be to make all three the
 * expression, and that is NOT what the note says: it names two abilities, and
 * a ruling covers what it says and is not extended by analogy. That rule has
 * paid here before, when Explosive Trap waited for its own naming rather than
 * inheriting Immolation Trap's.
 *
 * FLAGGED FOR THE OWNER rather than quietly aligned, because the alternative
 * reading -- that the note means all three and lists the two that were visibly
 * off -- is perfectly defensible and worth 0.33% on one seal.
 * ---------------------------------------------------------------------------
 */
/*
 * ---------------------------------------------------------------------------
 * ANSWERED BY THE JUDGEMENT BALANCE PASS: "Judgement with all Seals: 42.9%
 * Spell Power Coefficient." So all three are one figure, and Judgement of
 * Command's 0.43 joins the other two. Written as `1.5 / 3.5` rather than 0.429
 * because that is the instant convention the nine rows above carry and 42.9%
 * is its rounding; the two differ by 0.1%.
 * ---------------------------------------------------------------------------
 */
export const JUDGEMENT_SP_COEFFICIENT = 1.5 / 3.5;
export const JUDGEMENT_OF_COMMAND_SP_COEFFICIENT = JUDGEMENT_SP_COEFFICIENT;
export const JUDGEMENT_OF_FURY_SP_COEFFICIENT = JUDGEMENT_SP_COEFFICIENT;
export const JUDGEMENT_OF_RIGHTEOUSNESS_SP_COEFFICIENT = JUDGEMENT_SP_COEFFICIENT;

/**
 * Hammer of Wrath: 42.857% spell power.
 *
 * APPLIED. It was transcribed and unapplied for as long as the ability did not
 * exist, which was the sheet's last such row -- the two poison rows were
 * cleared when the poison system landed and this one when the ruleset owner
 * put Hammer of Wrath in two Paladin priority lists.
 *
 * Its "only usable on enemies that have 20% or less health" is the CLOCK here,
 * by the same ruling Execute runs on; see `combat/executePhase.ts`.
 */
export const HAMMER_OF_WRATH_SP_COEFFICIENT = 0.4285714285714286;

// ---------------------------------------------------------------------------
// Hunter — every row unchanged by the sheet, and transcribed to say so.
// ---------------------------------------------------------------------------

/** Serpent Sting: 25% of ranged attack power over its duration -- 5% a tick since 1.60.1.70755. */
export const SERPENT_STING_RAP_COEFFICIENT = 0.25;

/** Arcane Shot: 15% of ranged attack power since 1.60.1.70755 (was 10%). */
export const ARCANE_SHOT_RAP_COEFFICIENT = 0.15;

// ---------------------------------------------------------------------------
// Rogue
// ---------------------------------------------------------------------------

/**
 * Eviscerate: 4% of attack power PER COMBO POINT SPENT.
 *
 * The first of the four finishers the audit found flat while their own tooltips
 * said they scaled. The sheet answers all four the same way -- per combo point,
 * not a flat fraction of the finisher.
 */
export const EVISCERATE_AP_COEFFICIENT_PER_COMBO_POINT = 0.04;

/**
 * Rupture: 1% of attack power PER TICK per combo point spent, CAPPED at 3%.
 *
 * The owner's figure: "1/2/3% attack power coefficient when used with 1/2/3
 * combo points. It caps at 3% AP when used with 3+ combo points." It was a
 * flat 3% whatever the finisher spent, which over-paid a one- and two-point
 * Rupture by three and one and a half times.
 */
export const RUPTURE_TICK_AP_COEFFICIENT_PER_COMBO_POINT = 0.01;
export const RUPTURE_TICK_AP_COEFFICIENT_CAP = 0.03;

export function ruptureTickApCoefficient(comboPoints: number): number {
  return Math.min(
    Math.max(0, comboPoints) * RUPTURE_TICK_AP_COEFFICIENT_PER_COMBO_POINT,
    RUPTURE_TICK_AP_COEFFICIENT_CAP,
  );
}

/** Garrote: 7% of attack power PER TICK, the owner's figure. */
export const GARROTE_TICK_AP_COEFFICIENT = 0.07;

/**
 * Instant Poison (0.5%) and Deadly Poison (0.45% per tick).
 *
 * APPLIED. This comment said "TRANSCRIBED AND NOT APPLIED: poisons are not
 * implemented at all" until the poison system landed, which is exactly the shape
 * of expired claim this project keeps finding: a reason that was true on the day
 * it was written and stayed on the page afterwards. `poisons.ts` reads the first
 * and `auras/rogue.ts` the second.
 *
 * The owner's own wording for the tick is "115 damage + 0.45% of attack power",
 * which is the sheet's row said twice -- so the two sources agree here.
 */
/*
 * DOUBLED AT 1.60.1.70755: "Deadly Poison Attack Power coefficient increased
 * to 0.009 (Was 0.0045). Instant Poison Attack Power coefficient increased to
 * 0.01 (Was 0.005)." A later statement, so it outranks the sheet.
 */
export const INSTANT_POISON_AP_COEFFICIENT = 0.01;
export const DEADLY_POISON_TICK_AP_COEFFICIENT = 0.009;

// ---------------------------------------------------------------------------
// Priest
// ---------------------------------------------------------------------------

/** Shadow Word: Pain: 20% spell power per tick. */
export const SHADOW_WORD_PAIN_TICK_SP_COEFFICIENT = 0.2;

/** Devouring Plague: 10% spell power per tick. */
export const DEVOURING_PLAGUE_TICK_SP_COEFFICIENT = 0.1;

/** Mind Flay: 16.7% spell power per tick. */
export const MIND_FLAY_TICK_SP_COEFFICIENT = 0.167;

/** Mind Blast: 42.857% spell power. */
export const MIND_BLAST_SP_COEFFICIENT = 0.42857142857142855;

/** Shadow Word: Death: 43% spell power. */
export const SHADOW_WORD_DEATH_SP_COEFFICIENT = 0.43;

// ---------------------------------------------------------------------------
// Shaman
// ---------------------------------------------------------------------------

export const LAVA_BURST_SP_COEFFICIENT = 0.714;
export const LIGHTNING_BOLT_SP_COEFFICIENT = 0.714;
export const EARTH_SHOCK_SP_COEFFICIENT = 0.386;
export const FROST_SHOCK_SP_COEFFICIENT = 0.386;
export const CHAIN_LIGHTNING_SP_COEFFICIENT = 0.571;

/** Flame Shock is stated as two rows: the hit, and then the burn per tick. */
export const FLAME_SHOCK_SP_COEFFICIENT = 0.214;
export const FLAME_SHOCK_TICK_SP_COEFFICIENT = 0.1;

/*
 * FIRE NOVA: 10% of spell power.
 *
 * ----------------------------------------------------------------------------
 * THE SECOND ROW IN THIS FILE THAT IS NOT FROM THE SHEET, and it is the same
 * shape as Wrack above. `WoWSimWorksheet.xlsx` gives the Shaman six rows --
 * Lightning Bolt, Chain Lightning, Lava Burst, the two other Shocks and Flame
 * Shock's two halves -- and Fire Nova is not one of them. It could not be: Fire
 * Nova is `versusClassic: "new"`, a spell Forever added, so there is no Classic
 * row to have carried over and nothing to transcribe.
 *
 * SUPPLIED BY THE RULESET OWNER DIRECTLY, on 2026-09-30, asked for with the
 * alternatives beside it: "give it a 10% spell power coefficient for now".
 * The "for now" was theirs, recorded rather than smoothed away -- and it has
 * now been revisited, which is what that phrasing was kept for.
 *
 * SAID HERE RATHER THAN FOLDED IN, for Wrack's reason: everything around it is
 * transcribed from one document, and the next refresh of that document will not
 * contain this line. The authority is the same -- it is the owner either way --
 * and the PROVENANCE is not.
 *
 * ----------------------------------------------------------------------------
 * 14.3% NOW, FROM THE PATCH NOTE -- AND THE NOTE'S HISTORY DOES NOT MATCH THIS
 * PROJECT'S, WHICH IS THE SECOND TIME IN THIS PATCH.
 *
 * "Fire Nova's Spell Power Coefficient has been changed to 0.143 (was 0.214)."
 * This project has carried 0.1 since the owner supplied it, from nothing but
 * their own sentence -- 0.214 appears in no source here, the way Shadow Word:
 * Death's "(was 12 seconds)" matches neither the capture's 15 nor this file.
 * The TARGET is what is applied: 0.143 is a prescription with a number in it.
 *
 * ========================================================================
 * AND IT IS A RISE HERE WHERE THE PATCH CLEARLY INTENDS A FALL, BECAUSE TWO
 * OF THE THREE FIRE NOVA NOTES CARRY NO NUMBER AT ALL.
 *
 *   "Spell Power Coefficient changed to 0.143"       APPLIED
 *   "base damage has been significantly reduced"     NO FIGURE -- not applied
 *   "mana cost has been significantly reduced"       NO FIGURE -- not applied
 *
 * So Fire Nova in this simulator gets a BETTER coefficient and keeps its 436
 * base damage and its 520 mana, which is the opposite of the three notes read
 * together. "Significantly" is not a number and inventing one would be
 * inventing game data with a patch note in front of it -- this project's most
 * important working rule -- so the two are left alone and the DIRECTION of the
 * resulting error is written down instead.
 *
 * WHAT TO EXPECT FROM A MEASUREMENT, so nobody reads it as a win: the
 * Enhancement build carries about 300 spell power, so 0.1 -> 0.143 adds
 * roughly 13 damage to a 436-damage nuke on a 10 second cooldown. Small, and
 * pointing the wrong way. A QUESTION FOR THE OWNER: the two missing figures.
 * ========================================================================
 * ----------------------------------------------------------------------------
 */
export const FIRE_NOVA_SP_COEFFICIENT = 0.143;

// ---------------------------------------------------------------------------
// Mage
// ---------------------------------------------------------------------------

export const ARCANE_MISSILES_TICK_SP_COEFFICIENT = 0.286;
/**
 * Arcane Blast: `1.5 / 3.5`, where it was 0.714.
 *
 * ===========================================================================
 * "Mana cost unchanged, but damage done and Spell Damage coefficients both
 * reduced 40%" -- and that 40% IS the cast time change in the same note,
 * which is the finding rather than a coincidence.
 *
 * Coefficients here follow `castTime / 3.5`. The old 0.714 is `2.5 / 3.5`
 * rounded, and
 *
 *     2.5 / 3.5 x 0.6  =  1.5 / 3.5     exactly
 *
 * so "now a 1.5 second cast" and "coefficient reduced 40%" are one change
 * written twice. Two independent clauses landing on the same figure is strong
 * evidence it is right, and it puts Arcane Blast on the same instant-cast
 * figure the two Judgements just took.
 *
 * KEPT AS THE EXPRESSION, for the reason Ice Lance's is: `1.5 / 3.5` does not
 * terminate, 0.714 was already a rounding, and rounding a second time
 * compounds it. Said here beside the constant because a refresh of the sheet
 * will not carry it and a reader who knows the sheet would read this as drift.
 * ===========================================================================
 */
export const ARCANE_BLAST_SP_COEFFICIENT = 1.5 / 3.5;
/*
 * ==============================================================================
 * ARCANE WRATH IS 100% OF SPELL POWER, STATED BY THE OWNER, AND THE PLACEHOLDER
 * THAT STOOD HERE WAS WRONG BY A FACTOR OF 2.3.
 *
 * `WoWSimWorksheet.xlsx` predates the spell, so there was no row to transcribe
 * and this was `PLACEHOLDER_ARCANE_WRATH_SP_COEFFICIENT = 0.429` -- Fire Blast's
 * figure, borrowed on the argument that the sheet gives every Mage INSTANT the
 * same `1.5 / 3.5`. The owner has now given it directly: **"+100% of Spell Power
 * for its coefficient."**
 *
 * ------------------------------------------------------------------------------
 * THE BORROW WAS WRONG BECAUSE ITS PREMISE WAS, AND THE PREMISE WAS MY OWN
 * READING ERROR RATHER THAN THE SOURCE'S SILENCE.
 *
 * The argument was "the same damage band, the same cast time and a comparable
 * cooldown" -- and the cast time was not the same at all. Arcane Wrath is a
 * **3.5 second cast**, which the capture states in its own `cast` field; the
 * probe that read it asked for `castTime`, got `undefined`, and the note here
 * then said "the capture states no cast time" and treated the spell as an
 * instant. **A field read by the wrong name reports as a source that is silent**,
 * and silence is exactly what this project's rules let you reason around.
 *
 * SO THE STRUCTURAL ARGUMENT WAS SOUND AND POINTED AT THE WRONG NEIGHBOUR. A
 * 3.5 second cast at 1.0 is the sheet's own pattern too -- `3.5 / 3.5` -- and
 * reading it that way would have landed on the owner's figure without being
 * told. **Check the field name before concluding a source says nothing.**
 *
 * ------------------------------------------------------------------------------
 * AND BOTH OF THE SPELL'S CLAUSES REST ON THIS NUMBER, which is why the error
 * was worth 2.3x rather than its face value. "This spell gains additional Spell
 * Damage equal to 5% of your maximum Mana" is a POWER addition multiplied by the
 * coefficient, so at 1.0 a Mage with roughly 5,000 mana gains the full 250 where
 * 0.429 would have given 107.
 *
 * **AT A COEFFICIENT OF EXACTLY 1.0 THE TWO READINGS OF THAT CLAUSE COINCIDE**,
 * and that is luck rather than a resolution: "5% of max mana as spell POWER"
 * and "as flat DAMAGE" differ by the coefficient, which is 1. Said here because
 * the day a patch moves the coefficient they come apart, and nothing in the
 * implementation would flag it.
 * ==============================================================================
 */
export const ARCANE_WRATH_SP_COEFFICIENT = 1.0;
export const FIRE_BLAST_SP_COEFFICIENT = 0.429;
export const SCORCH_SP_COEFFICIENT = 0.429;
/**
 * Ice Lance: `1.5 / 3.5 / 4`, which is 0.107.
 *
 * FOUR AGAIN SINCE 1.60.1.70707, which took the frozen bonus to "300% more"
 * (times four). The divisor follows the multiplier on the owner's ruling below
 * -- "intended" meant the product -- so a frozen Ice Lance still carries
 * exactly `1.5 / 3.5`. Not a question, by the owner's instruction.
 *
 * ----------------------------------------------------------------------------
 * THE RULESET OWNER'S OWN EXPRESSION, GIVEN IN THAT FORM TWICE. It was
 * "1.5/3.5/4 spell power coefficient instead of 1.5/3.5", and the owner has
 * since restated it: **"Ice Lance was changed to use 1.5/3.5/3."**
 *
 * WRITTEN AS THE EXPRESSION RATHER THAN AS A DECIMAL, which is the one place in
 * this file that does so, for two reasons. The owner stated it that way, and
 * `1.5 / 3.5` does not terminate: the old 0.43 was already a rounding, and
 * rounding a second division would compound it. `0.143` is 0.1% low against
 * 0.1428571...
 *
 * AND THE THREE IN IT IS NOT THE FROZEN MULTIPLIER, however much it looks like
 * one -- WHICH IS WORTH SAYING FOR THE SECOND TIME, BECAUSE THE TWO HAVE NOW
 * MATCHED, DIVERGED AND MATCHED AGAIN. `ICE_LANCE_FROZEN_MULTIPLIER` is also 3
 * and is applied SEPARATELY, in the ability, to the base damage and this
 * coefficient alike -- so a frozen Ice Lance carries `1.5 / 3.5 / 3 * 3`, which
 * is exactly `1.5 / 3.5`, the figure the spell had UNFROZEN before any of this.
 *
 * THE COINCIDENCE IS THE RULESET, AND IT TOOK A DIVERGENCE TO PROVE IT. The
 * first time both numbers were 4 and the product was `1.5 / 3.5`, asked whether
 * the divisor was meant to have already done the frozen division the owner said
 * **"This is intended stop asking."** A patch then moved the frozen bonus to
 * "a 200% increase" and said nothing about the coefficient, which left two
 * readings a THIRD apart -- the divisor is a separate settled fact (frozen
 * 0.3214) or "intended" meant the PRODUCT and the divisor follows (0.4286).
 * The first was implemented, on this project's rule that a statement of a VALUE
 * does not overturn a separate ruling about which terms a multiplier reaches,
 * and it was FLAGGED as a reading rather than taken as settled. **The owner's
 * answer is the second reading: "intended" meant the product.**
 *
 * SO THE TWO NUMBERS STAY SEPARATE CONSTANTS AND ARE NOT DERIVED FROM EACH
 * OTHER. Writing this as `1.5 / 3.5 / ICE_LANCE_FROZEN_MULTIPLIER` would make
 * the next patch to the frozen bonus move the coefficient on nobody's
 * authority -- and `game/combat` cannot import from `game/abilities` anyway.
 * They are two owner statements that happen to agree, which is
 * `critRageMultiplierFor`'s arrangement exactly: **pin each by IDENTITY rather
 * than asserting they are equal**, or the next divergence fails in the constant
 * that did not move.
 *
 * AND THE GUARD IS STILL THE END-TO-END PRODUCT rather than either constant.
 * The two wrong readings of the pair -- the multiplier applied twice, or not at
 * all -- are NINE apart on a frozen cast and both produce a plausible number.
 * `iceLance.test.ts` measures damage that landed and divides.
 * ----------------------------------------------------------------------------
 */
export const ICE_LANCE_SP_COEFFICIENT = 1.5 / 3.5 / 4;

/** Cone of Cold: 12.9% spell power, the owner's figure given with the spell. */
export const CONE_OF_COLD_SP_COEFFICIENT = 0.129;
/** Blast Wave: 12.9% spell power, the owner's figure, restated with the spell (round 58). */
export const BLAST_WAVE_SP_COEFFICIENT = 0.129;
/**
 * Flamestrike, the owner's figures given with the spell (round 58): 15.7% of
 * spell power on the hit and 12.2% on EACH TICK of the burn.
 */
export const FLAMESTRIKE_SP_COEFFICIENT = 0.157;
export const FLAMESTRIKE_TICK_SP_COEFFICIENT = 0.122;
export const FROSTBOLT_SP_COEFFICIENT = 0.814;

/**
 * Three of the Mage's spells hit AND burn, and the sheet gives each half its
 * own row. TWO OF THE THREE BURNS ARE STATED AS ZERO.
 *
 * That is the sheet contradicting the old hybrid rule outright rather than
 * merely restating it. The rule split one cast's scaling between its halves by
 * DURATION, which handed Fireball's eight-second burn 35% of the spell's
 * scaling for 11% of its damage -- a known consequence, documented and left
 * alone because the rule was the owner's. The sheet gives the burn nothing and
 * the hit the full 0.84, which is also how Classic treats it.
 */
export const PYROBLAST_SP_COEFFICIENT = 0.91;
export const PYROBLAST_TICK_SP_COEFFICIENT = 0.15;
export const FIREBALL_SP_COEFFICIENT = 0.84;
export const FIREBALL_TICK_SP_COEFFICIENT = 0;
export const FROSTFIRE_BOLT_SP_COEFFICIENT = 0.814;
export const FROSTFIRE_BOLT_TICK_SP_COEFFICIENT = 0;

// ---------------------------------------------------------------------------
// Warlock
// ---------------------------------------------------------------------------

/**
 * BANE OF AGONY: 160% of spell power across the WHOLE effect, not per tick.
 *
 * ----------------------------------------------------------------------------
 * THE SECOND ROW IN THIS FILE THAT IS NOT FROM THE SHEET, AND THE FIRST THAT
 * CONTRADICTS IT. `WoWSimWorksheet.xlsx` gives Bane of Agony 13.3% a tick,
 * which over the eight ticks it then had is 1.064 in total. The ruleset owner
 * has since stated the figure directly, with the cadence and the ramp in the
 * same message: "ticks every 2 seconds, lasts 24 seconds, benefits from 160% of
 * the character sheet spell power", worked through as "552 + 500 * 1.6 = 1352"
 * for a caster with 500 spell power.
 *
 * SO IT SUPERSEDES THE SHEET, by the standing rule that the later and more
 * specific statement from the owner wins -- the same way the sheet itself
 * superseded `WoWForeverWarriorAbilities.xlsx` on Rend and Revenge. Both sites
 * say so, because a reader who knows the sheet would otherwise read 1.6 as a
 * transcription error.
 *
 * IT IS A TOTAL AND THE TICKS DIVIDE IT, which is why this constant is not
 * named `_TICK_`. `BANE_OF_AGONY_TICK_SHARES` in `auras/warlock.ts` holds the
 * ramp that splits it, and both the flat 552 and this coefficient are split by
 * the SAME shares -- so a tick is `(552 + SP * 1.6) * share` however the ramp
 * is read.
 *
 * WORTH ROUGHLY HALF AGAIN what the sheet gave it: 1.6 against 1.064, on an
 * effect that is a fifth of the SM/DS profile's damage.
 * ----------------------------------------------------------------------------
 */
export const BANE_OF_AGONY_SP_COEFFICIENT = 1.6;
export const SIPHON_LIFE_TICK_SP_COEFFICIENT = 0.05;
export const CORRUPTION_TICK_SP_COEFFICIENT = 0.2;
export const SHADOW_BOLT_SP_COEFFICIENT = 0.857;
export const INCINERATE_SP_COEFFICIENT = 0.714;
export const CONFLAGRATE_SP_COEFFICIENT = 0.429;
export const SHADOWBURN_SP_COEFFICIENT = 0.429;
export const SEARING_PAIN_SP_COEFFICIENT = 0.429;

/** Bane of Doom: 400% spell power on its one hit, the owner's figure. */
export const BANE_OF_DOOM_SP_COEFFICIENT = 4.0;

/**
 * Soul Fire: NO FIGURE HAS BEEN GIVEN, and this is Classic's.
 *
 * ----------------------------------------------------------------------------
 * The owner supplied Soul Fire's damage, cost, cast time and cooldown and no
 * coefficient, and `WoWSimWorksheet.xlsx` has no row for it. Classic's is its
 * cast time over 3.5, CAPPED at 1.0 -- a six-second cast is 100%. Borrowed so
 * the spell is not unreachable, under a `PLACEHOLDER_` name so nothing reads it
 * without seeing that, and it is a question for the owner.
 * ----------------------------------------------------------------------------
 */
export const PLACEHOLDER_SOUL_FIRE_SP_COEFFICIENT = 1.0;

/** Immolate, both halves: the hit, then the burn per tick. */
export const IMMOLATE_SP_COEFFICIENT = 0.2;
export const IMMOLATE_TICK_SP_COEFFICIENT = 0.13;

/*
 * WRACK: 14.3% of spell power PER TICK, six ticks one second apart.
 *
 * ----------------------------------------------------------------------------
 * THE ONE ROW IN THIS FILE THAT IS NOT FROM THE SHEET. `WoWSimWorksheet.xlsx`
 * lists nine Warlock spells and Wrack is not one of them, so this number was
 * supplied by the ruleset owner directly, in the same message that confirmed
 * the cadence: "14.3% of spell power each tick, ticks every second for 6
 * seconds, 6 total ticks."
 *
 * SAID HERE RATHER THAN FOLDED IN, because everything around it is transcribed
 * from one document and a reader who knows that would otherwise look for this
 * row in the sheet and not find it. The authority is the same -- it is the
 * owner either way -- but the PROVENANCE is different, and the next refresh of
 * the sheet will not contain this line.
 *
 * SIX TICKS AT 14.3% IS 0.858 OVER THE CHANNEL, which is Shadow Bolt's 0.857
 * delivered in twice the time. That is worth knowing before reading this as a
 * buff: the coefficient closes the DATA gap and does NOT make Wrack worth
 * casting, because the reason to cast it is still unmodelled. See `WRACK` in
 * `abilities/warlock.ts`.
 * ----------------------------------------------------------------------------
 */
/*
 * DOUBLED AT 1.60.1.70755: "Spell damage coefficient doubled, to match the
 * expected coefficient per cast time of 0.286 per second." So 28.6% a tick,
 * 1.716 over the six-second channel.
 */
/*
 * AND x0.7 SINCE THE OWNER'S 2026-11-11 NOTE, "Wrack damage reduced by 30%".
 * Client 1.60.1.70888 shows the flat half moving 86 -> 60; the owner then
 * ruled the scaling takes the cut too: "Cut wrack's spell power scaling as
 * well."
 */
export const WRACK_DAMAGE_REDUCTION_70888 = 0.7;
export const WRACK_TICK_SP_COEFFICIENT = 0.286 * WRACK_DAMAGE_REDUCTION_70888;

// ---------------------------------------------------------------------------
// Druid
// ---------------------------------------------------------------------------

/**
 * Ferocious Bite: 3.75% of attack power per combo point spent -- the sheet's 3%
 * raised 25% at 1.60.1.70755 ("base points and attack power scaling increased
 * by about 25%"). "About" is taken as exactly a quarter; Rip, Rake and Pounce
 * were raised by the same sentence and get the same treatment.
 */
export const FEROCIOUS_BITE_AP_COEFFICIENT_PER_COMBO_POINT = 0.0375;

/**
 * Rip: 4% of attack power per combo point spent, OVER THE WHOLE DURATION.
 *
 * ----------------------------------------------------------------------------
 * THE NAME USED TO SAY `RIP_TICK_...` AND THE COMMENT USED TO SAY "PER TICK",
 * and nothing in the source ever did. The sheet's own notation key separates
 * the two cases -- `N% per tick` for an effect stated per tick, and
 * `N%*combo point spent` for one multiplied by what the finisher spent -- and
 * Rip's row carries the SECOND marker and not the first. So the per-tick
 * reading contradicted the notation documented one line above it in
 * `docs/spell-coefficients.md`.
 *
 * Rip has SIX ticks (12 seconds at 2), so the per-tick reading was paying
 * `0.04 x points x 6` -- 120% of attack power on a five-point Rip instead of
 * 20%, six times the stated figure. The ruleset owner reported the Cat's damage
 * as too high and named Rip: "rip should be 4% attack power coefficient per
 * combo point spent over its duration NOT each tick; each tick should be
 * 4%/6 attack power coefficient per combo point spent."
 *
 * `ripAura` divides this across the ticks THE SAME WAY it divides the flat
 * damage, which is the structural point: both halves of a Rip tick now come
 * from one duration total over one tick count, so they cannot drift apart
 * again. The flat half was always a duration total -- `RIP_BY_COMBO_POINT`
 * divided by the tick count -- and only the coefficient was per tick, and that
 * inconsistency between the two halves of the same effect was the tell.
 * ----------------------------------------------------------------------------
 */
// 5% since 1.60.1.70755, the 4% raised a quarter. See Ferocious Bite's.
export const RIP_AP_COEFFICIENT_PER_COMBO_POINT = 0.05;

export const STARFIRE_SP_COEFFICIENT = 1;
export const WRATH_SP_COEFFICIENT = 0.57;
export const INSECT_SWARM_TICK_SP_COEFFICIENT = 0.158;

/** Moonfire, both halves. */
export const MOONFIRE_SP_COEFFICIENT = 0.15;
export const MOONFIRE_TICK_SP_COEFFICIENT = 0.13;

/**
 * Rake: 1% of attack power on the hit, and 5.5% PER TICK on the bleed.
 *
 * ----------------------------------------------------------------------------
 * THE TICK DOES NOT COME FROM THE SHEET. `WoWSimWorksheet.xlsx` states 1% for
 * both halves and that is what shipped; the ruleset owner has since given the
 * tick directly as **5.5%**, and a later statement from the owner outranks the
 * sheet exactly as the sheet outranked the Warrior ability spreadsheet on Rend,
 * Revenge and Thunder Clap.
 *
 * THE HIT IS UNCHANGED AT 1%, which is the half to be careful about: the owner
 * moved one of the two numbers, so reading "Rake is 5.5%" and setting both
 * would quietly inflate the direct damage as well.
 *
 * RECORDED HERE BECAUSE A REFRESH OF THE SHEET WILL NOT CARRY IT -- the same
 * reason Wrack's 14.3% says so beside its own constant. A reader who knows the
 * sheet would otherwise read this as drift.
 * ----------------------------------------------------------------------------
 */
// Both raised a quarter at 1.60.1.70755. See Ferocious Bite's.
export const RAKE_AP_COEFFICIENT = 0.0125;
export const RAKE_TICK_AP_COEFFICIENT = 0.06875;

/**
 * Swipe: 3% of attack power.
 *
 * ----------------------------------------------------------------------------
 * THE SHEET SAYS 10% AND THE PATCH NOTES SAY 3%, AND THE NOTES ARE LATER. The
 * 1.60.1.70170 notes read "Fixed a bug causing Swipe to not scale with Attack
 * Power. It will now correctly gain 3% of the Druid's attack power" -- so the
 * figure Forever has now SHIPPED is three, and `WoWSimWorksheet.xlsx` records
 * what it was meant to be before the fix landed.
 *
 * THE SAME RULE RAKE'S TICK RUNS ON: a later statement from the owner outranks
 * the sheet, and it is recorded here because a refresh of the sheet will not
 * carry it and a reader who knows the sheet would read 0.03 as drift.
 *
 * WORTH NOTHING TO EVERY PROFILE, and that is not a reason to leave it. Swipe is
 * in no priority list -- it is a three-target rage ability and every encounter
 * here has one target -- so this moves no figure in the baseline table. What it
 * changes is what the number MEANS the day a multi-target encounter exists.
 * ----------------------------------------------------------------------------
 */
export const SWIPE_AP_COEFFICIENT = 0.03;

/**
 * Lacerate: 20% of WEAPON DAMAGE per existing application, per tick.
 *
 * 20 SINCE THE OWNER'S 2026-12-04 NOTES ("Lacerate weapon damage per stack
 * increased to 20% (was 10%)"), which the client's spellbook and talent tooltips
 * both read at 1.60.1.71139. It was 10% off the sheet.
 *
 * The only row on the sheet that is a weapon-damage fraction AND stacking AND
 * per tick at once, which is why it is a number here rather than a note beside
 * the ability: at three stacks each tick carries 30% of a swing.
 */
export const LACERATE_TICK_WEAPON_FRACTION_PER_APPLICATION = 0.2;

/**
 * The rows the sheet marks "weapon damage", which carry no coefficient because
 * the damage IS the weapon's and attack power reaches it through the weapon.
 *
 * Listed so the transcription covers every row of the sheet and a reader can
 * see that none was dropped. `tests/game/ownerCoefficients.test.ts` checks each
 * one still scales with the weapon.
 */
export const WEAPON_DAMAGE_SOURCES = [
  // Warrior
  'mortal_strike',
  'heroic_strike',
  'slam',
  'cleave',
  'overpower',
  'whirlwind',
  'spearing_strike',
  // Paladin
  'seal_of_command',
  'holy_strike',
  // Hunter
  'sniper_shot',
  'aimed_shot',
  'multi_shot',
  'raptor_strike',
  'mongoose_bite',
  'strider_kick',
  // Rogue
  'backstab',
  'ghostly_strike',
  'sinister_strike',
  'mutilate',
  'hemorrhage',
  // Shaman
  'stormstrike',
  // Druid
  'shred',
  'claw',
  'maul',
  'primal_bite',
] as const;

/**
 * The rows the sheet states as ZERO on both axes: flat damage, and no scaling.
 *
 * Also listed rather than omitted, because "the owner says this does not scale"
 * and "nobody has looked at this" are different claims and the audit exists to
 * tell them apart.
 */
export const FLAT_DAMAGE_SOURCES = [
  'execute',
  'shield_slam',
  'intercept',
  'hamstring',
  'summon_hawk',
] as const;

/**
 * THE EIGHT AREA SPELLS, round 57 -- the OWNER'S figures, given directly.
 *
 * ----------------------------------------------------------------------------
 * None is a row in `WoWSimWorksheet.xlsx`, which states area coefficients only
 * for the area abilities that already existed (Blast Wave, Consecration,
 * Thunder Clap, Swipe, Multi-Shot, Fire Nova). They shipped as `PLACEHOLDER_`
 * zeros in the first half of the round and the owner supplied all eight in
 * answer -- so, like Wrack's 14.3%, A REFRESH OF THE SHEET WILL NOT CARRY THEM,
 * and a reader who knows the sheet should not read them as drift.
 *
 * PER TICK for the five channels and Magma Totem's pulse, per cast for Arcane
 * Explosion and Holy Nova -- the owner's own units.
 *
 * VOLLEY READS RANGED ATTACK POWER, not spell power, the way Forever's Arcane
 * Shot does, so it is added into the tick's flat damage exactly as
 * `ARCANE_SHOT_RAP_COEFFICIENT` is.
 * ----------------------------------------------------------------------------
 */
export const HELLFIRE_TICK_SP_COEFFICIENT = 0.022;
export const RAIN_OF_FIRE_TICK_SP_COEFFICIENT = 0.03;
export const VOLLEY_TICK_RAP_COEFFICIENT = 0.03;
export const ARCANE_EXPLOSION_SP_COEFFICIENT = 0.143;
export const BLIZZARD_TICK_SP_COEFFICIENT = 0.03;
export const HOLY_NOVA_SP_COEFFICIENT = 0.107;
export const HURRICANE_TICK_SP_COEFFICIENT = 0.03;
export const MAGMA_TOTEM_PULSE_SP_COEFFICIENT = 0.0255;
