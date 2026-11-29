/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Pretendard Variable"', 'Pretendard', '-apple-system', 'BlinkMacSystemFont', '"Apple SD Gothic Neo"', '"Malgun Gothic"', 'sans-serif'],
      },
      colors: {
        brand: { 50: '#eef6ff', 100: '#d9eaff', 200: '#b9d8fe', 300: '#8bbefc', 400: '#5699f7', 500: '#2f77ef', 600: '#1f5bd6', 700: '#1b48ad', 800: '#1c3f89', 900: '#1c376d' },
        leaf: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 500: '#10b981', 600: '#059669', 700: '#047857' },
      },
    },
  },
  plugins: [],
};
