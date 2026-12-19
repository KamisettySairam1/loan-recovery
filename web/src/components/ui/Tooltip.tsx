import Tooltip from "@mui/material/Tooltip";
import type { ReactElement, ReactNode } from "react";

type AppTooltipProps = {
  content: ReactNode;
  children: ReactElement;
};

export function AppTooltip({ content, children }: AppTooltipProps) {
  if (!content) return children;
  return (
    <Tooltip title={content} arrow placement="top" describeChild>
      {children}
    </Tooltip>
  );
}
