import type { ReactNode } from "react";

type PanelProps = {
  id?: string;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
  headingClassName?: string;
  children: ReactNode;
};

export function Panel({
  id,
  title,
  description,
  action,
  className = "",
  headingClassName = "",
  children,
}: PanelProps) {
  return (
    <article id={id} className={`panel ${className}`.trim()}>
      <div className={`panel-heading ${headingClassName}`.trim()}>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {action}
      </div>
      {children}
    </article>
  );
}
