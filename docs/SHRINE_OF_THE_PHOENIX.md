# Shrine of the Phoenix

Activating the Shrine of the Phoenix summons one temporary Phoenix companion for 60 seconds of active gameplay. It follows its owner, navigates around obstacles using the shared summon movement system, and attacks nearby hostile creatures with Fire damage.

The companion's base attack is derived from the owner's equipped weapon damage and general character damage stats. Infinite Endgame damage scaling is applied by dungeon depth. Its combat uses the existing Phoenix summon definition and bird renderer, including the procedural Phoenix artwork, flight animation, and ember effects.

The shrine companion is independent of class summon capacity and is not modified by Echo, Colossus, or Multiplicity. Activating another Phoenix Shrine while one is active refreshes that companion's duration. It ends on expiry, owner death, or leaving the floor; ordinary character save data does not persist temporary shrine buffs or temporary summons.
