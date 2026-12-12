export const TRAVELER_TRIPS = [
  {
    id: 't-101',
    destination: 'Kyoto & Tokyo, Japan',
    startDate: '2026-10-12',
    endDate: '2026-10-18',
    status: 'planned',
    image: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=800&auto=format&fit=crop',
    description: 'A 7-day journey exploring ancient temples in Kyoto and the neon lights of Tokyo.',
    itinerary: [
      { day: 1, title: 'Arrival in Tokyo', activities: ['Check-in to Aman Tokyo', 'Welcome dinner in Ginza'] },
      { day: 2, title: 'Tokyo Heritage', activities: ['Meiji Shrine visit', 'Omotesando shopping', 'Sushi masterclass'] }
    ]
  },
  {
    id: 't-102',
    destination: 'Amalfi Coast, Italy',
    startDate: '2025-06-01',
    endDate: '2025-06-08',
    status: 'past',
    image: 'https://images.unsplash.com/photo-1533676802871-eca1ae998cd5?q=80&w=800&auto=format&fit=crop',
    description: 'A luxurious week along the sun-drenched Italian coast.',
    review: null,
    itinerary: [
      { day: 1, title: 'Arrival in Positano', activities: ['Private transfer to Le Sirenuse', 'Sunset aperitivo'] },
      { day: 2, title: 'Capri Boat Tour', activities: ['Blue Grotto visit', 'Lunch at La Fontelina', 'Villa San Michele'] }
    ]
  }
];

export const TRAVELER_PROFILE = {
  name: 'Alex Traveler',
  email: 'demo@voyageiq.com',
  preferences: {
    travel_style: 'Luxury Boutique',
    dietary: 'Vegetarian',
    preferred_budget_per_day: 800,
    accessibility: 'None',
    favorite_activities: ['Fine Dining', 'Art Museums', 'Private Tours']
  }
};
