/**
 * What photo checking can do on the public web app today.
 *
 * Shaded bubbles on a printed Tsek sheet are read on the device (core/omr.ts),
 * with no server. Written answers and other paper need the backend's
 * POST /read-sheet (Phase 3, see documents/PLAN.md); until it ships, teachers
 * type those from the pictures Tsek cuts out. Inside a Claude artifact, the host
 * reads them, whatever this says.
 */
export const BUBBLE_READING_LIVE = true;
export const HANDWRITING_READING_LIVE = false;
