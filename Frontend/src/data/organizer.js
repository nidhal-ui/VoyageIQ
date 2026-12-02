/**
 * organizer.js — Demo data for the Tour Organizer experience.
 *
 * All organizer mock data lives here. Replace with real API calls
 * in organizerService.js when the backend is ready, without touching any
 * UI components.
 */

export const MOCK_ORGANIZER = {
  id: 1,
  name: 'Aria Chen',
  email: 'aria@luxevoyage.com',
  agency: 'Luxe Voyage Agency',
  avatar: 'https://i.pravatar.cc/80?img=47',
};

export const MOCK_CLIENTS = [
  {
    id: 1,
    name: 'Marcus Webb',
    email: 'marcus.webb@gmail.com',
    phone: '+1 (212) 555-0147',
    avatar: 'https://i.pravatar.cc/64?img=12',
    createdAt: '2026-03-12',
    tripsCount: 3,
    totalSpend: '$42,800',
    status: 'active',
  },
  {
    id: 2,
    name: 'Sofia Andersen',
    email: 'sofia.andersen@outlook.com',
    phone: '+44 7700 900123',
    avatar: 'https://i.pravatar.cc/64?img=25',
    createdAt: '2026-05-01',
    tripsCount: 1,
    totalSpend: '$12,400',
    status: 'active',
  },
  {
    id: 3,
    name: 'James Okafor',
    email: 'james.okafor@icloud.com',
    phone: '+1 (416) 555-0288',
    avatar: 'https://i.pravatar.cc/64?img=33',
    createdAt: '2026-06-15',
    tripsCount: 2,
    totalSpend: '$28,600',
    status: 'active',
  },
  {
    id: 4,
    name: 'Elena Voss',
    email: 'elena.voss@gmail.com',
    phone: '+49 170 5551234',
    avatar: 'https://i.pravatar.cc/64?img=44',
    createdAt: '2026-07-22',
    tripsCount: 0,
    totalSpend: '$0',
    status: 'new',
  },
];

export const MOCK_TRIPS = [
  {
    id: 101,
    clientId: 1,
    destination: 'Swiss Alps',
    country: 'Switzerland',
    startDate: '2026-10-10',
    endDate: '2026-10-18',
    budget: 28400,
    status: 'proposal_sent',
    groupSize: 4,
    image: '/swiss_alps_hero.jpg',
    itinerary: [
      {
        day: 1,
        title: 'Arrival in Zurich',
        activities: [
          'Private airport transfer to hotel',
          'Check-in at Baur au Lac (5-star)',
          'Welcome dinner at Restaurant Pavillon',
        ],
      },
      {
        day: 2,
        title: 'Jungfrau & Grindelwald',
        activities: [
          'Scenic train to Jungfraujoch ("Top of Europe")',
          'Glacier hike with private guide',
          'Lunch at Crystal restaurant (3,454m altitude)',
          'Return to Interlaken for evening',
        ],
      },
      {
        day: 3,
        title: 'Lake Brienz & Giessbach Falls',
        activities: [
          'Morning boat cruise on Lake Brienz',
          'Giessbach Falls viewpoint walk',
          'Lakeside lunch at Grandhotel Giessbach',
          'Cheese-making experience in local farm',
        ],
      },
      {
        day: 4,
        title: 'Engadin Valley & St. Moritz',
        activities: [
          'Private transfer to St. Moritz',
          'Lake St. Moritz walk',
          'Luxury shopping on Via Serlas',
          'Fondue dinner at Chesa Veglia',
        ],
      },
      {
        day: 5,
        title: 'Bernina Express & Lugano',
        activities: [
          'Bernina Express panoramic train',
          'Arrival in Lugano (Italian Switzerland)',
          'Lakeside stroll & aperitivo',
          'Dinner at Villa Principe Leopoldo',
        ],
      },
      {
        day: 6,
        title: 'Lake Geneva & Lausanne',
        activities: [
          'Morning drive to Lausanne',
          'Olympic Museum visit',
          'Ferry to Montreux & Chillon Castle',
          'Farewell gala dinner',
        ],
      },
      {
        day: 7,
        title: 'Lucerne Free Day',
        activities: [
          'Free morning in Lucerne Old Town',
          'Chapel Bridge & Spreuer Bridge walk',
          'Optional Mount Pilatus excursion',
          'Pre-departure transfers',
        ],
      },
      {
        day: 8,
        title: 'Departure',
        activities: [
          'Hotel checkout & luggage handling',
          'Private transfer to Zurich Airport',
          'Departure assistance',
        ],
      },
    ],
    quote: {
      basePrice: 24800,
      markup: 3600,
      total: 28400,
      perPerson: 7100,
      currency: 'USD',
      includes: [
        '7 nights luxury hotels (5-star)',
        'All private transfers',
        'Daily breakfast & 4 dinners',
        'All activity admissions',
        'Private guide throughout',
      ],
      excludes: ['Flights', 'Travel insurance', 'Personal expenses'],
    },
  },
  {
    id: 102,
    clientId: 2,
    destination: 'Lofoten Islands',
    country: 'Norway',
    startDate: '2026-11-20',
    endDate: '2026-11-27',
    budget: 12400,
    status: 'planning',
    groupSize: 2,
    image: '/dest-lofoten.jpg',
    itinerary: [],
    quote: null,
  },
  {
    id: 103,
    clientId: 3,
    destination: 'Serengeti',
    country: 'Tanzania',
    startDate: '2026-12-05',
    endDate: '2026-12-15',
    budget: 18600,
    status: 'confirmed',
    groupSize: 2,
    image: '/dest-serengeti.jpg',
    itinerary: [],
    quote: null,
  },
];

export function getClientById(id) {
  return MOCK_CLIENTS.find((c) => c.id === Number(id)) || null;
}

export function getTripById(id) {
  return MOCK_TRIPS.find((t) => t.id === Number(id)) || null;
}

export function getTripsForClient(clientId) {
  return MOCK_TRIPS.filter((t) => t.clientId === Number(clientId));
}

export const TRIP_STATUS_LABELS = {
  in_review: { label: 'In Review', color: '#c084fc' },
  planning: { label: 'Planning', color: '#f59e0b' },
  proposal_sent: { label: 'Proposal Sent', color: '#38bdf8' },
  confirmed: { label: 'Confirmed', color: '#34d399' },
  completed: { label: 'Completed', color: '#9ca3af' },
  cancelled: { label: 'Cancelled', color: '#f87171' },
};

