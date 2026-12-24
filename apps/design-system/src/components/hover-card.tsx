"use client";

import { HoverCard as HoverCardPrimitive } from "radix-ui";
import type { ComponentProps } from "react";

import { floatingMotion, floatingSurface } from "@/components/ui/floating-styles";
import { cn } from "@/lib/utils";

/**
 * A preview of what a link leads to. It opens on hover and on keyboard focus,
 * and never on touch, so everything in it must also be on the page it links to.
 */
export function HoverCard({ openDelay = 300, closeDelay = 120, ...props }: ComponentProps<typeof HoverCardPrimitive.Root>) {
  return <HoverCardPrimitive.Root openDelay={openDelay} closeDelay={closeDelay} {...props} />;
}

export function HoverCardTrigger(props: ComponentProps<typeof HoverCardPrimitive.Trigger>) {
  return <HoverCardPrimitive.Trigger data-slot="hover-card-trigger" {...props} />;
}

export function HoverCardContent({ className, align = "start", sideOffset = 6, ...props }: ComponentProps<typeof HoverCardPrimitive.Content>) {
  return (
    <HoverCardPrimitive.Portal>
      <HoverCardPrimitive.Content
        data-slot="hover-card-content"
        align={align}
        sideOffset={sideOffset}
        className={cn("z-50 w-72 origin-(--radix-hover-card-content-transform-origin) p-4 outline-hidden", floatingSurface, floatingMotion, className)}
        {...props}
      />
    </HoverCardPrimitive.Portal>
  );
}
