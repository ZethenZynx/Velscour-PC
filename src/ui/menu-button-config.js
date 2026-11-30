/** The permanent, icon-only order for the primary in-game menu buttons. */
export const MENU_BUTTONS = Object.freeze([
  { act: 'character', label: 'Character', description: 'View your attributes, defenses, and character details.', shortcutAction: 'character', icon: 'menu_character.webp', alt: 'Mystical human portrait', badge: 'stat-badge' },
  { act: 'inventory', label: 'Inventory', description: 'Manage equipment, items, and consumables.', shortcutAction: 'inventory', icon: 'menu_inventory.webp', alt: 'Weathered leather inventory satchel' },
  { act: 'skills', label: 'Mastery', description: 'Learn and assign active abilities.', shortcutAction: 'skillTree', icon: 'menu_mastery.webp', alt: 'Radiant arcane mastery sigil', badge: 'sp-badge' },
  { act: 'talents', label: 'Aptitude', description: 'Develop passive talents and choose your path.', shortcutAction: 'talents', icon: 'menu_aptitude.webp', alt: 'Mystical branching growth emblem', badge: 'talent-badge' },
  { act: 'quest', label: 'Journal', description: 'Review quests, objectives, and discoveries.', shortcutAction: 'questLog', icon: 'menu_journal.webp', alt: 'Ancient leather-bound journal' },
  { act: 'achievements', label: 'Legacy', description: 'Review account-wide achievements, collections, and Legacy points.', shortcutAction: 'legacy', icon: 'menu_legacy.webp', alt: 'Gilded achievement medallion', id: 'achievements-btn' },
  { act: 'contact', label: 'Velscour', description: 'Enter a password to travel to a hidden destination.', shortcutAction: 'velscourContact', icon: 'menu_velscour.webp', alt: 'Crimson-lit Velscour skull', id: 'velscour-skull' },
  { act: 'configuration', label: 'Configuration', description: 'Adjust gameplay, controls, audio, graphics, and interface options.', icon: 'menu_configuration.webp', alt: 'Aged-brass configuration cogwheel' },
]);
