import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';

const CuratorThemeContext = createContext(null);

export const THEME_TOKENS = {
  light: {
    name: 'light',
    bg: '#F2EBE4',
    bgGradient: 'radial-gradient(circle at 80% 20%, rgba(196, 161, 91, 0.08) 0%, rgba(242, 235, 228, 0) 70%)',
    sidebarBg: '#FAF7F2',
    sidebarBorder: 'rgba(13, 20, 27, 0.08)',
    headerBg: 'rgba(242, 235, 228, 0.85)',
    cardBg: '#FFFFFF',
    cardHoverBg: '#FAF8F5',
    cardBorder: 'rgba(13, 20, 27, 0.08)',
    cardBorderHover: 'rgba(196, 161, 91, 0.4)',
    cardShadow: '0 4px 20px rgba(13, 20, 27, 0.04)',
    text: '#0D141B',
    textMuted: 'rgba(13, 20, 27, 0.62)',
    textSubtle: 'rgba(13, 20, 27, 0.42)',
    accent: '#C4A15B',
    accentBg: 'rgba(196, 161, 91, 0.12)',
    accentBorder: 'rgba(196, 161, 91, 0.3)',
    queueCardBg: '#FCFAFF',
    queueCardBorder: 'rgba(192, 132, 252, 0.35)',
    queueBadgeBg: 'rgba(192, 132, 252, 0.12)',
    queueBadgeText: '#7e22ce',
    statCardBg: '#FFFFFF',
    divider: 'rgba(13, 20, 27, 0.07)',
    pillBg: 'rgba(13, 20, 27, 0.05)',
    pillBorder: 'rgba(13, 20, 27, 0.1)',
    pillHoverBg: 'rgba(13, 20, 27, 0.09)',
  },
  dark: {
    name: 'dark',
    bg: '#0D141B',
    bgGradient: 'radial-gradient(circle at 80% 20%, rgba(196, 161, 91, 0.08) 0%, rgba(13, 20, 27, 0) 70%)',
    sidebarBg: '#090D12',
    sidebarBorder: 'rgba(255, 255, 255, 0.08)',
    headerBg: 'rgba(13, 20, 27, 0.85)',
    cardBg: 'rgba(255, 255, 255, 0.025)',
    cardHoverBg: 'rgba(255, 255, 255, 0.05)',
    cardBorder: 'rgba(255, 255, 255, 0.08)',
    cardBorderHover: 'rgba(196, 161, 91, 0.4)',
    cardShadow: '0 8px 32px rgba(0, 0, 0, 0.3)',
    text: '#F2EBE4',
    textMuted: 'rgba(242, 235, 228, 0.6)',
    textSubtle: 'rgba(242, 235, 228, 0.38)',
    accent: '#C4A15B',
    accentBg: 'rgba(196, 161, 91, 0.15)',
    accentBorder: 'rgba(196, 161, 91, 0.35)',
    queueCardBg: 'rgba(255, 255, 255, 0.025)',
    queueCardBorder: 'rgba(192, 132, 252, 0.22)',
    queueBadgeBg: 'rgba(192, 132, 252, 0.15)',
    queueBadgeText: '#c084fc',
    statCardBg: 'rgba(255, 255, 255, 0.03)',
    divider: 'rgba(255, 255, 255, 0.07)',
    pillBg: 'rgba(255, 255, 255, 0.05)',
    pillBorder: 'rgba(255, 255, 255, 0.12)',
    pillHoverBg: 'rgba(255, 255, 255, 0.09)',
  }
};

export function CuratorThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('voyageiq_curator_theme');
      return saved === 'dark' ? 'dark' : 'light'; // Default to 'light' (Traveler UI match)
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('voyageiq_curator_theme', theme);
    } catch {
      // storage unavailable
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  const isDark = theme === 'dark';
  const tokens = useMemo(() => THEME_TOKENS[theme], [theme]);

  const value = useMemo(() => ({
    theme,
    isDark,
    toggleTheme,
    setTheme,
    tokens,
  }), [theme, isDark, tokens]);

  return (
    <CuratorThemeContext.Provider value={value}>
      {children}
    </CuratorThemeContext.Provider>
  );
}

export function useCuratorTheme() {
  const context = useContext(CuratorThemeContext);
  if (!context) {
    // Graceful fallback if rendered outside provider
    const fallbackTheme = 'light';
    return {
      theme: fallbackTheme,
      isDark: false,
      toggleTheme: () => {},
      setTheme: () => {},
      tokens: THEME_TOKENS[fallbackTheme],
    };
  }
  return context;
}

