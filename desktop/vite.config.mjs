// Junta electron-updater en un archivo. Como dependencia normal, también la descargaría quien usa `npx claude-colmena`.
export default {
  ssr: { noExternal: true },
  build: {
    ssr: 'node_modules/electron-updater/out/main.js',
    outDir: 'desktop/build',
    rollupOptions: { external: ['electron'], output: { format: 'cjs', entryFileNames: 'electron-updater.cjs' } },
  },
};
