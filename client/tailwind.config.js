/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#EEF8F1',
          100: '#D6EFE0',
          200: '#AFE0C3',
          300: '#7CCA9E',
          400: '#52B27B',
          500: '#3E9B5F',
          600: '#2F7D4B',
          700: '#25643B',
          800: '#1F4F30',
          900: '#1A4128',
        },
        accent: {
          50: '#FEF7EA',
          100: '#FCE9C7',
          500: '#E8A33D',
          600: '#C98521',
          700: '#9E6415',
        },
        canvas: '#FBFAF6',
        borderWarm: '#E8E5DC',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgb(15 23 42 / 0.06), 0 1px 2px -1px rgb(15 23 42 / 0.04)',
      },
    },
  },
  plugins: [],
};
