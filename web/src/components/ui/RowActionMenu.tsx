import { useEffect, useState, type MouseEvent } from "react";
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
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const open = menuPos !== null;

  if (items.length === 0) return null;

  function handleOpen(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    // Anchor right edge of the menu to the right edge of the 3-dots button so it opens cleanly to its left.
    setMenuPos({
      top: Math.round(rect.bottom + 4),
      left: Math.round(rect.right),
    });
  }

  function handleClose() {
    setMenuPos(null);
  }

  useEffect(() => {
    if (!open) return;
    const onScroll = () => setMenuPos(null);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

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
        open={open}
        onClose={handleClose}
        anchorReference="anchorPosition"
        anchorPosition={menuPos ?? undefined}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        disableScrollLock
        marginThreshold={8}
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
