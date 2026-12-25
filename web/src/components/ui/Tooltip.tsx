import Tooltip from "@mui/material/Tooltip";
import type { ReactElement, ReactNode } from "react";

type AppTooltipProps = {
  content: ReactNode;
  children: ReactElement;
  delayMs?: number;
};

export function AppTooltip({ content, children, delayMs = 600 }: AppTooltipProps) {
  if (!content) return children;
  return (
    <Tooltip
      title={content}
      arrow
      placement="top"
      enterDelay={delayMs}
      enterNextDelay={delayMs}
      describeChild
    >
      {children}
    </Tooltip>
  );
}
