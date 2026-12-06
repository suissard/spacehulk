import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'legacy',
      'node_modules',
      'server/bin',
      'server/pb_data',
      'server/pb_hooks/lib/economy.cjs',
      'server/tests',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  // Hooks PocketBase (runtime goja) — hors bundle généré economy.cjs
  {
    extends: [js.configs.recommended],
    files: ['server/pb_hooks/**/*.js', 'server/pb_hooks/lib/server.cjs', 'server/pb_hooks/lib/admin.cjs'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'script',
      globals: {
        __hooks: 'readonly',
        require: 'readonly',
        module: 'readonly',
        exports: 'readonly',
        console: 'readonly',
        routerAdd: 'readonly',
        cronAdd: 'readonly',
        onBootstrap: 'readonly',
        onRecordsListRequest: 'readonly',
        onRecordViewRequest: 'readonly',
        onRecordCreateRequest: 'readonly',
        onRecordUpdateRequest: 'readonly',
        onRecordDeleteRequest: 'readonly',
        $apis: 'readonly',
        $app: 'readonly',
        $os: 'readonly',
        $security: 'readonly',
        Record: 'readonly',
        DynamicModel: 'readonly',
        arrayOf: 'readonly',
        BadRequestError: 'readonly',
        UnauthorizedError: 'readonly',
        ForbiddenError: 'readonly',
        NotFoundError: 'readonly',
        Command: 'readonly',
        Context: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },
  // Migrations PocketBase (runtime goja)
  {
    extends: [js.configs.recommended],
    files: ['server/pb_migrations/*.js'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'script',
      globals: {
        console: 'readonly',
        migrate: 'readonly',
        Collection: 'readonly',
        TextField: 'readonly',
        NumberField: 'readonly',
        BoolField: 'readonly',
        SelectField: 'readonly',
        JSONField: 'readonly',
        RelationField: 'readonly',
        AutodateField: 'readonly',
        DateField: 'readonly',
        EmailField: 'readonly',
        URLField: 'readonly',
        EditorField: 'readonly',
        FileField: 'readonly',
        GeoPointField: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },
);
