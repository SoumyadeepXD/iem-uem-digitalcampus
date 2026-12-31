import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'night-slate': 'var(--ct-night-slate)',
        'plate-white': 'var(--ct-plate-white)',
        'b1-blue': 'var(--ct-b1-blue)',
        'b2-coral': 'var(--ct-b2-coral)',
        'b3-saffron': 'var(--ct-b3-saffron)',
        'route-teal': 'var(--ct-route-teal)',
        'muted-dark': 'var(--ct-muted-dark)',
        'muted-light': 'var(--ct-muted-light)',
        danger: 'var(--ct-danger)',
      },
      fontFamily: {
        display: ['Barlow', 'system-ui', 'sans-serif'],
        body: ['Atkinson Hyperlegible', 'system-ui', 'sans-serif'],
      },
    },
  },
} satisfies Config
