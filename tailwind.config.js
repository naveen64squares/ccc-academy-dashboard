/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#f4f6fa',
          100: '#e6ebf2',
          200: '#cdd7e5',
          300: '#a3b4cd',
          400: '#7189ad',
          500: '#4f6992',
          600: '#3d5378',
          700: '#2d3f5e',
          800: '#1b2840',
          900: '#111b2e',
          950: '#0b1220',
        },
        gold: {
          50: '#fdf9ec',
          100: '#faf0cd',
          200: '#f4df97',
          300: '#eec75b',
          400: '#e7af30',
          500: '#d4941a',
          600: '#b67312',
          700: '#915412',
          800: '#784316',
          900: '#653818',
          950: '#3a1c0a',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.04)',
        'card-hover': '0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 4px 10px -6px rgba(15, 23, 42, 0.05)',
        gold: '0 0 0 1px rgba(212, 148, 26, 0.25), 0 12px 28px -12px rgba(212, 148, 26, 0.35)',
      },
    },
  },
  plugins: [],
};
