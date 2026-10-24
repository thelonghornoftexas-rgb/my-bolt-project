/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        gold: '#f6c463',
        'gold-soft': '#ffdf9e',
        parchment: '#e8d9b0',
        'us-red': '#b31942',
        'us-blue': '#0a3161',
        'us-blue-deep': '#06203f',
      },
      fontFamily: {
        display: ['Playfair Display', 'serif'],
        cinzel: ['Cinzel', 'serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};
