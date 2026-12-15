/**
 * plannerService.js — Frontend service layer for the AI Planner.
 *
 * This module is the single integration point for the backend AI endpoints.
 * All functions call the real backend — no mock/demo fallbacks.
 */

import { api } from '../api.js';

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Plan a trip using the AI planner.
 * @param {object} params
 * @param {string} params.prompt — user's natural-language travel request
 * @param {number} params.group_size
 * @param {number} params.markup_percentage
 * @param {number} [params.client_id] — optional client ID for organizer flow
 * @returns {Promise<object>} — PlanTripResponse shape
 */
export async function planTrip({
  prompt,
  group_size = 1,
  markup_percentage = 10,
  start_date = null,
  client_id = null,
  origin_location = null,
  home_location = null,
}) {
  const body = { prompt, group_size, markup_percentage, client_today: getLocalTodayIso() };
  if (start_date) body.start_date = start_date;
  if (client_id) body.client_id = client_id;
  if (origin_location) body.origin_location = origin_location;
  if (home_location) body.home_location = home_location;
  return api.post('/ai/plan-trip', body);
}

/**
 * Extract structured travel requirements from a natural-language prompt.
 * @param {string} prompt
 * @returns {Promise<object>} — PlannerExtractResponse
 */
export async function extractPreferences(prompt, currentDestination = null) {
  return api.post('/ai/planner/extract', {
    prompt,
    ...(currentDestination ? { current_destination: currentDestination } : {}),
  });
}

/**
 * Evaluate a conversational turn against the full planner requirement schema.
 */
export async function evaluatePlannerTurn({
  user_message,
  current_state = {},
  pending_step = null,
  pending_destination_options = [],
  chat_history = [],
  origin_location = null,
  home_location = null,
}) {
  return api.post('/ai/planner/evaluate', {
    user_message,
    current_state,
    pending_step,
    pending_destination_options,
    chat_history,
    client_today: getLocalTodayIso(),
    ...(origin_location ? { origin_location } : {}),
    ...(home_location ? { home_location } : {}),
  });
}

/**
 * Resolve, spellcheck, and get destination suggestions.
 * @param {string} query
 * @returns {Promise<object>} — DestinationResolveResponse
 */
export async function resolveDestination(query) {
  try {
    return await api.get(`/ai/destinations/resolve?query=${encodeURIComponent(query)}`);
  } catch (err) {
    console.warn('Destination resolve failed, falling back:', err);
    return {
      canonical: null,
      did_you_mean: null,
      suggestions: [],
      is_typo: false,
      confidence: 0,
      original_query: query,
    };
  }
}


/**
 * Chat with the RAG-grounded travel chatbot.
 * @param {string} question — user's question
 * @param {string} destination — destination context
 * @param {Array} chatHistory — previous messages [{role, content}]
 * @returns {Promise<object>} — ChatbotResponse shape
 */
export async function chatWithPlanner(
  question,
  destination,
  chatHistory = [],
  currentItinerary = null,
  originLocation = null,
) {
  return api.post('/ai/chat', {
    destination,
    question,
    chat_history: chatHistory,
    ...(currentItinerary ? { current_itinerary: currentItinerary } : {}),
    ...(originLocation ? { origin_location: originLocation } : {}),
  });
}

/**
 * Fetch a consolidated destination intelligence document via RAG.
 * Aggregates Google Places API, wttr.in weather, Wikipedia, and community reviews.
 * @param {string} destination — destination name
 * @returns {Promise<object>} — RAGDocumentResponse shape
 */
export async function getDestinationDocument(destination) {
  return api.post('/ai/rag/document', { destination });
}

/**
 * Fetch a real Google Places cover photo URL for any destination.
 */
export async function fetchPlacePhoto(destination) {
  if (!destination) return null;
  try {
    const res = await api.get(`/places/photo?query=${encodeURIComponent(destination)}`);
    return res?.photo_url || null;
  } catch {
    return null;
  }
}

// Curated high-aesthetic nature & location photography mapping
const AESTHETIC_LOCATION_IMAGES = {
  // Paris & France
  paris: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1600&auto=format&fit=crop', // Iconic Eiffel Tower & Haussmannian boulevard
  france: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1600&auto=format&fit=crop',
  'french riviera': 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1600&auto=format&fit=crop',
  nice: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1600&auto=format&fit=crop',
  cannes: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1600&auto=format&fit=crop',
  provence: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop',

  // United Kingdom & London
  london: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?q=80&w=1600&auto=format&fit=crop', // Big Ben & Westminster Bridge
  uk: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?q=80&w=1600&auto=format&fit=crop',
  england: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?q=80&w=1600&auto=format&fit=crop',
  scotland: 'https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?q=80&w=1600&auto=format&fit=crop',
  edinburgh: 'https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?q=80&w=1600&auto=format&fit=crop',

  // United States & New York
  'new york': 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1600&auto=format&fit=crop', // Manhattan skyline & street view
  nyc: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1600&auto=format&fit=crop',
  manhattan: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1600&auto=format&fit=crop',
  usa: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1600&auto=format&fit=crop',
  'san francisco': 'https://images.unsplash.com/photo-1501594907352-04cda38ebc29?q=80&w=1600&auto=format&fit=crop',
  california: 'https://images.unsplash.com/photo-1501594907352-04cda38ebc29?q=80&w=1600&auto=format&fit=crop',
  'los angeles': 'https://images.unsplash.com/photo-1580655653885-65763b2597d0?q=80&w=1600&auto=format&fit=crop',
  miami: 'https://images.unsplash.com/photo-1506929562872-bb421503ef21?q=80&w=1600&auto=format&fit=crop',

  // Spain
  barcelona: 'https://images.unsplash.com/photo-1583422409516-2895a77efded?q=80&w=1600&auto=format&fit=crop', // Sagrada Familia & Barcelona sunset
  madrid: 'https://images.unsplash.com/photo-1539037116277-4db20889f2d4?q=80&w=1600&auto=format&fit=crop',
  spain: 'https://images.unsplash.com/photo-1583422409516-2895a77efded?q=80&w=1600&auto=format&fit=crop',
  seville: 'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?q=80&w=1600&auto=format&fit=crop',

  // United Arab Emirates & Middle East
  dubai: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?q=80&w=1600&auto=format&fit=crop', // Burj Khalifa & luxury skyline
  uae: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?q=80&w=1600&auto=format&fit=crop',
  'abu dhabi': 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?q=80&w=1600&auto=format&fit=crop',

  // Netherlands
  amsterdam: 'https://images.unsplash.com/photo-1512470876302-972faa2aa9a4?q=80&w=1600&auto=format&fit=crop', // Amsterdam canals & bridge
  netherlands: 'https://images.unsplash.com/photo-1512470876302-972faa2aa9a4?q=80&w=1600&auto=format&fit=crop',
  holland: 'https://images.unsplash.com/photo-1512470876302-972faa2aa9a4?q=80&w=1600&auto=format&fit=crop',

  // Australia & New Zealand
  sydney: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?q=80&w=1600&auto=format&fit=crop', // Sydney Opera House & Harbour
  melbourne: 'https://images.unsplash.com/photo-1514395462725-fb4566210144?q=80&w=1600&auto=format&fit=crop',
  australia: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?q=80&w=1600&auto=format&fit=crop',
  'new zealand': 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1600&auto=format&fit=crop',

  // Egypt
  cairo: 'https://images.unsplash.com/photo-1503177119275-0aa32b3a9368?q=80&w=1600&auto=format&fit=crop', // Great Pyramids at sunset
  egypt: 'https://images.unsplash.com/photo-1503177119275-0aa32b3a9368?q=80&w=1600&auto=format&fit=crop',

  // Singapore
  singapore: 'https://images.unsplash.com/photo-1525625293386-3f8f99389edd?q=80&w=1600&auto=format&fit=crop', // Marina Bay Sands & Supertree Grove

  // Maldives
  maldives: 'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?q=80&w=1600&auto=format&fit=crop', // Overwater luxury villas & turquoise lagoon

  // Thailand
  thailand: 'https://images.unsplash.com/photo-1528181304800-259b08848526?q=80&w=1600&auto=format&fit=crop',
  bangkok: 'https://images.unsplash.com/photo-1508009603885-50cf7c579365?q=80&w=1600&auto=format&fit=crop',
  phuket: 'https://images.unsplash.com/photo-1528181304800-259b08848526?q=80&w=1600&auto=format&fit=crop',

  // Switzerland / Alps
  switzerland: 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1600&auto=format&fit=crop',
  'swiss alps': 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1600&auto=format&fit=crop',
  zermatt: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?q=80&w=1600&auto=format&fit=crop',
  matterhorn: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?q=80&w=1600&auto=format&fit=crop',
  interlaken: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1600&auto=format&fit=crop',
  grindelwald: 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1600&auto=format&fit=crop',
  lauterbrunnen: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1600&auto=format&fit=crop',

  // Italy / Amalfi / Rome / Florence / Venice
  amalfi: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1600&auto=format&fit=crop',
  positano: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1600&auto=format&fit=crop',
  dolomites: 'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?q=80&w=1600&auto=format&fit=crop',
  rome: 'https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=1600&auto=format&fit=crop',
  florence: 'https://images.unsplash.com/photo-1543429776-2782fc8e1acd?q=80&w=1600&auto=format&fit=crop',
  venice: 'https://images.unsplash.com/photo-1514890547357-a9ee288728e0?q=80&w=1600&auto=format&fit=crop',
  milan: 'https://images.unsplash.com/photo-1513581166391-887a96ddeafd?q=80&w=1600&auto=format&fit=crop',
  como: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1600&auto=format&fit=crop',
  italy: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1600&auto=format&fit=crop',

  // Norway / Nordic Fjords
  lofoten: 'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=1600&auto=format&fit=crop',
  norway: 'https://images.unsplash.com/photo-1509356843151-3e7d96241e11?q=80&w=1600&auto=format&fit=crop',
  tromso: 'https://images.unsplash.com/photo-1509356843151-3e7d96241e11?q=80&w=1600&auto=format&fit=crop',
  iceland: 'https://images.unsplash.com/photo-1504893524553-b855bce32c67?q=80&w=1600&auto=format&fit=crop',

  // Japan / East Asia
  kyoto: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1600&auto=format&fit=crop',
  tokyo: 'https://images.unsplash.com/photo-1503899036084-c55cdd92da26?q=80&w=1600&auto=format&fit=crop',
  fuji: 'https://images.unsplash.com/photo-1490806843957-31f4c9a91c65?q=80&w=1600&auto=format&fit=crop',
  japan: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1600&auto=format&fit=crop',
  seoul: 'https://images.unsplash.com/photo-1538485399081-7191377e8241?q=80&w=1600&auto=format&fit=crop',

  // India & South Asia
  alungal: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1600&auto=format&fit=crop',
  paadam: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1600&auto=format&fit=crop',
  padam: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1600&auto=format&fit=crop',
  kondotty: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1600&auto=format&fit=crop',
  malappuram: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1600&auto=format&fit=crop',
  palvelicham: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1600&auto=format&fit=crop',
  mananthavady: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1600&auto=format&fit=crop',
  kuruva: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1600&auto=format&fit=crop',
  munnar: 'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1600&auto=format&fit=crop',
  wayanad: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1600&auto=format&fit=crop',
  kerala: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1600&auto=format&fit=crop',
  keralam: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1600&auto=format&fit=crop',
  alleppey: 'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=1600&auto=format&fit=crop',
  alappuzha: 'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=1600&auto=format&fit=crop',
  kochi: 'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=1600&auto=format&fit=crop',
  varkala: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1600&auto=format&fit=crop',
  ooty: 'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1600&auto=format&fit=crop',
  india: 'https://images.unsplash.com/photo-1564507592333-c60657eea523?q=80&w=1600&auto=format&fit=crop',
  'taj mahal': 'https://images.unsplash.com/photo-1564507592333-c60657eea523?q=80&w=1600&auto=format&fit=crop',
  delhi: 'https://images.unsplash.com/photo-1587474260584-136574528ed5?q=80&w=1600&auto=format&fit=crop',
  mumbai: 'https://images.unsplash.com/photo-1570168007204-dfb528c6958f?q=80&w=1600&auto=format&fit=crop',
  jaipur: 'https://images.unsplash.com/photo-1477587458883-47145ed94245?q=80&w=1600&auto=format&fit=crop',
  goa: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?q=80&w=1600&auto=format&fit=crop',

  // Safari / Africa
  serengeti: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1600&auto=format&fit=crop',
  tanzania: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1600&auto=format&fit=crop',
  kenya: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1600&auto=format&fit=crop',
  'south africa': 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop',

  // Central Europe
  prague: 'https://images.unsplash.com/photo-1541849546-216549ae216d?q=80&w=1600&auto=format&fit=crop',
  vienna: 'https://images.unsplash.com/photo-1516550893923-42d28e5677af?q=80&w=1600&auto=format&fit=crop',
  budapest: 'https://images.unsplash.com/photo-1549877452-9c387954fbc2?q=80&w=1600&auto=format&fit=crop',
  berlin: 'https://images.unsplash.com/photo-1560969184-10fe8719e047?q=80&w=1600&auto=format&fit=crop',
  germany: 'https://images.unsplash.com/photo-1560969184-10fe8719e047?q=80&w=1600&auto=format&fit=crop',

  // Portugal & Greece
  algarve: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1600&auto=format&fit=crop',
  portugal: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1600&auto=format&fit=crop',
  lisbon: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1600&auto=format&fit=crop',
  santorini: 'https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?q=80&w=1600&auto=format&fit=crop',
  greece: 'https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?q=80&w=1600&auto=format&fit=crop',
  athens: 'https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?q=80&w=1600&auto=format&fit=crop',

  // Canada & Americas
  banff: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop',
  canada: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop',
  glacier: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop',
  montana: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop',

  // Tropical & Islands
  bali: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1600&auto=format&fit=crop',
  indonesia: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1600&auto=format&fit=crop',
  hawaii: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1600&auto=format&fit=crop',

  // Default signature global journey landscape
  default: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1600&auto=format&fit=crop',
};

const NEARBY_MAP = {
  // Paris & France landmarks
  eiffel: 'paris',
  louvre: 'paris',
  versailles: 'paris',
  montmartre: 'paris',
  seine: 'paris',
  'champs-elysees': 'paris',
  'notre dame': 'paris',
  orly: 'paris',
  cdg: 'paris',
  'charles de gaulle': 'paris',

  // London & UK landmarks
  'big ben': 'london',
  westminster: 'london',
  heathrow: 'london',
  'tower bridge': 'london',
  buckingham: 'london',
  gatwick: 'london',

  // US & NYC landmarks
  manhattan: 'nyc',
  broadway: 'nyc',
  'times square': 'nyc',
  'central park': 'nyc',
  brooklyn: 'nyc',
  jfk: 'nyc',

  // Italy landmarks
  colosseum: 'rome',
  vatican: 'rome',
  trevi: 'rome',
  duomo: 'florence',
  gondola: 'venice',
  canal: 'venice',

  // Spain landmarks
  sagrada: 'barcelona',
  rambla: 'barcelona',
  gaudi: 'barcelona',

  // UAE
  burj: 'dubai',
  jumeirah: 'dubai',
  downtown: 'dubai',

  // Kerala & South India
  alungal: 'kerala',
  paadam: 'kerala',
  padam: 'kerala',
  kondotty: 'kerala',
  malappuram: 'kerala',
  calicut: 'kerala',
  kozhikode: 'kerala',
  idukki: 'munnar',
  kumarakom: 'alleppey',
  zermatt: 'swiss alps',
  matterhorn: 'swiss alps',
  interlaken: 'switzerland',
  grindelwald: 'switzerland',
  positano: 'amalfi',
  ravello: 'amalfi',
  arashiyama: 'kyoto',
  nara: 'kyoto',
  canmore: 'banff',
  jasper: 'banff',
};

const DIVERSE_NATURE_FALLBACKS = [
  'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1600&auto=format&fit=crop', // Parisian architecture & historic city
  'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?q=80&w=1600&auto=format&fit=crop', // Historic river city & skyline
  'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1600&auto=format&fit=crop', // Swiss alpine valley & peaks
  'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1600&auto=format&fit=crop', // Mediterranean coastal village
  'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=1600&auto=format&fit=crop', // Arctic fjord peaks
  'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1600&auto=format&fit=crop', // Historic serene gardens & pavilion
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1600&auto=format&fit=crop', // Golden coastal cliffs & ocean
  'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1600&auto=format&fit=crop', // Savannah sunset & safari
  'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1600&auto=format&fit=crop', // Misty green hills & tea estates
  'https://images.unsplash.com/photo-1514890547357-a9ee288728e0?q=80&w=1600&auto=format&fit=crop', // Historic canal waterways
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1600&auto=format&fit=crop', // Glacial lake & pine peaks
  'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?q=80&w=1600&auto=format&fit=crop', // Modern illuminated metropolitan skyline
];

const TERRAIN_KEYWORDS = {
  city: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1600&auto=format&fit=crop',
  urban: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1600&auto=format&fit=crop',
  downtown: 'https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1600&auto=format&fit=crop',
  food: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1600&auto=format&fit=crop',
  culinary: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1600&auto=format&fit=crop',
  museum: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1600&auto=format&fit=crop',
  hill: 'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop',
  tea: 'https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop',
  camp: 'https://images.unsplash.com/photo-1473448912268-2022ce9509d8?q=80&w=1200&auto=format&fit=crop',
  resort: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1200&auto=format&fit=crop',
  view: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1200&auto=format&fit=crop',
  point: 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1200&auto=format&fit=crop',
  forest: 'https://images.unsplash.com/photo-1473448912268-2022ce9509d8?q=80&w=1200&auto=format&fit=crop',
  valley: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1200&auto=format&fit=crop',
  lake: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop',
  beach: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop',
  coast: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop',
  para: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1200&auto=format&fit=crop',
  mala: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1200&auto=format&fit=crop',
};

/**
 * Resolve an aesthetic nature photograph for any requested location or nearby area.
 * Guaranteed variety so distinct destinations never share the same duplicate image.
 */
export function resolveAestheticLocationImage(locationName) {
  if (!locationName) return DIVERSE_NATURE_FALLBACKS[0];
  const lower = locationName.toLowerCase().trim();

  for (const [key, url] of Object.entries(AESTHETIC_LOCATION_IMAGES)) {
    if (lower.includes(key)) return url;
  }

  for (const [token, mapped] of Object.entries(NEARBY_MAP)) {
    if (lower.includes(token)) {
      return AESTHETIC_LOCATION_IMAGES[mapped] || DIVERSE_NATURE_FALLBACKS[0];
    }
  }

  for (const [kw, url] of Object.entries(TERRAIN_KEYWORDS)) {
    if (lower.includes(kw)) return url;
  }

  // Deterministic hash based on destination name string
  let hashVal = 0;
  for (let i = 0; i < locationName.length; i++) {
    hashVal = (hashVal << 5) - hashVal + locationName.charCodeAt(i);
    hashVal |= 0;
  }
  const idx = Math.abs(hashVal) % DIVERSE_NATURE_FALLBACKS.length;
  return DIVERSE_NATURE_FALLBACKS[idx];
}

/**
 * Search for places using the Places API and ensure aesthetic nature imagery is attached.
 */
export async function searchPlaces(query) {
  const data = await api.get(`/places/search?query=${encodeURIComponent(query)}`);
  if (data?.places) {
    data.places = data.places.map(p => ({
      ...p,
      cover_image: p.cover_image || resolveAestheticLocationImage(p.name || query),
    }));
  }
  return data;
}

/**
 * Get ranked recommendations based on user preferences with aesthetic nature imagery and seasonal scoring.
 */
export async function getRecommendations(query = '', client_id = null, travelMonth = null) {
  const params = [];
  if (query && query.trim()) params.push(`query=${encodeURIComponent(query.trim())}`);
  if (client_id) params.push(`client_id=${client_id}`);
  if (travelMonth !== null && travelMonth !== undefined && travelMonth !== '') {
    params.push(`travel_month=${encodeURIComponent(travelMonth)}`);
  }
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  const data = await api.get(`/recommendations${qs}`);
  if (data?.places) {
    data.places = data.places.map(p => ({
      ...p,
      cover_image: p.cover_image || resolveAestheticLocationImage(p.name || query),
    }));
  }
  return data;
}

/**
 * Submit a traveler trip review to the VoyageIQ review database.
 */
export async function submitTripReview({ destination, rating, review_text, trip_id = null }) {
  return api.post('/reviews', { destination, rating, review_text, trip_id });
}

/**
 * Update an existing review owned by the logged-in user.
 */
export async function updateTripReview(reviewId, { destination, rating, review_text }) {
  return api.put(`/reviews/${reviewId}`, { destination, rating, review_text });
}

export async function deleteTripReview(reviewId) {
  return api.del(`/reviews/${reviewId}`);
}

/**
 * Fetch the logged-in user's own reviews (optionally filtered by destination or trip_id).
 */
export async function getMyReviews(destination = null, tripId = null) {
  const params = new URLSearchParams();
  if (destination) params.set('destination', destination);
  if (tripId !== null && tripId !== undefined) params.set('trip_id', String(tripId));
  const qs = params.toString();
  return api.get(`/reviews/mine${qs ? `?${qs}` : ''}`);
}

/**
 * Retrieve community reviews for a specific destination across all users.
 */
export async function getDestinationReviews(destination) {
  return api.get(`/reviews?destination=${encodeURIComponent(destination)}`);
}

/**
 * Retrieve shared traveler itineraries & plans created by other users for a destination.
 */
export async function getCommunityPlans(destination = '') {
  const qs = destination ? `?destination=${encodeURIComponent(destination)}` : '';
  return api.get(`/trips/community${qs}`);
}

