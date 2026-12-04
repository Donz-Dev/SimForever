import type { AbilityModifier } from '../combat/abilityModifiers';
import type { ThreatModifier } from '../combat/threat';
import type { AttackTableKind } from '../combat/attackTable';
import type { Combatant } from '../actors/Combatant';
import type { DamageSchool } from '../combat/DamageSchool';
import type { Milliseconds } from '../time';
import type { ResourceType } from '../resources';
import type { StatModifierSpec } from '../stats';
import type { SimulationContext } from '../simulation/SimulationContext';
import type { ScheduledEvent } from '../events';

/**
 * What happens when an aura is applied to a target that already has it.
 *
 * - `reset`  restart the full duration (the WoW default)
 * - `extend` add the duration to whatever remains, up to a cap
 * - `ignore` leave the existing timer alone
 */
export type AuraRefreshBehaviour = 'reset' | 'extend' | 'ignore';

/** The periodic half of an aura: DoT ticks, HoT ticks, resource ticks. */
export interface PeriodicEffect {
  readonly intervalMs: Milliseconds;
  /** Runs on every tick, including one at the moment the aura expires. */
  onTick(context: SimulationContext, aura: AuraInstance): void;
  /**
   * Its ticks STILL HAPPENED if this aura's window elapsed before the pull.
   *
   * ============================================================================
   * DECLARED, NOT DERIVED, AND THE REASON IS THAT THE ENGINE CANNOT TELL THE
   * TWO KINDS OF PERIODIC EFFECT APART.
   *
   * A pre-combat action's lead time is real: `runPrecombat` ages whatever the
   * cast applied, and an aura whose window is already over is REMOVED, because
   * "a twenty-second buff used thirty seconds before the pull is not a buff the
   * character has". For a BUFF that is the whole story. For a periodic it
   * throws the ticks away, and whether that is right depends entirely on what
   * the ticks DO:
   *
   *   a resource granted to the carrier   ACCRUAL. The character spent those
   *                                       seconds generating it and arrives
   *                                       with it, so it has to be delivered
   *   damage dealt to a target            NOT accrual. It would be damage in a
   *                                       fight that had not started, and "a
   *                                       fight that began before it started
   *                                       would be a different fight"
   *
   * NOTHING ON THE DEFINITION DISTINGUISHES THEM: both are an `onTick` closure,
   * and what it does is decided inside. So the aura says which it is, and the
   * default is the safe one -- an undeclared periodic loses its elapsed ticks,
   * which is what every DoT in the project wants.
   *
   * ----------------------------------------------------------------------------
   * BLOODRAGE IS THE ONE CALLER AND THE OWNER SPECIFIED THE TOTAL: "you get 10
   * rage instantly, and then another 1 rage per second for 10 seconds ... You
   * end up with exactly 20 rage generated from Bloodrage after 10 seconds."
   * Their own openers use it at a TEN SECOND lead on all three Warriors, which
   * is exactly the duration -- so without this the over-time half was lost and
   * the warrior arrived with 10 of the 20.
   *
   * THE ARITHMETIC DOES NOT DOUBLE-COUNT AT A SHORTER LEAD, which is the thing
   * to check rather than assume. The ticks already scheduled keep firing after
   * the pull and stop when the AGED window closes, so a four-second lead
   * delivers four here and six in the fight. `precombat.test.ts` drives both.
   * ============================================================================
   */
  readonly accruesBeforeCombat?: boolean;
  /**
   * A POOL OF DAMAGE THIS APPLICATION CONTRIBUTES, delivered a share per tick,
   * with a re-application ROLLING the undelivered remainder into the new total.
   *
   * ----------------------------------------------------------------------------
   * DEEP WOUNDS IS WHY, and the ruleset owner's wording is the specification:
   * "it deals a portion (1/6th) of its damage every 2 seconds. If another crit
   * happens during the duration the duration resets to 12 seconds, and any
   * remaining damage from the previous application is rolled over into the new
   * total pool from which the next 1/6th damage tick pulls."
   *
   * SO A REFRESH IS NOT A RESET HERE, AND NO EXISTING FIELD COULD SAY THAT.
   * `refreshBehaviour` has three values and all three throw the old damage
   * away: `reset` restarts the clock, `extend` adds to it, `ignore` declines.
   * None carries the undelivered remainder forward, so a bleed re-applied at
   * nine tenths spent silently lost nine tenths of a stack -- a smaller number
   * and no error.
   *
   * THE ENGINE OWNS THE ARITHMETIC AND CONTENT OWNS THE NUMBER, which is the
   * division this codebase draws everywhere else: this function answers "how
   * much does THIS application add", the engine decides how a pool is split,
   * rolled and drawn down, and `onTick` spends what `drawFromPool` hands back.
   * A content effect doing its own pool arithmetic is how two of them end up
   * disagreeing.
   *
   * THE SHARE PER TICK IS DERIVED, not declared: `durationMs / intervalMs`.
   * Deep Wounds' "1/6th" is 12 seconds at 2-second ticks, so declaring the six
   * as well would be a third copy of a number the other two already fix, and
   * the copy is what goes stale when a cadence moves.
   * ----------------------------------------------------------------------------
   */
  readonly pool?: (context: SimulationContext, aura: AuraInstance) => number;
  /**
   * When the FIRST tick lands, if not one whole interval from now.
   *
   * Takes the context so it can roll, which is the reason it exists: a
   * passive that ticks on its own timer did not start that timer when the
   * pull did. Anger Management generates a rage every three seconds whether
   * or not anyone is fighting, so a character entering combat is somewhere
   * random inside the current three seconds -- and every fight in a batch
   * starting its first tick at exactly 3000ms is a fiction that would show
   * up as an artificially tight distribution.
   *
   * Only the first tick. The rest chain at the plain interval.
   */
  firstTickDelay?(context: SimulationContext): Milliseconds;
}

/**
 * How an aura changes the NEXT cast of an ability it names.
 *
 * ------------------------------------------------------------------------------
 * THE SHAPE FOUR CLASSES ASKED FOR, and the reason none of the existing
 * declarations fitted.
 *
 *   `abilityCastTime`    a STANDING talent reduction, resolved once when the
 *                        character is built. Improved Starfire's half second
 *                        is always there; Eclipse's is there twice and then
 *                        gone.
 *   an ordinary aura     reaches every ability or none. Nothing on
 *                        `AuraDefinition` selects one.
 *   content, in `onCast` too late. Cast time is resolved by the engine BEFORE
 *                        `onCast` runs, which is exactly why Stormstrike's
 *                        +20% could be done in content and this cannot.
 *
 * WHO WANTS IT: Eclipse on the Druid, Maelstrom Weapon on the Shaman -- the
 * Enhancement capstone -- and, when those classes arrive, Presence of Mind,
 * Hot Streak and Arcane Concentration on the Mage and Inner Focus on the
 * Priest. Nature's Swiftness wants it too and wants to select by SCHOOL, which
 * is deliberately not here yet: see the note on `abilityIds`.
 * ------------------------------------------------------------------------------
 */
export interface CastModifier {
  /**
   * The abilities this changes. An ability not named here is untouched, and an
   * empty list matches nothing.
   *
   * BY ID, OR `ALL_ABILITIES` FOR A MODIFIER THAT NAMES NO SPELL. Clearcasting
   * is "your next damage or healing spell or offensive ability", which is not a
   * list and never will be -- so it passes the catch-all key and narrows with
   * the three clauses below. That is the same `'*'` convention
   * `AbilityModifiers` already uses, so a reader meets one idea rather than two.
   *
   * SELECTING BY SCHOOL IS STILL NOT HERE, and "every ability" and "every
   * SPELL" are still different sets: a `school` on every `Ability` would be a
   * field that is silent when forgotten, which is the failure mode this project
   * keeps meeting.
   *
   * PRESENCE OF MIND USED TO BE THE EXAMPLE HERE -- "the catch-all does not
   * help it" -- and it is not any more. What closed the gap for it was not a
   * school but the NARROWING CLAUSES below: "your next non-channeled,
   * non-instant spell" is the catch-all plus `requiresCastTime` plus
   * `excludesChannel`, and for a Mage those select exactly the spells, which
   * `presenceOfMind.test.ts` measures over every built Mage book rather than
   * assuming. **The named list it had instead is what went wrong**: Arcane
   * Wrath arrived and nobody added it.
   *
   * SO A NAMED LIST IS THE LAST RESORT AND NOT THE SAFE DEFAULT. A clause that
   * describes the set covers the ability added next year; a list covers the
   * abilities somebody remembered.
   */
  readonly abilityIds: readonly string[];
  /**
   * Abilities this does NOT change, even though `abilityIds` matched them.
   *
   * Clearcasting's own wording: "not consumed by Wrath". An exclusion is the
   * only way to say that against a catch-all, and naming it here keeps the
   * exception where a reader of the modifier will find it.
   */
  readonly exceptAbilityIds?: readonly string[];
  /**
   * Only match an ability that actually COSTS something.
   *
   * Clearcasting is "not consumed by ... spells or abilities that cost no
   * resources", and without this it would be spent on the next free ability --
   * a charge thrown away, which looks exactly like one that worked. The same
   * shape `requiresCastTime` has, and for the same reason.
   */
  readonly requiresCost?: boolean;
  /**
   * Only match an ability whose cost is paid in THIS resource.
   *
   * Poised is "your next ENERGY ability", and a Druid owns mana, rage and
   * energy at once -- so `requiresCost` alone would let a mana spell eat a
   * charge meant for a Shred.
   */
  readonly requiresResource?: ResourceType;
  /**
   * Only match an ability that ROLLS A COMBAT TABLE.
   *
   * ----------------------------------------------------------------------------
   * THIS IS THE RULESET OWNER'S DEFINITION OF "OFFENSIVE", and it is already
   * written down: asked which abilities Focused Rage reduces, they ruled that
   * "an ability is offensive if it is PROCESSED THROUGH A COMBAT TABLE. Heroic
   * Strike, Thunder Clap and Sunder Armor are; Battle Shout is not."
   *
   * So Clearcasting's "offensive ability" is this, and the Druid's Battle Shout
   * -- Demoralizing Roar, ten rage and no table -- does not consume it.
   *
   * DERIVED RATHER THAN LISTED, which is the argument `attackAbilityCost` makes
   * for the same rule: a list would need editing every time an ability was
   * added, and the edit that was forgotten would silently spend the charge on
   * the wrong thing.
   * ----------------------------------------------------------------------------
   */
  readonly requiresAttackTable?: boolean;
  /**
   * AND A HEAL COUNTS TOO (round 72): Clearcasting's "your next damage OR
   * HEALING spell". A heal rolls on no table, so `requiresAttackTable` alone
   * would refuse every one; this lets an ability marked `heals` through.
   */
  readonly healsCount?: boolean;
  /** Milliseconds taken off the cast, before haste. */
  readonly castTimeReductionMs?: Milliseconds;
  /**
   * Fraction of the cast removed: 0.2 is a fifth faster, 1 is instant.
   *
   * Applied to the BASE cast time rather than the hasted one, so haste and
   * this compose the same way round however they are ordered.
   */
  readonly castTimeFraction?: number;
  /** Fraction of the resource cost removed. 1 makes the cast free. */
  /**
   * A FLAT amount off the cost, applied before `costFraction`.
   *
   * --------------------------------------------------------------------------
   * ADDED BY THE ROGUE DIVE, for Thousand Cuts -- energy off the next Hemorrhage
   * or Backstab, per stack. Every earlier caller was a PERCENTAGE, which is why
   * only `costFraction` existed.
   *
   * THE TWO ARE NOT INTERCHANGEABLE, and that is this project's standing warning
   * about exactly this shape: a flat 15 off a 35-energy strike is not 15% of it.
   * `abilityCost` carries the same note for talents, where a flat reduction is
   * right for a 20-rage strike and wrong for a 380-mana spell.
   * --------------------------------------------------------------------------
   */
  readonly costReduction?: number;
  readonly costFraction?: number;
  /**
   * Multiply both fractions and the flat reduction by the current stacks.
   *
   * Maelstrom Weapon is 20% a stack to five; Eclipse is a flat half second a
   * charge and takes one charge per Starfire rather than scaling, so it leaves
   * this off.
   */
  readonly scalesWithStacks?: boolean;
  /**
   * What a cast spends, and the two answers are genuinely different effects.
   *
   * ----------------------------------------------------------------------
   *   `stack`  one charge, dropping the aura at zero. Eclipse: "your next 2
   *            Starfire spells", which is two casts each getting the full
   *            half second.
   *   `all`    the whole aura, however many stacks it held. Maelstrom
   *            Weapon: "your NEXT Lightning Bolt", which is ONE cast that
   *            every stack paid for together.
   *
   * Spending a stack where the effect spends all of them leaves four stacks
   * behind for the next cast, which reads as a working talent and is worth
   * several times what it should be. That is the whole reason this is not a
   * boolean.
   *
   * The sibling of `consumedBySwing` and `consumedByBlock`, for the same
   * reason all three exist: a charge limit is not a duration, and an aura
   * that expires on time alone cannot express one.
   *
   * SPENT AT CAST START, on the cast that benefits. `durationMs` still
   * applies as a backstop for a caster who casts something else instead.
   * ----------------------------------------------------------------------
   */
  readonly consumedByCast?: 'stack' | 'all';
  /**
   * Only match an ability that HAS a cast time.
   *
   * "Your next Nature spell with a casting time less than 10 sec." An instant
   * must not eat a charge meant for a cast, which would otherwise happen the
   * moment a priority list reached Moonfire.
   */
  readonly requiresCastTime?: boolean;
  /**
   * Do NOT match an ability whose effect occupies its cast.
   *
   * ==========================================================================
   * Presence of Mind is "your next NON-CHANNELED, non-instant spell", on the
   * ruleset owner's wording -- and a modifier that makes a cast instant is
   * exactly what must not touch a channel. Zeroing the cast of one delivers a
   * fraction of its effect, spends its cooldown, and reports a successful cast:
   * a smaller number and no error.
   *
   * `spreadsEffectAcrossCast` IS THE TEST AND IT IS NOT `channelTicks` ALONE.
   * Evocation declares no ticks and is still a channel -- see that function,
   * which is shared with `runPrecombat` because both are places a cast time
   * gets zeroed.
   *
   * SEPARATE FROM `requiresCastTime`, which is the near miss: a channel HAS a
   * cast time, so that clause matches one gladly. The two clauses say "not an
   * instant" and "not a channel", which are the owner's two words and two
   * different questions.
   * ==========================================================================
   */
  readonly excludesChannel?: boolean;

  /**
   * Does not apply, and is NOT CONSUMED, while the caster carries this aura.
   *
   * ==========================================================================
   * "Heating Up is no longer consumed if the Mage also had Presence of Mind
   * active for the Pyroblast cast."
   *
   * WHY `requiresCastTime` DOES NOT ALREADY SAY THIS, which is the near miss:
   * that flag reads the ability's DECLARED `castTimeMs`, not what this cast
   * resolves to. Pyroblast always declares a cast time, so Heating Up always
   * matched and was always spent -- even on a cast Presence of Mind had already
   * made instant, where its 75% had nothing left to reduce. Three stacks thrown
   * away on a free cast, and nothing on the results page to say so: the aura
   * reported its uptime and the Pyroblast was instant either way.
   *
   * ONE AURA ID RATHER THAN A PREDICATE, because that is the whole of what the
   * note asks and a predicate on `CastModifier` would be the first closure in a
   * structure that is otherwise plain data -- unprintable, uncomparable, and
   * outside what the APL panel can describe.
   *
   * IT SUPPRESSES THE EFFECT AS WELL AS THE CONSUMPTION, which is the same
   * answer by a different route: a cast the named aura has already made instant
   * cannot be shortened again, so there is nothing for this modifier to do.
   * Saying "applies but is not consumed" would need a second field for a
   * difference nothing can observe.
   * ==========================================================================
   */
  readonly exceptWhileAura?: string;
  /**
   * Does not apply to, and is not consumed by, THESE abilities while the caster
   * carries THAT aura -- `exceptWhileAura` narrowed to a list of abilities.
   *
   * The Mage's Clearcasting at 1.60.1.70755: "Clearcasting is no longer
   * consumed on Arcane Missiles if Missile Barrage is active at the same time."
   * A catch-all modifier that must step aside for ONE ability while another
   * aura is up; `exceptWhileAura` alone would stand it aside for every spell.
   */
  readonly exceptAbilitiesWhileAura?: {
    readonly auraId: string;
    readonly abilityIds: readonly string[];
  };
}

/**
 * The static description of a buff or debuff. One definition, many instances:
 * this object is shared by every character carrying the effect, so it holds no
 * per-target state.
 *
 * Definitions are game content and live under `src/game`, never in the engine.
 */
export interface AuraDefinition {
  readonly id: string;
  readonly name: string;
  /** Lifetime in milliseconds. 0 means it lasts until explicitly removed. */
  readonly durationMs: Milliseconds;
  /** Defaults to 1. */
  readonly maxStacks?: number;
  /** Debuffs are shown and analysed separately from buffs. */
  readonly isDebuff?: boolean;
  /** Stat changes applied while active and removed on expiry. */
  readonly statModifiers?: readonly StatModifierSpec[];
  /** When true, stat modifiers are multiplied by the current stack count. */
  readonly modifiersScaleWithStacks?: boolean;
  /**
   * Whether this aura's DAMAGE multipliers add per stack instead of compounding.
   *
   * ----------------------------------------------------------------------------
   * THE OWNER'S RULING ON WINTER'S CHILL, and it is the only caller: "Winter's
   * Chill at 5 stacks is a 3x multiplier for Cone of Cold" -- 40% a stack read
   * ADDITIVELY, `1 + 0.4 x 5`, where this engine's default raises a damage
   * multiplier to the POWER of the count and would give 5.378.
   *
   * IT DEFAULTS TO COMPOUNDING, so nothing that existed moves. **A ruling covers
   * what it says and is not extended by analogy**: Improved Scorch's 3% a stack
   * keeps its 1.159, because at that size the two readings are a percent apart
   * and the owner ruled about a 40% one.
   *
   * IT ONLY MEANS ANYTHING ALONGSIDE `modifiersScaleWithStacks`, which is what
   * makes a modifier read the stack count at all, and it reaches every damage
   * reader of that flag through `stackedMultiplier`. The flat fields --
   * `flatDamageTaken`, `spellPowerTakenBySchool` -- are already linear and are
   * untouched.
   * ----------------------------------------------------------------------------
   */
  readonly additiveDamageStacks?: boolean;
  /** Multiplies damage the carrier deals. 1.1 is +10%. */
  readonly damageDoneMultiplier?: number;
  /**
   * THE MOST A STACKING MULTIPLIER MAY REACH (round 79), whatever the stack
   * count. A compounding 1.1 a stack passes 2.0 between the seventh and eighth
   * stack, so a cap expressed in STACKS cannot land on a stated multiple; this
   * caps the product instead. Read by every damage multiplier `stackedMultiplier`
   * produces for this aura. Absent means uncapped.
   */
  readonly maxStackedMultiplier?: number;
  /**
   * Multiplies damage the carrier deals OF PARTICULAR SCHOOLS.
   *
   * ----------------------------------------------------------------------------
   * THE ATTACKER'S MIRROR OF `damageTakenBySchool`, and the two sit beside each
   * other for the reason Fire Power and Curse of the Elements do: one raises the
   * fire damage a caster DEALS and the other the fire damage a target TAKES.
   * They are different effects and both apply.
   *
   * WHY IT IS ON THE AURA RATHER THAN ON `SchoolModifiers`. That collection is
   * built once, when the character is, so it can hold a talent's standing
   * "+10% Fire" and cannot hold an effect that comes and goes. Two Warlock
   * effects do exactly that and both were applied WHOLE-CHARACTER with a
   * written caveat admitting it -- `game/auras/warrior.ts` predicted this field
   * by name for Death Wish's "Physical" qualifier, which for a Warrior costs
   * nothing because every point of its damage is physical.
   *
   * THE CAVEAT WAS NOT A ROUNDING ERROR FOR A HYBRID. Demonic Sacrifice names
   * ONE school out of four demons; Shadow and Flame's two halves name OPPOSITE
   * schools on purpose, so Firelock carried x1.10 on every school twice where
   * it should carry x1.10 once per school.
   *
   * Schools not listed are untouched, exactly as on the target side.
   * ----------------------------------------------------------------------------
   */
  readonly damageDoneBySchool?: Partial<Record<DamageSchool, number>>;
  /**
   * Multiplies damage the carrier deals that is NOT a periodic tick.
   *
   * ----------------------------------------------------------------------------
   * THE SECOND FIELD IN THIS ENGINE THAT SELECTS ON THE KIND OF DAMAGE RATHER
   * THAN ON WHO DEALS IT, WHAT SCHOOL IT IS OR WHICH TABLE IT ROLLED. The first
   * is `Combatant.periodicDamageMultiplier`, which is Genesis -- "the periodic
   * damage and healing done by your spells AND abilities" -- and this is that
   * axis pointing the other way.
   *
   * IT IS AN AURA FIELD AND GENESIS IS A COMBATANT SCALAR, which is the whole
   * reason this is not one more argument to that one. Genesis is a talent and
   * lasts as long as the character; Eureka! is three charges that arrive and go.
   * `periodicDamageMultiplier` is read off the combatant and built once.
   *
   * WHY `damageDoneMultiplier` COULD NOT CARRY IT. That field reaches every
   * damage event the carrier produces, ticks included -- so Eureka!'s "periodic
   * effects get nothing from it" would be false for Ignite, for Pyroblast's burn
   * and for every Corruption tick inside the window. A bigger number and no
   * error.
   *
   * AND WHY `abilityModifiers: { '*': ... }` COULD NOT EITHER, which is the
   * nearer miss: it would select every ability, correctly, but
   * `abilityModifierFor` is never told whether the damage in front of it is a
   * tick. A tick carries its ability's id, so the catch-all finds it.
   * `DamageRequest.periodic` is the only thing that separates the two, and it
   * has carried that fact since the first DoT -- so this is a new READER of an
   * existing fact rather than a new fact.
   * ----------------------------------------------------------------------------
   */
  readonly nonPeriodicDamageMultiplier?: number;
  /** Multiplies damage the carrier takes, whatever school it is. */
  readonly damageTakenMultiplier?: number;
  /**
   * Multiplies damage the carrier takes FROM PARTICULAR SCHOOLS.
   *
   * Separate from `damageTakenMultiplier` because the two answer different
   * questions and a debuff often names only some schools: Curse of the
   * Elements raises every magic school by 8% and leaves physical alone, which
   * one number cannot express.
   *
   * Schools not listed are unaffected. Both multipliers apply when both are
   * present, which is correct -- "takes 20% more damage" and "takes 8% more
   * fire damage" are different effects on the same target.
   */
  readonly damageTakenBySchool?: Partial<Record<DamageSchool, number>>;

  /**
   * FLAT RESISTANCE THE CARRIER GAINS OR LOSES, by school -- Curse of the
   * Elements' "-75 to every Magic resistance". Summed with the carrier's own
   * resistance and FLOORED AT ZERO, by the owner's ruling: a curse cancels
   * resistance a target has and cannot take it below none. Spell Piercing is
   * the attacker's and is applied after the floor; see `Combatant.resistanceFor`.
   */
  readonly resistanceBySchool?: Partial<Record<DamageSchool, number>>;

  /**
   * Factors on the carrier's threat while the aura is up -- a stance, Righteous
   * Fury, Salvation. Each multiplies; see `engine/combat/threat.ts`.
   */
  readonly threatModifiers?: readonly ThreatModifier[];
  /**
   * The same again, but reaching PERIODIC damage only.
   *
   * ----------------------------------------------------------------------------
   * "INCREASING THE DAMAGE THEY TAKE FROM YOUR OTHER SHADOW DAMAGE OVER TIME
   * EFFECTS BY 10%" -- Wrack, and that clause is the whole reason to cast it.
   *
   * A SEPARATE FIELD AND NOT A FLAG ON THE ONE ABOVE, because an aura may want
   * both and a flag would force a choice. It is not folded into
   * `damageTakenBySchool` for the reason the clause went unmodelled for as long
   * as it did: a plain Shadow vulnerability would also raise Shadow Bolt, which
   * is over half of the SM/DS profile's damage. That is a much bigger number
   * wearing the right label rather than an approximation.
   *
   * "OVER TIME" IS `DamageRequest.periodic`, which every damage-over-time tick
   * here sets and no cast does -- INCLUDING A CHANNEL'S TICKS, which are casts.
   * So Wrack's own ticks are correctly not amplified by Wrack's own debuff,
   * which is what the word "other" asks for and what nothing else would give.
   * ----------------------------------------------------------------------------
   */
  readonly periodicDamageTakenBySchool?: Partial<Record<DamageSchool, number>>;
  /**
   * Per-ability modifiers that hold only while this aura is up, keyed by
   * ability id.
   *
   * ----------------------------------------------------------------------------
   * `AbilityModifiers` ON THE COMBATANT IS BUILT ONCE AND SAYS SO: "an effect
   * that comes and goes during combat belongs in an aura, which has the
   * lifecycle for it." This is that field, and it carries the same shape --
   * crit chance in percentage POINTS, a crit multiplier bonus on the bonus
   * half, and a damage multiplier.
   *
   * COMBINED WITH THE STATIC ONE RATHER THAN REPLACING IT, by the same rule
   * two static modifiers follow: chances add and damage multiplies. A talent
   * granting +5% crit to Shred and an aura granting +100 are two effects on
   * one cast and both apply.
   *
   * Read at the two points `abilityModifiers` already is, so an ability
   * respects it without knowing it exists -- which is the guard the three
   * modifier scopes were built around.
   * ----------------------------------------------------------------------------
   */
  readonly abilityModifiers?: Readonly<Record<string, AbilityModifier>>;
  /**
   * SPELL POWER THAT WHOEVER ATTACKS THIS COMBATANT READS, per school.
   *
   * ----------------------------------------------------------------------------
   * THE OTHER SIDE OF `SchoolModifier.spellPower`, AND THE DIFFERENCE IS WHOSE
   * GEAR IT IS. That one is "+161 to damage done by YOUR Holy spells" and lives
   * on the attacker; this is "Holy damage TAKEN increased by up to 161" and lives
   * on the target, so every attacker reads it and none of them owns it.
   *
   * `damageTakenBySchool` IS NOT IT, which is the mistake this field exists to
   * stop being made again. That one MULTIPLIES, and the Paladin's Judgement of
   * the Crusader was left inert for a year with a comment saying a flat
   * per-school bonus had no declaration -- reading its 161 as a multiplier would
   * have been absurd, so nothing was applied at all.
   *
   * "UP TO" IS THE WORD THAT DECIDES THE ARITHMETIC, on the ruleset owner's
   * ruling. It is spell POWER, not flat damage: each ability scales it by its own
   * coefficient, so a seal at 20% gains a fifth of it and Consecration gains 9.5%
   * of it a tick. A flat 161 added to every Holy hit would roughly treble a
   * seal, and "increasing Holy damage taken by 161" is how the source would have
   * had to word that.
   *
   * ADDED, NEVER MULTIPLIED, across auras -- two debuffs granting Holy power are
   * one pool, the same rule `SchoolModifier.spellPower` combines by.
   * ----------------------------------------------------------------------------
   */
  readonly spellPowerTakenBySchool?: Partial<Record<DamageSchool, number>>;
  /**
   * Flat damage added to each DIRECT attack against this combatant.
   *
   * ============================================================================
   * GIFT OF ARTHAS IS THE ONLY CALLER: "+8 damage to any direct damage
   * (non-damage over time) source", the ruleset owner's raid debuff.
   *
   * IT IS NOT `spellPowerTakenBySchool` AND IT IS NOT
   * `damageTakenBySchool`, which are the two neighbours it would otherwise be
   * folded into and both of which would be wrong in a way that still renders:
   *
   *   `damageTakenBySchool`       MULTIPLIES. There is no reading of "+8
   *                               damage" as a multiplier.
   *   `spellPowerTakenBySchool`   is POWER, scaled by each ability's own
   *                               coefficient -- so a seal at 20% would take
   *                               1.6 of it and an uncoefficiented swing none
   *                               at all. "Up to 161" is what a power line
   *                               reads like; a bare "+8 damage" is not.
   *
   * SCHOOL-BLIND, because the owner's wording is "any direct damage source"
   * and names none. A school-keyed version is what both neighbours are, and
   * adding one here would be inventing a scope the ruling does not have.
   *
   * ADDED TO THE BASE, WHICH IS THE OWNER'S OWN CHOICE between the two
   * readings they were offered -- so it is doubled by a crit and cut by armor
   * on a physical hit, rather than being a flat 8 bolted on after mitigation.
   * The consequence they accepted with it is that it sits INSIDE the off-hand
   * penalty, exactly as an ability's own flat damage does: `(weapon + power +
   * flat) x 0.5`, which is the rule `scaleByPower` already states.
   *
   * NON-PERIODIC IS CHECKED AT THE ONE READER rather than declared here,
   * because `DamageRequest.periodic` is the fact and this is the field. A tick
   * of a bleed is not a direct damage source.
   *
   * ADDED ACROSS AURAS, the rule `spellPowerTakenBySchool` already follows: two
   * debuffs each adding damage are two additions, not a product.
   * ============================================================================
   */
  readonly flatDamageTaken?: number;
  /**
   * Multiplies the damage this combatant DEALS through one attack table.
   *
   * ----------------------------------------------------------------------------
   * THE AURA-SHAPED SIBLING OF `AttackTableModifiers`, which is built once when
   * the character is and cannot come and go. Seal of the Crusader is the first
   * caller: it "attacks 40% faster, but deals less damage with each attack", and
   * the penalty has to arrive and leave with the seal.
   *
   * WHY NOT `damageDoneMultiplier`, which an aura already carries. That one is
   * whole-character, and would take the penalty to Judgement, Holy Shock and
   * Consecration as well -- none of which the haste it compensates for
   * accelerates. Keying it on the table lets the seal reduce exactly what it sped
   * up, which is the reading that leaves the clause doing its stated work.
   * ----------------------------------------------------------------------------
   */
  readonly damageDoneByTable?: Partial<Record<AttackTableKind, number>>;

  /**
   * Per-ability modifiers that apply to attacks made AGAINST the carrier.
   *
   * ----------------------------------------------------------------------------
   * THE MIRROR OF `abilityModifiers`, on the other side of the attack, and it
   * sits beside it for the same reason `damageTakenBySchool` sits beside
   * `damageDoneBySchool`: "your Ice Lance crits more" and "Ice Lance crits this
   * target more" are different effects and a debuff says the second.
   *
   * WINTER'S CHILL IS WHY. "Increases the chance your Ice Lance and Frostbolt
   * spells will critically hit the target by 2%, stacking up to 5 times" is a
   * crit bonus for two NAMED abilities carried by the TARGET, and neither
   * existing field could say it: `abilityCrit` is registered on the caster, and
   * an ordinary aura's `damageTakenBySchool` reaches a whole school with no way
   * to name an ability. It was the Mage's last talent with no declaration at
   * all.
   *
   * `critWhileAura` IS THE CASTER-SIDE ANSWER TO THE SAME SHAPE, built for
   * Shatter one PR earlier: a crit bonus that only counts inside a window. The
   * difference is whose window it is, and that is exactly the difference a
   * reader gets wrong -- Shatter reads a buff on the Mage, this reads a debuff
   * on the boss.
   *
   * READ AT THE TWO POINTS THE ATTACKER'S OWN MODIFIERS ARE, through
   * `Combatant.abilityModifierAgainst`, so an ability respects it without
   * knowing it exists. Reading it in only one of the two is how an effect
   * becomes quietly half of itself.
   *
   * `modifiersScaleWithStacks` REACHES IT, the way it reaches everything else.
   */
  readonly attackerAbilityModifiers?: Readonly<Record<string, AbilityModifier>>;
  /**
   * Ability ids whose COOLDOWN does not apply while this aura is up.
   *
   * ----------------------------------------------------------------------------
   * "Removes its cooldown", which Berserk says of Primal Bite and which
   * nothing else in the engine could express: `CastModifier` carries cast time
   * and cost, and an ability's cooldown lives in the `AbilityBook` where no
   * aura reaches.
   *
   * IT SUPPRESSES THE CHECK, IT DOES NOT CLEAR THE TIMER. The cooldown keeps
   * running underneath, so when the aura drops the ability is on whatever
   * remains of the cooldown from its last use -- which is what "removes its
   * cooldown FOR THE DURATION" means. Clearing it instead would hand back a
   * free cast at the moment the buff ended.
   * ----------------------------------------------------------------------------
   */
  readonly suppressesCooldownOf?: readonly string[];
  /**
   * A FRACTION off the carrier's global cooldown while this aura is up.
   *
   * ----------------------------------------------------------------------------
   * `0.1` is "reducing your global cooldown by 10%", which is Nature's Grace
   * and which nothing else could say: `baseGcdMs` is a property of the CLASS
   * carried on the combatant, and no aura reached it.
   *
   * SEPARATE FROM HASTE ON PURPOSE. Haste shortens a CAST and deliberately
   * does not touch the global cooldown in this engine -- a rule with its own
   * long comment in `casting.ts`. Nature's Grace grants both in one sentence
   * and they are two different effects, so folding the second into a haste
   * rating would make every other haste source shorten the global cooldown
   * too, which is a much bigger change wearing this talent's name.
   *
   * Floored by `MINIMUM_GCD_MS` at the point of use, which is the floor that
   * already existed for the talent path.
   * ----------------------------------------------------------------------------
   */
  readonly gcdFraction?: number;
  /**
   * An ABSORB SHIELD: how much damage this aura soaks before health is touched.
   *
   * ----------------------------------------------------------------------------
   * A FUNCTION OF THE TARGET, EVALUATED ONCE WHEN THE AURA IS APPLIED, because
   * every absorb in this ruleset is a share of something -- Templar's Bulwark
   * is "100% of your maximum health". Evaluating it per hit would let the
   * shield grow with a buff that landed after it, which is the same failure
   * pattern as a maximum health computed from live stats instead of a snapshot.
   *
   * The remaining pool lives on the INSTANCE, not here: two characters can
   * carry the same shield with different amounts left.
   *
   * `DamageResolution.absorbed` has existed and been hard-coded to zero since
   * the pipeline was written, with a comment saying the field was there so
   * adding absorbs later would not change its shape. This is that.
   * ----------------------------------------------------------------------------
   */
  readonly absorb?: (target: Combatant) => number;
  /**
   * DAMAGE THIS SHIELD SOAKS IS HEALING DONE BY ITS CASTER (round 73), the
   * owner's: "Absorbed damage counts as healing done for the purposes of
   * healing per second and total amount healed by the spell." Each draw on the
   * shield emits a `heal` event credited to the aura's source, under the
   * aura's id and name, with no overhealing -- a shield cannot soak more than
   * the blow. OPT-IN, so Ice Barrier and the Paladin's shields report as they
   * always have.
   */
  readonly absorbCountsAsHealing?: boolean;
  /**
   * WHEN THE CARRIER IS HIT (round 73): called after any damage that landed or
   * was soaked, table or not, with the amount the carrier took including what
   * a shield absorbed. Prayer of Mending's "the next time they take damage" --
   * the raid healer fight's blows roll on no table, so a `taken` reaction,
   * which only table damage reaches, never sees them.
   */
  readonly onCarrierDamaged?: (context: SimulationContext, aura: AuraInstance, taken: number) => void;
  /** Multiplies healing the carrier does. */
  readonly healingDoneMultiplier?: number;
  /**
   * Multiplies the carrier's REGENERATION of a resource while this is up.
   * 2 is "double the rate".
   *
   * ----------------------------------------------------------------------------
   * THE RATE, NOT THE CADENCE, AND THE DIFFERENCE IS LOAD-BEARING HERE. Energy
   * arrives twenty times a second at half an energy a tick; this multiplies what
   * each tick delivers and leaves the schedule alone, so "+100% energy
   * regeneration" is ten more energy a second rather than forty ticks a second.
   * The project has already been bitten once by reading a rate instruction as a
   * cadence instruction -- see `SMOOTH_TICKS_PER_SECOND` -- and that is why this
   * says which one it is in its name.
   *
   * ON THE AURA RATHER THAN IN THE REGEN RULE, so the shared energy rule does
   * not have to name a Rogue ability. `ResourceRegen.amountPerTick` has always
   * taken `(actor, context)` and `createPet` already multiplies focus through
   * it, which is why Adrenaline Rush's old reason -- "the engine has no
   * multiplier on it ... needs a rate multiplier on ResourceRegen" -- was a
   * claim about a hook that existed.
   * ----------------------------------------------------------------------------
   */
  readonly resourceRegenMultiplier?: Partial<Record<ResourceType, number>>;
  /**
   * A completed cast or attack ENDS this aura.
   *
   * ============================================================================
   * THE RULESET OWNER'S RULE, STATED GENERALLY: "Almost every completed cast or
   * attack breaks stealth/prowl, and for the purposes of this simulation the
   * only thing that doesn't is a rogue's premeditation."
   *
   * SO IT IS AN ENGINE RULE WITH ONE DECLARED EXCEPTION, which is the only
   * shape that survives: the alternative is every ability removing the aura in
   * its own `onCast`, and this project has written down three times what
   * happens then -- the one that forgets is silently wrong, and a stealth
   * window that outlives the attack that should have ended it is a bigger
   * number and no error. See `Ability.breaksActionAuras`.
   *
   * ----------------------------------------------------------------------------
   * TWO AURAS CARRY IT AND NEITHER IS A PROC. `stealth` and `prowl` are the
   * states the ruleset says an action ends. **CUTTHROAT DELIBERATELY DOES
   * NOT**, though it gates the same Ambush: it is a ten-second window the
   * owner ruled IS Ambush's stealth requirement, and it is spent by the Ambush
   * rather than broken by any swing that happens to land first. Tagging it
   * would quietly delete most of the talent.
   *
   * WHAT COUNTS AS AN ACTION IS THE ENGINE'S ANSWER AND IT IS TWO THINGS: a
   * cast that COMPLETED -- `runCast`, so a channel's first tick counts and an
   * interrupted cast does not -- and a SWING, including one replaced by an
   * on-next-swing ability. A proc's own damage is not a third: whatever
   * triggered it was already one of the two.
   * ============================================================================
   */
  readonly brokenByAction?: boolean;
  readonly periodic?: PeriodicEffect;
  /**
   * The ruleset counts this aura as a BLEED.
   *
   * ----------------------------------------------------------------------------
   * A TAG, NOT A MECHANIC. The engine attaches no behaviour to it at all: a
   * bleed already says what it DOES through `periodic`, `appliesArmor: false`
   * and its school. What this adds is the ability for something else to SELECT
   * on it, which is what "on Bleeding targets" wants and what nothing could ask.
   *
   * WHY IT IS A FLAG ON THE AURA AND NOT A LIST SOMEWHERE ELSE. The alternative
   * is a talent naming Rip, Rake and Lacerate by id, and this codebase has
   * written down twice what happens then: a fourth bleed is added, nobody
   * remembers the list, and the talent goes quietly weaker with nothing to
   * notice. Declared here, a new bleed is covered on the day it lands.
   *
   * IT IS NOT DERIVED FROM "physical, periodic and ignoring armor", which is a
   * true description of every bleed here, because the school and the armor rule
   * are decided inside `onTick` and are not visible on the definition. A
   * derivation that has to run the effect to answer is not a derivation.
   * ----------------------------------------------------------------------------
   */
  readonly isBleed?: boolean;
  /** Defaults to `reset`. */
  readonly refreshBehaviour?: AuraRefreshBehaviour;
  /**
   * Each auto-attack swing by the carrier consumes one stack, and the aura
   * falls off when the last one goes.
   *
   * WoW has a whole family of "for your next N swings" effects — Flurry,
   * Heroic Strike's queue, Sweeping Strikes — and an aura that expires on TIME
   * cannot express any of them. The charge is spent at the START of a swing, so
   * the swing that benefits is the swing that pays: an effect applied by a crit
   * mid-swing is not eaten by the swing that applied it.
   *
   * `durationMs` still applies as a backstop for a carrier who stops swinging.
   */
  readonly consumedBySwing?: boolean;
  /**
   * Each attack the carrier BLOCKS consumes one stack.
   *
   * The mirror of `consumedBySwing`, and needed for the same reason: "will
   * only block 2 attacks" is a charge limit, not a duration, and an aura that
   * expires on time alone cannot express it. Shield Block grants a large
   * block chance for seven seconds OR two blocks, whichever ends first.
   *
   * Keyed on the BLOCK rather than on being attacked, because that is what
   * the effect says. A swing that misses the carrier costs it nothing.
   *
   * `durationMs` still applies as a backstop for a carrier nothing hits.
   */
  readonly consumedByBlock?: boolean;
  /**
   * Stacks the aura begins with, when that is not one.
   *
   * A charge effect starts FULL -- Shield Block is two blocks from the moment
   * it is cast, not one that builds. Without this the only way to reach two
   * was to cast it twice, which is neither what the tooltip says nor possible
   * inside its own cooldown.
   */
  readonly chargesOnApply?: number;
  /**
   * A re-application restores the charges to FULL, rather than adding one.
   *
   * ----------------------------------------------------------------------------
   * "YOUR NEXT 3 SWINGS" IS NOT "UP TO 3". Flurry is the case: the ruleset
   * owner's wording is that any non-DoT critical strike restores it to three
   * swings, so a crit landing on a one-charge window gives three and not two.
   * `refresh` otherwise increments toward `maxStacks`, which is right for a
   * stacking debuff and wrong for a window that is re-opened.
   *
   * SEPARATE FROM `chargesOnApply` ON PURPOSE, though it reads as its natural
   * partner. Four auras declare that field -- Shield Block, Holy Shield,
   * Redoubt and the Mage's -- and making it govern refreshes as well would have
   * changed all four silently. Whether Holy Shield and Redoubt restore to full
   * or climb by one is a ruleset question nobody has asked; this field lets
   * Flurry answer it for itself without answering it for them.
   *
   * "Full" is `chargesOnApply` when it is set, and `maxStacks` otherwise, so an
   * aura that declares neither cannot use this and get a surprise.
   * ----------------------------------------------------------------------------
   */
  readonly refreshRestoresCharges?: boolean;
  /**
   * Lost when the carrier dies, rather than surviving the revive.
   *
   * ----------------------------------------------------------------------------
   * A REVIVE KEEPS AURAS BY DEFAULT, and that default is right for most of
   * them: `revivesOnDeath` exists so a fight can be measured through a death,
   * not so a death becomes a rebuffing exercise, and dropping everything would
   * switch off the assumed healer at the moment it is needed most.
   *
   * It is wrong for a SURVIVAL COOLDOWN. Last Stand and Shield Wall are spent
   * to prevent the death that just happened; carrying them through it would
   * mean a warrior gets the benefit of a cooldown that visibly failed, and
   * Last Stand in particular would carry its borrowed maximum health into a
   * pool that was just refilled.
   *
   * The flag is on the aura and not on the character, because which effects
   * survive dying is a property of the effect.
   * ----------------------------------------------------------------------------
   */
  readonly removedOnDeath?: boolean;
  /**
   * Changes the next cast of the abilities it names. See `CastModifier`.
   *
   * Read by `castAbility` and by `checkCast`, which BOTH have to see the same
   * numbers: a rotation that checked the full mana cost would refuse a spell
   * the character can actually afford, and would do it silently.
   */
  readonly castModifier?: CastModifier;
  /**
   * Runs when a cast spends this aura's `castModifier` charge, BEFORE the charge
   * goes -- so the stack count it reads is what the cast paid with.
   *
   * Maelstrom Weapon is why (2026-12-04): "that spell's damage by {5}% per
   * stack". The charge is spent when the bolt STARTS casting and the damage
   * lands when it ends, so the stacks have to be read here and carried to the
   * damage by something else.
   */
  readonly onCastChargeSpent?: (context: SimulationContext, aura: AuraInstance) => void;
  readonly onApply?: (context: SimulationContext, aura: AuraInstance) => void;
  readonly onExpire?: (context: SimulationContext, aura: AuraInstance) => void;
}

/**
 * One live copy of an aura on one target.
 *
 * Holds the mutable state a definition cannot: when it was applied, how many
 * stacks it has, and the queue handles for its pending expiry and next tick.
 * Those handles are how an aura removed early cleans up after itself instead of
 * leaving a ghost tick in the queue.
 */
export class AuraInstance {
  stacks: number;
  appliedAt: Milliseconds;
  expiresAt: Milliseconds;

  /**
   * Damage this aura will still soak, for an absorb shield.
   *
   * Set from `definition.absorb` when the aura is applied and drawn down by
   * the damage pipeline. Zero for every aura that is not a shield, so the
   * common case costs one number comparison.
   */
  absorbRemaining = 0;

  /**
   * Damage this aura has still to DEAL, for a periodic effect that pools.
   *
   * The mirror of `absorbRemaining` and set the same way: from the definition
   * when the aura is applied, drawn down as it is spent. Zero for every aura
   * that does not declare `periodic.pool`, so the common case costs nothing.
   *
   * ROLLED FORWARD BY A RE-APPLICATION rather than replaced, which is the whole
   * point -- see `PeriodicEffect.pool`.
   */
  poolRemaining = 0;

  /**
   * What one tick draws, fixed when the pool was last set.
   *
   * HELD RATHER THAN DERIVED FROM `poolRemaining`, and that is load-bearing: a
   * tick taking a sixth of what is LEFT decays geometrically and never finishes
   * -- 1/6th, then 1/6th of the remaining 5/6ths, and so on. The share is a
   * sixth of the pool as it stood at application, so six ticks deliver it
   * exactly.
   */
  poolPerTick = 0;

  /**
   * Take this tick's share out of the pool and hand it back.
   *
   * Clamped to what is left, so the last tick of a pool that does not divide
   * evenly delivers the remainder rather than overdrawing. Returns zero for an
   * aura with no pool, which is what makes it safe to call unconditionally.
   */
  drawFromPool(): number {
    if (this.poolRemaining <= 0) return 0;
    const drawn = Math.min(this.poolPerTick, this.poolRemaining);
    this.poolRemaining -= drawn;
    return drawn;
  }

  /** Queue handle for the expiry event, so early removal can cancel it. */
  expirationHandle: ScheduledEvent | null = null;
  /** Queue handle for the next periodic tick. */
  tickHandle: ScheduledEvent | null = null;

  /*
   * ----------------------------------------------------------------------------
   * HOW FAST THE TICK CLOCK RUNS, and where it stood when the rate last moved.
   *
   * Wrack's 1.60.1.70888 redesign: "While channeling, your Siphon Life,
   * Corruption, and Bane of Agony effects on the target deal their periodic
   * damage 100% faster" -- and "the time it skips is kept after Wrack's channel
   * ends". So a tick is a quantity of PROGRESS, not of wall time: it needs
   * `intervalMs` of progress, progress accrues at `tickRate` per millisecond,
   * and a rate change spends what has accrued so far and reschedules the rest.
   * The DURATION is untouched -- "not how long they last".
   *
   * `tickProgressLeftMs` is the progress still owed to the pending tick as of
   * `tickCheckpointAt`. Both are set whenever a tick is scheduled.
   * ----------------------------------------------------------------------------
   */
  tickRate = 1;
  tickProgressLeftMs = 0;
  tickCheckpointAt: Milliseconds = 0;
  /** The progress the pending tick needs in total -- `intervalMs`, or the first-tick delay. */
  tickProgressTotalMs = 0;
  /**
   * Whether this window's tick clock was ever run at a rate other than 1.
   * Only such a window can owe a PARTIAL tick when it falls off -- see
   * `deliverPartialTick` -- so every unshifted DoT behaves exactly as before.
   */
  tickClockShifted = false;

  /**
   * Ticks this window has delivered, counted from its last application or
   * refresh. Bane of Agony's ramp reads it, by the owner's 2026-11-11 ruling:
   * "Use tick count", so a tick Wrack hurried takes the NEXT band rather than
   * whichever band its moment falls in.
   */
  ticksDelivered = 0;

  /**
   * The fraction of a full tick the current `onTick` call delivers: 1, except
   * for the partial tick a shifted window pays as it falls off. A periodic
   * effect that can be shifted must scale its damage by this.
   */
  tickScale = 1;

  constructor(
    readonly definition: AuraDefinition,
    /** Id of the combatant that applied it. */
    readonly sourceId: string,
    /** Id of the combatant carrying it. */
    readonly targetId: string,
    appliedAt: Milliseconds,
    stacks: number = 1,
  ) {
    this.stacks = stacks;
    this.appliedAt = appliedAt;
    this.expiresAt = definition.durationMs > 0 ? appliedAt + definition.durationMs : Infinity;
  }

  /**
   * How many times this window has been set -- once on apply, once per refresh.
   *
   * ----------------------------------------------------------------------------
   * IT EXISTS SO SOMETHING CAN ASK "DID THIS CAST TOUCH THAT AURA", which no
   * other field answers. `runPrecombat` snapshots the auras around a pre-pull
   * cast and ages whatever the cast applied or refreshed, and the two obvious
   * discriminators both fail:
   *
   *   `appliedAt`   a REFRESH in the same millisecond leaves it unchanged, and
   *                 everything pre-combat happens at timestamp 0. A Warrior
   *                 pre-casting Battle Shout over the raid's own copy read as
   *                 untouched and kept the full two minutes.
   *   `expiresAt`   unchanged whenever something already at full duration is
   *                 refreshed, which is the same case.
   *
   * It is the same argument `Combatant.castSequence` makes about telling one
   * USE from another: the timestamp is incidental, and a counter is the fact.
   * ----------------------------------------------------------------------------
   */
  revision = 0;

  get id(): string {
    return this.definition.id;
  }

  get name(): string {
    return this.definition.name;
  }

  get isDebuff(): boolean {
    return this.definition.isDebuff ?? false;
  }

  get maxStacks(): number {
    return this.definition.maxStacks ?? 1;
  }

  get isPermanent(): boolean {
    return this.expiresAt === Infinity;
  }

  /**
   * A key unique to this aura on this target, used as the `sourceId` of the
   * stat modifiers it owns so they can all be removed together.
   */
  get modifierSourceId(): string {
    return `aura:${this.targetId}:${this.definition.id}`;
  }

  remainingMs(now: Milliseconds): Milliseconds {
    return this.isPermanent ? Infinity : Math.max(0, this.expiresAt - now);
  }
}
