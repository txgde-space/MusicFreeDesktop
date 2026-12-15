import webpack, { type Configuration } from 'webpack';
import path from 'path';

import { rules } from './webpack.rules';
import { plugins } from './webpack.plugins';

export const mainConfig: Configuration = {
    /**
     * This is the main entry point for your application, it's the first file
     * that runs in the main process.
     */
    entry: {
        index: ['./config/linux-display.cjs', './src/main/index.ts', './config/linux-layers.ts'],
        requestForwarderWorker: './src/infra/requestForwarder/worker.ts',
    },
    output: {
        filename: '[name].js',
    },
    // Put your normal webpack config below here
    module: {
        rules,
    },
    plugins: [
        ...plugins,
        // Only the upstream window factory should see the Wayland constructor.
        new webpack.NormalModuleReplacementPlugin(/^electron$/, (request) => {
            if (
                request.contextInfo.issuer ===
                path.resolve(__dirname, '../src/main/core/windowManager.ts')
            ) {
                request.request = path.resolve(__dirname, 'linux-window.ts');
                // Electron is external. Webpack checks the original dependency before resolving aliases.
                for (const dependency of request.dependencies) {
                    if ('request' in dependency) dependency.request = request.request;
                }
            }
        }),
    ],
    // taglib-wasm 按相对自身的路径加载 .wasm：不打包，首次写标签时 require（Electron 40 支持 require ESM）
    externals: ['sharp', 'better-sqlite3', 'taglib-wasm'],
    resolve: {
        extensions: ['.js', '.ts', '.jsx', '.tsx', '.css', '.json', '.node'],
        // music-metadata 等纯 ESM 包的 exports 只有 import 条件，
        // 而 electron-main + commonjs2 输出默认只匹配 require 条件，
        // 需要显式加入 import 才能正确解析这类包。
        conditionNames: ['node', 'import', 'require', 'default'],
        alias: {
            '@infra/windowDrag/main$': path.join(__dirname, 'linux-window-drag.ts'),
            '@main': path.join(__dirname, '../src/main'),
            '@infra': path.join(__dirname, '../src/infra'),
            '@common': path.join(__dirname, '../src/common'),
            '@appTypes': path.join(__dirname, '../src/types'),
        },
    },
};
