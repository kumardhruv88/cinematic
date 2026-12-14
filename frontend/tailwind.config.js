/** @type {import('tailwindcss').Config} */
// CINEMATIQ design tokens — "Lagoon & Night": bright teal brand with white type, neutral black panels, lime accent.
// (The brand token keeps the name `ember` so class names stay stable.)
// The whole palette lives here: change these values to re-theme the site.
export default {
    content: ["./index.html", "./src/**/*.{js,jsx}"],
    theme: {
        extend: {
            colors: {
                // The frame and the top bar
                ember: { DEFAULT: '#0F8A94', hi: '#16A6B1', deep: '#075158' },
                // Your taste: likes, For You, match strength
                lime: { DEFAULT: '#D6FF3D', hi: '#E4FF73', deep: '#5C7300' },
                ink: '#0A0B0C',
                panel: { DEFAULT: '#151718', hi: '#202325' },
                cream: '#F4F7F6',
                mute: '#9AA4A6',
                // The intro screen's original colours
                accent: { purple: '#7C3AED', cyan: '#06B6D4' },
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
