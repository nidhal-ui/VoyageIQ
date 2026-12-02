/**
 * destinations.js — Isolated demo destination data.
 *
 * All destination content lives here. When the backend Places/Recommendations
 * API is ready, replace this with real API calls in plannerService.js and
 * destinationService.js without touching any UI components.
 */

export const DESTINATIONS = [
  {
    id: 'lofoten',
    name: 'Lofoten Islands',
    country: 'Norway',
    region: 'Northern Europe',
    price: '$1,800',
    priceLabel: '$1,800 / person',
    rating: 4.8,
    duration: '7–10 days',
    bestTime: 'Jun – Sep',
    visa: 'Schengen / EU',
    description:
      "A dramatic archipelago of jagged peaks, pristine beaches, and traditional fishing villages. Experience the midnight sun in summer or chase the Northern Lights in winter across some of the world's most stunning fjord scenery.",
    heroImage: '/dest-lofoten.jpg',
    cardImage: '/dest-lofoten.jpg',
    cardH: 240,
    previewImages: [
      {
        src: 'https://images.unsplash.com/photo-1551649001-7a2482d98d05?q=80&w=600&auto=format&fit=crop',
        alt: 'Lofoten fishing village',
      },
      {
        src: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?q=80&w=600&auto=format&fit=crop',
        alt: 'Northern Lights over Lofoten',
      },
    ],
    highlights: ['Midnight Sun', 'Northern Lights', 'Fjord Kayaking', 'Rorbu Cabins'],
    weather: { temp: '14°C', condition: 'Mild summers, cold winters' },
  },
  {
    id: 'serengeti',
    name: 'Serengeti National Park',
    country: 'Tanzania',
    region: 'East Africa',
    price: '$2,400',
    priceLabel: '$2,400 / person',
    rating: 4.9,
    duration: '8–12 days',
    bestTime: 'Jul – Oct',
    visa: 'On Arrival',
    description:
      "Witness one of nature's greatest spectacles — the Great Migration. Over 1.5 million wildebeest thunder across vast golden plains, shadowed by lion, leopard, and cheetah in an unparalleled wildlife sanctuary.",
    heroImage: '/dest-serengeti.jpg',
    cardImage: '/dest-serengeti.jpg',
    cardH: 290,
    previewImages: [
      {
        src: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=600&auto=format&fit=crop',
        alt: 'Lion on Serengeti plains',
      },
      {
        src: 'https://images.unsplash.com/photo-1547970810-dc1eac37d174?q=80&w=600&auto=format&fit=crop',
        alt: 'Elephant at sunset',
      },
    ],
    highlights: ['Great Migration', 'Big Five Safari', 'Hot Air Balloon', 'Luxury Tented Camps'],
    weather: { temp: '26°C', condition: 'Dry season ideal for wildlife' },
  },
  {
    id: 'algarve',
    name: 'Algarve Coast',
    country: 'Portugal',
    region: 'Southern Europe',
    price: '$1,200',
    priceLabel: '$1,200 / person',
    rating: 4.7,
    duration: '5–8 days',
    bestTime: 'Apr – Oct',
    visa: 'Schengen / EU',
    description:
      "Golden cliffs, hidden sea caves, and crystalline waters make the Algarve Portugal's jewel. Boutique beach resorts, world-class golf, and fresh seafood await along 150km of stunning Atlantic coastline.",
    heroImage: 'https://images.unsplash.com/photo-1555881400-74d7acaacd8b?q=80&w=2000&auto=format&fit=crop',
    cardImage: 'https://images.unsplash.com/photo-1555881400-74d7acaacd8b?q=80&w=800&auto=format&fit=crop',
    cardH: 220,
    previewImages: [
      {
        src: 'https://images.unsplash.com/photo-1591604012060-ea8cb21ba2f8?q=80&w=600&auto=format&fit=crop',
        alt: 'Algarve sea caves',
      },
      {
        src: 'https://images.unsplash.com/photo-1563720223809-b81b9f4bc6b3?q=80&w=600&auto=format&fit=crop',
        alt: 'Algarve beach resort',
      },
    ],
    highlights: ['Sea Cave Tours', 'Seafood Dining', 'Golf Resorts', 'Dolphin Watching'],
    weather: { temp: '24°C', condition: '300 sunny days per year' },
  },
  {
    id: 'switzerland',
    name: 'Swiss Alps',
    country: 'Switzerland',
    region: 'Central Europe',
    price: '$3,200',
    priceLabel: '$3,200 / person',
    rating: 4.9,
    duration: '7–10 days',
    bestTime: 'May – Oct',
    visa: 'Schengen / EU',
    description:
      'Experience the pinnacle of alpine serenity. From the pristine peaks of the Jungfrau to the crystal-clear waters of Lake Brienz, Switzerland offers a perfect blend of high-end comfort and untouched nature.',
    heroImage: '/swiss_alps_hero.jpg',
    cardImage: '/swiss_alps_hero.jpg',
    cardH: 280,
    previewImages: [
      {
        src: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=600&auto=format&fit=crop',
        alt: 'Swiss mountain peak',
      },
      {
        src: 'https://images.unsplash.com/photo-1516738901171-8eb4fc13bd20?q=80&w=600&auto=format&fit=crop',
        alt: 'Swiss alpine hiker',
      },
    ],
    highlights: ['Jungfrau Railway', 'Lake Brienz', 'Private Chalets', 'Fondue & Raclette'],
    weather: { temp: '18°C', condition: 'Crisp alpine air, sunny summers' },
  },
];

/** Find a single destination by id */
export function getDestinationById(id) {
  return DESTINATIONS.find((d) => d.id === id) || null;
}
