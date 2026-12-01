/** Khela Hobe TCG API — Cloudflare Worker entry point. */
import { createApp } from './app.js';
import { D1Store } from './store.js';

export default {
  async fetch(request, env) {
    const app = createApp(new D1Store(env.DB), env);
    return app(request);
  },
};
