import autoprefixer from 'autoprefixer';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { build, type Plugin, type UserConfig } from 'vite';

import { createLibDtsPlugin, libDtsOxcConfig } from './dts.ts';
import { generateEntryPlugin } from './generate-entry.ts';
import { cleanPublishArtifacts, LIB_BUILD_PATHS } from './pipeline-utils.ts';
import { runLibPostProcess } from './post-process.ts';
import { createComponentStylePlugin, createPartAttributePlugin } from '../plugins/component.ts';
import { runPrepare } from '../prepare/index.ts';
import { getWorkspaceRoot } from '../shared/workspace.ts';
import {
  collectLibInputs,
  createBanner,
  createIifeExternal,
  createIifeGlobals,
  createLessPreprocessorOptions,
  createLibExternal,
  createMonorepoAliasConfig,
  createPreserveModuleFileName,
  libOxcConfig,
} from '../shared/index.ts';

export interface LibViteOptions {
  pkg: {
    name: string;
    version: string;
    author?: string;
    license?: string;
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
  };
  packageDir: string;
  srcDir: string;
  declarationSourcemap?: boolean;
  generateEntry?: boolean;
  iifeGlobalName: string;
  iifeExternals?: string[];
  iifeGlobals?: Record<string, string>;
  pipeline: {
    refreshCommonTypes?: boolean;
    requireUiBuilt?: boolean;
  };
}

const MULTI_FORMAT_NOOP_ID = '\0lib-multi-format:noop';
const IIFE_PROCESS_SHIM = 'var process=globalThis.process||{env:{NODE_ENV:"production"}};\n';
const BROWSER_BUILD_TARGET = {
  target: 'chrome86',
  cssTarget: 'chrome86',
} as const;

function createSharedPlugins(monorepoRoot: string, generateEntry: boolean) {
  return [
    ...(generateEntry ? [generateEntryPlugin(resolve(monorepoRoot, 'packages/components'))] : []),
    createComponentStylePlugin(),
    // 库构建的 JSX pragma 为 `Component.h`（见 libOxcConfig），传入与之一致的 factoryName。
    createPartAttributePlugin('Component'),
  ];
}

function createSharedUserConfig(
  options: LibViteOptions,
  monorepoRoot: string,
  chatEsm = false,
): Pick<UserConfig, 'root' | 'oxc' | 'resolve' | 'define' | 'css' | 'logLevel'> {
  return {
    root: options.packageDir,
    oxc: libOxcConfig,
    resolve: { alias: createMonorepoAliasConfig(monorepoRoot) },
    define: {
      __VERSION__: JSON.stringify(options.pkg.version),
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    css: {
      postcss: {
        plugins: [
          autoprefixer(),
          {
            postcssPlugin: 'preserve-cherry-icon-assets',
            // 库模式默认内联字体。保留独立文件供 emitCherryIconFontAssets 复制到 dist。
            Once(root) {
              if (!chatEsm) return;
              root.walkDecls('src', (decl) => {
                decl.value = decl.value.replace(/(fonts\/ch-icon\.\w+)/g, '$1?no-inline');
              });
            },
          },
        ],
      },
      preprocessorOptions: createLessPreprocessorOptions(monorepoRoot),
    },
    logLevel: 'warn',
  };
}

function createEsmConfig(options: LibViteOptions): UserConfig {
  const monorepoRoot = getWorkspaceRoot(options.packageDir);

  const chatEsm = options.pkg.name.endsWith('-chat');
  return {
    ...createSharedUserConfig(options, monorepoRoot, chatEsm),
    build: {
      outDir: resolve(options.packageDir, 'esm'),
      ...BROWSER_BUILD_TARGET,
      // 发布目录已由构建流水线统一清理，嵌套 Vite 构建不再各自处理目录。
      emptyOutDir: false,
      sourcemap: true,
      minify: false,
      cssCodeSplit: true,
      // 由使用方处理动态导入的预加载，避免二次打包重复声明 __vitePreload。
      lib: chatEsm ? { entry: resolve(options.srcDir, 'index.ts'), formats: ['es'] } : false,
      rolldownOptions: {
        input: collectLibInputs(options.srcDir),
        external: createLibExternal(options.pkg),
        preserveEntrySignatures: 'strict',
        output: {
          format: 'es',
          ...(chatEsm ? { assetFileNames: 'assets/[name]-[hash][extname]' } : {}),
          preserveModules: true,
          preserveModulesRoot: options.srcDir,
          banner: createBanner(options.pkg),
          entryFileNames: createPreserveModuleFileName(options.srcDir, monorepoRoot),
          chunkFileNames: '_chunks/dep-[hash].js',
        },
      },
    },
    plugins: createSharedPlugins(monorepoRoot, options.generateEntry ?? false),
  };
}

function createDtsConfig(options: LibViteOptions): UserConfig {
  const monorepoRoot = getWorkspaceRoot(options.packageDir);

  return {
    ...createSharedUserConfig(options, monorepoRoot),
    oxc: { ...libOxcConfig, ...libDtsOxcConfig },
    build: {
      outDir: resolve(options.packageDir, 'esm'),
      emptyOutDir: false,
      rolldownOptions: {
        input: collectLibInputs(options.srcDir),
        external: createLibExternal(options.pkg),
        preserveEntrySignatures: 'strict',
        // 声明必须按源码入口完整生成，不能跟随运行时引用关系摇树。
        treeshake: false,
        output: {
          format: 'es',
          preserveModules: true,
          preserveModulesRoot: options.srcDir,
          banner: createBanner(options.pkg),
          entryFileNames: createPreserveModuleFileName(options.srcDir, monorepoRoot),
        },
      },
    },
    plugins: [createComponentStylePlugin(), createLibDtsPlugin(options.srcDir, options.declarationSourcemap ?? true)],
  };
}

function createIifeConfig(options: LibViteOptions): UserConfig {
  const monorepoRoot = getWorkspaceRoot(options.packageDir);
  const packageNameParts = options.pkg.name.split('/');
  const fileName = `${packageNameParts[packageNameParts.length - 1]}.min.js`;

  return {
    ...createSharedUserConfig(options, monorepoRoot),
    build: {
      outDir: resolve(options.packageDir, 'dist'),
      ...BROWSER_BUILD_TARGET,
      emptyOutDir: false,
      sourcemap: true,
      minify: 'oxc',
      cssCodeSplit: false,
      lib: {
        entry: resolve(options.srcDir, 'browser.ts'),
        name: options.iifeGlobalName,
        formats: ['iife'],
        fileName: () => fileName,
      },
      rolldownOptions: {
        external: createIifeExternal(options.iifeExternals),
        output: {
          banner: `${createBanner(options.pkg)}${IIFE_PROCESS_SHIM}`,
          globals: createIifeGlobals(options.iifeGlobals),
        },
      },
    },
    plugins: [createComponentStylePlugin({ iife: true }), createPartAttributePlugin('Component')],
  };
}

function createEsmIifeBuildPlugin(options: LibViteOptions): Plugin {
  let dispatched = false;
  const monorepoRoot = getWorkspaceRoot(options.packageDir);

  function prepareBuild() {
    if (options.pipeline.requireUiBuilt) {
      const uiEsm = resolve(monorepoRoot, LIB_BUILD_PATHS.uiPublish, 'esm/index.d.ts');
      if (!existsSync(uiEsm)) throw new Error('请先 pnpm run build:ui');
    }

    cleanPublishArtifacts(options.packageDir);
    runPrepare(monorepoRoot, { refreshCommonTypes: options.pipeline.refreshCommonTypes ?? true });
  }

  return {
    name: 'lib-esm-iife-build',
    apply: 'build',
    enforce: 'pre',
    config() {
      // Vite 仅接受一个配置；实际的 ESM/IIFE 构建在 buildStart 中顺序执行。
      return { build: { write: false, emptyOutDir: false, rolldownOptions: { input: MULTI_FORMAT_NOOP_ID } } };
    },
    resolveId(id) {
      return id === MULTI_FORMAT_NOOP_ID ? MULTI_FORMAT_NOOP_ID : undefined;
    },
    load(id) {
      return id === MULTI_FORMAT_NOOP_ID ? 'export default {}' : undefined;
    },
    async buildStart() {
      if (dispatched) return;
      dispatched = true;

      prepareBuild();

      console.log('[lib-esm-iife-build] esm...');
      await build({ configFile: false, ...createEsmConfig(options) });

      console.log('[lib-esm-iife-build] dts...');
      await build({ configFile: false, ...createDtsConfig(options) });

      console.log('[lib-esm-iife-build] iife...');
      await build({ configFile: false, ...createIifeConfig(options) });

      await runLibPostProcess(options, getWorkspaceRoot(options.packageDir));
    },
  };
}

export function createLibBuildConfig(options: LibViteOptions): UserConfig {
  return {
    root: options.packageDir,
    plugins: [createEsmIifeBuildPlugin(options)],
  };
}
