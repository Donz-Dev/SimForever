export type { DamageSchool } from './DamageSchool';
export { DAMAGE_SCHOOLS, isPhysical } from './DamageSchool';
export type {
  AttackChanceProvider,
  AttackChances,
  AttackContext,
  AttackOutcome,
  AttackResolution,
  AttackTableKind,
  RollUnits,
} from './attackTable';
export {
  AVOIDED_OUTCOMES,
  NO_CHANCES,
  ROLL_MAX,
  defaultAttackChances,
  isTwoRoll,
  outcomesFor,
  resolveAttackTable,
  toPercent,
  toRollUnits,
} from './attackTable';
export type { DamageRequest, DamageResolution, WeaponScaling } from './damage';
export {
  DEFAULT_DAMAGE_VARIANCE,
  appliesArmor,
  armorDamageMultiplier,
  armorReduction,
  critMultiplierWith,
  blendThreat,
  dealDamage,
  grantGeneratedResource,
  penetratedArmor,
  handMultiplier,
  resolveDamage,
  rollApplication,
  scaleByPower,
  spellPowerFor,
  spellPowerAgainst,
  weaponDamageFor,
} from './damage';
export type { AttackEvent, AbilityCastEvent, CastReaction, Reaction, ReactionTrigger } from './reactions';
export { runReactions, runCastReactions, isWeaponUse, isWeaponUseOf } from './reactions';
export type { MeleeWeaponSlot } from './reactions';
export type { HealRequest, HealResolution } from './healing';
export { applyHealing, resolveHealing } from './healing';
export { ThreatTracker, threatMultiplierFor } from './threat';
export type {
  AbilityThreat,
  ResourceThreat,
  ThreatContext,
  ThreatModifier,
  ThreatRules,
} from './threat';
export {
  RESIST_STEP,
  averageResist,
  resistBucketProbabilities,
  resistShareFor,
  rollResist,
} from './spellResistance';
export {
  RATING_PER_PERCENT,
  applyHaste,
  MAXIMUM_ARMOR_REDUCTION,
  armorConstantForLevel,
  critChanceFrom,
  hasteMultiplierFrom,
  attackSpeedMultiplierFrom,
  swingHasteMultiplierFrom,
  spellCritChanceFrom,
  versatilityMultiplierFrom,
} from './ratings';
export type {
  AbilityModifier,
  PerTargetEffectDamage,
  SchoolModifier,
} from './abilityModifiers';
export {
  ALL_ABILITIES,
  AbilityModifiers,
  AttackTableModifiers,
  SchoolModifiers,
} from './abilityModifiers';

export type { TargetSelection } from './targeting';
export { SINGLE_TARGET, selectTargets, unreachedTargets } from './targeting';
