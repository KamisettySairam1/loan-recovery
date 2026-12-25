import { useState, type MouseEvent } from "react";
import Divider from "@mui/material/Divider";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { ActionGlyph, type ActionIconName } from "./ActionIcon";
import { AppTooltip } from "./Tooltip";

export type RowMenuAction = {
  key: string;
  label: string;
  icon: ActionIconName;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "primary" | "success" | "danger";
  dividerBefore?: boolean;
};

type RowActionMenuProps = {
  items: RowMenuAction[];
  tooltip?: string;
  ariaLabel?: string;
};

export function RowActionMenu({
  items,
  tooltip = "More actions",
  ariaLabel = "More actions",
}: RowActionMenuProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  if (items.length === 0) return null;

  function handleOpen(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  }

  function handleClose() {
    setAnchorEl(null);
  }

  return (
    <>
      <AppTooltip content={open ? "" : tooltip} delayMs={600}>
        <span className="action-icon-wrap">
          <button
            className="row-action-icon"
            type="button"
            aria-label={ariaLabel}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={handleOpen}
          >
            <ActionGlyph name="more" />
          </button>
        </span>
      </AppTooltip>
      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            className: "ds-row-menu-paper",
            elevation: 6,
          },
        }}
      >
        {items.flatMap((item) => {
          const nodes = [];
          if (item.dividerBefore) {
            nodes.push(<Divider key={`${item.key}-div`} className="ds-row-menu-divider" />);
          }
          nodes.push(
            <MenuItem
              key={item.key}
              disabled={item.disabled}
              className={`ds-row-menu-item tone-${item.tone ?? "default"}`}
              onClick={() => {
                handleClose();
                item.onClick();
              }}
            >
              <span className="ds-row-menu-icon">
                <ActionGlyph name={item.icon} />
              </span>
              <span>{item.label}</span>
            </MenuItem>,
          );
          return nodes;
        })}
      </Menu>
    </>
  );
}
