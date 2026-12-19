export type PortfolioMetric = {
  label: string;
  value: string;
  change: string;
  tone: "mint" | "blue" | "peach";
  icon: string;
};

export type CollectionProgress = {
  collected: number;
  goal: number;
};

export type FollowUpSummary = {
  overduePayments: number;
  promisesDue: number;
  uncontactedAccounts: number;
};
