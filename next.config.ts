import type { NextConfig } from "next";
const config: NextConfig = {
  output:
    process.env.CONVERSATION_SERVER_BUILD === "true" ? undefined : "standalone",
  poweredByHeader: false,
  experimental: {
    // Keep hydration independent of the development WebSocket debug stream.
    reactDebugChannel: false,
  },
};
export default config;
