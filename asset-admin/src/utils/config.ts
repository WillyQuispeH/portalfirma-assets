// Único archivo que lee process.env.
export const config = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "/api-asset",
};
