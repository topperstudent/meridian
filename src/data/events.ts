export type VenueType =
  | 'cinema'
  | 'football'
  | 'cricket'
  | 'basketball'
  | 'tennis'
  | 'badminton'
  | 'volleyball'
  | 'kabaddi'
  | 'show';

export type EventCategory =
  | 'Movies'
  | 'Football'
  | 'Cricket'
  | 'Basketball'
  | 'Tennis'
  | 'Badminton'
  | 'Volleyball'
  | 'Kabaddi'
  | 'Shows';

export type VenueVibeKey = 'crimson' | 'cobalt' | 'emerald';

export type VenueStyleKey =
  | 'imax_classic'
  | 'epiq_slope'
  | 'luxury_dome'
  | 'bowl_night'
  | 'box_stadium'
  | 'cricket_day'
  | 'hoops_dome'
  | 'tennis_open'
  | 'badminton_indoor'
  | 'volleyball_arena'
  | 'kabaddi_mat'
  | 'concert_bowl';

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
  venueStyle?: VenueStyleKey;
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
    id: 'pune-deccan',
    city: 'Pune',
    label: 'University Rd / Deccan, Pune',
    shortLabel: 'Pune',
    lat: 18.5308,
    lng: 73.8475,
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
    venueStyle: 'imax_classic',
    distanceKmByArea: {
      'mumbai-bandra': 1.8,
      'mumbai-andheri': 7.4,
      'pune-deccan': 142.0,
      'bengaluru-indiranagar': 14.2,
      'delhi-saket': 16.5,
    },
    showtimes: ['16:30', '19:45', '22:30'],
  },
  {
    id: 'e-square-epiq-pune',
    name: 'E-SQUARE EPIQ · University Road',
    areaTag: 'Shivajinagar, Pune',
    hallOrGround: 'EPIQ Slope · Hall 1',
    features: 'Cool-Blue Acoustic Panels · Dual Laser Beam · Wide Tiered Aisles',
    vibe: 'cobalt',
    venueStyle: 'epiq_slope',
    distanceKmByArea: {
      'mumbai-bandra': 145.0,
      'mumbai-andheri': 149.0,
      'pune-deccan': 1.1,
      'bengaluru-indiranagar': 18.5,
      'delhi-saket': 22.0,
    },
    showtimes: ['15:45', '19:15', '22:30'],
  },
  {
    id: 'grand-lumiere-parel',
    name: 'Grand Lumière Dome · Lower Parel',
    areaTag: 'Lower Parel, Mumbai',
    hallOrGround: 'Royal Chandelier Hall 2',
    features: 'Concentric Halo Ceiling · Warm Amber Step Lighting · Fluted Pilasters',
    vibe: 'cobalt',
    venueStyle: 'luxury_dome',
    distanceKmByArea: {
      'mumbai-bandra': 6.2,
      'mumbai-andheri': 12.1,
      'pune-deccan': 141.0,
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
    venueStyle: 'epiq_slope',
    distanceKmByArea: {
      'mumbai-bandra': 7.9,
      'mumbai-andheri': 1.2,
      'pune-deccan': 152.0,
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
    hallOrGround: 'EPIQ 4K Laser · Audi 3',
    features: 'Dolby Atmos · Wide Sightline Risers · Lounge Balcony',
    vibe: 'emerald',
    venueStyle: 'epiq_slope',
    distanceKmByArea: {
      'mumbai-bandra': 7.4,
      'mumbai-andheri': 1.1,
      'pune-deccan': 150.0,
      'bengaluru-indiranagar': 4.2,
      'delhi-saket': 3.5,
    },
    showtimes: ['15:00', '18:30', '21:45'],
  },
  {
    id: 'inox-insignia-bandra',
    name: 'INOX Insignia · Link Square',
    areaTag: 'Bandra West, Mumbai',
    hallOrGround: 'Royal Halo Hall 1',
    features: 'Concentric Chandelier Dome · Heated Leather Recliners · Gold Step Lighting',
    vibe: 'crimson',
    venueStyle: 'luxury_dome',
    distanceKmByArea: {
      'mumbai-bandra': 0.9,
      'mumbai-andheri': 6.8,
      'pune-deccan': 143.0,
      'bengaluru-indiranagar': 8.4,
      'delhi-saket': 9.2,
    },
    showtimes: ['16:15', '19:30', '22:45'],
  },
  {
    id: 'e-square-kothrud-pune',
    name: 'E-SQUARE Xion · Hinjewadi & Deccan',
    areaTag: 'Deccan Gymkhana, Pune',
    hallOrGround: 'EPIQ Slope · Screen 2',
    features: 'Dual Projector Beam · Tiered Center Staircase · Acoustic Panels',
    vibe: 'cobalt',
    venueStyle: 'epiq_slope',
    distanceKmByArea: {
      'mumbai-bandra': 146.0,
      'mumbai-andheri': 149.0,
      'pune-deccan': 1.6,
      'bengaluru-indiranagar': 16.5,
      'delhi-saket': 20.0,
    },
    showtimes: ['16:30', '19:45', '22:30'],
  },
  {
    id: 'pvr-select-saket',
    name: 'PVR Director’s Cut · Select Citywalk',
    areaTag: 'Saket, New Delhi',
    hallOrGround: 'Luxe Screen 2',
    features: 'Curved Laser Screen · Acoustic Baffles · Table Service',
    vibe: 'cobalt',
    venueStyle: 'luxury_dome',
    distanceKmByArea: {
      'mumbai-bandra': 14.5,
      'mumbai-andheri': 15.2,
      'pune-deccan': 19.0,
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
    features: '1.43:1 Aspect Projection · Concentric Dome Lighting · Dual Sub-Bass',
    vibe: 'cobalt',
    venueStyle: 'luxury_dome',
    distanceKmByArea: {
      'mumbai-bandra': 5.6,
      'mumbai-andheri': 11.4,
      'pune-deccan': 138.0,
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
    venueStyle: 'epiq_slope',
    distanceKmByArea: {
      'mumbai-bandra': 8.8,
      'mumbai-andheri': 9.6,
      'pune-deccan': 15.0,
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
    id: 'ind-aus-t20-cricket',
    title: 'India vs Australia · T20 Day International',
    subtitle: 'Daylight 360° Oval Bowl · Center Pitch Sightlines & Steel Lattice Sky Roof',
    category: 'Cricket',
    venueType: 'cricket',
    venueName: 'MCA International Stadium · Pune',
    city: 'Pune',
    dateLabel: 'Sun, 14 Dec · 14:30 Day Match',
    showtimes: ['14:30 First Ball', '18:30 Evening T20'],
    image: '/src/assets/images/concert_arena_show_1796533408837.webp',
    metaLine: 'T20 International · 20 Overs · Daylight Circular Cricket Oval',
    startingPrice: 900,
    matchMeta: {
      competition: 'T20 INTERNATIONAL SERIES · MATCH 3',
      homeTeam: 'India',
      awayTeam: 'Australia',
      homeShort: 'IND',
      awayShort: 'AUS',
      homeColor: '#0284c7',
      awayColor: '#eab308',
    },
    venues: [
      {
        id: 'mca-stadium-pune',
        name: 'MCA International Stadium',
        areaTag: 'Gahunje · Pune',
        hallOrGround: '360° Daylight Oval · Center Pitch',
        features: 'Daylight Sky Canopy · Striped Bermuda Outfield · Dual Bowl Displays',
        vibe: 'cobalt',
        venueStyle: 'cricket_day',
        distanceKmByArea: {
          'mumbai-bandra': 134.0,
          'mumbai-andheri': 138.0,
          'pune-deccan': 14.5,
          'bengaluru-indiranagar': 22.0,
          'delhi-saket': 26.0,
        },
        showtimes: ['14:30 First Ball', '18:30 Evening T20'],
        tierPrices: { front: 900, mid: 1800, vip: 4200 },
      },
      {
        id: 'wankhede-mumbai',
        name: 'Wankhede Cricket Stadium',
        areaTag: 'Marine Drive, Mumbai',
        hallOrGround: '360° Circular Ground · Garware Pavilion',
        features: 'Iconic Sea-Breeze Daylight Oval · Steel Cantilever Canopy · VIP Pavilion',
        vibe: 'crimson',
        venueStyle: 'cricket_day',
        distanceKmByArea: {
          'mumbai-bandra': 11.4,
          'mumbai-andheri': 17.8,
          'pune-deccan': 146.0,
          'bengaluru-indiranagar': 19.0,
          'delhi-saket': 21.0,
        },
        showtimes: ['14:30 First Ball', '18:30 Evening T20'],
        tierPrices: { front: 1000, mid: 2200, vip: 4800 },
      },
      {
        id: 'chinnaswamy-blr',
        name: 'M. Chinnaswamy Cricket Stadium',
        areaTag: 'MG Road · Central Bengaluru',
        hallOrGround: 'Daylight Circular Bowl · Pavilion End',
        features: 'Lush Striped Outfield · Open-Top Ring Canopy · Boundary Sightlines',
        vibe: 'emerald',
        venueStyle: 'cricket_day',
        distanceKmByArea: {
          'mumbai-bandra': 21.0,
          'mumbai-andheri': 22.5,
          'pune-deccan': 18.0,
          'bengaluru-indiranagar': 3.2,
          'delhi-saket': 18.0,
        },
        showtimes: ['14:30 First Ball', '18:30 Evening T20'],
        tierPrices: { front: 950, mid: 1950, vip: 4500 },
      },
    ],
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
        hallOrGround: 'European Box Bowl · Gates 1–6',
        features: '4-Sided Rectangular Roof Truss · Crimson Stands · Pitchside VIP',
        vibe: 'cobalt',
        venueStyle: 'box_stadium',
        distanceKmByArea: {
          'mumbai-bandra': 7.2,
          'mumbai-andheri': 1.4,
          'pune-deccan': 148.0,
          'bengaluru-indiranagar': 18.0,
          'delhi-saket': 21.0,
        },
        showtimes: ['19:30 Kick-off'],
      },
      {
        id: 'dy-patil-stadium-navi',
        name: 'DY Patil Oval Stadium',
        areaTag: 'Nerul · Navi Mumbai',
        hallOrGround: '360° Oval Bowl · North & South',
        features: '360° Floodlight Ring · Warm Colonnade Arcade · Dual LED Scoreboards',
        vibe: 'crimson',
        venueStyle: 'bowl_night',
        distanceKmByArea: {
          'mumbai-bandra': 16.4,
          'mumbai-andheri': 21.5,
          'pune-deccan': 125.0,
          'bengaluru-indiranagar': 19.0,
          'delhi-saket': 22.0,
        },
        showtimes: ['19:30 Kick-off'],
      },
      {
        id: 'balewadi-bowl-pune',
        name: 'Balewadi Sports Complex Bowl',
        areaTag: 'Baner / Balewadi, Pune',
        hallOrGround: 'Night Oval Bowl · Main Pitch',
        features: 'Oval Perimeter Lighting Halo · Illuminated Exterior Colonnade · FIFA Turf',
        vibe: 'emerald',
        venueStyle: 'bowl_night',
        distanceKmByArea: {
          'mumbai-bandra': 137.0,
          'mumbai-andheri': 142.0,
          'pune-deccan': 8.4,
          'bengaluru-indiranagar': 20.0,
          'delhi-saket': 24.0,
        },
        showtimes: ['19:30 Kick-off'],
      },
      {
        id: 'cooperage-ground',
        name: 'Cooperage Football Ground',
        areaTag: 'Colaba · South Mumbai',
        hallOrGround: 'Box Stadium · East & West',
        features: 'Intimate Touchline Proximity · Corner Truss Canopy · Covered Stands',
        vibe: 'emerald',
        venueStyle: 'box_stadium',
        distanceKmByArea: {
          'mumbai-bandra': 11.8,
          'mumbai-andheri': 17.6,
          'pune-deccan': 149.0,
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
        hallOrGround: 'Fortress Oval Bowl · West Block',
        features: '360° Floodlight Ring · Mowed Bermuda Grass · Full Stadium Jumbotron',
        vibe: 'crimson',
        venueStyle: 'bowl_night',
        distanceKmByArea: {
          'mumbai-bandra': 14.2,
          'mumbai-andheri': 16.4,
          'pune-deccan': 21.0,
          'bengaluru-indiranagar': 3.6,
          'delhi-saket': 19.5,
        },
        showtimes: ['20:00 Kick-off'],
      },
      {
        id: 'jln-delhi-ground',
        name: 'Jawaharlal Nehru Football Ground',
        areaTag: 'Lodhi Road, New Delhi',
        hallOrGround: 'Championship Oval · Gate 4',
        features: 'Two-Tier Covered Bowl · Warm Perimeter Colonnade · Touchline VIP',
        vibe: 'emerald',
        venueStyle: 'bowl_night',
        distanceKmByArea: {
          'mumbai-bandra': 19.8,
          'mumbai-andheri': 21.0,
          'pune-deccan': 24.0,
          'bengaluru-indiranagar': 17.5,
          'delhi-saket': 5.8,
        },
        showtimes: ['20:00 Kick-off'],
      },
      {
        id: 'ambedkar-ground-delhi',
        name: 'Ambedkar Heritage Football Ground',
        areaTag: 'Delhi Gate · Central NCR',
        hallOrGround: 'Box Roof Stands · East & West',
        features: 'Rectangular Truss Canopy · Floodlit Pitch · Fan Zone',
        vibe: 'cobalt',
        venueStyle: 'box_stadium',
        distanceKmByArea: {
          'mumbai-bandra': 21.2,
          'mumbai-andheri': 22.4,
          'pune-deccan': 25.0,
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
        venueStyle: 'hoops_dome',
        distanceKmByArea: {
          'mumbai-bandra': 6.8,
          'mumbai-andheri': 12.4,
          'pune-deccan': 142.0,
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
        venueStyle: 'hoops_dome',
        distanceKmByArea: {
          'mumbai-bandra': 7.1,
          'mumbai-andheri': 1.5,
          'pune-deccan': 149.0,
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
        venueStyle: 'hoops_dome',
        distanceKmByArea: {
          'mumbai-bandra': 15.0,
          'mumbai-andheri': 17.2,
          'pune-deccan': 18.0,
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
        venueStyle: 'hoops_dome',
        distanceKmByArea: {
          'mumbai-bandra': 20.4,
          'mumbai-andheri': 22.0,
          'pune-deccan': 21.0,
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
        venueStyle: 'concert_bowl',
        distanceKmByArea: {
          'mumbai-bandra': 1.9,
          'mumbai-andheri': 7.5,
          'pune-deccan': 142.0,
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
        venueStyle: 'concert_bowl',
        distanceKmByArea: {
          'mumbai-bandra': 6.9,
          'mumbai-andheri': 12.8,
          'pune-deccan': 144.0,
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
        venueStyle: 'concert_bowl',
        distanceKmByArea: {
          'mumbai-bandra': 16.0,
          'mumbai-andheri': 18.0,
          'pune-deccan': 20.0,
          'bengaluru-indiranagar': 4.8,
          'delhi-saket': 17.0,
        },
        showtimes: ['20:00 Doors'],
      },
    ],
  },
  {
    id: 'mumbai-tennis-open-atp',
    title: 'ATP Mumbai Open · Center Court Final',
    subtitle: 'Blue Hard Court Floodlight Bowl · Umpire High-Chair & Baseline VIP Boxes',
    category: 'Tennis',
    venueType: 'tennis',
    venueName: 'MSLTA Center Court Stadium · Cuffe Parade',
    city: 'Mumbai',
    dateLabel: 'Sun, 14 Dec · Evening Final',
    showtimes: ['18:00 First Serve', '20:30 Doubles Final'],
    image: '/src/assets/images/concert_arena_show_1796533408837.webp',
    metaLine: 'ATP 250 Hard Court · Best of 3 Sets · Open-Air Ring Canopy',
    startingPrice: 950,
    matchMeta: {
      competition: 'ATP 250 MUMBAI OPEN · SINGLES FINAL',
      homeTeam: 'Sumit Nagal',
      awayTeam: 'Alex De Minaur',
      homeShort: 'NAG',
      awayShort: 'ADM',
      homeColor: '#0284c7',
      awayColor: '#16a34a',
    },
    venues: [
      {
        id: 'mslta-center-court-mumbai',
        name: 'MSLTA Center Court Stadium',
        areaTag: 'Cuffe Parade, Mumbai',
        hallOrGround: 'Blue DecoTurf Hard Court · Open Bowl',
        features: 'US-Open Style Blue Court · Floodlight Canopy Ring · Baseline VIP',
        vibe: 'cobalt',
        venueStyle: 'tennis_open',
        distanceKmByArea: {
          'mumbai-bandra': 12.6,
          'mumbai-andheri': 18.4,
          'pune-deccan': 148.0,
          'bengaluru-indiranagar': 20.0,
          'delhi-saket': 22.0,
        },
        showtimes: ['18:00 First Serve', '20:30 Doubles Final'],
        tierPrices: { front: 950, mid: 2100, vip: 4600 },
      },
      {
        id: 'balewadi-tennis-pune',
        name: 'Balewadi Tennis Center Court',
        areaTag: 'Balewadi, Pune',
        hallOrGround: 'Championship Clay & Hard Court · Bowl',
        features: 'Full 4-Side Tiered Seating · Umpire Tower · Players Box Sightlines',
        vibe: 'crimson',
        venueStyle: 'tennis_open',
        distanceKmByArea: {
          'mumbai-bandra': 137.5,
          'mumbai-andheri': 142.0,
          'pune-deccan': 8.2,
          'bengaluru-indiranagar': 18.0,
          'delhi-saket': 21.0,
        },
        showtimes: ['18:00 First Serve'],
        tierPrices: { front: 850, mid: 1850, vip: 3900 },
      },
    ],
  },
  {
    id: 'bwf-india-badminton-masters',
    title: 'India Badminton Masters · Sindhu vs Yamaguchi',
    subtitle: 'BWF Super 750 Emerald Yonex Court · Overhead Truss Rig & 4-Sided Cube',
    category: 'Badminton',
    venueType: 'badminton',
    venueName: 'KD Jadhav Indoor Hall · New Delhi',
    city: 'Delhi NCR',
    dateLabel: 'Sat, 13 Dec · Semi-Finals Night',
    showtimes: ['17:30 Session', '20:00 Prime Court'],
    image: '/src/assets/images/basketball_arena_night_1796548121549.jpg',
    metaLine: 'BWF Super 750 · Emerald BWF Mat · Zero-Draft Indoor Bowl',
    startingPrice: 700,
    matchMeta: {
      competition: 'BWF SUPER 750 · WOMEN SINGLES SEMI',
      homeTeam: 'PV Sindhu',
      awayTeam: 'Akane Yamaguchi',
      homeShort: 'IND',
      awayShort: 'JPN',
      homeColor: '#059669',
      awayColor: '#e11d48',
    },
    venues: [
      {
        id: 'kd-jadhav-delhi',
        name: 'KD Jadhav Indoor Badminton Hall',
        areaTag: 'IGI Complex, New Delhi',
        hallOrGround: 'BWF Show Court 1 · Emerald Mat',
        features: 'Draft-Controlled Indoor Dome · 4-Sided Center Cube · Netline VIP',
        vibe: 'emerald',
        venueStyle: 'badminton_indoor',
        distanceKmByArea: {
          'mumbai-bandra': 21.0,
          'mumbai-andheri': 22.4,
          'pune-deccan': 24.0,
          'bengaluru-indiranagar': 18.5,
          'delhi-saket': 7.8,
        },
        showtimes: ['17:30 Session', '20:00 Prime Court'],
        tierPrices: { front: 700, mid: 1450, vip: 3100 },
      },
      {
        id: 'worli-badminton-dome',
        name: 'NSCI Emerald Shuttle Arena',
        areaTag: 'Worli, Mumbai',
        hallOrGround: 'Show Court A · Tiered Bowl',
        features: 'High-Contrast Emerald Mat · Overhead Rig · Courtside Box',
        vibe: 'cobalt',
        venueStyle: 'badminton_indoor',
        distanceKmByArea: {
          'mumbai-bandra': 6.9,
          'mumbai-andheri': 12.6,
          'pune-deccan': 143.0,
          'bengaluru-indiranagar': 16.0,
          'delhi-saket': 19.0,
        },
        showtimes: ['18:00 Session', '20:30 Prime Court'],
        tierPrices: { front: 750, mid: 1550, vip: 3400 },
      },
    ],
  },
  {
    id: 'pvl-volleyball-clash',
    title: 'Mumbai Meteors vs Bengaluru Torpedoes',
    subtitle: 'Pro Volleyball League · Taraflex Two-Tone Court, Net Antennas & Steep Bowl',
    category: 'Volleyball',
    venueType: 'volleyball',
    venueName: 'Koramangala Indoor Stadium · Bengaluru',
    city: 'Bengaluru',
    dateLabel: 'Fri, 12 Dec · Prime Spike Night',
    showtimes: ['19:00 First Serve', '21:00 Match 2'],
    image: '/src/assets/images/basketball_arena_night_1796548121549.jpg',
    metaLine: 'Pro Volleyball League · 5 Sets · Indoor Taraflex Show Court',
    startingPrice: 600,
    matchMeta: {
      competition: 'PRO VOLLEYBALL LEAGUE · MATCH 18',
      homeTeam: 'Bengaluru Torpedoes',
      awayTeam: 'Mumbai Meteors',
      homeShort: 'BLR',
      awayShort: 'MUM',
      homeColor: '#2563eb',
      awayColor: '#ea580c',
    },
    venues: [
      {
        id: 'koramangala-volley-blr',
        name: 'Koramangala Indoor Volleyball Arena',
        areaTag: 'Koramangala, Bengaluru',
        hallOrGround: 'Taraflex Pro Court · Tiered Bowl',
        features: 'High-Visibility Orange & Blue Court · Net-Line VIP · Overhead Cube',
        vibe: 'cobalt',
        venueStyle: 'volleyball_arena',
        distanceKmByArea: {
          'mumbai-bandra': 16.0,
          'mumbai-andheri': 18.0,
          'pune-deccan': 19.0,
          'bengaluru-indiranagar': 3.1,
          'delhi-saket': 18.5,
        },
        showtimes: ['19:00 First Serve', '21:00 Match 2'],
        tierPrices: { front: 600, mid: 1250, vip: 2700 },
      },
      {
        id: 'andheri-volley-arena',
        name: 'Andheri Pro Volley Dome',
        areaTag: 'Andheri West, Mumbai',
        hallOrGround: 'Main Taraflex Court · Enclosed Bowl',
        features: 'Dual LED Ribbons · Net-Level Viewing Tiers · Acoustic Dome',
        vibe: 'crimson',
        venueStyle: 'volleyball_arena',
        distanceKmByArea: {
          'mumbai-bandra': 7.4,
          'mumbai-andheri': 1.3,
          'pune-deccan': 148.0,
          'bengaluru-indiranagar': 16.5,
          'delhi-saket': 20.0,
        },
        showtimes: ['19:00 First Serve'],
        tierPrices: { front: 650, mid: 1350, vip: 2900 },
      },
    ],
  },
  {
    id: 'pkl-kabaddi-rivalry-night',
    title: 'U Mumba vs Puneri Paltan · Maha Derby',
    subtitle: 'Pro Kabaddi League · High-Contrast Raid Mat, Bonus Lines & Packed Arena Bowl',
    category: 'Kabaddi',
    venueType: 'kabaddi',
    venueName: 'Shree Shiv Chhatrapati Arena · Pune',
    city: 'Pune',
    dateLabel: 'Sat, 13 Dec · Triple Panga',
    showtimes: ['20:00 Raid Kick-off', '21:00 Main Event'],
    image: '/src/assets/images/concert_arena_show_1796533408837.webp',
    metaLine: 'Pro Kabaddi Season 11 · Championship Mat · Matside VIP',
    startingPrice: 650,
    matchMeta: {
      competition: 'PRO KABADDI · MAHARASHTRA DERBY',
      homeTeam: 'Puneri Paltan',
      awayTeam: 'U Mumba',
      homeShort: 'PUN',
      awayShort: 'MUM',
      homeColor: '#ea580c',
      awayColor: '#dc2626',
    },
    venues: [
      {
        id: 'balewadi-kabaddi-pune',
        name: 'Shree Shiv Chhatrapati Kabaddi Hall',
        areaTag: 'Balewadi, Pune',
        hallOrGround: 'PKL Red & Blue Raid Mat · Indoor Bowl',
        features: 'Baulk & Bonus Line Mat · 4-Sided Raid Clock Cube · Matside VIP',
        vibe: 'crimson',
        venueStyle: 'kabaddi_mat',
        distanceKmByArea: {
          'mumbai-bandra': 136.0,
          'mumbai-andheri': 141.0,
          'pune-deccan': 7.9,
          'bengaluru-indiranagar': 19.0,
          'delhi-saket': 22.0,
        },
        showtimes: ['20:00 Raid Kick-off', '21:00 Main Event'],
        tierPrices: { front: 650, mid: 1400, vip: 3100 },
      },
      {
        id: 'dome-svp-kabaddi-mumbai',
        name: 'Dome SVP Kabaddi Fortress',
        areaTag: 'Worli, Mumbai',
        hallOrGround: 'Pro Raid Mat · Full 360° Tiers',
        features: 'Full Arena Lighting · Raid Timer Podium · Steep Lower Stands',
        vibe: 'cobalt',
        venueStyle: 'kabaddi_mat',
        distanceKmByArea: {
          'mumbai-bandra': 6.6,
          'mumbai-andheri': 12.2,
          'pune-deccan': 142.0,
          'bengaluru-indiranagar': 17.0,
          'delhi-saket': 19.5,
        },
        showtimes: ['20:00 Raid Kick-off'],
        tierPrices: { front: 700, mid: 1500, vip: 3300 },
      },
    ],
  },
];
