import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/tour/utils"

/* The tour's buttons are the wall's keys (deck plan, Q14): square, a 2 px border, the wall's mono capitals, big enough
   to read from the back. Each carries its number (tour.css, a counter), and that number key on the laptop presses it
   (components/tour/scene.tsx). A key whose request is running is lit green (aria-busy, or the proofs' disabled state
   while busy). No hover lift, no press scale: the cause does not move, the change it makes does. */
const buttonVariants = cva(
  "tour-key group/button inline-flex shrink-0 items-center justify-center rounded-none border-[calc(var(--px)*2)] font-mono uppercase tracking-[0.04em] whitespace-nowrap outline-none select-none focus-visible:outline-[calc(var(--px)*3)] focus-visible:outline-offset-[calc(var(--px)*6)] focus-visible:outline-foreground aria-pressed:bg-foreground aria-pressed:text-background disabled:pointer-events-none disabled:opacity-45 aria-busy:opacity-100 aria-busy:border-brand aria-busy:bg-brand aria-busy:text-brand-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "border-foreground bg-transparent text-foreground",
        outline: "border-[color-mix(in_srgb,var(--foreground)_45%,transparent)] bg-transparent text-foreground",
        secondary: "border-border bg-transparent text-foreground",
        ghost: "border-transparent bg-transparent text-foreground",
        destructive: "border-destructive bg-transparent text-destructive",
        link: "border-transparent text-foreground underline underline-offset-4",
      },
      size: {
        default: "h-8 gap-2.5 px-3 text-sm",
        xs: "h-7 gap-2 px-2.5 text-xs",
        sm: "h-8 gap-2 px-3 text-xs",
        lg: "h-10 gap-3 px-4 text-base",
        icon: "size-9",
        "icon-xs": "size-7",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
