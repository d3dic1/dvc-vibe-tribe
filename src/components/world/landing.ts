/**
 * The landing page and the world share one airship. The page writes how far it has been scrolled
 * here, the scene flies the airship (and the camera) along the route, and writes back where the
 * gondola is on screen so the boarding card can hang from it.
 */
export const landing = {
  /** the landing is showing */
  on: false,
  /** scroll position in stops: 0 is out at sea, stops.length - 1 is over the plaza */
  p: 0,
  /** set once the visitor climbs aboard: the airship sets down on the plaza */
  board: false,
  /** the gondola on screen, in CSS pixels */
  gx: 0,
  gy: 0,
  /** how much the airship moved this frame, so the page can feel it */
  speed: 0,
};

/** a stop on the route: out at sea, over someone's island, or above the plaza */
export type LandingStop = { kind: "sea" } | { kind: "room"; roomId: string } | { kind: "plaza" };
