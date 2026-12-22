/**
 * Decides whether to serve the built site or run the Vite development server.
 * NODE_ENV wins when it is set. Otherwise `npm start` means production, so a host that
 * forgets NODE_ENV does not serve unbundled source through a development server. If
 * there is no build to serve, development mode is the only one that can show a page.
 */
export function resolveServerMode(env: {
  nodeEnv: string | undefined;
  npmScript: string | undefined;
  hasBuild: boolean;
}): 'production' | 'development' {
  if (env.nodeEnv === 'production') return 'production';
  if (env.nodeEnv) return 'development';
  return env.npmScript === 'start' && env.hasBuild ? 'production' : 'development';
}
