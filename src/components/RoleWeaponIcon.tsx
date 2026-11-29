import type { LoadoutId } from '../game/types';

interface RoleWeaponIconProps {
  loadout: LoadoutId;
  className?: string;
}

/**
 * Emblème SVG vectoriel caractéristique de chaque classe / armement de Terminator,
 * lisible aussi bien à 16px (puce d'escouade) qu'à 28px (éditeur d'escouade).
 */
export function RoleWeaponIcon({ loadout, className = 'w-5 h-5' }: RoleWeaponIconProps) {
  switch (loadout) {
    case 'SERGEANT_SWORD':
      // Épée Énergétique à garde ailée + halo d'officier
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <path
            d="M5 10.5A7.5 7.5 0 0 1 13.5 2"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.55"
          />
          <path
            d="M20.5 3.5L9.5 14.5L7.5 12.5L18.5 1.5L21.5 2.5L20.5 3.5Z"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M19.5 2.5L9 13" stroke="currentColor" strokeWidth="1.2" />
          <path
            d="M5.5 11.5L12.5 18.5"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M8.5 15.5L4.5 19.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="3.5" cy="20.5" r="1.5" fill="currentColor" />
        </svg>
      );

    case 'HEAVY_FLAMER':
      // Lance-Flammes Lourd : double buse, bonbonne de prométhium et jet de flamme
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <rect
            x="2"
            y="8"
            width="10"
            height="5.5"
            rx="1"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M12 9.2H16.5M12 12.2H16.5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <rect
            x="4.5"
            y="14"
            width="6.5"
            height="3.5"
            rx="1.5"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M17.5 10.7C19 8.2 21.8 8 22.5 10.5C21.2 10.6 20.6 11.4 22.2 12.6C20.4 14.2 18.3 13.5 17.5 10.7Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'ASSAULT_CANNON':
      // Canon d'Assaut rotatif multitube avec frettes et flash
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <rect
            x="1.8"
            y="7.5"
            width="5.2"
            height="9"
            rx="1.2"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M7 8.5H18.5M7 10.8H18.5M7 13.2H18.5M7 15.5H18.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M11.5 7.5V16.5M16 7.5V16.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M20 9L22.5 7.8M20.3 12H23M20 15L22.5 16.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'STORM_BOLTER':
      // Fulgurant jumelé : boîtier massif, double canon court et double chargeur faucille
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <rect
            x="3"
            y="7"
            width="13.5"
            height="6.5"
            rx="1.2"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="M16.5 8.6H20.5M16.5 11.8H20.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M5 13.5L3.8 17.8M9.8 13.5C9.8 16.2 11 18.2 12.8 19.2M12.8 13.5C12.8 15.8 13.8 17.5 15.3 18.4"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path d="M6.5 7V5.3H11.5V7" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );

    case 'CHAINFIST':
      // Poing Tronçonneur : gantelet blindé + lame dentelée de brèche
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <rect
            x="2"
            y="7.5"
            width="8.5"
            height="9"
            rx="1.8"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="M5.5 7.5V16.5M8 7.5V16.5"
            stroke="currentColor"
            strokeWidth="1.3"
            opacity="0.7"
          />
          <path
            d="M10.5 9.5H20.5L22 12L20 14.5L18 13L16 14.5L14 13L12 14.5H10.5V9.5Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'LIGHTNING_CLAWS':
      // Griffes Éclair : triple lame courbe + arc électrique
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <rect
            x="2"
            y="13.5"
            width="7"
            height="7"
            rx="1.5"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="M6.5 13.5C8 8.5 12 5 18.5 3M8.5 15.2C11 10.8 14.8 7.8 21 6.5M9 17.5C12.2 14 16 11.8 21.5 11"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'THUNDER_HAMMER':
      // Marteau Tonnerre & Bouclier Tempête cruciforme
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <path
            d="M12.5 3.5L19.5 5.8V12.2C19.5 16.5 16.5 19.6 12.5 21C8.5 19.6 5.5 16.5 5.5 12.2V5.8L12.5 3.5Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 6.5V17.5M8.5 11.2H16.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.65"
          />
          <rect
            x="2.2"
            y="4.2"
            width="8.2"
            height="4.6"
            rx="1"
            transform="rotate(-35 2.2 4.2)"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M7.2 6.8L17.5 19.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'LIBRARIAN':
      // Hache de Force & Onde Psychique
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          data-weapon-icon={loadout}
          className={className}
        >
          <path
            d="M5 20.5L17.5 5.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M13.5 5.2C16.8 3.5 20.5 5.2 21 9.2C18.8 11.8 15.5 12.2 12.2 10.5L13.5 5.2Z"
            fill="currentColor"
            fillOpacity="0.26"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M5.5 9.5C5.2 6.5 7.2 4 10.2 3.5M3 11C2.5 6.8 5.2 2.8 9.8 1.8"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.8"
          />
        </svg>
      );
  }
}
