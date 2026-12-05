/* a button's label that changes while it works ("Submit project" to "Submitting project…"): both labels sit in one
   grid cell and only one is visible, so the button keeps the width of the longer one and nothing beside it moves */
export function Swap({ on, idle, busy }: { on: boolean; idle: string; busy: string }) {
  return <span className="fm-swap"><span data-on={on ? undefined : ''}>{idle}</span><span data-on={on ? '' : undefined}>{busy}</span></span>;
}
