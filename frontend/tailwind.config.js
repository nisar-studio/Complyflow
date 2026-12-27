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
        // ComplyFlow executive brand palette — Rich Deep Pine-Teal
        brand: {
          50: '#eef7f6',
          100: '#d4ece9',
          200: '#a9d9d3',
          300: '#72bfb7',
          400: '#359b92',
          500: '#0f766e',
          600: '#0b5f59',
          700: '#094d48',
          800: '#083f3b',
          900: '#06322f',
          950: '#031d1b',
        },
        // Warm cream / sand-linen neutral canvas tokens
        canvas: {
          DEFAULT: '#f1eee7',
          app: '#efeae1',
          soft: '#f8f5ef',
          deep: '#e6dfd3',
          card: '#fffdf9',
          border: '#d6cec0',
        },
        // Status colors
        ready: '#059669',
        action: '#d97706',
        critical: '#dc2626',
        conflict: '#7c3aed',
      },
      boxShadow: {
        card: '0 1px 2px rgba(32, 28, 22, 0.05), 0 6px 16px -4px rgba(11, 95, 89, 0.06)',
        'card-hover': '0 4px 14px -2px rgba(32, 28, 22, 0.08), 0 14px 28px -8px rgba(11, 95, 89, 0.10)',
        elevated: '0 18px 40px -8px rgba(24, 34, 31, 0.14), 0 4px 12px -2px rgba(32, 28, 22, 0.05)',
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
