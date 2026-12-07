// @ts-check
import { defineConfig } from 'astro/config';

// Served under the landing's domain at /sesiones/ (see AGENTS.md "Build and deploy").
export default defineConfig({
  site: 'https://totorasurfschool.pe',
  base: '/sesiones/',
  trailingSlash: 'always',
});
