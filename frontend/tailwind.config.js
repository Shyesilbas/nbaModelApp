/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: 'var(--color-primary)',
          hover: 'var(--color-primary-hover)',
        },
        background: {
          page: 'var(--color-bg-page)',
          media: 'var(--color-bg-media)',
          primary: 'var(--color-bg-primary)',
          secondary: 'var(--color-bg-secondary)',
          tertiary: 'var(--color-bg-tertiary)',
        },
        text: {
          primary: 'var(--color-text-primary)',
          secondary: 'var(--color-text-secondary)',
          tertiary: 'var(--color-text-tertiary)',
          muted: 'var(--color-text-muted)',
          link: 'var(--color-text-link)',
          linkHover: 'var(--color-text-link-hover)',
          inverse: 'var(--color-text-on-primary)',
        },
        accent: {
          blue: {
            DEFAULT: 'var(--color-accent-blue)',
            50: 'var(--color-accent-blue-50)',
            800: 'var(--color-accent-blue-800)',
          },
        },
        border: {
          DEFAULT: 'var(--color-border)',
          light: 'var(--color-border-light)',
          focus: 'var(--color-border-focus)',
        },
        'card-border-hover': 'var(--color-border-hover)',
        status: Object.fromEntries(
          ['success', 'error', 'warning', 'info'].map((s) => [
            s,
            {
              DEFAULT: `var(--color-status-${s})`,
              bg: `var(--color-status-${s}-bg)`,
              text: `var(--color-status-${s}-text)`,
              border: `var(--color-status-${s}-border)`,
            },
          ])
        ),
      },
      borderRadius: {
        sm: '7px',
        DEFAULT: '10px',
        md: '14px',
        full: '9999px',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      // Premium scale: 15px UI text, 13px captions, display sizes with negative tracking built in.
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.125rem' }],
        sm: ['0.9375rem', { lineHeight: '1.375rem' }],
        base: ['1rem', { lineHeight: '1.625rem' }],
        lg: ['1.125rem', { lineHeight: '1.75rem', letterSpacing: '-0.005em' }],
        xl: ['1.3125rem', { lineHeight: '1.875rem', letterSpacing: '-0.01em' }],
        '2xl': ['1.625rem', { lineHeight: '2.125rem', letterSpacing: '-0.015em' }],
        '3xl': ['2.25rem', { lineHeight: '2.625rem', letterSpacing: '-0.02em' }],
        '4xl': ['2.875rem', { lineHeight: '3.25rem', letterSpacing: '-0.025em' }],
      },
      // shadow-sm is flat in both themes (cards separate by tone); hover and floating surfaces use shadow-md.
      boxShadow: {
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
      },
      maxWidth: {
        shell: '1200px',
      },
      zIndex: {
        sticky: '10',
        // A section header pinned under the site header: above sticky table columns, below the site header.
        pinned: '20',
        header: '30',
        dropdown: '50',
        modal: '100',
        tooltip: '1000',
      },
    },
  },
  plugins: [],
}
