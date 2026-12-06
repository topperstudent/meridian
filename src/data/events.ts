export type VenueType = 'cinema' | 'football' | 'basketball' | 'show';

export type EventCategory = 'Movies' | 'Football' | 'Basketball' | 'Shows';

export type VenueVibeKey = 'crimson' | 'cobalt' | 'emerald';

export interface AreaOption {
  id: string;
  city: string;
  label: string;
  shortLabel: string;
  lat: number;
  lng: number;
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
  seatCount?: number;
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
  trailerMeta?: {
    tagline: string;
    durationLabel: string;
    scenes: string[];
    accentHex: string;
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
    lat: 19.0596,
    lng: 72.8295,
  },
  {
    id: 'mumbai-andheri',
    city: 'Mumbai',
    label: 'Andheri West, Mumbai',
    shortLabel: 'Andheri, Mumbai',
    lat: 19.1136,
    lng: 72.8697,
  },
  {
    id: 'bengaluru-indiranagar',
    city: 'Bengaluru',
    label: 'Indiranagar, Bengaluru',
    shortLabel: 'Bengaluru',
    lat: 12.9784,
    lng: 77.6408,
  },
  {
    id: 'delhi-saket',
    city: 'Delhi NCR',
    label: 'Saket, New Delhi',
    shortLabel: 'Delhi NCR',
    lat: 28.5245,
    lng: 77.2066,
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
    trailerMeta: {
      tagline: 'A grand musical odyssey on 70ft curved IMAX Laser',
      durationLabel: '0:18 Preview Reel',
      scenes: [
        'MADDOCK FILMS & LAXMAN UTEKAR PRESENT',
        'SHRADDHA KAPOOR · RANDEEP HOODA',
        'RHYTHM OF THE STAGE · DOLBY ATMOS SOUND',
        'EXPERIENCE EVERY FRAME IN 3D IMAX',
      ],
      accentHex: '#f59e0b',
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
    trailerMeta: {
      tagline: 'Chanderi’s midnight legend returns in extended 4K Laser',
      durationLabel: '0:18 Preview Reel',
      scenes: [
        'RETURN TO CHANDERI · EXTENDED CUT',
        'SHRADDHA KAPOOR · RAJKUMMAR RAO',
        'UNSEEN MIDNIGHT SCENES & BONUS FINALE',
        'BOOK YOUR ACOUSTIC CLUB SEATS',
      ],
      accentHex: '#10b981',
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
    trailerMeta: {
      tagline: 'Beyond low-Earth orbit in towering 1.43:1 IMAX Dome clarity',
      durationLabel: '0:18 Preview Reel',
      scenes: [
        'FILMED ON 70MM IMAX CAMERAS',
        'ORBITAL STATION TITAN · YEAR 2084',
        'SUB-BASS DOME ACOUSTIC IMMERSION',
        'RESERVE CENTER-ROW IMAX SIGHTLINES',
      ],
      accentHex: '#38bdf8',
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
      {
        id: 'dy-patil-stadium-navi',
        name: 'DY Patil Stadium Ground',
        areaTag: 'Nerul · Navi Mumbai',
        hallOrGround: 'Championship Bowl · North & South',
        features: 'FIFA World Cup Turf · Cantilever Roof · Dual LED Scoreboards',
        vibe: 'crimson',
        distanceKmByArea: {
          'mumbai-bandra': 16.4,
          'mumbai-andheri': 21.5,
          'bengaluru-indiranagar': 19.0,
          'delhi-saket': 22.0,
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
      {
        id: 'ambedkar-ground-delhi',
        name: 'Ambedkar Heritage Football Ground',
        areaTag: 'Delhi Gate · Central NCR',
        hallOrGround: 'East & West Stands',
        features: 'Classic Bowl Sightlines · Floodlit Pitch · Fan Zone',
        vibe: 'cobalt',
        distanceKmByArea: {
          'mumbai-bandra': 21.2,
          'mumbai-andheri': 22.4,
          'bengaluru-indiranagar': 18.8,
          'delhi-saket': 8.2,
        },
        showtimes: ['20:00 Kick-off'],
      },
    ],
  },
  {
    id: 'ind-basketball-mumbai-delhi',
    title: 'Mumbai Surge vs Delhi Capitals Five',
    subtitle: 'Pro Hardwood Classic · Courtside 4D Sightlines & Center Jumbotron',
    category: 'Basketball',
    venueType: 'basketball',
    venueName: 'NSCI Dome Hardwood Court · Worli',
    city: 'Mumbai',
    dateLabel: 'Sat, 12 Dec · Tip-off Night',
    showtimes: ['19:00 Tip-off', '21:15 Late Tip-off'],
    image: '/src/assets/images/basketball_arena_night_1796548121549.jpg',
    metaLine: 'Pro Basketball League · 4 Quarters · Courtside VIP & Bowl',
    startingPrice: 800,
    matchMeta: {
      competition: 'INDIAN PRO BASKETBALL · HARDWOOD SERIES',
      homeTeam: 'Mumbai Surge',
      awayTeam: 'Delhi Capitals Five',
      homeShort: 'MUM',
      awayShort: 'DEL',
      homeColor: '#0284c7',
      awayColor: '#ea580c',
    },
    venues: [
      {
        id: 'nsci-dome-hoops',
        name: 'NSCI Dome Hardwood Court',
        areaTag: 'Worli Sea Face, Mumbai',
        hallOrGround: 'Center Court · 4D Hardwood Bowl',
        features: 'FIBA Maple Hardwood · 4-Sided Center Jumbotron · Courtside VIP',
        vibe: 'cobalt',
        distanceKmByArea: {
          'mumbai-bandra': 6.8,
          'mumbai-andheri': 12.4,
          'bengaluru-indiranagar': 16.0,
          'delhi-saket': 18.5,
        },
        showtimes: ['19:00 Tip-off', '21:15 Late Tip-off'],
      },
      {
        id: 'andheri-hoops-arena',
        name: 'Andheri Indoor Sports Complex',
        areaTag: 'Andheri West, Mumbai',
        hallOrGround: 'Pro Court A · Tiered Arena',
        features: 'Glass Backboards · Shot-Clock Overhead Rig · Lower Bowl Seating',
        vibe: 'crimson',
        distanceKmByArea: {
          'mumbai-bandra': 7.1,
          'mumbai-andheri': 1.5,
          'bengaluru-indiranagar': 17.5,
          'delhi-saket': 20.0,
        },
        showtimes: ['19:00 Tip-off', '21:15 Late Tip-off'],
      },
    ],
  },
  {
    id: 'ind-basketball-blr-chn',
    title: 'Bengaluru Ballers vs Chennai Kings',
    subtitle: 'Southern Hardwood Derby · Fast-Break Baseline & Sideline Bowl',
    category: 'Basketball',
    venueType: 'basketball',
    venueName: 'Kanteerava Indoor Hardwood Arena · Bengaluru',
    city: 'Bengaluru',
    dateLabel: 'Sun, 13 Dec · Championship Tip-off',
    showtimes: ['18:30 Tip-off', '20:45 Tip-off'],
    image: '/src/assets/images/basketball_arena_night_1796548121549.jpg',
    metaLine: 'Southern Hardwood Cup · 4 Quarters · Glass Stanchions',
    startingPrice: 800,
    matchMeta: {
      competition: 'SOUTHERN HARDWOOD DERBY · GAME 3',
      homeTeam: 'Bengaluru Ballers',
      awayTeam: 'Chennai Kings',
      homeShort: 'BLR',
      awayShort: 'CHN',
      homeColor: '#e11d48',
      awayColor: '#eab308',
    },
    venues: [
      {
        id: 'kanteerava-hoops-blr',
        name: 'Kanteerava Indoor Hardwood Arena',
        areaTag: 'Sampangi Rama Nagar, Bengaluru',
        hallOrGround: 'Indoor Pro Bowl · Court 1',
        features: 'NBA-Grade Maple Deck · Courtside Hospitality · Overhead Cube',
        vibe: 'crimson',
        distanceKmByArea: {
          'mumbai-bandra': 15.0,
          'mumbai-andheri': 17.2,
          'bengaluru-indiranagar': 3.4,
          'delhi-saket': 19.0,
        },
        showtimes: ['18:30 Tip-off', '20:45 Tip-off'],
      },
      {
        id: 'igi-arena-delhi',
        name: 'Indira Gandhi Indoor Arena',
        areaTag: 'ITO · New Delhi NCR',
        hallOrGround: 'Championship Hardwood · Bowl',
        features: '360° Arena Risers · LED Ribbon Fascia · Courtside VIP',
        vibe: 'emerald',
        distanceKmByArea: {
          'mumbai-bandra': 20.4,
          'mumbai-andheri': 22.0,
          'bengaluru-indiranagar': 18.2,
          'delhi-saket': 6.4,
        },
        showtimes: ['18:30 Tip-off', '20:45 Tip-off'],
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
      {
        id: 'palace-grounds-blr',
        name: 'Palace Grounds Amphitheater',
        areaTag: 'Sadashivanagar, Bengaluru',
        hallOrGround: 'Open Arena · Grand Stage',
        features: 'Dual IMAG Screens · Tiered Acoustic Bowl · VIP Lounge Floor',
        vibe: 'emerald',
        distanceKmByArea: {
          'mumbai-bandra': 16.0,
          'mumbai-andheri': 18.0,
          'bengaluru-indiranagar': 4.8,
          'delhi-saket': 17.0,
        },
        showtimes: ['20:00 Doors'],
      },
    ],
  },
];
