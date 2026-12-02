// mockApi.js - Simulates backend responses for frontend development

const DELAY = 800; // Simulated network delay

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockApi = {
  // --- AUTH ---
  login: async (credentials) => {
    await delay(DELAY);
    if (credentials.email === "test@apple.com" && credentials.password === "password") {
      return { token: "mock-jwt-token", user: { name: "Tim Cook", email: "test@apple.com" } };
    }
    throw new Error("Invalid credentials. Try test@apple.com / password");
  },
  
  register: async (userData) => {
    await delay(DELAY);
    return { token: "mock-jwt-token", user: { name: userData.name, email: userData.email } };
  },

  // --- DASHBOARD & RECOMMENDATIONS ---
  getDashboardData: async () => {
    await delay(DELAY);
    return {
      recentlyViewed: [
        { id: 1, destination: "Kyoto, Japan", image: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=800&q=80" },
        { id: 2, destination: "Amalfi Coast, Italy", image: "https://images.unsplash.com/photo-1533676802871-eca1ae998cd5?w=800&q=80" }
      ],
      upcomingTrips: [
        { id: 101, destination: "Paris, France", date: "Oct 12 - Oct 18, 2026", status: "Planned" }
      ]
    };
  },

  getRecommendations: async () => {
    await delay(DELAY);
    return [
      { id: 1, name: "Kyoto, Japan", country: "Japan", budget: "$$", rating: 4.9, image: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=800&q=80", tags: ["Culture", "Nature"] },
      { id: 2, name: "Amalfi Coast, Italy", country: "Italy", budget: "$$$", rating: 4.8, image: "https://images.unsplash.com/photo-1533676802871-eca1ae998cd5?w=800&q=80", tags: ["Beach", "Luxury"] },
      { id: 3, name: "Banff, Canada", country: "Canada", budget: "$$", rating: 4.7, image: "https://images.unsplash.com/photo-1503614472-8c93d56e92ce?w=800&q=80", tags: ["Adventure", "Mountains"] },
      { id: 4, name: "Santorini, Greece", country: "Greece", budget: "$$$", rating: 4.9, image: "https://images.unsplash.com/photo-1533105079780-92b9be482077?w=800&q=80", tags: ["Romantic", "Beach"] },
    ];
  },

  getDestinationDetails: async (id) => {
    await delay(DELAY);
    return {
      id,
      name: "Kyoto, Japan",
      description: "Experience the timeless beauty of ancient temples, sublime gardens, and traditional teahouses.",
      heroImage: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=1600&q=80",
      weather: { temp: "22°C", condition: "Sunny" },
      bestTime: "March to May (Cherry Blossoms)",
      attractions: [
        { name: "Fushimi Inari Shrine", type: "Shrine" },
        { name: "Arashiyama Bamboo Grove", type: "Nature" }
      ]
    };
  },

  // --- PLANNER & ITINERARY ---
  generatePlan: async (preferences) => {
    await delay(2000); // simulate thinking
    return {
      id: "trip-999",
      destination: preferences.destination || "Mystery Location",
      duration: preferences.duration || 3,
      itinerary: [
        {
          day: 1,
          title: "Arrival & Orientation",
          activities: [
            { time: "Morning", title: "Check-in at Hotel", description: "Settle into your accommodation." },
            { time: "Afternoon", title: "City Walk", description: "Explore the downtown area." },
            { time: "Evening", title: "Welcome Dinner", description: "Enjoy local cuisine at a highly-rated restaurant." }
          ]
        },
        {
          day: 2,
          title: "Cultural Immersion",
          activities: [
            { time: "Morning", title: "Museum Visit", description: "Guided tour of the historical museum." },
            { time: "Afternoon", title: "Local Market", description: "Taste street food and shop for souvenirs." }
          ]
        }
      ]
    };
  },

  // --- CHATBOT ---
  sendChatMessage: async (message, history) => {
    await delay(1200);
    return {
      role: "assistant",
      content: `That's a great question about ${message}. As an AI assistant, I recommend checking local guides and adjusting your itinerary accordingly! Have a wonderful trip.`
    };
  }
};
