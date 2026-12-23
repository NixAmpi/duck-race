/** @type {import('tailwindcss').Config} */
/*
 * Duck Race design tokens. Components use these names, not raw values.
 *   navy / ink   deep water and text        ocean / lagoon  primary blues and teals
 *   turquoise    highlights on water        sun             the one warm accent: start, winner, focus on dark
 *   mist         quiet surfaces             coral           destructive and focus on light
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        display: ['Fredoka', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        num: ['"Space Grotesk"', 'ui-monospace', 'monospace'],
      },
      colors: {
        navy: { DEFAULT: '#071d26', 800: '#0a2029', 700: '#0f2c38' },
        ink: { DEFAULT: '#0e2a32', soft: '#46636b' },
        ocean: { DEFAULT: '#1f6f9c', light: '#4fa3d1' },
        lagoon: {
          50: '#eefbfb', 100: '#d3f4f4', 200: '#abe8ea', 300: '#72d5da', 400: '#34b9c2',
          500: '#189ca7', 600: '#127d89', 700: '#13656f', 800: '#164f59', 900: '#123f49', 950: '#07262f',
        },
        turquoise: '#56c3cf',
        sun: { DEFAULT: '#ffd23f', light: '#ffe68a', dark: '#e8ac12' },
        coral: { DEFAULT: '#ff5a36', dark: '#c93412' },
        mist: { DEFAULT: '#eef4f3', light: '#f4f8f8', dark: '#e2edec', line: '#c3d1d2' },
        medal: { gold: '#f2bd1d', silver: '#bccbd1', bronze: '#d98d55' },
      },
      borderRadius: {
        // Two radii do nearly everything: controls (xl) and panels (2xl).
        xl: '0.75rem',
        '2xl': '1rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(14,42,50,.04)',
        lift: '0 10px 30px -18px rgba(14,42,50,.6)',
        hud: '0 10px 28px -14px rgba(0,0,0,.6)',
        glass: '0 10px 32px -10px rgba(7,38,47,.35)',
      },
      transitionTimingFunction: {
        // Matches the Framer presets in src/lib/motion.ts.
        out: 'cubic-bezier(.22,1,.36,1)',
        inout: 'cubic-bezier(.65,0,.35,1)',
      },
      transitionDuration: { fast: '120ms', base: '200ms', slow: '320ms' },
    },
  },
  plugins: [],
};
