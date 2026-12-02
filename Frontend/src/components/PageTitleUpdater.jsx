import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Route-aware document title manager for VoyageIQ.
 * Updates the browser tab title cleanly and concisely to match luxury brand standards.
 */
export default function PageTitleUpdater() {
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    const path = location.pathname;
    let title = 'VoyageIQ | Bespoke Journeys';

    if (path === '/') {
      title = 'VoyageIQ | Bespoke Journeys';
    } else if (path === '/saved' || location.search.includes('tab=saved')) {
      title = 'Saved Curations | VoyageIQ';
    } else if (path === '/planner') {
      title = 'Itinerary Architect | VoyageIQ';
    } else if (path === '/destinations') {
      title = 'Curated Destinations | VoyageIQ';
    } else if (path.startsWith('/destination/')) {
      title = 'Destination Discovery | VoyageIQ';
    } else if (path === '/trips') {
      title = 'My Journeys | VoyageIQ';
    } else if (path.includes('/review')) {
      title = 'Journey Review | VoyageIQ';
    } else if (path.startsWith('/trips/') || path.startsWith('/trip/')) {
      title = 'Trip Overview | VoyageIQ';
    } else if (path === '/profile') {
      title = user?.role === 'organizer' ? 'Concierge Profile | VoyageIQ' : 'Traveler Profile | VoyageIQ';
    } else if (path === '/onboarding' || path === '/preferences') {
      title = 'Travel Preferences | VoyageIQ';
    } else if (path === '/login') {
      title = 'Sign In | VoyageIQ';
    } else if (path === '/organizer') {
      title = 'Curator Studio | VoyageIQ';
    } else if (path === '/organizer/clients/new') {
      title = 'New Client | VoyageIQ';
    } else if (path === '/organizer/clients') {
      title = 'Client Portfolio | VoyageIQ';
    } else if (path.startsWith('/organizer/clients/')) {
      title = 'Client Details | VoyageIQ';
    } else if (path.includes('/proposal')) {
      title = 'Trip Proposal | VoyageIQ';
    } else if (path === '/organizer/trips') {
      title = 'Curated Trips | VoyageIQ';
    } else if (path.startsWith('/organizer/trips/')) {
      title = 'Trip Management | VoyageIQ';
    } else if (path === '/organizer/intel') {
      title = 'Curator AI Studio | VoyageIQ';
    } else if (path === '/organizer/analytics') {
      title = 'Performance Analytics | VoyageIQ';
    } else if (path === '/organizer/settings') {
      title = 'Studio Settings | VoyageIQ';
    }

    document.title = title;
  }, [location.pathname]);

  return null;
}

