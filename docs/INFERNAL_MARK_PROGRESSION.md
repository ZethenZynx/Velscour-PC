# Infernal Mark experience progression

Infernal Mark currency and its level-100 experience progression are stored in the shared `velscour_endgame_v1` account record. The authoritative progression is `marks.experienceProgress`, containing `earned` (lifetime Marks earned from eligible experience) and `xp` (the remainder toward the next Mark). The spendable Mark wallet, purchases, refunds, and direct activity rewards remain separate from this XP counter.

Any character at level 100 can add eligible XP to the same account remainder. Characters below level 100 continue to gain ordinary character XP and do not contribute to Mark progression. When a character reaches level 100, its excess level-up XP enters the existing account progression. The next threshold is still `xpToNext(100 + earned)`, so the prior scaling curve and XP modifiers are unchanged. Overflow is carried across increasing thresholds and one XP award can earn multiple Marks.

## Existing-save migration

Migration v2 backs up the exact character-save and account-record strings before writing and verifies each write. It sums lifetime XP-earned counters from distinct saved character IDs that had reached level 100. It does not infer XP-earned Mark totals from wallet balance, spending, or direct rewards. To avoid double-counting partial progress from backups or copied characters, it carries forward the largest single eligible character remainder rather than adding remainders together. An old account-level remainder is considered alongside those candidates. Original per-character fields remain in the character saves as archived compatibility data; the migration flag prevents stale values from participating again. A later imported legacy character is processed once by its stable ID or, when available, its class/name/creation fingerprint so an ID-changed copy is not counted again.

If migration or backup verification fails, startup stops before the title screen and leaves both original records available for retry. The migration journal supports recovery from interrupted writes. Deleted characters that no longer exist in browser saves cannot contribute historical counters; the account wallet is not used to guess their XP-earned totals.

## Diagnostics and interface

The HUD and Character information use the shared progress for eligible characters. The Infernal Marks interface displays the account progress even when viewing it from a below-cap character. Active unified diagnostic recordings include eligible XP, character/class identity, progress before and after, thresholds, and Marks awarded. The progression is saved in the account record during periodic autosaves and when a Mark is awarded.
