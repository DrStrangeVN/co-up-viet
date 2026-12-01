export default {
  resolve: { alias: { 'cloudflare:workers': new URL('./tests/helpers/cloudflare.ts', import.meta.url).pathname } },
  test: { include: ['tests/**/*.test.ts'], fileParallelism: false },
};
