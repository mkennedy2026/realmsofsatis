# Capstone simulation tuning

## Knight
- Unbroken replaces one lethal hit per distinct room per level with survival at 1 HP (no corridor use; no refresh on re-entry). Uses the existing raise cue, without recording a death or revive.
- Iron wall reduces frontal strike damage by 55% for companions behind a raised shield within 3 m. Uses the attack heading, shield arc and line of sight. No stacking or hazard immunity.
- Executioner finishes non-bosses at or below 20% before a heavy hit. Does not bypass boss or room entrance protections. Whirlwind makes the heavy sword arc 360°.
- Warlord adds 20% attack damage for 6 s to everyone reached by Rallying shout. Juggernaut gives Shield rush a 1.1 s knockdown on non-bosses; without Rush on the ability button, the normal roll does it on contact once every 7 s so Vanguard works on its own.

## Paladin
- Aegis gives the standing party 35% damage reduction for 2.5 s after a parry, starting on the next tick. Retribution returns 60% of the incoming strike, capped at 25 damage, on an intact block (not a parry or guard break).
- Earthbreaker adds an expanding holy shockwave to the heavy slam: 8 m/s to 3.3 m, 13 damage once per foe, stopped by walls. It never replaces hostile boss hazards at the state cap. Sunmace ignites on normal and heavy hits and Judgement.
- Legacy flask-prayer already raises nearby allies at 40%; Miracle preserves that baseline, upgrades it to 60%, and lets Lay on hands revive the nearest visible ally within its normal reach at 35%.
- Sanctuary adds 5 s of holy ground, 2 HP per half-second in 2.8 m, with line of sight and no hostile damage. It also works for allies who were not there at cast time.

## Mage
- Meteor replaces the charged fireball. It lands on aimed open ground after 0.55 s, uses a 2.2 m blast and 112% heavy damage, and can catch multiple foes but never allies. It uses the falling-shell shadow/ball and existing fireball impact, not a danger decal. Two pending meteors maximum per caster; hostile shells are unaffected.
- Wildfire permits the nearest visible unlit foe within 1.65 m of an ignited foe's edge to catch fire on a burn tick. A directly applied burn passes once, and a spread burn does not pass on. Charged fireball gains ignition so the capstone is not dependent on the selected ability or a boon.
- Deep winter spends a non-boss foe's chill to deal 14 cold damage within 1.8 m of it when struck with an ember or charged shot, with a shattering cue. Ice armour cuts incoming damage 30% for 2.2 s on ward, even on an empty cast.
- Blink twice gives two uses of Long step at normal stamina cost, starting its 10 s cooldown on the second. Far sight gives +35% on hits at least 7 m from the launch point (including a meteor if both branches are learned).

## Archer
- Heartseeker keeps existing armour/body penetration and adds ward penetration and passage through mimic chests, not stone or gates. Volley fires three charged arrows at ±0.17 rad: 82% damage down the middle, 48% on either side, with scaled poise.
- Ghost leaves a stationary 24 HP lure for 2.5 s on a roll, at most once per 7 s. Nearby visible non-bosses targeting the archer (or idle) can switch targets. Windrunner grants up to +30% arrow damage at 4 m of real travel, fading at 2 m/s while not moving.
- Trapper places one regular snare near the kick endpoint, even on a miss; a new trap replaces the old. Jaws do not interrupt boss entrances or stagger foes out of roar/exposed phases. Point blank guarantees at least 0.5 s stagger on surviving non-bosses within 2.6 m of arrow release.

## Warlock
- Army adds one servant and stacks with Legion (hard maximum 4 living per owner). Champion reserves one summon with 1.55× radius, 1.8× health, 1.5× damage and 1.35× reach; recasts replace an ordinary summon first.
- Soul drinker gives 2 HP to the caster on light hits even without Siphon, keeps normal charged drain, and shares half the result (rounded up, max 8 per ally per hit) with the living party. Black sun bursts once per charged bolt for 15 shadow damage in 2.25 m, on first contact (bystanders only) or when a missed shot stops.
- Terror lets a full hex apply 2.5 s Weakness and 1.35 s fear without the Weakness skill, with 4 s re-trigger protection per non-boss; Dread also weakens when equipped. Doom curses non-bosses for 6 s on hex hits or Dread; any finishing blow triggers a 17 damage, 2.25 m shadow burst. Each marked enemy can detonate once, including in a chain.

## Visual and verification scope
- No renderer or menu changes. Champion has a larger collision radius and reach but the existing renderer still draws a normal-size skeleton; Ghost reuses that friendly skeleton and rise cue. Meteor reuses a cannonball model under the falling-shadow cue. Black sun and Doom reuse bone burst particles with shadow hit effects. These are presentation gaps, not absent sim mechanics.
- Tests cover all 30 capstones with all four combinations of the two earlier choice tiers. Meteor tests compare identical continuation events and state after a JSON snapshot/restore. A real host/guest state-delta test confirms Blink twice's charge sets and clears across JSON. No additional wire format or presentation code was needed.
- Balance values are initial tuning; no live client or campaign balance playthrough was performed in this simulation-only scope.
