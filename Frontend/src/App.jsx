import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CuratorThemeProvider } from './context/CuratorThemeContext';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import DestinationsPage from './pages/DestinationsPage';
import PlannerPage from './pages/PlannerPage';
import DestinationDetailPage from './pages/DestinationDetailPage';
import CommandMenu from './components/CommandMenu';
import PageTitleUpdater from './components/PageTitleUpdater';
import TripHistoryPage from './pages/TripHistoryPage';
import TravelerTripDetailPage from './pages/TravelerTripDetailPage';
import ReviewPage from './pages/ReviewPage';
import ProfilePage from './pages/ProfilePage';
import PreferencesOnboardingPage from './pages/PreferencesOnboardingPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
// Organizer pages
import OrganizerDashboard from './pages/organizer/OrganizerDashboard';
import ClientsPage from './pages/organizer/ClientsPage';
import ClientDetailPage from './pages/organizer/ClientDetailPage';
import ClientEditPage from './pages/organizer/ClientEditPage';
import TripsPage from './pages/organizer/TripsPage';
import TripDetailPage from './pages/organizer/TripDetailPage';
import ProposalPage from './pages/organizer/ProposalPage';
import OrganizerAnalyticsPage from './pages/organizer/OrganizerAnalyticsPage';
import CuratorAIStudioPage from './pages/organizer/CuratorAIStudioPage';
import OrganizerSettingsPage from './pages/organizer/OrganizerSettingsPage';

/** Redirect organizers to dashboard, others to home */
function HomeRedirect({ onMenuOpen }) {
  const { user } = useAuth();
  if (user?.role === 'organizer') return <Navigate to="/organizer" replace />;
  return <HomePage onMenuOpen={onMenuOpen} />;
}

/** Redirect organizers to intel studio, others to destinations */
function DestinationsRedirect({ onMenuOpen }) {
  const { user } = useAuth();
  if (user?.role === 'organizer') return <Navigate to="/organizer/intel" replace />;
  return <DestinationsPage onMenuOpen={onMenuOpen} />;
}

/** Global session watcher that redirects to /login immediately upon token expiry */
function AuthWatcher() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    function onSessionExpired() {
      if (location.pathname !== '/login') {
        navigate('/login', {
          state: { sessionExpired: true, from: location.pathname },
          replace: true,
        });
      }
    }
    window.addEventListener('voyageiq:session-expired', onSessionExpired);
    return () => window.removeEventListener('voyageiq:session-expired', onSessionExpired);
  }, [navigate, location.pathname]);

  return null;
}

function ProtectedRoute({ children, role }) {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ sessionExpired: true, from: location.pathname }} replace />;
  }
  if (role && user?.role !== role) return <Navigate to="/" replace />;
  return children;
}

function AppRoutes() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <PageTitleUpdater />
      <AuthWatcher />
      <CommandMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <Routes>
        {/* Public traveler routes */}
        <Route path="/"                       element={<HomeRedirect        onMenuOpen={() => setMenuOpen(true)} />} />
        <Route path="/login"                  element={<LoginPage />} />
        <Route path="/destinations"           element={<DestinationsRedirect onMenuOpen={() => setMenuOpen(true)} />} />
        <Route path="/saved"                  element={<Navigate to="/destinations?tab=saved" replace />} />
        <Route path="/destination/:id"        element={<DestinationDetailPage onMenuOpen={() => setMenuOpen(true)} />} />
        <Route path="/planner"                element={<ProtectedRoute><PlannerPage         onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />

        {/* Protected traveler routes */}
        <Route path="/trips"                  element={<ProtectedRoute><TripHistoryPage     onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/trips/:id"              element={<ProtectedRoute><TravelerTripDetailPage onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/trip/:id"               element={<ProtectedRoute><TravelerTripDetailPage onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/trips/:id/review"       element={<ProtectedRoute><ReviewPage          onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/trip/:id/review"        element={<ProtectedRoute><ReviewPage          onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/profile"                element={<ProtectedRoute><ProfilePage         onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/onboarding"             element={<ProtectedRoute><PreferencesOnboardingPage onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/preferences"            element={<ProtectedRoute><PreferencesOnboardingPage onMenuOpen={() => setMenuOpen(true)} /></ProtectedRoute>} />
        <Route path="/admin"                  element={<AdminDashboardPage />} />

        {/* Organizer routes */}
        <Route path="/organizer"                            element={<ProtectedRoute role="organizer"><OrganizerDashboard /></ProtectedRoute>} />
        <Route path="/organizer/clients"                    element={<ProtectedRoute role="organizer"><ClientsPage /></ProtectedRoute>} />
        <Route path="/organizer/clients/new"                element={<ProtectedRoute role="organizer"><ClientEditPage /></ProtectedRoute>} />
        <Route path="/organizer/clients/:id"                element={<ProtectedRoute role="organizer"><ClientDetailPage /></ProtectedRoute>} />
        <Route path="/organizer/clients/:id/edit"           element={<ProtectedRoute role="organizer"><ClientEditPage /></ProtectedRoute>} />
        <Route path="/organizer/trips"                      element={<ProtectedRoute role="organizer"><TripsPage /></ProtectedRoute>} />
        <Route path="/organizer/trips/:id"                  element={<ProtectedRoute role="organizer"><TripDetailPage /></ProtectedRoute>} />
        <Route path="/organizer/trips/:id/proposal"         element={<ProtectedRoute role="organizer"><ProposalPage /></ProtectedRoute>} />
        <Route path="/organizer/intel"                      element={<ProtectedRoute role="organizer"><CuratorAIStudioPage /></ProtectedRoute>} />
        <Route path="/organizer/settings"                   element={<ProtectedRoute role="organizer"><OrganizerSettingsPage /></ProtectedRoute>} />
        <Route path="/organizer/analytics"                  element={<ProtectedRoute role="organizer"><OrganizerAnalyticsPage /></ProtectedRoute>} />

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CuratorThemeProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </CuratorThemeProvider>
    </AuthProvider>
  );
}
