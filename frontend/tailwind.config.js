/** @type {import('tailwindcss').Config} */
// CINEMATIQ design tokens — "Ember & Ink".
// The whole palette lives here: change these values to re-theme the site.
export default {
    content: ["./index.html", "./src/**/*.{js,jsx}"],
    theme: {
        extend: {
            colors: {
                // The frame and the top bar
                ember: { DEFAULT: '#F04E1F', hi: '#FF6A3D', deep: '#8F2408' },
                // Your taste: likes, For You, match strength
                lime: { DEFAULT: '#D6FF3D', hi: '#E4FF73', deep: '#5C7300' },
                ink: '#0B0907',
                panel: { DEFAULT: '#171412', hi: '#221E1B' },
                cream: '#F4EDE2',
                mute: '#A39A8F',
            },
            fontFamily: {
                sans: ['Archivo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
            },
            keyframes: {
                shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
            },
            animation: { shimmer: 'shimmer 1.8s linear infinite' },
        },
    },
    plugins: [],
}
