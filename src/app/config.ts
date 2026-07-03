// Streamora backend — deployed Render backend (custom domain).
// Override with VITE_API_BASE at build time if ever needed.
const ENV_BASE = (import.meta as any).env?.VITE_API_BASE as string | undefined;

export const API_BASE: string = (ENV_BASE || "https://everyniche.site").replace(/\/$/, "");
