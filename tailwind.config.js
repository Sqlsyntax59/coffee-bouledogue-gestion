/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bd: {
          violet: '#7c3aed',
          lime: '#84cc16',
          gold: '#f59e0b',
          dark: '#15132b',
          darker: '#0d0b1e',
          card: '#1e1b2e',
        },
      },
    },
  },
  plugins: [],
}
