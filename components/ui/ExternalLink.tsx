import type { ReactNode } from "react";
import { Icon } from "./icons";

/**
 * A link to another site. It opens in a new tab, so a file being worked on in
 * this one is not lost, and sends no referrer.
 */
export function ExternalLink({ href, newTabLabel, className, children }: { href: string; newTabLabel: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <Icon name="external" className="ml-1 inline h-3.5 w-3.5 align-[-2px]" />
      <span className="sr-only"> ({newTabLabel})</span>
    </a>
  );
}
