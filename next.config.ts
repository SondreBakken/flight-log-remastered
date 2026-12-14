import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,
  reactCompiler: true,
  // `next dev` (16.3+) otherwise rewrites the managed block in the committed AGENTS.md and CLAUDE.md.
  agentRules: false,
}

export default nextConfig
