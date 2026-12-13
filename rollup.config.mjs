/* eslint-disable no-process-env */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import esbuild from 'rollup-plugin-esbuild';
import html from 'rollup-plugin-html';
import json from 'rollup-plugin-json';
import { visualizer } from 'rollup-plugin-visualizer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const createPlugins = () => [
  html({
    include: '**/*.html'
  }),
  commonjs({
    // if true then uses of `global` won't be dealt with by this plugin
    ignoreGlobal: false, // Default: false

    /*
     * non-CommonJS modules will be ignored, but you can also
     * specifically include/exclude them
     */
    include: ['./index.js', 'node_modules/**'], // Default: undefined

    // if false then skip sourceMap generation for each module
    sourceMap: false // Default: true
  }),
  resolve({
    preferBuiltins: true
  }),
  esbuild({
    minify: process.env.BUILD === 'production',
    target: 'esnext',
    tsconfig: path.join(__dirname, 'tsconfig.json')
  }),
  json()
];

const mainConfig = {
  input: 'src/optimize-image-on-the-client-side.ts',
  output: [
    {
      file: './dist/optimize-image-on-the-client-side.js',
      format: 'umd',
      name: 'sitelint'
    },
    {
      file: './dist/optimize-image-on-the-client-side.mjs',
      format: 'es'
    }
  ],
  plugins: createPlugins()
};

const coreConfig = {
  input: 'src/core/index.ts',
  output: [
    {
      file: './dist/core/optimize-image-core.js',
      format: 'umd',
      name: 'sitelintOptimizeImageCore'
    },
    {
      file: './dist/core/optimize-image-core.mjs',
      format: 'es'
    }
  ],
  plugins: createPlugins()
};

if (process.env.BUILD === 'development') {
  mainConfig.plugins.push(visualizer({
    filename: './stats/stats.html'
  }));
}

export default [mainConfig, coreConfig];
