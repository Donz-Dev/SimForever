import type { CastReaction } from '../../engine';
import type { TalentReactionBuilder } from './warriorTalents';
import {
  INNER_FOCUS,
  SHADOW_WEAVING_MAX_STACKS,
  darkInspirationAura,
  shadowWeavingAura,
} from '../auras/priest';

/**
 * Priest talent procs. One, and it is the Shadow build's engine.
 */

/** The spells Shadow Weaving listens to: every Shadow damage spell. */
const SHADOW_DAMAGE_SPELLS = new Set([
  'mind_blast',
  'shadow_word_pain',
  'mind_flay',
  'devouring_plague',
  'shadow_word_death',
]);

/**
 * Shadow Weaving: a Shadow spell raises the Shadow damage you deal, stacking.
 *
 * ----------------------------------------------------------------------------
 * ON THE CASTER IN FOREVER, NOT ON THE TARGET. Classic's is a debuff every
 * shadow priest in a raid shares and fights over; this one is personal, so it
 * is worth the same in a raid of one as in a raid of five.
 *
 * AT 3/3 THE CHANCE IS 100%, so five stacks arrive within the first few casts
 * and stay for the rest of the fight. Which is why the value handed here is
 * the CHANCE at index 0 and the per-stack percentage is index 1 -- reading the
 * wrong one would give a 2% chance of a 100% damage buff, which is a different
 * talent entirely and would not obviously be wrong on the results page.
 *
 * ITS TICKS COUNT. A periodic tick carries its aura's id, and Shadow Word:
 * Pain is on that list -- so the two damage-over-time effects keep the stacks
 * up on their own while the priest casts something else.
 * ----------------------------------------------------------------------------
 */
/*
 * 3 SINCE THE OWNER'S 2026-12-04 NOTES (was 2), which the client's own row reads
 * at 1.60.1.71139 -- index 1 of `[33, 3, 15, 5]`. Kept as a constant because the
 * builder is handed only the chance.
 */
export const SHADOW_WEAVING_PERCENT_PER_STACK = 3;

export const shadowWeaving: TalentReactionBuilder = (chancePercent) => ({
  id: 'shadow_weaving',
  on: 'dealt',
  outcomes: ['hit', 'crit'],
  canTrigger: (context, _actor, attack) =>
    attack.abilityId !== undefined &&
    SHADOW_DAMAGE_SPELLS.has(attack.abilityId) &&
    context.rng.rollChance(chancePercent / 100),
  onTrigger: (context, actor, attack) => {
    /*
     * ON THE DEFENDER, NOT THE ACTOR, which is the owner's ruling that Shadow
     * Weaving "is now a debuff, where the target takes more shadow damage from
     * me". The `sourceId` stays the Priest's, so the buff-uptime table still
     * attributes it to whoever applied it.
     *
     * `attack.defender` RATHER THAN THE ROTATION'S TARGET, because a reaction
     * fires on an attack that has already landed and the thing it landed on is
     * the thing to debuff -- asking the context for a default target would be
     * right today and wrong the moment anything hits something else.
     */
    if (!attack.defender) return;
    // `applyAura` adds a stack itself, up to `maxStacks`, and resets the
    // fifteen seconds. Setting stacks here as well would double every proc.
    context.applyAura(
      attack.defender,
      shadowWeavingAura(SHADOW_WEAVING_PERCENT_PER_STACK),
      actor.id,
    );
  },
});

export const SHADOW_WEAVING_CAP = SHADOW_WEAVING_MAX_STACKS;

/**
 * Dark Inspiration: a Mind Blast, or a Mind Flay that finished.
 *
 * ==============================================================================
 * A CAST REACTION AND NOT A `dealt` ONE, because the trigger is the CAST: Mind
 * Blast grants it whether or not the bolt landed, and a channel's completion is
 * not a damage event at all.
 *
 * `event.final` IS "FULLY CHANNELED". `runCast` fires a cast reaction once per
 * tick, so without it a three-tick Mind Flay would grant this three times --
 * three times the uptime and a refresh on every tick, which is a bigger number
 * and no error. With it, an interrupted channel grants nothing, which is what
 * the word says.
 * ==============================================================================
 */
const DARK_INSPIRATION_ABILITIES = new Set(['mind_blast', 'mind_flay']);

const darkInspiration = (percentIncrease: number): CastReaction => ({
  id: 'dark_inspiration',
  onTrigger: (context, actor, cast) => {
    if (!DARK_INSPIRATION_ABILITIES.has(cast.ability.id)) return;
    // A channel grants it only when it RAN OUT: see `final` above.
    if (!cast.final) return;
    context.applyAura(actor, darkInspirationAura(percentIncrease), actor.id);
  },
});

export const PRIEST_TALENT_REACTIONS: Readonly<Record<string, TalentReactionBuilder>> = {
  shadow_weaving: shadowWeaving,
};



/**
 * What spends Inner Focus: the next cast, AFTER it has happened.
 *
 * ----------------------------------------------------------------------------
 * NOT `consumedByCast`, AND THE DIFFERENCE IS THE WHOLE TALENT. That field is
 * spent at cast START, which is right for a cost and useless for a crit: a
 * Mind Blast lands a second and a half later, by which time the aura carrying
 * the 25% would be gone. The cost still comes off -- `resolveCast` reads the
 * modifier before anything is spent -- so the failure would have been a free
 * cast with no crit, reporting itself fully modelled.
 *
 * A CAST REACTION RUNS AFTER `onCast`, which is the ordering Fingers of Frost
 * already rests on, and `appliedAt < now` is the same guard it uses: without
 * it the cast of Inner Focus itself would eat the charge it just created.
 * ----------------------------------------------------------------------------
 */
export const innerFocusSpender = (): CastReaction => ({
  id: 'inner_focus_spend',
  canTrigger: (context, actor, cast) => {
    /*
     * ON THE CHANNEL'S LAST TICK, by the owner's ruling: "Mind Flay inherits the
     * 25% chance to crit from the Inner Focus skill proc for the entire
     * channel." A cast reaction runs once per tick, so the first tick of three
     * used to take the aura away from the other two.
     */
    if (!cast.final) return false;
    const aura = actor.auras.get(INNER_FOCUS.id);
    return aura !== undefined && aura.appliedAt < context.clock.now();
  },
  onTrigger: (context, actor) => {
    actor.auras.remove(context, INNER_FOCUS.id);
  },
});

export const PRIEST_CAST_REACTIONS: Readonly<Record<string, (value: number) => CastReaction>> = {
  inner_focus: innerFocusSpender,
  /*
   * IN *THIS* MAP AND NOT A SECOND ONE, which the first draft got wrong: a
   * `PRIEST_TALENT_CAST_REACTIONS` was added beside it, and `talentBuild`
   * imports only this one -- so Dark Inspiration would have compiled, reported
   * itself fully modelled and never fired. That is the silent-drop this
   * project documents for `TALENT_AURAS` and for the EFFECTS table, met in the
   * registry next door.
   */
  dark_inspiration: darkInspiration,
};
