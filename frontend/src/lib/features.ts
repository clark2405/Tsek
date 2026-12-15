/**
 * Whether the web app can read answer-sheet photos on its own.
 * Turn this on when the backend's POST /read-sheet ships (Phase 3, see
 * documents/PLAN.md). While it is off, the landing page says photo checking is
 * coming soon. Inside a Claude artifact, photos still work through the host,
 * whatever this says.
 */
export const PHOTO_READING_LIVE = false;
