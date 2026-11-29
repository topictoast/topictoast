// Bundle della pagina di prova: nessun asset inline (data:), nessun polyfill inline.
export default {
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    minify: true,
  },
};
