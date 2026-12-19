import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*/*'],
              message: 'Import from the feature barrel (@/features/<domain>) instead of internal files.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/**/*', 'src/components/**/*', 'src/app/(auth)/**/*', 'src/app/(dashboard)/**/*'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*/*'],
              message: 'Import from the feature barrel (@/features/<domain>) instead of internal files.',
            },
            {
              group: ['@/server/*', '@/server/**'],
              message: 'UI/client layers must not import server modules directly.',
            },
            {
              group: ['mongoose', 'mongoose/*'],
              message: 'UI/client layers must not import Mongoose directly.',
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
