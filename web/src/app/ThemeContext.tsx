import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { getThemePreference, updateThemePreference } from "../features/preferences/api";
import { useSession } from "./SessionContext";

export type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  error: string | null;
};

const STORAGE_KEY = "dhansetu-theme";
const ThemeContext = createContext<ThemeContextValue | null>(null);

function readSavedTheme(): Theme {
  return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user, csrfToken } = useSession();
  const [theme, setThemeState] = useState<Theme>(readSavedTheme);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.body.dataset.theme = theme;
    window.localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const syncTheme = () => {
      void getThemePreference().then(
        (preference) => {
          if (active) {
            setThemeState((curr) => (curr === preference.theme ? curr : preference.theme));
            setError(null);
          }
        },
        (requestError: unknown) => {
          if (active) {
            setError(requestError instanceof Error ? requestError.message : "Theme preference could not be loaded.");
          }
        },
      );
    };
    syncTheme();
    window.addEventListener("dhansetu:sync-tick", syncTheme);
    return () => {
      active = false;
      window.removeEventListener("dhansetu:sync-tick", syncTheme);
    };
  }, [user]);

  function setThemePreference(nextTheme: Theme) {
    setThemeState(nextTheme);
    setError(null);
    if (user) {
      void updateThemePreference(nextTheme, csrfToken).catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : "Theme preference could not be saved.");
      });
    }
  }

  function toggleTheme() {
    setThemePreference(theme === "light" ? "dark" : "light");
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme: setThemePreference, toggleTheme, error }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider.");
  return context;
}
