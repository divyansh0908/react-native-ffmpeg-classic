// Shared lint policy for authored TypeScript, React Native example code and JS tooling.
// The CLI resolves plugins from example/node_modules, installed by npm ci --prefix example.
module.exports = {
  root: true,
  env: { es2022: true },
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  extends: ['eslint:recommended'],
  reportUnusedDisableDirectives: true,
  ignorePatterns: [
    '**/node_modules/**',
    '**/build/**',
    '**/.work/**',
    '**/prebuilt/**',
    '**/Pods/**',
    'dist/**',
    'ci-artifacts/**',
    '.turbo/**',
  ],
  rules: {
    eqeqeq: ['error', 'always', { null: 'ignore' }],
    'no-var': 'error',
    'prefer-const': 'error',
    'no-shadow': 'error',
    'no-use-before-define': ['error', { functions: false }],
    'no-debugger': 'error',
    'no-eval': 'error',
    'no-implied-eval': 'error',
    'no-new-func': 'error',
    'no-duplicate-imports': ['error', { includeExports: false }],
    'no-multiple-empty-lines': ['error', { max: 1, maxBOF: 0, maxEOF: 0 }],
    quotes: [
      'error',
      'single',
      { avoidEscape: true, allowTemplateLiterals: true },
    ],
    semi: ['error', 'always'],
    'eol-last': ['error', 'always'],
    'no-trailing-spaces': 'error',
    'no-restricted-syntax': [
      'error',
      {
        selector:
          'Program > :not(ImportDeclaration):not(ExpressionStatement[directive]) ~ ImportDeclaration',
        message: 'Keep static imports at the top of the module.',
      },
      {
        selector:
          'JSXExpressionContainer ConditionalExpression ConditionalExpression',
        message:
          'Use early returns or a separate component instead of nested JSX ternaries.',
      },
    ],
  },
  overrides: [
    {
      files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
      env: { node: true },
    },
    {
      files: ['docs/docs.js'],
      env: { browser: true, node: false },
      globals: { docsIndex: 'readonly' },
    },
    {
      files: ['**/*.ts', '**/*.tsx'],
      parser: require.resolve('@typescript-eslint/parser', {
        paths: [__dirname + '/example'],
      }),
      plugins: ['@typescript-eslint'],
      rules: {
        'no-undef': 'off', // TypeScript resolves names, including Codegen type-only declarations.
        'no-unused-vars': 'off',
        'no-shadow': 'off',
        'no-use-before-define': 'off',
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          {
            argsIgnorePattern: '^_',
            varsIgnorePattern: '^_',
            destructuredArrayIgnorePattern: '^_',
          },
        ],
        '@typescript-eslint/no-shadow': 'error',
        '@typescript-eslint/no-use-before-define': [
          'error',
          { functions: false, typedefs: false, ignoreTypeReferences: true },
        ],
      },
    },
    {
      files: ['packages/*/src/**/*.ts'],
      rules: { 'no-console': 'error' },
    },
    {
      files: ['example/**/*.{ts,tsx,js}'],
      env: { node: true, jest: true },
      plugins: ['react', 'react-hooks', 'react-native', '@react-native'],
      settings: { react: { version: '19.3' } },
      parserOptions: { ecmaFeatures: { jsx: true } },
      rules: {
        'react/jsx-uses-react': 'error',
        'react/jsx-uses-vars': 'error',
        'react/jsx-no-duplicate-props': 'error',
        'react-native/no-unused-styles': 'error',
        '@react-native/no-deep-imports': 'error',
        'react/jsx-sort-props': ['error', { ignoreCase: true }],
        'react/jsx-max-depth': ['error', { max: 7 }],
        'react/no-unstable-nested-components': 'error',
        'react-hooks/rules-of-hooks': 'error',
        'react-hooks/exhaustive-deps': 'error',
      },
    },
    {
      files: ['packages/*/src/Native*.ts'],
      rules: {
        // Codegen contracts retain separate type-only and runtime React Native imports.
        'no-duplicate-imports': 'off',
      },
    },
  ],
};
