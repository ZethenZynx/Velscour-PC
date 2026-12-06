# City State Phobos Expedition Baseline

The restored upstream City State Phobos generator is retained as the environment foundation for a future Phobos Expedition. It is not included in campaign rotations or the Infinite Endgame pool, and this release adds no Abyssal Key cost, expedition timer, or special expedition rewards.

## Fixed-seed generation sample

The original generator plans a 344 × 204 city, rotated to a 204 × 344 playable map (70,176 grid cells). The representative fixed-seed regression generated 11 districts, 1,035 buildings, 1,905 decorative objects, 96 patrol packs containing 289 ordinary enemies, 42 named district bosses, and 26 yard chests. The start-to-exit route, every spawn, and every chest was reachable with the player's tested 0.24-tile movement radius. The generator deterministically relocated inaccessible chest/encounter points while retaining their counts and loot.

In the local Node generation harness, one full seeded build took about 146 ms. This measures generation only, not browser rendering or combat. The generated streets expose about 21,000 reachable tile centers from the starting area.

## Planning estimate and limitations

A full solo clear is estimated at roughly 15–25 minutes, assuming traversal across the districts and engaging the 42 named bosses and patrol encounters. This is a planning estimate, not a timed player or browser simulation. The dense population makes representative in-browser combat and rendering profiling meaningful when the separate expedition is implemented. No expedition entry loop currently exposes this environment, so an end-to-end timed clear or GPU/frame-time benchmark is not available in this change.

The focused generator regression is `tools/tests/phobos_full_city.mjs`. It reports map size, encounter and treasure counts, reachability, determinism, and local generation duration.
