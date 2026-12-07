import * as React from "react";

import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "flex min-h-[60px] w-full rounded-md border border-border-forte bg-input px-3 py-2 text-sm leading-[22px] text-foreground shadow-realce transition-[border-color,box-shadow,background-color] duration-150 ease-out placeholder:text-muted-foreground/70 hover:bg-accent/60 focus-visible:border-primary/50 focus-visible:bg-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";

export { Textarea };
