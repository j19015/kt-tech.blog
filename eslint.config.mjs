// ESLint 9 の flat config（#660）。
// Next.js のおすすめ設定（core-web-vitals）に、Prettier と重なる整形ルールを切る設定を重ねる。
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier/flat';

const config = [
  ...nextVitals,
  prettier,
  {
    rules: {
      // eslint-plugin-react-hooks 7 で増えたルール。localStorage などを読む既存の useEffect が 12 か所引っかかる。
      // 動きは今のままで問題ないので、書き換えるまでは警告にとどめる（#660）。
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  {
    ignores: ['.next/**', '.vercel/**', 'out/**', 'build/**', 'node_modules/**', 'next-env.d.ts'],
  },
];

export default config;
