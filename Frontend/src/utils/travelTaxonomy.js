/**
 * travelTaxonomy.js — Human-centered travel styles, trip pacing, atmosphere prompts,
 * and review formatting helpers grounded in how real travelers talk about trips.
 */

export function classifyDestinationContext(placeOrName) {
  if (!placeOrName) return 'general';
  const raw =
    typeof placeOrName === 'string'
      ? placeOrName
      : `${placeOrName.name || ''} ${placeOrName.location || ''} ${placeOrName.address || ''} ${placeOrName.category || ''} ${placeOrName.primary_type || ''} ${placeOrName.editorial_summary || ''}`;

  const text = raw.toLowerCase();

  if (
    /coast|beach|sea|ocean|island|algarve|amalfi|positano|capri|santorini|bali|hawaii|maldives|cove|fjord|lofoten|harbor|bay/.test(
      text
    )
  ) {
    return 'coastal';
  }
  if (
    /mountain|alps|swiss|zermatt|banff|rockies|glacier|skye|highlands|hill|munnar|ladakh|manali|himalaya|safari|serengeti|park|forest|valley|trek/.test(
      text
    )
  ) {
    return 'mountain';
  }
  if (
    /city|rome|kyoto|tokyo|paris|london|new york|temple|museum|heritage|historic|old town|bagan|architecture|square|piazza|village/.test(
      text
    )
  ) {
    return 'city';
  }
  return 'general';
}

export function getReviewPacingOptions(placeOrName) {
  const ctx = classifyDestinationContext(placeOrName);

  if (ctx === 'coastal') {
    return [
      {
        id: 'Slow & Easy',
        label: 'Slow & Easy',
        tagline: 'Plenty of beach time, long lunches by the water, and zero rush.',
        iconName: 'Sun',
      },
      {
        id: 'Balanced',
        label: 'Mix of Chill & Exploring',
        tagline: 'Relaxed mornings mixed with a boat trip, swim cove, or coastal walk.',
        iconName: 'Compass',
      },
      {
        id: 'Active & Busy',
        label: 'Out & About All Day',
        tagline: 'Early starts, island hopping, snorkeling, and full days on the coast.',
        iconName: 'Zap',
      },
    ];
  }

  if (ctx === 'mountain') {
    return [
      {
        id: 'Slow & Easy',
        label: 'Slow & Scenic',
        tagline: 'Easy viewpoints, scenic train or car rides, and cozy evenings.',
        iconName: 'Coffee',
      },
      {
        id: 'Balanced',
        label: 'Balanced & Active',
        tagline: 'Morning walks or hikes followed by relaxed afternoons resting.',
        iconName: 'Compass',
      },
      {
        id: 'Active & Busy',
        label: 'Full-On Outdoors',
        tagline: 'Early sunrises, longer trails, and covering plenty of ground.',
        iconName: 'Zap',
      },
    ];
  }

  if (ctx === 'city') {
    return [
      {
        id: 'Slow & Easy',
        label: 'Slow Wandering',
        tagline: 'One neighborhood at a time, coffee stops, and no tight schedule.',
        iconName: 'Coffee',
      },
      {
        id: 'Balanced',
        label: 'Balanced Sightseeing',
        tagline: 'A couple of main sights a day plus free afternoons to explore.',
        iconName: 'Compass',
      },
      {
        id: 'Active & Busy',
        label: 'Packed Itinerary',
        tagline: 'Hitting major landmarks, museums, markets, and late dinners.',
        iconName: 'Zap',
      },
    ];
  }

  return [
    {
      id: 'Slow & Easy',
      label: 'Slow & Easy',
      tagline: 'One main plan a day, flexible mornings, and plenty of downtime.',
      iconName: 'Coffee',
    },
    {
      id: 'Balanced',
      label: 'Balanced',
      tagline: 'Good mix of seeing the sights and leaving room to take it easy.',
      iconName: 'Compass',
    },
    {
      id: 'Active & Busy',
      label: 'Packed & Active',
      tagline: 'Full days from morning to evening seeing as much as possible.',
      iconName: 'Zap',
    },
  ];
}

export function getAtmospherePrompts(placeOrName) {
  const ctx = classifyDestinationContext(placeOrName);

  if (ctx === 'coastal') {
    return {
      placeholder:
        'What was it really like? Think beach crowds, ocean breeze, local seafood, boat rides, or how easy it was to get around...',
      tags: [
        'Quiet hidden coves',
        'Great coastal walks',
        'Fresh local seafood',
        'Laid-back beach vibe',
        'Awesome sunset views',
        'Friendly local spots',
      ],
      tipPlaceholder:
        'e.g. Visit the sea caves before 10am to avoid big boat crowds, bring water shoes for rocky beaches...',
    };
  }

  if (ctx === 'mountain') {
    return {
      placeholder:
        'What stood out most? Think scenery, weather on the trails, crowd levels, wildlife, or what your stay felt like...',
      tags: [
        'Clear mountain views',
        'Peaceful & quiet nature',
        'Easy scenic trails',
        'Rewarding hikes',
        'Cozy cabins & stays',
        'Fresh crisp air',
      ],
      tipPlaceholder:
        'e.g. Pack a windproof layer even in summer, take an early morning ride up for the clearest sky...',
    };
  }

  if (ctx === 'city') {
    return {
      placeholder:
        'How did the place feel? Think neighborhood vibe, walkability, food spots, crowds, and warmth of the locals...',
      tags: [
        'Easy to walk around',
        'Great food & cafés',
        'Friendly locals',
        'Rich local history',
        'Busy main squares',
        'Cool hidden streets',
      ],
      tipPlaceholder:
        'e.g. Book main museum tickets a week ahead, stay near the old center so you can walk everywhere...',
    };
  }

  return {
    placeholder:
      'What did it feel like being there? Share what stood out — the vibe, people, food, scenery, or surprises...',
    tags: [
      'Friendly locals',
      'Great local food',
      'Stunning scenery',
      'Peaceful & uncrowded',
      'Easy to get around',
      'Memorable atmosphere',
    ],
    tipPlaceholder:
      'e.g. Best time of day to visit, what to pack, or a local spot that shouldn’t be missed...',
  };
}

export function formatReviewText({ feel = '', pace = '', tips = '' }) {
  const parts = [];
  if (feel.trim()) parts.push(`How it felt: ${feel.trim()}`);
  if (pace.trim()) parts.push(`Pace: ${pace.trim()}`);
  if (tips.trim()) parts.push(`Traveler tips: ${tips.trim()}`);
  return parts.join('\n') || 'Shared a VoyageIQ trip review.';
}

export function parseReviewText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { feel: '', pace: '', tips: '' };
  }

  let feel = '';
  let pace = '';
  let tips = '';

  // Support both newline structured text and legacy single-line format
  const hasNewFormat =
    rawText.includes('How it felt:') ||
    rawText.includes('Pace:') ||
    rawText.includes('Traveler tips:');

  if (hasNewFormat) {
    const lines = rawText.split('\n');
    const leftover = [];
    for (const line of lines) {
      if (line.startsWith('How it felt:')) {
        feel = line.replace('How it felt:', '').trim();
      } else if (line.startsWith('Pace:')) {
        pace = line.replace('Pace:', '').trim();
      } else if (line.startsWith('Traveler tips:')) {
        tips = line.replace('Traveler tips:', '').trim();
      } else if (line.trim()) {
        leftover.push(line.trim());
      }
    }
    if (!feel && leftover.length > 0) {
      feel = leftover.join(' ');
    }
    return { feel, pace, tips };
  }

  // Parse legacy format: Experience: ... [Pace: ...] Traveler Advice: ...
  const expMatch = rawText.match(/Experience:\s*(.+?)(?=\s*\[Pace:|\s*Traveler Advice:|$)/i);
  const paceMatch = rawText.match(/\[Pace:\s*([^\]]+)\]/i);
  const tipMatch = rawText.match(/Traveler Advice:\s*(.+)$/i);

  if (expMatch || paceMatch || tipMatch) {
    feel = expMatch ? expMatch[1].trim() : '';
    pace = paceMatch ? paceMatch[1].trim() : '';
    tips = tipMatch ? tipMatch[1].trim() : '';
    // Map legacy pace labels to new human pace IDs if present
    const pLower = pace.toLowerCase();
    if (pLower.includes('relax') || pLower.includes('slow') || pLower.includes('leisure')) pace = 'Slow & Easy';
    else if (pLower.includes('fast') || pLower.includes('pack') || pLower.includes('high-energy')) pace = 'Active & Busy';
    else if (pace) pace = 'Balanced';
    return { feel, pace, tips };
  }

  // Fallback: treat raw text as feel
  return { feel: rawText.trim(), pace: '', tips: '' };
}
