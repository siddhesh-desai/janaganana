import type { NextConfig } from "next";
const config: NextConfig = {
  output:
    process.env.CONVERSATION_SERVER_BUILD === "true" ? undefined : "standalone",
  poweredByHeader: false,
};
export default config;
