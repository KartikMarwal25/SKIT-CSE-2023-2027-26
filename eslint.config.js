import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

const NODE_GLOBALS = {
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  global: 'readonly',
  globalThis: 'readonly',
  File: 'readonly',
  TextEncoder: 'readonly',
  TextDecoder: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  fetch: 'readonly',
  FormData: 'readonly',
  Blob: 'readonly',
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  structuredClone: 'readonly',
  queueMicrotask: 'readonly',
};

const BROWSER_GLOBALS = {
  console: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  window: 'readonly',
  document: 'readonly',
  navigator: 'readonly',
  fetch: 'readonly',
  FormData: 'readonly',
  Blob: 'readonly',
  File: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  crypto: 'readonly',
  localStorage: 'readonly',
  sessionStorage: 'readonly',
  IntersectionObserver: 'readonly',
  MutationObserver: 'readonly',
  ResizeObserver: 'readonly',
  requestAnimationFrame: 'readonly',
  cancelAnimationFrame: 'readonly',
  performance: 'readonly',
  WebSocket: 'readonly',
  HTMLElement: 'readonly',
  AbortController: 'readonly',
  AbortSignal: 'readonly',
};

const COMMONJS_GLOBALS = {
  require: 'readonly',
  module: 'readonly',
  exports: 'readonly',
  __dirname: 'readonly',
  __filename: 'readonly',
};

const MOCHA_GLOBALS = {
  describe: 'readonly',
  it: 'readonly',
  before: 'readonly',
  beforeEach: 'readonly',
  after: 'readonly',
  afterEach: 'readonly',
};

export default [
  js.configs.recommended,

  // Generated files and dependencies
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'contracts/cache/**',
      'contracts/artifacts/**',
      'contracts/typechain-types/**',
      'contracts/deployments/**',
      'weekly-work/**',
    ],
  },

  // General JavaScript configuration
  {
    files: ['**/*.js', '**/*.jsx'],

    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',

      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },

    rules: {
      'no-var': 'error',

      eqeqeq: ['error', 'always', { null: 'ignore' }],

      'no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },

  // Node.js environment
  {
    files: ['**/*.js', '**/*.jsx'],

    ignores: ['apps/web/src/**'],

    languageOptions: {
      globals: NODE_GLOBALS,
    },
  },

  // Architectural restrictions: D3 and D4
  {
    files: [
      'apps/api/src/**/*.js',
      'apps/worker/src/**/*.js',
    ],

    ignores: [
      'apps/api/src/container.js',
      'apps/worker/src/worker.js',
      'apps/api/src/adapters/chain.adapter.js',
      'apps/api/src/repositories/**',
      'apps/api/src/routes/verify.integration.test.js',
    ],

    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'pg',
              message:
                'Only modules under repositories/ (or the composition root) may import pg (rule D3).',
            },
            {
              name: 'ethers',
              message:
                'Only chain.adapter.js may import ethers (rule D4).',
            },
          ],
        },
      ],
    },
  },

  // Explicit exception for lifecycle integration testing.
  // This test requires pg to create an isolated test schema.
  // The ethers restriction remains enforced.
  {
    files: [
      'apps/api/src/services/lifecycleService.test.js',
    ],

    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'ethers',
              message:
                'Only chain.adapter.js may import ethers (rule D4).',
            },
          ],
        },
      ],
    },
  },

  // React / browser environment
  {
    files: [
      'apps/web/src/**/*.jsx',
      'apps/web/src/**/*.js',
    ],

    plugins: {
      react,
      'react-hooks': reactHooks,
    },

    languageOptions: {
      globals: BROWSER_GLOBALS,
    },

    rules: {
      'react/jsx-uses-vars': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'no-console': 'error',
    },
  },

  // Web tests run under Vitest on Node, so `global` exists there
  {
    files: ['apps/web/src/**/*.test.{js,jsx}'],

    languageOptions: {
      globals: { global: 'readonly' },
    },
  },

  // Hardhat / CommonJS
  {
    files: ['contracts/**/*.js'],

    languageOptions: {
      sourceType: 'commonjs',

      globals: COMMONJS_GLOBALS,
    },
  },

  // Mocha tests
  {
    files: ['contracts/test/**/*.js'],

    languageOptions: {
      globals: MOCHA_GLOBALS,
    },
  },
];