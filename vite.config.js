import { defineConfig } from 'vite';

function injectStaticModulePreload() {
  return {
    name: 'inject-static-module-preload',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files = Object.values(bundle);
        const html = files.find(
          (file) => file.type === 'asset' && file.fileName === 'index.html'
        );
        const entry = files.find(
          (file) => file.type === 'chunk' && file.isEntry
        );
        if (!html || !entry || typeof html.source !== 'string') return;
        // 入口通过 dynamic import 加载 game，game 再静态依赖 three；
        // 在 HTML 中提前预载，避免 index → game → three 的串行发现。
        const candidates = new Set(entry.imports);
        for (const file of entry.dynamicImports) {
          candidates.add(file);
          const chunk = bundle[file];
          if (chunk && chunk.type === 'chunk') {
            for (const dep of chunk.imports) candidates.add(dep);
          }
        }
        const imports = [...candidates].filter((file) => file.endsWith('.js'));
        if (!imports.length) return;
        const tags = imports
          .map((file) => `  <link rel="modulepreload" crossorigin href="/${file}">`)
          .join('\n  ');
        html.source = html.source.replace('</head>', `${tags}\n  </head>`);
      },
    },
  };
}

export default defineConfig({
  plugins: [injectStaticModulePreload()],
  build: {
    rollupOptions: {
      output: {
        // three.js 很少变动，拆成独立 chunk 后，游戏逻辑更新时玩家仍可复用浏览器缓存的引擎代码
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
  },
});
