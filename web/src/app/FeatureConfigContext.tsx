import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiRequest } from "../shared/api";
import { useSession } from "./SessionContext";

export type FeatureMeta = {
  display_name?: string;
  mark?: string;
  tagline?: string;
  copyright?: string;
  module_label?: string;
  route?: string;
  icon?: string;
  eyebrow?: string;
  title?: string;
  description?: string;
  subtitle?: string;
  create_label?: string;
  fab_label?: string;
  min_completion_pct?: number;
  max_devices?: number;
  max_age_days?: number;
  [key: string]: unknown;
};

export type FeatureRecord = {
  feature_key: string;
  module_key: string;
  is_enabled: boolean;
  is_public: boolean;
  sort_order: number;
  config: FeatureMeta;
};

export type FeatureMap = Record<string, FeatureRecord>;

/**
 * Safe code fallbacks mirroring `api/apps/features/defaults.py`.
 * Any missing DB row, JSON property, or temporary API failure falls back here
 * so the application never breaks.
 */
export const DEFAULT_FEATURE_CONFIG: FeatureMap = {
  brand: {
    feature_key: "brand",
    module_key: "system",
    is_enabled: true,
    is_public: true,
    sort_order: 1,
    config: {
      display_name: "DhanSetu",
      mark: "D",
      tagline: "Your money. Your trust. Your control.",
      copyright: "© 2027 Yukti Genesis. All rights reserved.",
    },
  },
  overview: {
    feature_key: "overview",
    module_key: "top",
    is_enabled: true,
    is_public: false,
    sort_order: 10,
    config: {
      display_name: "Overview",
      route: "/overview",
      icon: "⌂",
      eyebrow: "YOUR FINANCIAL PICTURE",
      title: "Your money, at a glance",
      description:
        "A clear view of your monthly activity, what you own, and what you owe.",
    },
  },
  finance: {
    feature_key: "finance",
    module_key: "finance",
    is_enabled: true,
    is_public: false,
    sort_order: 20,
    config: {
      display_name: "My finance",
      module_label: "Finance",
      route: "/finance",
      icon: "◉",
      eyebrow: "YOUR FINANCIAL PICTURE",
      title: "My finance",
      description: "Assets, liabilities, budgets & goals",
      subtitle:
        "Track what you own, what you owe, monthly spending plans, and the goals you are working toward.",
    },
  },
  transactions: {
    feature_key: "transactions",
    module_key: "finance",
    is_enabled: true,
    is_public: false,
    sort_order: 21,
    config: {
      display_name: "Transactions",
      module_label: "Finance",
      route: "/transactions",
      icon: "₹",
      eyebrow: "MONEY IN AND OUT",
      title: "Transactions",
      description: "Activity & two-party approvals",
      subtitle:
        "Review and record income, spending, transfers and repayments.",
      create_label: "Add transaction",
    },
  },
  reports: {
    feature_key: "reports",
    module_key: "finance",
    is_enabled: true,
    is_public: false,
    sort_order: 22,
    config: {
      display_name: "Reports",
      module_label: "Finance",
      route: "/reports",
      icon: "▥",
      eyebrow: "YOUR FINANCIAL PICTURE",
      title: "Reports",
      description: "Cash flow & monthly summaries",
      subtitle: "Understand your cash flow and recorded obligations.",
    },
  },
  loans: {
    feature_key: "loans",
    module_key: "lending",
    is_enabled: true,
    is_public: false,
    sort_order: 30,
    config: {
      display_name: "Loans",
      module_label: "Lending & Recovery",
      route: "/loans",
      icon: "▤",
      eyebrow: "YOUR COMMITMENTS",
      title: "Loans",
      description: "Track money lent and borrowed",
      subtitle: "Keep track of money you have lent and borrowed.",
      create_label: "Add loan",
    },
  },
  recovery: {
    feature_key: "recovery",
    module_key: "lending",
    is_enabled: true,
    is_public: false,
    sort_order: 31,
    config: {
      display_name: "Recovery Agents",
      module_label: "Lending & Recovery",
      route: "/recovery",
      icon: "⚑",
      eyebrow: "ASSISTED RECOVERY & AGREEMENTS",
      title: "Recovery Agents",
      description: "Post requests, agreements & tracking",
      subtitle:
        "Connect with verified recovery assistants, set commission terms (e.g. 2–3%), sign mutual in-app agreements, and track recovery status safely.",
      create_label: "Post recovery request",
    },
  },
  community: {
    feature_key: "community",
    module_key: "community",
    is_enabled: true,
    is_public: false,
    sort_order: 40,
    config: {
      display_name: "Feed",
      module_label: "Community",
      route: "/community",
      icon: "◈",
      eyebrow: "FINANCE COMMUNITY",
      title: "Community",
      description: "Post & discuss anything finance",
      subtitle:
        "Post anything related to finance — questions, offers, ideas, guides, collaborations, or your public profile — and connect in encrypted direct chat.",
      create_label: "Create post",
    },
  },
  groups: {
    feature_key: "groups",
    module_key: "community",
    is_enabled: true,
    is_public: false,
    sort_order: 41,
    config: {
      display_name: "Groups",
      module_label: "Community",
      route: "/groups",
      icon: "♙",
      eyebrow: "SHARED FINANCES",
      title: "Groups",
      description: "Shared funds and contributions",
      subtitle:
        "Organize shared contributions and expenses with people you trust.",
      create_label: "Create group",
    },
  },
  messages: {
    feature_key: "messages",
    module_key: "community",
    is_enabled: true,
    is_public: false,
    sort_order: 42,
    config: {
      display_name: "Messages",
      module_label: "Community",
      route: "/messages",
      icon: "✉",
      eyebrow: "PRIVATE COMMUNICATION",
      title: "Messages",
      description: "Encrypted 1:1 direct messaging",
      subtitle:
        "Text-only 1:1 conversations stored in a dedicated encrypted table. Currently free for all members.",
    },
  },
  reminders: {
    feature_key: "reminders",
    module_key: "tools",
    is_enabled: true,
    is_public: false,
    sort_order: 50,
    config: {
      display_name: "Reminders",
      module_label: "Tools",
      route: "/reminders",
      icon: "◷",
      eyebrow: "STAY ON TOP",
      title: "Reminders",
      description: "Due dates, Email & WhatsApp alerts",
      subtitle:
        "Set due-date alerts and send timely Email or WhatsApp follow-ups.",
    },
  },
  settings: {
    feature_key: "settings",
    module_key: "account",
    is_enabled: true,
    is_public: false,
    sort_order: 60,
    config: {
      display_name: "Account & KYC Verification",
      route: "/settings",
      icon: "⚙",
      eyebrow: "PREFERENCES",
      title: "Account preferences",
      description: "Profile, Aadhaar, PAN & active devices",
      subtitle:
        "Manage your profile, KYC verification, active devices, security, and workspace appearance.",
    },
  },
  ai_assistant: {
    feature_key: "ai_assistant",
    module_key: "system",
    is_enabled: true,
    is_public: false,
    sort_order: 70,
    config: {
      display_name: "DhanSetu AI",
      fab_label: "AI Monitor",
      subtitle: "Live financial engine + investment monitor",
    },
  },
  notifications: {
    feature_key: "notifications",
    module_key: "system",
    is_enabled: true,
    is_public: false,
    sort_order: 71,
    config: {
      display_name: "Notifications",
      icon: "🔔",
    },
  },
  complaints: {
    feature_key: "complaints",
    module_key: "system",
    is_enabled: true,
    is_public: false,
    sort_order: 72,
    config: {
      display_name: "Report / Complaint",
      icon: "⚑",
      description: "Flag fraud, disputes, or bugs",
    },
  },
  google_auth: {
    feature_key: "google_auth",
    module_key: "auth",
    is_enabled: true,
    is_public: true,
    sort_order: 80,
    config: {
      display_name: "Continue with Google",
    },
  },
  kyc_verification: {
    feature_key: "kyc_verification",
    module_key: "account",
    is_enabled: true,
    is_public: false,
    sort_order: 81,
    config: {
      display_name: "Identity & Address Verification (KYC)",
      min_completion_pct: 90,
    },
  },
  session_security: {
    feature_key: "session_security",
    module_key: "account",
    is_enabled: true,
    is_public: false,
    sort_order: 82,
    config: {
      display_name: "Active devices & sessions",
      max_devices: 2,
      max_age_days: 3,
    },
  },
  email_whatsapp: {
    feature_key: "email_whatsapp",
    module_key: "system",
    is_enabled: true,
    is_public: false,
    sort_order: 83,
    config: {
      display_name: "Send via Email or WhatsApp",
    },
  },
  two_party_approvals: {
    feature_key: "two_party_approvals",
    module_key: "finance",
    is_enabled: true,
    is_public: false,
    sort_order: 84,
    config: {
      display_name: "Two-party approvals",
    },
  },
  digilocker: {
    feature_key: "digilocker",
    module_key: "account",
    is_enabled: false,
    is_public: false,
    sort_order: 85,
    config: {
      display_name: "DigiLocker Verification",
      description:
        "Optional government-backed identity verification via DigiLocker OAuth.",
    },
  },
};

function mergeFeatureMaps(incoming: Partial<FeatureMap> | undefined): FeatureMap {
  const merged: FeatureMap = {};
  const allKeys = new Set([
    ...Object.keys(DEFAULT_FEATURE_CONFIG),
    ...Object.keys(incoming ?? {}),
  ]);

  for (const key of allKeys) {
    const fallback = DEFAULT_FEATURE_CONFIG[key];
    const remote = incoming?.[key];
    if (!fallback && !remote) continue;

    const mergedConfig: FeatureMeta = { ...(fallback?.config ?? {}) };
    if (remote?.config && typeof remote.config === "object") {
      for (const [cfgKey, cfgValue] of Object.entries(remote.config)) {
        if (cfgValue !== null && cfgValue !== undefined && cfgValue !== "") {
          mergedConfig[cfgKey] = cfgValue;
        }
      }
    }

    merged[key] = {
      feature_key: remote?.feature_key ?? fallback.feature_key,
      module_key: remote?.module_key ?? fallback.module_key,
      is_enabled:
        typeof remote?.is_enabled === "boolean"
          ? remote.is_enabled
          : fallback?.is_enabled ?? true,
      is_public:
        typeof remote?.is_public === "boolean"
          ? remote.is_public
          : fallback?.is_public ?? false,
      sort_order:
        typeof remote?.sort_order === "number"
          ? remote.sort_order
          : fallback?.sort_order ?? 999,
      config: mergedConfig,
    };
  }
  return merged;
}

type FeatureConfigResponse = {
  features?: Partial<FeatureMap>;
  source?: string;
};

type FeatureConfigContextValue = {
  features: FeatureMap;
  loaded: boolean;
  isEnabled: (key: string, defaultValue?: boolean) => boolean;
  getMeta: (key: string) => FeatureMeta;
  getLabel: (key: string, fallback?: string) => string;
  refreshFeatures: () => Promise<void>;
};

const FeatureConfigContext = createContext<FeatureConfigContextValue>({
  features: DEFAULT_FEATURE_CONFIG,
  loaded: false,
  isEnabled: () => true,
  getMeta: (key) => DEFAULT_FEATURE_CONFIG[key]?.config ?? {},
  getLabel: (key, fallback = key) =>
    DEFAULT_FEATURE_CONFIG[key]?.config.display_name ?? fallback,
  refreshFeatures: async () => {},
});

export function FeatureConfigProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const [features, setFeatures] = useState<FeatureMap>(DEFAULT_FEATURE_CONFIG);
  const [loaded, setLoaded] = useState(false);

  const loadFeatures = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await apiRequest<FeatureConfigResponse>("/features/", {
        signal,
      });
      if (response?.features && typeof response.features === "object") {
        setFeatures(mergeFeatureMaps(response.features));
      }
    } catch {
      // Safe fallback: keep defaults (or last loaded config) so UI never breaks.
    } finally {
      if (!signal?.aborted) {
        setLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadFeatures(controller.signal);
    const onSync = () => {
      if (document.visibilityState === "visible") {
        void loadFeatures();
      }
    };
    window.addEventListener("dhansetu:sync-tick", onSync);
    return () => {
      controller.abort();
      window.removeEventListener("dhansetu:sync-tick", onSync);
    };
  }, [loadFeatures, user?.username]);

  const value = useMemo<FeatureConfigContextValue>(
    () => ({
      features,
      loaded,
      isEnabled: (key: string, defaultValue = true) => {
        const entry = features[key];
        if (!entry) return defaultValue;
        return entry.is_enabled;
      },
      getMeta: (key: string) => {
        return features[key]?.config ?? DEFAULT_FEATURE_CONFIG[key]?.config ?? {};
      },
      getLabel: (key: string, fallback?: string) => {
        const entry = features[key]?.config.display_name;
        if (typeof entry === "string" && entry.trim()) return entry;
        const def = DEFAULT_FEATURE_CONFIG[key]?.config.display_name;
        if (typeof def === "string" && def.trim()) return def;
        return fallback ?? key;
      },
      refreshFeatures: () => loadFeatures(),
    }),
    [features, loaded, loadFeatures],
  );

  return (
    <FeatureConfigContext.Provider value={value}>
      {children}
    </FeatureConfigContext.Provider>
  );
}

export function useFeatureConfig() {
  return useContext(FeatureConfigContext);
}
