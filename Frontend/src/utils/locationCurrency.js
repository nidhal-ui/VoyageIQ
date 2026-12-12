const LOCATION_CURRENCY_RULES = [
  // India
  [
    [
      'india', 'kerala', 'keralam', 'kochi', 'cochin', 'munnar', 'wayanad',
      'kozhikode', 'calicut', 'trivandrum', 'thiruvananthapuram', 'bangalore',
      'bengaluru', 'mumbai', 'delhi', 'new delhi', 'chennai', 'hyderabad',
      'pune', 'kolkata', 'goa', 'jaipur', 'ahmedabad', 'kondotty', 'malappuram',
      'alappuzha', 'alleppey', 'thrissur', 'kannur', 'kollam', 'palakkad',
      'ernakulam', 'kottayam', 'idukki', 'kasaragod', 'pathanamthitta',
      'varkala', 'kovalam', 'kumarakom', 'thekkady', 'tamil nadu', 'karnataka',
      'maharashtra', 'rajasthan', 'gujarat', 'punjab', 'himachal', 'uttarakhand',
      'ladakh', 'kashmir', 'puducherry', 'pondicherry', 'varanasi', 'udaipur',
      'jodhpur', 'mysore', 'mysuru', 'mangalore', 'coorg', 'ooty', 'manali',
      'shimla', 'rishikesh', 'haridwar', 'darjeeling', 'gangtok', 'shillong',
      'surat', 'nagpur', 'indore', 'bhopal', 'patna', 'lucknow', 'chandigarh',
      'amritsar', 'guwahati', 'bhubaneswar', 'visakhapatnam', 'vizag',
      'madurai', 'coimbatore', 'tiruchirappalli',
    ],
    'INR',
  ],
  // United Kingdom
  [
    [
      'united kingdom', 'uk', 'england', 'scotland', 'wales', 'northern ireland',
      'london', 'manchester', 'edinburgh', 'birmingham', 'liverpool', 'bristol',
      'glasgow', 'belfast', 'oxford', 'cambridge', 'isle of skye',
    ],
    'GBP',
  ],
  // Eurozone
  [
    [
      'france', 'paris', 'lyon', 'nice', 'marseille', 'germany', 'berlin',
      'munich', 'frankfurt', 'hamburg', 'cologne', 'italy', 'rome', 'milan',
      'venice', 'florence', 'naples', 'amalfi', 'spain', 'madrid', 'barcelona',
      'seville', 'valencia', 'malaga', 'portugal', 'lisbon', 'porto', 'algarve',
      'netherlands', 'amsterdam', 'rotterdam', 'greece', 'athens', 'santorini',
      'mykonos', 'crete', 'austria', 'vienna', 'salzburg', 'belgium', 'brussels',
      'bruges', 'ireland', 'dublin', 'galway', 'finland', 'helsinki', 'croatia',
      'dubrovnik', 'split', 'malta', 'cyprus', 'estonia', 'latvia', 'lithuania',
      'luxembourg', 'slovakia', 'slovenia',
    ],
    'EUR',
  ],
  // Switzerland
  [['switzerland', 'zurich', 'geneva', 'zermatt', 'interlaken', 'bern', 'lucerne', 'basel'], 'CHF'],
  // UAE & Gulf
  [['united arab emirates', 'uae', 'dubai', 'abu dhabi', 'sharjah', 'ajman', 'ras al khaimah'], 'AED'],
  [['saudi arabia', 'riyadh', 'jeddah', 'dammam', 'mecca', 'medina'], 'SAR'],
  [['qatar', 'doha'], 'QAR'],
  [['oman', 'muscat', 'salalah'], 'OMR'],
  // Asia Pacific
  [['japan', 'tokyo', 'kyoto', 'osaka', 'hokkaido', 'sapporo', 'fukuoka', 'hiroshima', 'nara'], 'JPY'],
  [['singapore'], 'SGD'],
  [['australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'gold coast'], 'AUD'],
  [['new zealand', 'auckland', 'queenstown', 'wellington', 'christchurch'], 'NZD'],
  [['thailand', 'bangkok', 'phuket', 'chiang mai', 'chiang rai', 'krabi', 'koh samui', 'pattaya'], 'THB'],
  [['malaysia', 'kuala lumpur', 'penang', 'langkawi', 'kota kinabalu'], 'MYR'],
  [['indonesia', 'bali', 'jakarta', 'ubud', 'yogyakarta', 'lombok'], 'IDR'],
  [['south korea', 'seoul', 'busan', 'jeju'], 'KRW'],
  [['sri lanka', 'colombo', 'kandy', 'galle', 'ella', 'nuwara eliya'], 'LKR'],
  [['vietnam', 'hanoi', 'ho chi minh', 'da nang', 'hoi an', 'phu quoc'], 'VND'],
  [['maldives', 'male'], 'MVR'],
  // Americas
  [['canada', 'toronto', 'vancouver', 'montreal', 'banff', 'calgary', 'ottawa'], 'CAD'],
  [
    [
      'united states', 'usa', 'u.s.a', 'new york', 'los angeles', 'san francisco',
      'chicago', 'seattle', 'miami', 'boston', 'austin', 'denver', 'las vegas',
      'honolulu', 'california', 'texas', 'florida',
    ],
    'USD',
  ],
  // Nordics
  [['norway', 'oslo', 'tromso', 'lofoten', 'bergen'], 'NOK'],
  [['sweden', 'stockholm', 'gothenburg'], 'SEK'],
  [['denmark', 'copenhagen', 'aarhus'], 'DKK'],
];

const CURRENCY_META = {
  INR: { symbol: '₹', label: 'Indian Rupee', locale: 'en-IN' },
  USD: { symbol: '$', label: 'US Dollar', locale: 'en-US' },
  EUR: { symbol: '€', label: 'Euro', locale: 'en-IE' },
  GBP: { symbol: '£', label: 'British Pound', locale: 'en-GB' },
  AED: { symbol: 'AED ', label: 'UAE Dirham', locale: 'en-US' },
  SAR: { symbol: 'SAR ', label: 'Saudi Riyal', locale: 'en-US' },
  QAR: { symbol: 'QAR ', label: 'Qatari Riyal', locale: 'en-US' },
  OMR: { symbol: 'OMR ', label: 'Omani Rial', locale: 'en-US' },
  JPY: { symbol: '¥', label: 'Japanese Yen', locale: 'ja-JP' },
  SGD: { symbol: 'S$', label: 'Singapore Dollar', locale: 'en-SG' },
  AUD: { symbol: 'A$', label: 'Australian Dollar', locale: 'en-AU' },
  NZD: { symbol: 'NZ$', label: 'New Zealand Dollar', locale: 'en-NZ' },
  CAD: { symbol: 'C$', label: 'Canadian Dollar', locale: 'en-CA' },
  CHF: { symbol: 'CHF ', label: 'Swiss Franc', locale: 'en-CH' },
  THB: { symbol: '฿', label: 'Thai Baht', locale: 'en-US' },
  MYR: { symbol: 'RM ', label: 'Malaysian Ringgit', locale: 'en-US' },
  IDR: { symbol: 'Rp ', label: 'Indonesian Rupiah', locale: 'en-US' },
  KRW: { symbol: '₩', label: 'South Korean Won', locale: 'ko-KR' },
  LKR: { symbol: 'LKR ', label: 'Sri Lankan Rupee', locale: 'en-US' },
  VND: { symbol: '₫', label: 'Vietnamese Dong', locale: 'en-US' },
  MVR: { symbol: 'MVR ', label: 'Maldivian Rufiyaa', locale: 'en-US' },
  NOK: { symbol: 'NOK ', label: 'Norwegian Krone', locale: 'en-US' },
  SEK: { symbol: 'SEK ', label: 'Swedish Krona', locale: 'en-US' },
  DKK: { symbol: 'DKK ', label: 'Danish Krone', locale: 'en-US' },
};

export const SUPPORTED_CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', label: 'INR (₹)' },
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)' },
  { code: 'AED', symbol: 'AED', label: 'AED' },
  { code: 'JPY', symbol: '¥', label: 'JPY (¥)' },
  { code: 'SGD', symbol: 'S$', label: 'SGD (S$)' },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$)' },
  { code: 'CAD', symbol: 'C$', label: 'CAD (C$)' },
  { code: 'CHF', symbol: 'CHF', label: 'CHF' },
  { code: 'THB', symbol: '฿', label: 'THB (฿)' },
  { code: 'MYR', symbol: 'RM', label: 'MYR (RM)' },
  { code: 'SAR', symbol: 'SAR', label: 'SAR' },
  { code: 'QAR', symbol: 'QAR', label: 'QAR' },
  { code: 'NZD', symbol: 'NZ$', label: 'NZD (NZ$)' },
  { code: 'LKR', symbol: 'LKR', label: 'LKR' },
  { code: 'IDR', symbol: 'Rp', label: 'IDR (Rp)' },
  { code: 'KRW', symbol: '₩', label: 'KRW (₩)' },
];

const BUDGET_TIERS_BY_CURRENCY = {
  INR: [
    { id: 5000, label: 'Quick Getaway', range: '₹2,500 – ₹10,000', desc: 'Nearby day trips, local stays, buses & street eats' },
    { id: 20000, label: 'Essential', range: '₹12k – ₹35k', desc: 'Smart homestays, local trains & scenic highlights' },
    { id: 60000, label: 'Comfort', range: '₹40k – ₹80k', desc: 'Boutique hotels, private cabs & curated tastings' },
    { id: 150000, label: 'Luxury', range: '₹1L+', desc: 'Five-star resorts, flights & flagship dining' },
  ],
  EUR: [
    { id: 1500, label: 'Essential', range: '€1,000 – €2,000', desc: 'Smart design stays, scenic trains & neighborhood bistros' },
    { id: 3500, label: 'Comfort', range: '€2,500 – €4,500', desc: 'Handpicked 4-star hotels, private transfers & top tastings' },
    { id: 7000, label: 'Upscale', range: '€5,000 – €9,000', desc: 'Luxury retreats, curated museums & memorable dining' },
    { id: 14000, label: 'Luxury', range: '€10,000+', desc: 'Five-star suites, private chauffeurs & VIP access' },
  ],
  GBP: [
    { id: 1200, label: 'Essential', range: '£800 – £1,800', desc: 'Independent inns, rail passes & local market bites' },
    { id: 3000, label: 'Comfort', range: '£2,000 – £4,000', desc: 'Boutique townhouses, private tours & standout dining' },
    { id: 6000, label: 'Upscale', range: '£4,500 – £8,000', desc: 'Luxury country or city hotels & private transfers' },
    { id: 12000, label: 'Luxury', range: '£9,000+', desc: 'Five-star flagship suites & private concierge days' },
  ],
  AED: [
    { id: 6000, label: 'Essential', range: 'AED 4,000 – 8,000', desc: 'Smart boutique stays, rideshares & local culinary spots' },
    { id: 15000, label: 'Comfort', range: 'AED 10,000 – 20,000', desc: '4-star waterfront stays, private tours & experiences' },
    { id: 35000, label: 'Upscale', range: 'AED 25,000 – 45,000', desc: 'Five-star desert or beach resorts & signature dining' },
    { id: 75000, label: 'Luxury', range: 'AED 55,000+', desc: 'Private villas, chauffeur transfers & VIP reservations' },
  ],
  JPY: [
    { id: 150000, label: 'Essential', range: '¥100k – ¥200k', desc: 'Design business hotels, rail passes & authentic izakayas' },
    { id: 350000, label: 'Comfort', range: '¥250k – ¥500k', desc: 'Boutique ryokans, regional bullet trains & guided walks' },
    { id: 700000, label: 'Upscale', range: '¥550k – ¥950k', desc: 'Onsen luxury inns, private transfers & kaiseki dinners' },
    { id: 1500000, label: 'Luxury', range: '¥1.1M+', desc: 'Top-tier luxury hotels, private cars & curated experiences' },
  ],
  SGD: [
    { id: 2000, label: 'Essential', range: 'S$1,500 – S$2,800', desc: 'Well-located boutique rooms, transit & hawker favorites' },
    { id: 4500, label: 'Comfort', range: 'S$3,000 – S$6,000', desc: '4-star stays, private airport cars & local experiences' },
    { id: 9000, label: 'Upscale', range: 'S$7,000 – S$12,000', desc: 'Luxury resorts, private day guides & standout meals' },
    { id: 18000, label: 'Luxury', range: 'S$14,000+', desc: 'Five-star flagship suites, private charters & fine dining' },
  ],
  AUD: [
    { id: 2500, label: 'Essential', range: 'A$1,800 – A$3,500', desc: 'Stylish independent stays & self-guided highlights' },
    { id: 5500, label: 'Comfort', range: 'A$4,000 – A$7,500', desc: 'Boutique hotels, internal flights & curated tastings' },
    { id: 11000, label: 'Upscale', range: 'A$8,500 – A$15,000', desc: 'Coastal lodges, private tours & wine-region dining' },
    { id: 22000, label: 'Luxury', range: 'A$17,000+', desc: 'Premier luxury lodges, private transfers & VIP access' },
  ],
  CAD: [
    { id: 2500, label: 'Essential', range: 'C$1,800 – C$3,500', desc: 'Smart design hotels, transit & neighborhood restaurants' },
    { id: 5500, label: 'Comfort', range: 'C$4,000 – C$7,000', desc: 'Boutique stays, scenic transfers & top guided tours' },
    { id: 10000, label: 'Upscale', range: 'C$8,000 – C$13,500', desc: 'Mountain & city luxury hotels with private excursions' },
    { id: 20000, label: 'Luxury', range: 'C$15,000+', desc: 'Five-star suites, private drivers & flagship dining' },
  ],
  CHF: [
    { id: 2000, label: 'Essential', range: 'CHF 1,400 – 2,800', desc: 'Cozy alpine guesthouses, Swiss rail passes & cafes' },
    { id: 4500, label: 'Comfort', range: 'CHF 3,200 – 6,000', desc: 'Scenic 4-star stays, cable-car passes & local dining' },
    { id: 9000, label: 'Upscale', range: 'CHF 7,000 – 12,000', desc: 'Lakefront & mountain luxury hotels with private guides' },
    { id: 18000, label: 'Luxury', range: 'CHF 14,000+', desc: 'Iconic palace hotels, private rail or car & Michelin dining' },
  ],
  USD: [
    { id: 2000, label: 'Essential', range: '$1,500 – $3,000', desc: 'Smart boutique stays, local transit & top local eats' },
    { id: 4000, label: 'Comfort', range: '$3,000 – $5,500', desc: 'Handpicked 4-star hotels, private transfers & curated tours' },
    { id: 8000, label: 'Upscale', range: '$6,000 – $11,000', desc: 'Luxury retreats, domestic flights & private day guides' },
    { id: 15000, label: 'Luxury', range: '$12,000+', desc: 'Five-star resorts, private charters & Michelin dining' },
  ],
};

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getCurrencySymbol(currencyCode = 'USD') {
  const code = String(currencyCode || 'USD').toUpperCase();
  return CURRENCY_META[code]?.symbol || `${code} `;
}

export function getCurrencyLabel(currencyCode = 'USD') {
  const code = String(currencyCode || 'USD').toUpperCase();
  return CURRENCY_META[code]?.label || code;
}

export function inferCurrencyFromLocation(locationText) {
  const raw = String(locationText || '').trim();
  if (!raw) {
    return { currency: null, matched: false, symbol: '$', label: 'US Dollar' };
  }
  const low = raw.toLowerCase();
  for (const [terms, code] of LOCATION_CURRENCY_RULES) {
    for (const term of terms) {
      const regex = new RegExp(`(?<!\\w)${escapeRegExp(term)}(?!\\w)`, 'i');
      if (regex.test(low)) {
        return {
          currency: code,
          matched: true,
          symbol: getCurrencySymbol(code),
          label: getCurrencyLabel(code),
        };
      }
    }
  }
  return {
    currency: 'USD',
    matched: false,
    symbol: '$',
    label: 'US Dollar',
  };
}

const APPROX_USD_RATE = {
  USD: 1,
  INR: 84,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  SAR: 3.75,
  QAR: 3.64,
  OMR: 0.38,
  JPY: 150,
  SGD: 1.34,
  AUD: 1.53,
  NZD: 1.67,
  CAD: 1.38,
  CHF: 0.88,
  THB: 34,
  MYR: 4.4,
  IDR: 15700,
  KRW: 1380,
  LKR: 295,
  VND: 25200,
  MVR: 15.4,
  NOK: 10.8,
  SEK: 10.6,
  DKK: 6.9,
};

export function formatPriceFromUsd(usdAmount, targetCurrency = null, suffix = ' / person') {
  const numUsd = Number(usdAmount);
  if (!Number.isFinite(numUsd) || numUsd <= 0) return '';
  const code = targetCurrency ? String(targetCurrency).toUpperCase() : 'USD';
  const rate = APPROX_USD_RATE[code] || 1;
  const converted = numUsd * rate;
  // Clean rounding based on magnitude
  const step = converted >= 50000 ? 1000 : converted >= 5000 ? 500 : converted >= 500 ? 50 : 25;
  const rounded = Math.max(step, Math.round(converted / step) * step);
  return `${formatCurrencyAmount(rounded, code)}${suffix}`;
}

export function formatCurrencyAmount(amount, currencyCode = 'USD') {
  const num = Number(amount);
  const safeNum = Number.isFinite(num) ? Math.round(num) : 0;
  const code = String(currencyCode || 'USD').toUpperCase();
  const meta = CURRENCY_META[code];
  const locale = meta?.locale || 'en-US';
  const formatted = safeNum.toLocaleString(locale);
  const symbol = meta?.symbol || `${code} `;
  return `${symbol}${formatted}`;
}

export function getBudgetTiersForCurrency(currencyCode = null) {
  const code = currencyCode ? String(currencyCode).toUpperCase() : 'USD';
  if (BUDGET_TIERS_BY_CURRENCY[code]) {
    return BUDGET_TIERS_BY_CURRENCY[code];
  }
  const sym = getCurrencySymbol(code);
  return BUDGET_TIERS_BY_CURRENCY.USD.map((tier) => ({
    ...tier,
    range: `${sym}${tier.id.toLocaleString('en-US')}`,
  }));
}
