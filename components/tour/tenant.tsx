'use client';
import { createContext, useContext } from 'react';

/* The tour project for client components, in place of the console's TenantProvider: its browser-safe half (read from
   /api/tour/config, components/tour/session.ts) with the city whose host may run the live chapters. Set during
   render, so the client factories (client.ts) work inside effects and callbacks. */

export type PublicTour = { supabaseUrl: string; publishableKey: string; projectRef: string | null; city: string };

const TourContext = createContext<PublicTour | null>(null);
/* a module ref, not context, so the client factories work inside effects and callbacks (the console's pattern) */
const ref: { tour: PublicTour | null } = { tour: null };
const setActiveTour = (t: PublicTour | null) => { ref.tour = t; };

export function activeTour(): PublicTour {
  if (!ref.tour) throw new Error('The platform tour project is not configured on this server.');
  return ref.tour;
}

export function TourProvider({ tour, children }: { tour: PublicTour | null; children: React.ReactNode }) {
  setActiveTour(tour);
  return <TourContext.Provider value={tour}>{children}</TourContext.Provider>;
}

export function useTenant(): PublicTour {
  const t = useContext(TourContext);
  if (!t) throw new Error('The platform tour project is not configured on this server.');
  return t;
}

export function useTourOptional(): PublicTour | null {
  return useContext(TourContext);
}
