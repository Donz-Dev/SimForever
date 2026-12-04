import type { Combatant } from '../actors/Combatant';
import type { AbilityModifier } from '../combat/abilityModifiers';
import { combineAbilityModifiers, pick, scaleByStacks } from '../combat/abilityModifiers';
import { EventPriority, createEvent } from '../events';
import { sampleStats } from '../logging/statSample';
import type { SimulationContext } from '../simulation/SimulationContext';
import { bindModifiers } from '../stats';
import type { ResourceType } from '../resources/Resource';
import type { Milliseconds } from '../time';
import type { AuraDefinition } from './Aura';
import { AuraInstance } from './Aura';

/**
 * The auras currently on one combatant.
 *
 * Holds at most one instance per aura definition. Tracking a separate instance
 * per caster (so two warlocks can each have their own copy of a debuff on a
 * boss) is a real requirement for raid simulation, but it changes the key from
 * `auraId` to `auraId + casterId` and nothing else about this class, so it is
 * deliberately left for when raid content needs it.
 *
 * This class owns the whole lifecycle: applying stat modifiers, scheduling the
 * expiry and tick events, cleaning those up on early removal, and emitting
 * telemetry for each transition.
 */
export class AuraCollection {
  private readonly auras = new Map<string, AuraInstance>();

  constructor(private readonly owner: Combatant) {}

  has(auraId: string): boolean {
    return this.auras.has(auraId);
  }

  /**
   * Whether ANY aura on this combatant is tagged a bleed.
   *
   * Asked on every hit by a character carrying a "while the target is
   * bleeding" modifier, and by nobody else -- `bleedingTargetModifiers.isEmpty`
   * is checked first, so a character without one never walks this at all.
   */
  get isBleeding(): boolean {
    for (const instance of this.auras.values()) {
      if (instance.definition.isBleed) return true;
    }
    return false;
  }

  get(auraId: string): AuraInstance | undefined {
    return this.auras.get(auraId);
  }

  get active(): readonly AuraInstance[] {
    return [...this.auras.values()];
  }

  /**
   * The same set, WITHOUT the copy.
   *
   * `active` allocates an array every call, which is fine for a panel and not
   * fine on the damage path: `abilityDamageTakenMultiplierFor` is asked on
   * every damage event of every fight, and almost always finds nothing. A
   * caller that only iterates and never keeps the result takes this instead.
   */
  get activeIterable(): Iterable<AuraInstance> {
    return this.auras.values();
  }

  get size(): number {
    return this.auras.size;
  }

  /** Stacks of an aura, or 0 if absent. */
  stacksOf(auraId: string): number {
    return this.auras.get(auraId)?.stacks ?? 0;
  }

  /** Time left on an aura, 0 if absent, Infinity if permanent. */
  remainingMs(auraId: string, now: Milliseconds): Milliseconds {
    return this.auras.get(auraId)?.remainingMs(now) ?? 0;
  }

  /**
   * The per-ability modifier every active aura contributes to one ability,
   * or `undefined` when none does.
   *
   * `undefined` rather than an empty object so the damage path can skip the
   * combine entirely in the overwhelmingly common case -- this is asked on
   * every damage event of every fight.
   *
   * THE `ALL_ABILITIES` KEY COUNTS HERE TOO, which it did not until an aura
   * wanted one. This looked up the ability id exactly, so an aura declaring
   * `{ '*': ... }` was a silent no-op: it compiled, the aura applied, and
   * nothing it said ever reached a cast. `pick` is the same fold the standing
   * registry uses, shared rather than written out twice, which is what stops
   * the two drifting apart again.
   *
   * AND `modifiersScaleWithStacks` COUNTS HERE TOO, which it did not until
   * Combustion wanted it. That flag was read by `statModifiers` and by
   * `damageTakenBySchool` and silently ignored by this one collection -- so an
   * aura declaring both stacked visibly, reported its stack count, and paid a
   * single stack's worth. Combustion is "each of your Fire damage spell hits
   * increases your critical strike chance with Fire spells by 10%", which is
   * one entry per Fire spell and a stack per hit, and at ten stacks it was
   * worth ten percent.
   */
  abilityModifierFor(abilityId: string | undefined): AbilityModifier | undefined {
    return this.foldAbilityModifiers(abilityId, (definition) => definition.abilityModifiers);
  }

  /**
   * The same fold, over the modifiers an aura applies to attacks made AGAINST
   * its carrier.
   *
   * ONE IMPLEMENTATION AND TWO FIELD SELECTORS, because the two differ in
   * nothing but which side of the attack carries them -- and the `pick` fold,
   * the stack scaling and the double-count guard all have to behave the same
   * on both. A second copy of this loop is how `AuraCollection` came to ignore
   * `ALL_ABILITIES` while the standing registry honoured it.
   */
  attackerAbilityModifierFor(abilityId: string | undefined): AbilityModifier | undefined {
    return this.foldAbilityModifiers(
      abilityId,
      (definition) => definition.attackerAbilityModifiers,
    );
  }

  private foldAbilityModifiers(
    abilityId: string | undefined,
    select: (definition: AuraDefinition) => Readonly<Record<string, AbilityModifier>> | undefined,
  ): AbilityModifier | undefined {
    if (abilityId === undefined) return undefined;
    let combined: AbilityModifier | undefined;
    for (const instance of this.auras.values()) {
      const byAbility = select(instance.definition);
      if (!byAbility) continue;
      const found = pick(byAbility, abilityId);
      if (!found) continue;
      const own = instance.definition.modifiersScaleWithStacks
        ? scaleByStacks(found, instance.stacks, instance.definition.additiveDamageStacks)
        : found;
      combined = combined ? combineAbilityModifiers(combined, own) : own;
    }
    return combined;
  }

  /** Whether any active aura suppresses this ability's cooldown. */
  suppressesCooldownOf(abilityId: string): boolean {
    for (const instance of this.auras.values()) {
      if (instance.definition.suppressesCooldownOf?.includes(abilityId)) return true;
    }
    return false;
  }

  /**
   * Damage every active absorb shield on this combatant could still soak.
   *
   * A READ, and deliberately so: `resolveDamage` applies nothing, so it asks
   * how much WOULD be absorbed and `dealDamage` spends it afterwards. That is
   * the arrangement a block charge already has, and for the same reason -- an
   * ability can resolve a hit without the hit happening.
   */
  absorbAvailable(): number {
    let total = 0;
    for (const instance of this.auras.values()) total += instance.absorbRemaining;
    return total;
  }

  /**
   * Spend an absorbed amount across the shields, removing any that run out.
   *
   * IN INSERTION ORDER, which is the order they were applied. Nothing in this
   * ruleset stacks two shields yet, so the order is a decision rather than a
   * rule -- said here so that the day two do, somebody chooses on purpose.
   */
  consumeAbsorb(context: SimulationContext, amount: number): void {
    let left = amount;
    for (const instance of [...this.auras.values()]) {
      if (left <= 0) break;
      if (instance.absorbRemaining <= 0) continue;
      const taken = Math.min(instance.absorbRemaining, left);
      instance.absorbRemaining -= taken;
      left -= taken;
      // A soak that counts as its caster's healing (round 73). See the field.
      if (instance.definition.absorbCountsAsHealing && taken > 0) {
        context.telemetry.emit({
          type: 'heal',
          timestamp: context.clock.now(),
          sourceId: instance.sourceId,
          targetId: this.owner.id,
          abilityId: instance.definition.id,
          abilityName: instance.definition.name,
          amount: taken,
          critical: false,
          overhealing: 0,
          targetHealth: this.owner.health.current,
          periodic: false,
        });
      }
      /*
       * A SPENT SHIELD ENDS, which is what every absorb in the game does and
       * what stops an exhausted one sitting on the character reporting uptime
       * it is not providing.
       */
      if (instance.absorbRemaining <= 0) this.remove(context, instance.id);
    }
  }

  /**
   * Apply an aura, or refresh/stack it if already present.
   *
   * Returns the live instance either way.
   */
  apply(
    context: SimulationContext,
    definition: AuraDefinition,
    sourceId: string,
  ): AuraInstance {
    const existing = this.auras.get(definition.id);
    if (existing) {
      return this.refresh(context, existing, definition);
    }

    const instance = new AuraInstance(
      definition,
      sourceId,
      this.owner.id,
      context.clock.now(),
      // A charge effect starts full rather than building to its cap.
      definition.chargesOnApply ?? 1,
    );
    // Evaluated ONCE, here, for the reason on `AuraDefinition.absorb`: every
    // absorb in this ruleset is a share of something, and a shield that grew
    // with a buff landing after it would be the wrong number.
    instance.absorbRemaining = definition.absorb?.(this.owner) ?? 0;
    this.auras.set(definition.id, instance);

    // BEFORE the first tick is scheduled below, so a pool can never be drawn
    // from while it is still zero.
    this.addToPool(context, instance);

    this.applyStatModifiers(instance);
    this.scheduleExpiration(context, instance);
    // `true`: this is the aura's FIRST tick, the only one a periodic effect
    // is allowed to place anywhere but one whole interval away.
    this.schedulePeriodicTick(context, instance, true);

    context.telemetry.emit({
      type: 'aura_applied',
      timestamp: context.clock.now(),
      sourceId,
      targetId: this.owner.id,
      auraId: instance.id,
      auraName: instance.name,
      stacks: instance.stacks,
      isDebuff: instance.isDebuff,
    });

    /*
     * AND THE STATS THIS JUST MOVED. An aura carrying no stat modifiers emits
     * nothing here -- `sampleStats` compares against the last sample and skips
     * -- so this costs one comparison for the many auras that are a cooldown
     * marker or a proc window, and one event for the few that are a buff.
     */
    sampleStats(context, this.owner);

    definition.onApply?.(context, instance);
    return instance;
  }

  /** Remove an aura before it expires. No-op if it is not present. */
  /**
   * Spend one stack of every aura that a swing consumes, dropping any that run
   * out.
   *
   * Called by the auto-attack, which is the only thing that knows a swing just
   * happened. The engine does not know what Flurry is; it knows that some auras
   * are counted in swings.
   */
  consumeSwingCharges(context: SimulationContext): void {
    for (const instance of [...this.auras.values()]) {
      if (!instance.definition.consumedBySwing) continue;
      if (instance.stacks > 1) {
        instance.stacks -= 1;
      } else {
        this.remove(context, instance.id);
      }
    }
  }

  /**
   * Spend one stack of every aura a BLOCK consumes, dropping any that run out.
   *
   * Called by the damage pipeline when this combatant blocks. The mirror of
   * `consumeSwingCharges`, which fires when it swings.
   */
  consumeBlockCharges(context: SimulationContext): void {
    for (const instance of [...this.auras.values()]) {
      if (!instance.definition.consumedByBlock) continue;
      if (instance.stacks > 1) {
        instance.stacks -= 1;
        // The stat modifiers do not scale with stacks here -- the charge is a
        // count of uses, not a magnitude -- so nothing needs reapplying.
      } else {
        this.remove(context, instance.id);
      }
    }
  }

  /**
   * Spend one stack of every aura a CAST consumes, dropping any that run out.
   *
   * Called by `castAbility` with the auras `resolveCast` already matched, so
   * the cast that is shortened is the cast that pays -- and so the rule that
   * decides what applies lives in one place rather than being re-derived here
   * and drifting.
   *
   * The third of these, after swings and blocks. Each spends a charge on a
   * different event, and all three exist because "your next 2 Starfires" is a
   * count rather than a duration.
   */
  consumeCastCharges(
    context: SimulationContext,
    matched: readonly AuraInstance[],
    /**
     * The cast that is spending them, for telemetry only.
     *
     * ------------------------------------------------------------------------
     * OPTIONAL BECAUSE IT IS REPORTING AND NOT BEHAVIOUR. A caller that does
     * not supply it spends the charges exactly as before and emits nothing,
     * which keeps every existing test and every hand-driven call working
     * unchanged. The one real caller -- `castAbility` -- always passes it.
     *
     * WHY IT HAS TO BE PASSED IN AT ALL: a free cast emits no
     * `resource_spent`, so the saving is invisible in the stream and nothing
     * downstream can reconstruct which ability took the charge. See
     * `CastChargeEvent`.
     * ------------------------------------------------------------------------
     */
    spentOn?: {
      readonly actorId: string;
      readonly abilityId: string;
      readonly abilityName: string;
      readonly resource?: ResourceType;
      readonly saved: number;
    },
  ): void {
    for (const instance of matched) {
      const spends = instance.definition.castModifier?.consumedByCast;
      if (!spends) continue;

      /*
       * EMITTED BEFORE THE CHARGE GOES, so the aura is still there to be
       * named -- and so the ordering reads the way the combat log prints it:
       * the spell spends the buff, then the buff fades.
       */
      if (spentOn) {
        context.telemetry.emit({
          type: 'cast_charge_spent',
          timestamp: context.clock.now(),
          actorId: spentOn.actorId,
          auraId: instance.definition.id,
          auraName: instance.definition.name,
          abilityId: spentOn.abilityId,
          abilityName: spentOn.abilityName,
          ...(spentOn.resource ? { resource: spentOn.resource } : {}),
          saved: spentOn.saved,
        });
      }

      instance.definition.onCastChargeSpent?.(context, instance);

      // `all` drops the aura whatever it held: one cast, every stack.
      if (spends === 'stack' && instance.stacks > 1) {
        instance.stacks -= 1;
      } else {
        this.remove(context, instance.id);
      }
    }
  }

  /**
   * The multiplier every active aura applies to this combatant's global
   * cooldown, or 1 when none does.
   *
   * MULTIPLIED rather than added, which is the same reading two independent
   * damage multipliers take: two 10% reductions leave 81%, not 80%. Nothing
   * stacks two today, so this is a decision rather than an observation -- said
   * here so the day something does, somebody chose on purpose.
   */
  gcdMultiplier(): number {
    let multiplier = 1;
    for (const instance of this.auras.values()) {
      const fraction = instance.definition.gcdFraction;
      if (fraction) multiplier *= 1 - fraction;
    }
    return multiplier;
  }

  /**
   * Spend one stack of an aura, removing it when the last one goes.
   *
   * ----------------------------------------------------------------------------
   * `consumeCastCharges` does this for an aura whose charges are spent by the
   * CAST MODIFIER it carries -- Eclipse, Maelstrom Weapon, Missile Barrage.
   * Fingers of Frost has no cast modifier at all: it changes no cast time and
   * no cost, it changes what the DAMAGE sees, and its charges are still spent
   * by casting.
   *
   * So the mechanism is offered on its own rather than being reached by giving
   * the aura a cast modifier that modifies nothing -- which would work, and
   * would leave the next reader looking for the modification.
   * ----------------------------------------------------------------------------
   */
  consumeStack(context: SimulationContext, auraId: string): void {
    const instance = this.auras.get(auraId);
    if (!instance) return;
    if (instance.stacks > 1) {
      instance.stacks -= 1;
      return;
    }
    this.expire(context, instance);
  }

  /**
   * End every aura a completed cast or attack breaks.
   *
   * ==========================================================================
   * ONE PLACE, CALLED FROM TWO, which is what makes the rule a rule. The owner:
   * "Almost every completed cast or attack breaks stealth/prowl, and for the
   * purposes of this simulation the only thing that doesn't is a rogue's
   * premeditation."
   *
   * ITERATED OVER A COPY, because removing inside the loop mutates the map --
   * the same reason `rewindAuras` copies before ageing. There is never more
   * than one of these up today and that is not a thing to rely on.
   * ==========================================================================
   */
  breakOnAction(context: SimulationContext): void {
    for (const aura of [...this.auras.values()]) {
      if (aura.definition.brokenByAction === true) {
        this.remove(context, aura.definition.id);
      }
    }
  }

  remove(context: SimulationContext, auraId: string): void {
    const instance = this.auras.get(auraId);
    if (!instance) return;
    this.expire(context, instance);
  }

  /**
   * AGE AN AURA'S WINDOW BACKWARDS, which the pre-combat rewind needs and which
   * only this class can do correctly.
   *
   * ==========================================================================
   * `runPrecombat` resolves every action at timestamp zero and then ages
   * whatever each one applied by the lead, because `SimulationClock` only moves
   * forward. It used to do that by writing `appliedAt` and `expiresAt`
   * directly, **and the expiration event stayed scheduled against the OLD
   * `expiresAt`** -- so the aura outlived its own window by the lead, with
   * `remainingMs` reading zero while `has` still answered true.
   *
   * THAT DISAGREEMENT IS WHAT BROKE A PRE-CAST DAMAGE-OVER-TIME EFFECT, and it
   * cost the Enhancement Shaman's Searing Totem **a whole application's worth
   * of ticks** -- 41.15 ticks against 76.36 over a 120 second fight, at an
   * IDENTICAL 97% uptime and the same number of casts. A tick chains itself and
   * stops when the next tick would fall past `expiresAt`, and `refresh`
   * extends the window without restarting a chain that has already stopped --
   * so a list whose entry is "recast when it has run out" fired inside the
   * stale window, REFRESHED the still-present aura, and got a silent window.
   *
   * SO THE AURA WAS UP, REPORTED ITS UPTIME, AND DEALT NOTHING, which is the
   * inert-buff-with-visible-uptime shape this project has now hit three times.
   * The DPS said -15.1 at 240s and only the TICK COUNT said why.
   * ==========================================================================
   */
  rewindWindow(
    context: SimulationContext,
    instance: AuraInstance,
    byMs: Milliseconds,
  ): void {
    if (instance.isPermanent) return;
    instance.appliedAt -= byMs;
    instance.expiresAt -= byMs;
    context.events.cancel(instance.expirationHandle);
    this.scheduleExpiration(context, instance);
  }

  /**
   * Remove only the auras that a death takes with it.
   *
   * For a combatant who dies and is stood back up: everything else carries on,
   * because the run is measuring a fight through a death rather than a death
   * and a rebuff. See `removedOnDeath` for which effects qualify and why.
   */
  removeOnDeath(context: SimulationContext): void {
    for (const instance of [...this.auras.values()]) {
      if (instance.definition.removedOnDeath) this.expire(context, instance);
    }
  }

  /** Remove every aura matching a predicate. */
  removeWhere(context: SimulationContext, predicate: (instance: AuraInstance) => boolean): void {
    for (const instance of [...this.auras.values()]) {
      if (predicate(instance)) this.expire(context, instance);
    }
  }

  /** Remove every aura. Used when a combatant dies or combat ends. */
  removeAll(context: SimulationContext): void {
    for (const instance of [...this.auras.values()]) {
      this.expire(context, instance);
    }
  }

  private refresh(context: SimulationContext, instance: AuraInstance, incoming?: AuraDefinition): AuraInstance {
    const now = context.clock.now();
    const definition = instance.definition;
    const behaviour = definition.refreshBehaviour ?? 'reset';

    /*
     * RESTORED TO FULL, OR CLIMBING BY ONE. See
     * `AuraDefinition.refreshRestoresCharges`: "your next 3 swings" is a window
     * being re-opened rather than a stack being added, so a crit landing on a
     * one-charge Flurry gives three.
     *
     * Both paths go through `instance.stacks` HERE rather than being done by the
     * caller, which is the point of the field. Flurry used to write
     * `instance.stacks = 3` from its reaction immediately after `applyAura`
     * returned -- a bare mutation the telemetry below had already run past, so
     * every event reported 1 or 2 while the engine held 3.
     */
    const full = definition.chargesOnApply ?? instance.maxStacks;
    const gainedStack = definition.refreshRestoresCharges
      ? instance.stacks < full
      : instance.stacks < instance.maxStacks;
    if (gainedStack) {
      instance.stacks = definition.refreshRestoresCharges ? full : instance.stacks + 1;
      if (definition.modifiersScaleWithStacks) {
        this.reapplyStatModifiers(instance);
      }
    }

    /*
     * A REFRESHED SHIELD IS A NEW SHIELD, re-evaluated exactly as it was on the
     * first application.
     *
     * Seal of Fury is why: "each attack also grants an absorb shield equal to 50%
     * of the Holy damage dealt" is granted every swing, and a refresh that left
     * the old pool alone would cap the shield at one swing's worth for the whole
     * thirty seconds. Skipped for `ignore`, which is the behaviour that says this
     * application does not count.
     */
    /*
     * SIZED BY THE DEFINITION BEING APPLIED (round 73), not the one already on
     * the carrier: a shield made per cast -- Divine Aegis topping itself up, a
     * Power Word: Shield -- carries its amount in its own definition, and the
     * old one's would hand back the first shield's size forever. The two
     * shields sized from the carrier's own stats, Seal of Fury and Templar's
     * Bulwark, come out the same either way.
     */
    const absorb = incoming?.absorb ?? definition.absorb;
    if (behaviour !== 'ignore' && absorb) {
      instance.absorbRemaining = absorb(this.owner);
    }

    /*
     * A REFRESHED POOL IS ROLLED FORWARD, WHICH IS THE OPPOSITE OF A SHIELD.
     *
     * The lines above REPLACE an absorb, because a new shield is a new shield;
     * this ADDS, because the ruleset owner's Deep Wounds carries the undelivered
     * remainder into the new total. Same shape, opposite rule, and they sit
     * together so the difference is visible rather than inferred.
     *
     * `ignore` declines the application, so it contributes nothing either.
     */
    if (behaviour !== 'ignore') {
      this.addToPool(context, instance);
    }

    if (behaviour !== 'ignore' && !instance.isPermanent) {
      const remaining = instance.remainingMs(now);
      instance.expiresAt =
        behaviour === 'extend'
          ? now + remaining + definition.durationMs
          : now + definition.durationMs;
      instance.appliedAt = now;
      // The tick COUNT restarts with the window, as `appliedAt` does -- Bane
      // of Agony's ramp reads it.
      instance.ticksDelivered = 0;
      // A refresh IS a new window, even when it lands in the same
      // millisecond as the last one. See `AuraInstance.revision`.
      instance.revision += 1;

      context.events.cancel(instance.expirationHandle);
      this.scheduleExpiration(context, instance);
    }

    context.telemetry.emit({
      type: gainedStack ? 'aura_stacks_changed' : 'aura_refreshed',
      timestamp: now,
      sourceId: instance.sourceId,
      targetId: this.owner.id,
      auraId: instance.id,
      auraName: instance.name,
      stacks: instance.stacks,
      isDebuff: instance.isDebuff,
    });

    /*
     * AND THE STATS THIS JUST MOVED. An aura carrying no stat modifiers emits
     * nothing here -- `sampleStats` compares against the last sample and skips
     * -- so this costs one comparison for the many auras that are a cooldown
     * marker or a proc window, and one event for the few that are a buff.
     */
    sampleStats(context, this.owner);

    return instance;
  }

  private expire(context: SimulationContext, instance: AuraInstance): void {
    this.auras.delete(instance.id);

    context.events.cancel(instance.expirationHandle);
    context.events.cancel(instance.tickHandle);
    instance.expirationHandle = null;
    instance.tickHandle = null;

    this.owner.stats.removeModifiersFrom(instance.modifierSourceId);

    context.telemetry.emit({
      type: 'aura_removed',
      timestamp: context.clock.now(),
      sourceId: instance.sourceId,
      targetId: this.owner.id,
      auraId: instance.id,
      auraName: instance.name,
      stacks: instance.stacks,
      isDebuff: instance.isDebuff,
    });

    /*
     * AND THE STATS THIS JUST MOVED. An aura carrying no stat modifiers emits
     * nothing here -- `sampleStats` compares against the last sample and skips
     * -- so this costs one comparison for the many auras that are a cooldown
     * marker or a proc window, and one event for the few that are a buff.
     */
    sampleStats(context, this.owner);

    instance.definition.onExpire?.(context, instance);
  }

  private applyStatModifiers(instance: AuraInstance): void {
    const specs = instance.definition.statModifiers;
    if (!specs || specs.length === 0) return;

    const scale = instance.definition.modifiersScaleWithStacks ? instance.stacks : 1;
    const scaled = specs.map((spec) => ({ ...spec, value: spec.value * scale }));
    this.owner.stats.addModifiers(bindModifiers(scaled, instance.modifierSourceId));
  }

  private reapplyStatModifiers(instance: AuraInstance): void {
    this.owner.stats.removeModifiersFrom(instance.modifierSourceId);
    this.applyStatModifiers(instance);
  }

  /**
   * Add one application's worth to a pooling periodic, and re-split the share.
   *
   * ----------------------------------------------------------------------------
   * CALLED FROM BOTH `apply` AND `refresh`, which is what makes a first
   * application and a roll-over the same arithmetic: `poolRemaining` starts at
   * zero, so the first call is a roll-over onto nothing. Writing the two cases
   * separately is how they come to disagree.
   *
   * THE SHARE IS RE-SPLIT OVER A WHOLE DURATION every time. A refresh resets the
   * clock, so the pool as it now stands has a full `durationMs` to be delivered
   * in -- the same number of ticks as a fresh application, each drawing a larger
   * share. That is the ruleset owner's "the next 1/6th damage tick pulls from
   * the new total pool".
   * ----------------------------------------------------------------------------
   */
  private addToPool(context: SimulationContext, instance: AuraInstance): void {
    const periodic = instance.definition.periodic;
    if (!periodic?.pool) return;

    instance.poolRemaining += periodic.pool(context, instance);

    /*
     * DERIVED, not declared -- see `PeriodicEffect.pool`. A permanent aura has
     * no duration to divide, so it draws the whole pool on its first tick, which
     * is the only reading that delivers it at all.
     */
    if (instance.definition.durationMs > 0) {
      const ticks = Math.max(
        1,
        Math.round(instance.definition.durationMs / periodic.intervalMs),
      );
      instance.poolPerTick = instance.poolRemaining / ticks;
    } else {
      instance.poolPerTick = instance.poolRemaining;
    }
  }

  private scheduleExpiration(context: SimulationContext, instance: AuraInstance): void {
    if (instance.isPermanent) return;

    instance.expirationHandle = context.events.schedule(
      instance.expiresAt,
      createEvent(`aura-expire:${instance.id}`, EventPriority.AuraExpiration, (ctx) => {
        // Guard against a stale handle: the aura may have been refreshed to a
        // later time, or removed and reapplied, since this was scheduled.
        const current = this.auras.get(instance.id);
        if (current !== instance) return;
        if (ctx.clock.now() < instance.expiresAt) return;
        this.deliverPartialTick(ctx, instance);
        this.expire(ctx, instance);
      }),
    );
  }

  private schedulePeriodicTick(
    context: SimulationContext,
    instance: AuraInstance,
    isFirst = false,
  ): void {
    const periodic = instance.definition.periodic;
    if (!periodic) return;

    const progress =
      isFirst && periodic.firstTickDelay
        ? periodic.firstTickDelay(context)
        : periodic.intervalMs;
    instance.tickProgressLeftMs = progress;
    instance.tickProgressTotalMs = progress;
    instance.tickCheckpointAt = context.clock.now();
    this.scheduleTickIn(context, instance, wallTimeFor(progress, instance.tickRate));
  }

  /**
   * Pay the part of a tick a SHIFTED window has accrued when it runs out.
   *
   * ----------------------------------------------------------------------------
   * THE OWNER'S 2026-11-11 RULING: "Deliver a partial damage tick when the dot
   * falls off." Wrack moves a DoT's tick phase, so its last tick can come due
   * a moment past the end of the window; the progress already accrued is paid
   * as a fraction of a tick instead of being thrown away.
   *
   * ONLY A WINDOW WHOSE CLOCK WAS SHIFTED, which is what keeps every other DoT
   * bit-identical: an unshifted chain lands its last tick exactly at the end,
   * and one whose duration is not a whole number of intervals is a separate
   * question nobody has ruled on.
   * ----------------------------------------------------------------------------
   */
  private deliverPartialTick(context: SimulationContext, instance: AuraInstance): void {
    const periodic = instance.definition.periodic;
    if (!periodic || !instance.tickClockShifted) return;
    const now = context.clock.now();
    const accrued = (now - instance.tickCheckpointAt) * instance.tickRate;
    const done = instance.tickProgressTotalMs - instance.tickProgressLeftMs + accrued;
    const fraction = Math.min(1, done / periodic.intervalMs);
    // A tick that has just landed leaves nothing owed; a full one would have landed.
    if (fraction <= 0 || fraction >= 1) return;
    instance.tickScale = fraction;
    try {
      periodic.onTick(context, instance);
    } finally {
      instance.tickScale = 1;
    }
    instance.ticksDelivered += 1;
  }

  /**
   * Run an aura's tick clock at `rate` times its normal speed from now on.
   *
   * ----------------------------------------------------------------------------
   * THE PROGRESS ALREADY ACCRUED IS KEPT, which is the whole of the developers'
   * note on Wrack: "if you channel Wrack for 1 second during a 3-second
   * Corruption tick, Corruption advances 2 seconds instead of 1, so its next
   * tick lands 1 second later instead of 2, even if you stopped channeling."
   * So the pending tick is cancelled and rescheduled for whatever progress is
   * still owed, at the new rate. A rate of 1 is the normal clock.
   *
   * A no-op for an aura that is absent, carries no periodic effect, or has no
   * tick pending -- a chain that has already stopped has nothing to speed up.
   * ----------------------------------------------------------------------------
   */
  setTickRate(context: SimulationContext, id: string, rate: number): void {
    const instance = this.auras.get(id);
    if (!instance || !instance.definition.periodic) return;
    if (rate <= 0) throw new Error(`A tick rate must be positive, got ${rate}.`);
    if (instance.tickRate === rate) return;

    const now = context.clock.now();
    instance.tickClockShifted = true;
    if (instance.tickHandle) {
      const accrued = (now - instance.tickCheckpointAt) * instance.tickRate;
      instance.tickProgressLeftMs = Math.max(0, instance.tickProgressLeftMs - accrued);
      instance.tickCheckpointAt = now;
      context.events.cancel(instance.tickHandle);
      instance.tickHandle = null;
      instance.tickRate = rate;
      this.scheduleTickIn(context, instance, wallTimeFor(instance.tickProgressLeftMs, rate));
    } else {
      instance.tickRate = rate;
    }
  }

  private scheduleTickIn(
    context: SimulationContext,
    instance: AuraInstance,
    delay: Milliseconds,
  ): void {
    const periodic = instance.definition.periodic!;
    const nextTick = context.clock.now() + delay;
    if (nextTick > instance.expiresAt) return;

    instance.tickHandle = context.events.schedule(
      nextTick,
      createEvent(`aura-tick:${instance.id}`, EventPriority.Periodic, (ctx) => {
        const current = this.auras.get(instance.id);
        if (current !== instance) return;

        instance.tickHandle = null;
        periodic.onTick(ctx, instance);
        instance.ticksDelivered += 1;

        // Ticks chain themselves rather than being scheduled up front, so a
        // refresh that extends the duration automatically gets more ticks.
        // The NEXT one is spaced at the current tick rate, and its progress is
        // recorded even when it falls past the end -- that is what a partial
        // tick at expiry is paid from.
        this.schedulePeriodicTick(ctx, instance);
      }),
    );
  }
}

/**
 * Wall time needed to deliver `progressMs` of tick progress at `rate`.
 * Rounded UP to a whole millisecond, because time is integer milliseconds and
 * a tick must never land before its progress is complete.
 */
function wallTimeFor(progressMs: number, rate: number): Milliseconds {
  return Math.ceil(progressMs / rate);
}
