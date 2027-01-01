import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        harbor: 'var(--ct-harbor)',
        pearl: 'var(--ct-pearl)',
        fog: 'var(--ct-fog)',
        sage: 'var(--ct-sage)',
        brass: 'var(--ct-brass)',
        'b1-dusk': 'var(--ct-b1-dusk)',
        'b2-clay': 'var(--ct-b2-clay)',
        'b3-moss': 'var(--ct-b3-moss)',
        danger: 'var(--ct-danger)',
      },
      fontFamily: {
        display: ['Sora', 'system-ui', 'sans-serif'],
        body: ['Atkinson Hyperlegible', 'system-ui', 'sans-serif'],
      },
    },
  },
} satisfies Config
