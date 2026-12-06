export type VenueType = 'cinema' | 'football' | 'show';

export type EventCategory = 'Movies' | 'Football' | 'Shows';

export type VenueVibeKey = 'crimson' | 'cobalt' | 'emerald';

export interface AreaOption {
  id: string;
  city: string;
  label: string;
  shortLabel: string;
}

export interface TierPrices {
  front: number;
  mid: number;
  vip: number;
}

export interface VenueLocationOption {
  id: string;
  name: string;
  areaTag: string;
  hallOrGround: string;
  features: string;
  vibe: VenueVibeKey;
  distanceKmByArea: Record<string, number>;
  showtimes: string[];
  accentHex?: string;
  tierPrices?: TierPrices;
  ownerId?: string;
  ownerName?: string;
}

export interface FootballMatchMeta {
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  homeColor: string;
  awayColor: string;
}

export interface EventItem {
  id: string;
  title: string;
  subtitle: string;
  category: EventCategory;
  venueType: VenueType;
  venueName: string;
  city: string;
  dateLabel: string;
  showtimes: string[];
  image: string;
  metaLine: string;
  startingPrice: number;
  featured?: boolean;
  ownerId?: string;
  ownerName?: string;
  screenTheme?: {
    primary: string;
    secondary: string;
    label: string;
  };
  matchMeta?: FootballMatchMeta;
  venues: VenueLocationOption[];
}

export const AREA_OPTIONS: AreaOption[] = [
  {
    id: 'mumbai-bandra',
    city: 'Mumbai',
    label: 'Bandra West, Mumbai',
    shortLabel: 'Bandra, Mumbai',
  },
  {
    id: 'mumbai-andheri',
    city: 'Mumbai',
    label: 'Andheri West, Mumbai',
    shortLabel: 'Andheri, Mumbai',
  },
  {
    id: 'bengaluru-indiranagar',
    city: 'Bengaluru',
    label: 'Indiranagar, Bengaluru',
    shortLabel: 'Bengaluru',
  },
  {
    id: 'delhi-saket',
    city: 'Delhi NCR',
    label: 'Saket, New Delhi',
    shortLabel: 'Delhi NCR',
  },
];

const CINEMA_VENUES_EETHA: VenueLocationOption[] = [
  {
    id: 'pvr-maison-bkc',
    name: 'PVR Maison INOX · Jio World Drive',
    areaTag: 'Bandra Kurla Complex, Mumbai',
    hallOrGround: 'IMAX Laser · Audi 1',
    features: 'Curved 70ft Screen · Dolby Atmos · Royal Recliners',
    vibe: 'crimson',
    distanceKmByArea: {
      'mumbai-bandra': 1.8,
      'mumbai-andheri': 7.4,
      'bengaluru-indiranagar': 14.2,
      'delhi-saket': 16.5,
    },
    showtimes: ['16:30', '19:45', '22:30'],
  },
  {
    id: 'grand-lumiere-parel',
    name: 'Grand Lumière IMAX · Lower Parel',
    areaTag: 'Lower Parel, Mumbai',
    hallOrGround: 'Dolby Cinema · Hall 2',
    features: 'Dual 4K Laser · Acoustic Fluted Walls · Plush Club Seats',
    vibe: 'cobalt',
    distanceKmByArea: {
      'mumbai-bandra': 6.2,
      'mumbai-andheri': 12.1,
      'bengaluru-indiranagar': 9.6,
      'delhi-saket': 11.4,
    },
    showtimes: ['15:15', '18:45', '22:00'],
  },
  {
    id: 'cinepolis-andheri',
    name: 'Cinépolis Onyx · Fun Republic',
    areaTag: 'Andheri West, Mumbai',
    hallOrGround: 'Onyx LED · Screen 4',
    features: 'True-Black HDR Screen · Wide Pitch Seating · Dine-In',
    vibe: 'emerald',
    distanceKmByArea: {
      'mumbai-bandra': 7.9,
      'mumbai-andheri': 1.2,
      'bengaluru-indiranagar': 3.4,
      'delhi-saket': 4.1,
    },
    showtimes: ['14:00', '17:30', '21:15'],
  },
];

const CINEMA_VENUES_STREE: VenueLocationOption[] = [
  {
    id: 'pvr-icon-andheri',
    name: 'PVR ICON · Infiniti Andheri',
    areaTag: 'Andheri West, Mumbai',
    hallOrGround: '4K Laser · Audi 3',
    features: 'Dolby Atmos · Wide Sightline Risers · Lounge Balcony',
    vibe: 'emerald',
    distanceKmByArea: {
      'mumbai-bandra': 7.4,
      'mumbai-andheri': 1.1,
      'bengaluru-indiranagar': 4.2,
      'delhi-saket': 3.5,
    },
    showtimes: ['15:00', '18:30', '21:45'],
  },
  {
    id: 'inox-insignia-bandra',
    name: 'INOX Insignia · Link Square',
    areaTag: 'Bandra West, Mumbai',
    hallOrGround: 'Signature Hall 1',
    features: 'Heated Leather Recliners · Crimson Acoustic Cove',
    vibe: 'crimson',
    distanceKmByArea: {
      'mumbai-bandra': 0.9,
      'mumbai-andheri': 6.8,
      'bengaluru-indiranagar': 8.4,
      'delhi-saket': 9.2,
    },
    showtimes: ['16:15', '19:30', '22:45'],
  },
  {
    id: 'pvr-select-saket',
    name: 'PVR Director’s Cut · Select Citywalk',
    areaTag: 'Saket, New Delhi',
    hallOrGround: 'Luxe Screen 2',
    features: 'Curved Laser Screen · Acoustic Baffles · Table Service',
    vibe: 'cobalt',
    distanceKmByArea: {
      'mumbai-bandra': 14.5,
      'mumbai-andheri': 15.2,
      'bengaluru-indiranagar': 2.6,
      'delhi-saket': 0.8,
    },
    showtimes: ['17:00', '20:15'],
  },
];

const CINEMA_VENUES_ORBITAL: VenueLocationOption[] = [
  {
    id: 'imax-wadala-dome',
    name: 'Meridian IMAX 70mm Dome',
    areaTag: 'Wadala · Central Mumbai',
    hallOrGround: 'Giant IMAX Dome',
    features: '1.43:1 Aspect Projection · Dual Sub-Bass Array',
    vibe: 'cobalt',
    distanceKmByArea: {
      'mumbai-bandra': 5.6,
      'mumbai-andheri': 11.4,
      'bengaluru-indiranagar': 6.1,
      'delhi-saket': 5.4,
    },
    showtimes: ['17:15', '20:30'],
  },
  {
    id: 'pvr-forum-indiranagar',
    name: 'PVR IMAX · Nexus Koramangala',
    areaTag: 'Indiranagar Border, Bengaluru',
    hallOrGround: 'IMAX Laser · Hall 2',
    features: 'Laser Co-Projection · 12-Channel Surround',
    vibe: 'crimson',
    distanceKmByArea: {
      'mumbai-bandra': 8.8,
      'mumbai-andheri': 9.6,
      'bengaluru-indiranagar': 2.3,
      'delhi-saket': 7.9,
    },
    showtimes: ['16:00', '19:15', '22:15'],
  },
];

export const EVENTS: EventItem[] = [
  {
    id: 'eetha-2026',
    title: 'Eetha',
    subtitle: 'Starring Shraddha Kapoor & Randeep Hooda · Directed by Laxman Utekar',
    category: 'Movies',
    venueType: 'cinema',
    venueName: 'PVR Maison INOX · Jio World Drive',
    city: 'Mumbai',
    dateLabel: 'Now Showing · Dec 2026',
    showtimes: ['16:30', '19:45', '22:30'],
    image: '/src/assets/images/hero_eetha_cinema_1796533406131.webp',
    metaLine: 'Musical Drama · Hindi · 2h 28m · Dolby Atmos',
    startingPrice: 350,
    featured: true,
    screenTheme: {
      primary: '#f59e0b',
      secondary: '#be123c',
      label: 'EETHA · IMAX',
    },
    venues: CINEMA_VENUES_EETHA,
  },
  {
    id: 'stree-2-encore',
    title: 'Stree 2: Director’s Cut',
    subtitle: 'Starring Shraddha Kapoor & Rajkummar Rao · Maddock Supernatural',
    category: 'Movies',
    venueType: 'cinema',
    venueName: 'INOX Insignia · Bandra West',
    city: 'Mumbai',
    dateLabel: 'Special Screening · Dec 2026',
    showtimes: ['15:00', '18:30', '21:45'],
    image: '/src/assets/images/movie_stree_mystery_1796533407080.webp',
    metaLine: 'Horror Comedy · Hindi · 2h 29m · 4K Laser',
    startingPrice: 350,
    screenTheme: {
      primary: '#10b981',
      secondary: '#f59e0b',
      label: 'STREE 2 · LASER',
    },
    venues: CINEMA_VENUES_STREE,
  },
  {
    id: 'orbital-horizon',
    title: 'Orbital Horizon',
    subtitle: 'IMAX 3D Space Odyssey · Shot on 70mm Film',
    category: 'Movies',
    venueType: 'cinema',
    venueName: 'Meridian IMAX 70mm Dome',
    city: 'Mumbai',
    dateLabel: 'Today · Dec 2026',
    showtimes: ['17:15', '20:30'],
    image: '/src/assets/images/movie_orbital_scifi_1796533407781.webp',
    metaLine: 'Sci-Fi Adventure · English · 2h 41m · IMAX 3D',
    startingPrice: 350,
    screenTheme: {
      primary: '#38bdf8',
      secondary: '#f59e0b',
      label: 'ORBITAL HORIZON',
    },
    venues: CINEMA_VENUES_ORBITAL,
  },
  {
    id: 'isl-derby-football',
    title: 'Mumbai City FC vs Mohun Bagan SG',
    subtitle: 'ISL Championship Derby · Floodlit Turf & Matchday Sightlines',
    category: 'Football',
    venueType: 'football',
    venueName: 'Mumbai Football Arena · Andheri West',
    city: 'Mumbai',
    dateLabel: 'Sat, 12 Dec · Floodlight Match',
    showtimes: ['19:30 Kick-off'],
    image: '/src/assets/images/football_stadium_night_1796533408139.webp',
    metaLine: 'Indian Super League · 90 Mins · Natural Hybrid Pitch',
    startingPrice: 750,
    matchMeta: {
      competition: 'INDIAN SUPER LEAGUE · MATCHDAY 14',
      homeTeam: 'Mumbai City FC',
      awayTeam: 'Mohun Bagan SG',
      homeShort: 'MCFC',
      awayShort: 'MBSG',
      homeColor: '#0284c7',
      awayColor: '#991b1b',
    },
    venues: [
      {
        id: 'mfa-andheri-ground',
        name: 'Mumbai Football Arena',
        areaTag: 'Andheri West, Mumbai',
        hallOrGround: 'Main Pitch · Gates 1–6',
        features: 'FIFA Hybrid Natural Turf · 4 Corner Floodlight Towers · Pitchside VIP',
        vibe: 'cobalt',
        distanceKmByArea: {
          'mumbai-bandra': 7.2,
          'mumbai-andheri': 1.4,
          'bengaluru-indiranagar': 18.0,
          'delhi-saket': 21.0,
        },
        showtimes: ['19:30 Kick-off'],
      },
      {
        id: 'cooperage-ground',
        name: 'Cooperage Football Ground',
        areaTag: 'Colaba · South Mumbai',
        hallOrGround: 'Heritage Bowl · East & West',
        features: 'Intimate Touchline Proximity · Broadcast LED Perimeter · Covered Stands',
        vibe: 'emerald',
        distanceKmByArea: {
          'mumbai-bandra': 11.8,
          'mumbai-andheri': 17.6,
          'bengaluru-indiranagar': 22.0,
          'delhi-saket': 24.0,
        },
        showtimes: ['19:30 Kick-off'],
      },
    ],
  },
  {
    id: 'isl-bengaluru-kerala',
    title: 'Bengaluru FC vs Kerala Blasters FC',
    subtitle: 'Southern Rivalry Clash · High-Intensity Open Bowl Sightlines',
    category: 'Football',
    venueType: 'football',
    venueName: 'Sree Kanteerava Stadium · Bengaluru',
    city: 'Bengaluru',
    dateLabel: 'Sun, 13 Dec · Rivalry Night',
    showtimes: ['20:00 Kick-off'],
    image: '/src/assets/images/football_stadium_night_1796533408139.webp',
    metaLine: 'Southern Derby · 90 Mins · West Block & Pitch VIP',
    startingPrice: 750,
    matchMeta: {
      competition: 'SOUTHERN RIVALRY · FLOODLIGHT CUP',
      homeTeam: 'Bengaluru FC',
      awayTeam: 'Kerala Blasters',
      homeShort: 'BFC',
      awayShort: 'KBFC',
      homeColor: '#1d4ed8',
      awayColor: '#ca8a04',
    },
    venues: [
      {
        id: 'kanteerava-blr',
        name: 'Sree Kanteerava Stadium',
        areaTag: 'Sampangi Rama Nagar, Bengaluru',
        hallOrGround: 'Fortress Bowl · West Block',
        features: 'Mowed Bermuda Grass · Trackside Dugouts · Full Stadium Jumbotron',
        vibe: 'crimson',
        distanceKmByArea: {
          'mumbai-bandra': 14.2,
          'mumbai-andheri': 16.4,
          'bengaluru-indiranagar': 3.6,
          'delhi-saket': 19.5,
        },
        showtimes: ['20:00 Kick-off'],
      },
      {
        id: 'jln-delhi-ground',
        name: 'Jawaharlal Nehru Football Ground',
        areaTag: 'Lodhi Road, New Delhi',
        hallOrGround: 'Championship Bowl · Gate 4',
        features: 'Two-Tier Covered Stands · Broadcast Tower Lighting · Touchline VIP',
        vibe: 'emerald',
        distanceKmByArea: {
          'mumbai-bandra': 19.8,
          'mumbai-andheri': 21.0,
          'bengaluru-indiranagar': 17.5,
          'delhi-saket': 5.8,
        },
        showtimes: ['20:00 Kick-off'],
      },
    ],
  },
  {
    id: 'meridian-world-tour',
    title: 'Meridian Philharmonic Live',
    subtitle: 'Symphonic & Electronic Arena Tour · 360° Stage Production',
    category: 'Shows',
    venueType: 'show',
    venueName: 'Meridian Grand Arena · BKC',
    city: 'Mumbai',
    dateLabel: 'Sun, 13 Dec · Live Tour',
    showtimes: ['20:00 Doors'],
    image: '/src/assets/images/concert_arena_show_1796533408837.webp',
    metaLine: 'Live Concert · 2h 30m · VIP Floor & Bowl',
    startingPrice: 600,
    venues: [
      {
        id: 'grand-arena-bkc',
        name: 'Jio World Convention Arena',
        areaTag: 'Bandra Kurla Complex, Mumbai',
        hallOrGround: 'Main Pavilion · Thrust Stage',
        features: '360° Overhead Lighting Rig · Curved Tiered Bowl · Line-Array Sound',
        vibe: 'cobalt',
        distanceKmByArea: {
          'mumbai-bandra': 1.9,
          'mumbai-andheri': 7.5,
          'bengaluru-indiranagar': 12.0,
          'delhi-saket': 14.0,
        },
        showtimes: ['20:00 Doors'],
      },
      {
        id: 'dome-worli-arena',
        name: 'Dome NSCI · Worli',
        areaTag: 'Worli Sea Face, Mumbai',
        hallOrGround: 'Circular Acoustic Bowl',
        features: 'Unobstructed Bowl Sightlines · VIP Floor Rings · IMAG LED Wings',
        vibe: 'crimson',
        distanceKmByArea: {
          'mumbai-bandra': 6.9,
          'mumbai-andheri': 12.8,
          'bengaluru-indiranagar': 15.0,
          'delhi-saket': 16.2,
        },
        showtimes: ['20:00 Doors'],
      },
    ],
  },
];
