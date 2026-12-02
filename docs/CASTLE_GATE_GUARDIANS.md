# Castle Gate Guardians

The Castle has two alternative outside objectives: the Siege Commander at the siege camp and the Graveyard Hexer at the graveyard. Either named enemy opens the shared main drawbridge and postern; the other objective remains optional. Both are Unique-rank encounter targets. Ordinary Castle Champion patrols and the throne-room Castle Guardian keep their existing ranks.

Each objective uses a stable `castle-gate-guardian:<objective>` identifier. The Castle run resolves and completes these identifiers directly, independently of enemy names, other Unique creatures, or proximity to the gate. Completion is idempotent, records the unlocking guardian on the map, releases the postern collision, and triggers the existing drawbridge animation that releases the main crossing collision.

The generator checks that each guardian is on collision-free ground reachable from the entrance before either locked crossing. It retries placements within the associated outside landmark when necessary and rejects the layout if no valid location is found. The active map retains the unlocked state, defeated guardian identifiers, and gate source so restoring that same instance does not revive a completed guardian or close the gate. New generated Castle instances initialize a fresh locked gate state.

Spawn, placement recovery/failure, defeat, unlock, and physical gate-opening events are recorded through the existing Developer Mode unified diagnostics system, including variant, guardian and gate IDs, rank, coordinates, reachability, and collision state.
