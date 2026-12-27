import React, { createContext, useContext, ReactNode } from 'react';

interface AppThemeContextType {
  appThemeColor: string;
  /** No-op — in-app appearance is fixed for MVP. */
  setAppThemeColor: (color: string) => Promise<void>;
  appThemeMode: 'dark' | 'light';
  /** No-op — in-app appearance is fixed for MVP. */
  setAppThemeMode: (mode: 'dark' | 'light') => Promise<void>;
  backgroundColor: string;
  textColor: string;
  sectionBgColor: string;
  borderColor: string;
  /** Secondary text on the app's background. */
  mutedTextColor: string;
  /** Text and icons on an accent fill (the mint is light: dark ink). */
  onAccentColor: string;
}

const AppThemeContext = createContext<AppThemeContextType | undefined>(undefined);

// The app icon's palette (Dec 26): mint on a deep green-black.
const DEFAULT_APP_THEME_COLOR = '#7ACB98';
const DEFAULT_APP_THEME_MODE: 'dark' | 'light' = 'dark';

const DARK_THEME = {
  backgroundColor: '#101912',
  textColor: '#FFFFFF',
  sectionBgColor: '#18241B',
  borderColor: '#253629',
  mutedTextColor: '#9DB3A4',
  onAccentColor: '#0C1A11',
};

export const AppThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const themeColors = DARK_THEME;

  return (
    <AppThemeContext.Provider
      value={{
        appThemeColor: DEFAULT_APP_THEME_COLOR,
        setAppThemeColor: async () => {},
        appThemeMode: DEFAULT_APP_THEME_MODE,
        setAppThemeMode: async () => {},
        backgroundColor: themeColors.backgroundColor,
        textColor: themeColors.textColor,
        sectionBgColor: themeColors.sectionBgColor,
        borderColor: themeColors.borderColor,
        mutedTextColor: themeColors.mutedTextColor,
        onAccentColor: themeColors.onAccentColor,
      }}
    >
      {children}
    </AppThemeContext.Provider>
  );
};

export const useAppTheme = () => {
  const context = useContext(AppThemeContext);
  if (context === undefined) {
    throw new Error('useAppTheme must be used within an AppThemeProvider');
  }
  return context;
};
