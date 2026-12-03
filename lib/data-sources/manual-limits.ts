// Limits of hand-provided content, shared with the form (so no server or parser imports here).

export const MAX_MANUAL_FILES = 20;
/** Stays under Vercel's 4.5 MB request body limit. */
export const MAX_MANUAL_BYTES = 4 * 1024 * 1024;
export const MANUAL_FILE_EXTENSIONS = [".html", ".htm", ".txt"];
