/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        darkBg: "#090d16", // cyber midnight
        panelBg: "rgba(13, 20, 35, 0.75)", // glassmorphism card base
        primaryGreen: "#00a884", // emerald green online presence
        accentBlue: "#007aff", // telegram style blue accents
        messageSent: "#005c4b", // deep messaging green bubble
        messageRecv: "#1f2c34", // dark bubble received
        sidebarHover: "#182235", // smooth transition panel items
        activeChat: "#202d44", // highlighted conversation
      },
      fontFamily: {
        sans: ['Inter', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
        neonBlue: '0 0 15px rgba(0, 122, 255, 0.5)',
        neonGreen: '0 0 15px rgba(0, 168, 132, 0.5)',
      },
      backdropBlur: {
        glass: '16px',
      }
    },
  },
  plugins: [],
}
