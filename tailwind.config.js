/** @type {import('tailwindcss').Config} */
// Carbon & Amber design tokens: colors come from CSS custom properties defined in
// src/app/globals.css (dark by default, [data-theme="light"] alternative), so every
// utility (bg-surface, text-ink-2, border-metal/30…) follows the active theme.
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`

module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: token('bg'),
        surface: token('surface'),
        raised: token('raised'),
        metal: token('metal'),
        ink: {
          DEFAULT: token('ink'),
          2: token('ink-2'),
          3: token('ink-3'),
        },
        amber: {
          DEFAULT: token('accent'),
          soft: token('accent-2'),
          ink: token('accent-ink'),
          on: token('on-accent'),
        },
        ok: { DEFAULT: token('ok'), ink: token('ok-ink') },
        crit: { DEFAULT: token('crit'), ink: token('crit-ink') },
        warn: { DEFAULT: token('warn'), ink: token('warn-ink') },
      },
      fontFamily: {
        sans: ['var(--font-archivo)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        panel: '20px',
        card: '14px',
        ctrl: '10px',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
}
