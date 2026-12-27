/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Cascadia Code', 'monospace'],
      },
      colors: {
        // ComplyFlow executive brand palette — Deep Ocean Teal
        brand: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          300: '#5eead4',
          400: '#14b8a6',
          500: '#0d9488',
          600: '#0f766e',
          700: '#115e59',
          800: '#134e4a',
          900: '#0f3d3a',
          950: '#072422',
        },
        // Warm sage-eucalyptus neutral canvas tokens paired with Deep Ocean Teal
        canvas: {
          DEFAULT: '#e6efed',
          app: '#e9f1ef',
          soft: '#f2f7f6',
          deep: '#dce8e5',
          card: '#fcfefd',
          border: '#c9dad6',
        },
        // Status colors
        ready: '#059669',
        action: '#d97706',
        critical: '#dc2626',
        conflict: '#7c3aed',
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 61, 58, 0.05), 0 6px 16px -4px rgba(15, 61, 58, 0.06)',
        'card-hover': '0 4px 14px -2px rgba(15, 61, 58, 0.08), 0 14px 28px -8px rgba(15, 61, 58, 0.09)',
        elevated: '0 16px 38px -8px rgba(15, 61, 58, 0.14), 0 4px 12px -2px rgba(15, 61, 58, 0.05)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'fade-in': 'fadeIn 0.22s ease-out',
        'slide-up': 'slideUp 0.28s ease-out',
        'slide-left': 'slideLeft 0.24s ease-out',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        slideLeft: {
          '0%': { transform: 'translateX(20px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
