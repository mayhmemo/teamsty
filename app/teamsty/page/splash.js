"use strict";
// The Teamsty rabbit over the Teams loading logo (.logo-wrapper >
// .logo-container): it bites a carrot three times, chews happily, swallows the
// rest and licks its closed lips. A small 2D rig: swap-in mouths and layers
// (cavity and lower lip behind, carrot and tongue in the middle, upper lip and
// teeth in front) with clip paths, so nothing crosses the lips. The Teams
// layers are only hidden, never removed: Teams' own script may use them.
// Built with createElementNS (Trusted Types forbid innerHTML); every class,
// id and keyframe is prefixed so the Teams CSS cannot touch it.
// Art: "Rabbit face" (Flat) from Microsoft Fluent Emoji (MIT, see
// app/teamsty/THIRD_PARTY_NOTICES.md), reworked.
const { own } = require("./own");

const SVG_NS = "http://www.w3.org/2000/svg";
const STYLE_ID = "teamsty-splash-style";

const SKIN = "#CDC4D6";
const INK = "#1C1C1C";
const CARROT = "#FF9F2E";
const H = "M27.4502 21.89C27.4502 21.44 27.4102 20.99 27.3302 20.56C27.0702 18.83 26.2802 15.74 23.8402 13.24C23.2902 12.67 22.7102 12.2 22.1202 11.81L23.3402 5.2C23.6402 3.54 22.3602 2 20.6702 2C19.1702 2 17.9602 3.21 17.9602 4.71V10.11C16.6402 9.85 15.7302 9.89 15.7302 9.89C15.7302 9.89 15.0302 9.85 13.9702 10.02V4.71C13.9702 3.21 12.7602 2 11.2602 2C9.56024 2 8.28023 3.54 8.59023 5.2L9.76023 11.54C9.03023 11.98 8.30023 12.54 7.61023 13.24C5.18023 15.74 4.38023 18.82 4.12023 20.56C4.04023 21 4.00023 21.44 3.99023 21.9C3.99023 21.91 3.99023 21.92 3.99023 21.92C3.99023 24.8 5.66023 27.28 8.07023 28.47C8.07023 28.47 10.6902 30 15.7102 30C20.7402 30 23.3502 28.47 23.3502 28.47C25.7702 27.28 27.4302 24.8 27.4302 21.92C27.4502 21.92 27.4502 21.91 27.4502 21.89Z";
const OPEN_CAVITY = "M14.0 23.95Q15.96 23.3 17.95 23.95Q18.25 27.5 15.96 27.65Q13.7 27.5 14.0 23.95Z";

// [tag, attributes, ...children]
const ART = [
  "svg", { class: "teamsty-splash", viewBox: "0 0 32 32", fill: "none", "aria-hidden": "true", focusable: "false" },
  ["defs", {},
    ["clipPath", { id: "teamsty-splash-ear-l" }, ["path", { d: "M8 0H14V10H8Z" }]],
    ["clipPath", { id: "teamsty-splash-ear-r" }, ["path", { d: "M17.95 0H24V10H17.95Z" }]],
    ["clipPath", { id: "teamsty-splash-head" }, ["path", { d: "M0 13L9 12Q16 7.9 23 12L32 13V32H0Z" }]],
    ["clipPath", { id: "teamsty-splash-eaten" }, ["rect", { class: "tsy-eaten", x: "0", y: "-5", width: "30", height: "10" }]],
    ["clipPath", { id: "teamsty-splash-mouth" }, ["path", { d: OPEN_CAVITY }], ["rect", { x: "17.9", y: "18", width: "14", height: "14" }]],
    ["clipPath", { id: "teamsty-splash-lick" }, ["path", { d: "M8 23.52H12.48C12.48 24.48 13.26 25.26 14.22 25.26C15.18 25.26 15.96 24.48 15.96 23.52C15.96 24.48 16.74 25.26 17.71 25.26C18.67 25.26 19.45 24.48 19.45 23.52H24V31H8Z" }]],
  ],
  ["g", { class: "tsy-body" },
    // Each ear is its own piece (the emoji ear, lengthened into the head) and
    // sits behind the head, so its base never shows when it swings.
    ["g", { class: "tsy-ear-l" }, ["g", { "clip-path": "url(#teamsty-splash-ear-l)" }, ["path", { d: H, fill: SKIN }]], ["path", { d: "M9.48 9.8L10.2 14.5H13.9V9.8Z", fill: SKIN }], ["path", { d: "M11.1298 10.78C11.1898 11.1 11.4598 11.33 11.7898 11.33C12.1698 11.33 12.4698 11.02 12.4698 10.66V4.74C12.4698 4.07 11.9098 3.5 11.2398 3.5C10.7498 3.5 10.4498 3.77 10.3098 3.93C10.1798 4.09 9.95984 4.44 10.0498 4.93L11.1298 10.78Z", fill: "#FF8687" }]],
    ["g", { class: "tsy-ear-r" }, ["g", { "clip-path": "url(#teamsty-splash-ear-r)" }, ["path", { d: H, fill: SKIN }]], ["path", { d: "M18 9.8V14.5H21.7L22.45 9.8Z", fill: SKIN }], ["path", { d: "M19.4498 4.74V10.65C19.4498 11.02 19.7498 11.33 20.1298 11.33C20.4498 11.33 20.7298 11.1 20.7898 10.78L21.8698 4.94C21.9598 4.45 21.7498 4.1 21.6098 3.94C21.4698 3.78 21.1698 3.5 20.6798 3.5C19.9998 3.5 19.4498 4.07 19.4498 4.74Z", fill: "#FF8687" }]],
    ["g", { "clip-path": "url(#teamsty-splash-head)" }, ["path", { d: H, fill: SKIN }]],
    ["path", { d: "M2.50013 21C2.22399 21 2.00013 21.2239 2.00013 21.5C2.00013 21.7761 2.22399 22 2.50013 22H9.50013C9.77627 22 10.0001 21.7761 10.0001 21.5C10.0001 21.2239 9.77627 21 9.50013 21H2.50013Z", fill: "#B4ACBC" }],
    ["path", { d: "M9.63749 23.9808C9.90301 23.9049 10.0568 23.6282 9.98089 23.3626C9.90503 23.0971 9.62829 22.9434 9.36277 23.0192L2.36277 25.0192C2.09725 25.0951 1.9435 25.3718 2.01937 25.6374C2.09523 25.9029 2.37197 26.0566 2.63749 25.9808L9.63749 23.9808Z", fill: "#B4ACBC" }],
    ["path", { d: "M22.0001 21.5C22.0001 21.2239 22.224 21 22.5001 21H29.5001C29.7763 21 30.0001 21.2239 30.0001 21.5C30.0001 21.7761 29.7763 22 29.5001 22H22.5001C22.224 22 22.0001 21.7761 22.0001 21.5Z", fill: "#B4ACBC" }],
    ["path", { d: "M22.6375 23.0192C22.372 22.9434 22.0952 23.0971 22.0194 23.3626C21.9435 23.6282 22.0973 23.9049 22.3628 23.9808L29.3628 25.9808C29.6283 26.0566 29.905 25.9029 29.9809 25.6374C30.0568 25.3718 29.903 25.0951 29.6375 25.0192L22.6375 23.0192Z", fill: "#B4ACBC" }],
    ["path", { d: "M15.5198 22.81L14.5798 22.04C14.4298 21.91 14.3398 21.73 14.3398 21.53C14.3398 21.17 14.6398 20.87 14.9998 20.87H16.9198C17.2798 20.87 17.5798 21.17 17.5798 21.53C17.5798 21.73 17.4898 21.91 17.3398 22.04L16.3998 22.81C16.1398 23.02 15.7698 23.02 15.5198 22.81Z", fill: "#CA0B4A" }],
    // Closed mouth; the lick tongue sits behind the smile and shows only below the lip line.
    ["g", { class: "tsy-m-closed" }, ["g", { "clip-path": "url(#teamsty-splash-lick)" }, ["g", { class: "tsy-tongue" },
      ["path", { d: "M-1 -1V1C-1 2.35 1 2.35 1 1V-1Z", fill: "#FF6F91" }],
      ["path", { d: "M0 .1V1.45", stroke: "#E0476D", "stroke-width": ".28", "stroke-linecap": "round" }],
    ]]],
    ["g", { class: "tsy-m-closed" }, ["path", { d: "M12.48 23.02C12.7561 23.02 12.98 23.2439 12.98 23.52C12.98 24.2039 13.5361 24.76 14.22 24.76C14.9038 24.76 15.46 24.2039 15.46 23.52C15.46 23.2439 15.6838 23.02 15.96 23.02L15.965 23.02L15.97 23.02C16.2461 23.02 16.47 23.2439 16.47 23.52C16.47 24.2039 17.0261 24.76 17.71 24.76C18.3938 24.76 18.95 24.2039 18.95 23.52C18.95 23.2439 19.1738 23.02 19.45 23.02C19.7261 23.02 19.95 23.2439 19.95 23.52C19.95 24.7562 18.9461 25.76 17.71 25.76C17.0051 25.76 16.3757 25.4336 15.965 24.9238C15.5542 25.4336 14.9249 25.76 14.22 25.76C12.9838 25.76 11.98 24.7562 11.98 23.52C11.98 23.2439 12.2038 23.02 12.48 23.02Z", fill: INK }]],
    // Biting mouth: cavity and lower lip behind, carrot in the middle, upper lip and teeth in front.
    ["g", { class: "tsy-m-open" },
      ["path", { d: OPEN_CAVITY, fill: "#5A1A2C" }],
      ["ellipse", { cx: "15.96", cy: "26.9", rx: "1.25", ry: ".55", fill: "#E0476D" }],
      ["path", { d: "M17.95 23.95Q18.25 27.5 15.96 27.65Q13.7 27.5 14.0 23.95", stroke: INK, "stroke-width": ".6", "stroke-linejoin": "round" }],
    ],
    ["g", { class: "tsy-carrot-all", "clip-path": "url(#teamsty-splash-mouth)" }, ["g", { class: "tsy-carrot" }, ["g", { "clip-path": "url(#teamsty-splash-eaten)" },
      ["path", { d: "M0 0L7.1-1.55Q8 -1.6 8 -.75Q8 .05 7.15 .25Z", fill: CARROT }],
      ["path", { d: "M2.2 -.35L2.5 .05M4.2 -.8L4.5 -.3M6 -1.2L6.3 -.6", stroke: "#D9731A", "stroke-width": ".3", "stroke-linecap": "round" }],
      ["g", { class: "tsy-leaves" }, ["path", { d: "M7.7 -1.1Q8.6 -3.3 9.9 -3.2Q8.9 -2 8.2 -.9ZM7.9 -.7Q10.2 -1.9 11 -.9Q9.5 -.5 8.1 -.4ZM7.4 -1.2Q7.2 -3.6 8.3 -4.3Q8.3 -2.5 7.8 -1.2Z", fill: "#5FB236" }]],
    ]]],
    ["g", { class: "tsy-m-open" },
      ["path", { d: "M14.0 23.95Q15.96 23.3 17.95 23.95", stroke: INK, "stroke-width": ".65", "stroke-linecap": "round" }],
      ["path", { d: "M15.25 23.62H16.67V24.55Q16.67 24.8 16.42 24.8H15.5Q15.25 24.8 15.25 24.55Z", fill: "#F4F4F4" }],
      ["path", { d: "M15.96 23.6V24.8", stroke: "#C9C2D1", "stroke-width": ".12" }],
    ],
    ["g", { class: "tsy-crumbs" },
      ["circle", { cx: "19.2", cy: "25.9", r: ".42", fill: CARROT }],
      ["circle", { cx: "20.3", cy: "26.4", r: ".32", fill: CARROT }],
      ["circle", { cx: "18.7", cy: "26.9", r: ".28", fill: CARROT }],
    ],
    ["g", { class: "tsy-eyes-open" }, ["path", { class: "tsy-eye", d: "M11 17.9687C11 17.4165 11.4477 16.9688 12 16.9688C12.5523 16.9688 13 17.4165 13 17.9688V18.9688C13 19.521 12.5523 19.9688 12 19.9688C11.4477 19.9688 11 19.521 11 18.9688V17.9687Z", fill: INK }], ["path", { class: "tsy-eye", d: "M19 17.9687C19 17.4165 19.4477 16.9688 20 16.9688C20.5523 16.9688 21 17.4165 21 17.9688V18.9688C21 19.521 20.5523 19.9688 20 19.9688C19.4477 19.9688 19 19.521 19 18.9688V17.9687Z", fill: INK }]],
    ["g", { class: "tsy-eyes-happy" },
      ["path", { d: "M10.9 19.1Q12 17.3 13.1 19.1", stroke: INK, "stroke-width": ".9", "stroke-linecap": "round" }],
      ["path", { d: "M18.9 19.1Q20 17.3 21.1 19.1", stroke: INK, "stroke-width": ".9", "stroke-linecap": "round" }],
    ],
  ],
];

const S = ".teamsty-splash";
const SPLASH_CSS = `
[data-teamsty-splash] > .logo-layer { visibility: hidden !important; }
${S} { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
${S} g, ${S} path, ${S} rect, ${S} circle {
  animation-duration: 4.8s; animation-iteration-count: infinite; animation-timing-function: cubic-bezier(.33, 0, .67, 1);
}
${S} .tsy-body { animation-name: teamsty-splash-body; transform-origin: 16px 29px; }
${S} .tsy-ear-l { animation-name: teamsty-splash-ear-l; transform-origin: 11.6px 12px; }
${S} .tsy-ear-r { animation-name: teamsty-splash-ear-r; transform-origin: 20.3px 12px; }
${S} .tsy-m-closed { animation-name: teamsty-splash-m-closed; animation-timing-function: linear; }
${S} .tsy-m-open { animation-name: teamsty-splash-m-open; animation-timing-function: linear; }
${S} .tsy-eyes-open { animation-name: teamsty-splash-eyes-open; animation-timing-function: linear; }
${S} .tsy-eyes-happy { animation-name: teamsty-splash-eyes-happy; animation-timing-function: linear; }
${S} .tsy-eye { animation-name: teamsty-splash-blink; transform-box: fill-box; transform-origin: center; }
${S} .tsy-carrot { animation-name: teamsty-splash-carrot; }
${S} .tsy-eaten { animation-name: teamsty-splash-eaten; animation-timing-function: linear; }
${S} .tsy-tongue { animation-name: teamsty-splash-tongue; transform-origin: 0 0; }
${S} .tsy-crumbs { animation-name: teamsty-splash-crumbs; animation-timing-function: ease-out; }
${S} .tsy-leaves { animation-name: teamsty-splash-leaves; transform-box: fill-box; transform-origin: center; }
@media (prefers-reduced-motion: reduce) {
  ${S} * { animation: none !important; }
  ${S} .tsy-m-open, ${S} .tsy-eyes-happy, ${S} .tsy-carrot-all, ${S} .tsy-crumbs { opacity: 0; }
}
@keyframes teamsty-splash-m-closed {
  0.000% { opacity:1 }
  11.458% { opacity:1 }
  11.563% { opacity:0 }
  15.625% { opacity:0 }
  15.729% { opacity:1 }
  30.208% { opacity:1 }
  30.312% { opacity:0 }
  34.375% { opacity:0 }
  34.479% { opacity:1 }
  48.958% { opacity:1 }
  49.062% { opacity:0 }
  53.125% { opacity:0 }
  53.229% { opacity:1 }
  100.000% { opacity:1 }
}
@keyframes teamsty-splash-m-open {
  0.000% { opacity:0 }
  11.458% { opacity:0 }
  11.563% { opacity:1 }
  15.625% { opacity:1 }
  15.729% { opacity:0 }
  30.208% { opacity:0 }
  30.312% { opacity:1 }
  34.375% { opacity:1 }
  34.479% { opacity:0 }
  48.958% { opacity:0 }
  49.062% { opacity:1 }
  53.125% { opacity:1 }
  53.229% { opacity:0 }
  100.000% { opacity:0 }
}
@keyframes teamsty-splash-eyes-open {
  0.000% { opacity:1 }
  15.625% { opacity:1 }
  15.729% { opacity:0 }
  28.125% { opacity:0 }
  28.229% { opacity:1 }
  34.375% { opacity:1 }
  34.479% { opacity:0 }
  46.875% { opacity:0 }
  46.979% { opacity:1 }
  53.125% { opacity:1 }
  53.229% { opacity:0 }
  65.625% { opacity:0 }
  65.729% { opacity:1 }
  70.833% { opacity:1 }
  70.938% { opacity:0 }
  86.458% { opacity:0 }
  86.563% { opacity:1 }
  100.000% { opacity:1 }
}
@keyframes teamsty-splash-eyes-happy {
  0.000% { opacity:0 }
  15.625% { opacity:0 }
  15.729% { opacity:1 }
  28.125% { opacity:1 }
  28.229% { opacity:0 }
  34.375% { opacity:0 }
  34.479% { opacity:1 }
  46.875% { opacity:1 }
  46.979% { opacity:0 }
  53.125% { opacity:0 }
  53.229% { opacity:1 }
  65.625% { opacity:1 }
  65.729% { opacity:0 }
  70.833% { opacity:0 }
  70.938% { opacity:1 }
  86.458% { opacity:1 }
  86.563% { opacity:0 }
  100.000% { opacity:0 }
}
@keyframes teamsty-splash-carrot {
  0.000% { transform:translate(25.75px,23.85px) rotate(10deg); opacity:0 }
  8.750% { transform:translate(19.50px,25.05px) rotate(-2deg); opacity:1 }
  10.417% { transform:translate(19.75px,25.05px) rotate(0deg); opacity:1 }
  11.458% { transform:translate(19.75px,25.05px) rotate(0deg); opacity:1 }
  14.167% { transform:translate(17.30px,25.15px) rotate(-1deg); opacity:1 }
  15.625% { transform:translate(17.30px,25.15px) rotate(-1deg); opacity:1 }
  15.729% { transform:translate(17.30px,25.05px) rotate(3deg); opacity:1 }
  18.125% { transform:translate(17.55px,25.05px) rotate(-1deg); opacity:1 }
  20.833% { transform:translate(17.30px,25.05px) rotate(0deg); opacity:1 }
  30.208% { transform:translate(17.30px,25.05px) rotate(0deg); opacity:1 }
  32.917% { transform:translate(14.85px,25.15px) rotate(-1deg); opacity:1 }
  34.375% { transform:translate(14.85px,25.15px) rotate(-1deg); opacity:1 }
  34.479% { transform:translate(14.85px,25.05px) rotate(3deg); opacity:1 }
  36.875% { transform:translate(15.10px,25.05px) rotate(-1deg); opacity:1 }
  39.583% { transform:translate(14.85px,25.05px) rotate(0deg); opacity:1 }
  48.958% { transform:translate(14.85px,25.05px) rotate(0deg); opacity:1 }
  51.667% { transform:translate(6.40px,25.15px) rotate(-1deg); opacity:1 }
  53.125% { transform:translate(6.40px,25.15px) rotate(-1deg); opacity:0 }
  100.000% { transform:translate(25.75px,23.85px) rotate(10deg); opacity:0 }
}
@keyframes teamsty-splash-eaten {
  0.000% { x:0px }
  15.625% { x:0.00px }
  15.729% { x:2.45px }
  34.375% { x:2.45px }
  34.479% { x:4.90px }
  53.125% { x:4.90px }
  53.229% { x:24.90px }
  99.792% { x:20px }
  99.896% { x:0px }
  100.000% { x:0px }
}
@keyframes teamsty-splash-body {
  0.000% { transform:translateY(0) rotate(0) scale(1,1) }
  10.417% { transform:translateY(0) rotate(0deg) scale(1,1) }
  13.958% { transform:translateY(-0.5px) rotate(-3deg) scale(0.98,1.03) }
  15.625% { transform:translateY(0.3px) rotate(2deg) scale(1.05,0.95) }
  18.125% { transform:translateY(0) rotate(0deg) scale(0.99,1.01) }
  21.250% { transform:translateY(0.2px) rotate(0deg) scale(1.02,0.98) }
  24.375% { transform:translateY(0) rotate(0deg) scale(0.99,1.01) }
  28.125% { transform:translateY(0) rotate(0deg) scale(1,1) }
  29.167% { transform:translateY(0) rotate(0deg) scale(1,1) }
  32.708% { transform:translateY(-0.5px) rotate(-3deg) scale(0.98,1.03) }
  34.375% { transform:translateY(0.3px) rotate(2deg) scale(1.05,0.95) }
  36.875% { transform:translateY(0) rotate(0deg) scale(0.99,1.01) }
  40.000% { transform:translateY(0.2px) rotate(0deg) scale(1.02,0.98) }
  43.125% { transform:translateY(0) rotate(0deg) scale(0.99,1.01) }
  46.875% { transform:translateY(0) rotate(0deg) scale(1,1) }
  47.917% { transform:translateY(0) rotate(0deg) scale(1,1) }
  51.458% { transform:translateY(-0.5px) rotate(-3deg) scale(0.98,1.03) }
  53.125% { transform:translateY(0.3px) rotate(2deg) scale(1.05,0.95) }
  55.625% { transform:translateY(0) rotate(0deg) scale(0.99,1.01) }
  58.750% { transform:translateY(0.2px) rotate(0deg) scale(1.02,0.98) }
  61.875% { transform:translateY(0) rotate(0deg) scale(0.99,1.01) }
  65.625% { transform:translateY(0) rotate(0deg) scale(1,1) }
  67.708% { transform:translateY(0) rotate(0deg) scale(1,1) }
  70.833% { transform:translateY(-0.6px) rotate(0deg) scale(0.97,1.04) }
  75.000% { transform:translateY(0) rotate(0deg) scale(1.02,0.98) }
  78.125% { transform:translateY(0) rotate(0deg) scale(1,1) }
  100.000% { transform:translateY(0) rotate(0) scale(1,1) }
}
@keyframes teamsty-splash-ear-l {
  0.000% { transform:rotate(0deg) }
  12.500% { transform:rotate(0deg) }
  15.625% { transform:rotate(-6deg) }
  17.292% { transform:rotate(9deg) }
  20.833% { transform:rotate(-3deg) }
  25.000% { transform:rotate(0deg) }
  31.250% { transform:rotate(0deg) }
  34.375% { transform:rotate(-6deg) }
  36.042% { transform:rotate(9deg) }
  39.583% { transform:rotate(-3deg) }
  43.750% { transform:rotate(0deg) }
  50.000% { transform:rotate(0deg) }
  53.125% { transform:rotate(-6deg) }
  54.792% { transform:rotate(9deg) }
  58.333% { transform:rotate(-3deg) }
  62.500% { transform:rotate(0deg) }
  69.792% { transform:rotate(0deg) }
  73.958% { transform:rotate(-12deg) }
  79.167% { transform:rotate(5deg) }
  84.375% { transform:rotate(0deg) }
  100.000% { transform:rotate(0deg) }
}
@keyframes teamsty-splash-ear-r {
  0.000% { transform:rotate(0deg) }
  12.500% { transform:rotate(0deg) }
  15.625% { transform:rotate(6deg) }
  17.292% { transform:rotate(-9deg) }
  20.833% { transform:rotate(3deg) }
  25.000% { transform:rotate(0deg) }
  31.250% { transform:rotate(0deg) }
  34.375% { transform:rotate(6deg) }
  36.042% { transform:rotate(-9deg) }
  39.583% { transform:rotate(3deg) }
  43.750% { transform:rotate(0deg) }
  50.000% { transform:rotate(0deg) }
  53.125% { transform:rotate(6deg) }
  54.792% { transform:rotate(-9deg) }
  58.333% { transform:rotate(3deg) }
  62.500% { transform:rotate(0deg) }
  69.792% { transform:rotate(0deg) }
  73.958% { transform:rotate(12deg) }
  79.167% { transform:rotate(-5deg) }
  84.375% { transform:rotate(0deg) }
  100.000% { transform:rotate(0deg) }
}
@keyframes teamsty-splash-tongue {
  0.000% { transform:translate(17.6px,25.05px) rotate(0deg) scaleY(0) }
  68.750% { transform:translate(17.6px,25.05px) rotate(0deg) scaleY(0) }
  71.250% { transform:translate(17.6px,25.05px) rotate(0deg) scaleY(1.12) }
  74.167% { transform:translate(18.5px,24.85px) rotate(-22deg) scaleY(1) }
  77.500% { transform:translate(17.4px,25.1px) rotate(0deg) scaleY(1) }
  79.583% { transform:translate(15.96px,24.95px) rotate(0deg) scaleY(0.9) }
  81.667% { transform:translate(14.5px,25.1px) rotate(0deg) scaleY(1) }
  84.583% { transform:translate(13.4px,24.85px) rotate(22deg) scaleY(1) }
  87.500% { transform:translate(15.96px,24.95px) rotate(0deg) scaleY(1.05) }
  87.500% { transform:translate(15.96px,24.95px) rotate(0deg) scaleY(0) }
  100.000% { transform:translate(17.6px,25.05px) rotate(0deg) scaleY(0) }
}
@keyframes teamsty-splash-blink {
  0.000% { transform:scaleY(1) }
  89.375% { transform:scaleY(1) }
  90.625% { transform:scaleY(0.1) }
  92.083% { transform:scaleY(1) }
  100.000% { transform:scaleY(1) }
}
@keyframes teamsty-splash-crumbs {
  0.000% { opacity:0; transform:translate(0,0) }
  15.417% { opacity:0; transform:translate(0,0) }
  15.625% { opacity:1; transform:translate(0,0) }
  23.958% { opacity:0; transform:translate(0.6px,2.6px) }
  34.167% { opacity:0; transform:translate(0,0) }
  34.375% { opacity:1; transform:translate(0,0) }
  42.708% { opacity:0; transform:translate(0.6px,2.6px) }
  100.000% { opacity:0; transform:translate(0,0) }
}
@keyframes teamsty-splash-leaves {
  0.000% { opacity:1; transform:translate(0,0) scale(1) }
  50.625% { opacity:1; transform:translate(0,0) scale(1) }
  53.125% { opacity:0; transform:translate(-1px,-1.5px) scale(0.4) }
  100.000% { opacity:0; transform:translate(0,0) scale(1) }
}
`;

// Every rabbit gets its own clip-path ids: Teams may keep another, hidden
// .logo-container, and a url(#id) that resolves into a hidden subtree is
// ignored by Chromium (each ear would then draw the whole head).
let instances = 0;

function build(document, [tag, attrs, ...children], suffix) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "id") el.setAttribute(k, `${v}-${suffix}`);
    else if (k === "clip-path") el.setAttribute(k, v.replace(/\)$/, `-${suffix})`));
    else el.setAttribute(k, v);
  }
  for (const child of children) el.appendChild(build(document, child, suffix));
  return el;
}

// Puts the rabbit over the Teams loading logo, now or when it appears.
// Returns a function that undoes it. Never throws: if Teams changes the
// logo, its own logo simply stays.
function mountSplash(options) {
  const document = own(options, "document");
  const observer = own(options, "observer");
  const hosts = new Set();
  let style = null;
  // Teams stacks two copies of its loading screen in the same spot and shows
  // the second one seconds later. Every rabbit follows the clock of the first
  // one that started, so the copies stay in step and read as one.
  let clock = null;

  function sync(svg) {
    const animations = svg.getAnimations?.({ subtree: true }) ?? [];
    clock ??= animations.find((a) => a.startTime != null)?.startTime ?? null;
    if (clock == null) return;
    for (const animation of animations) {
      if (animation.startTime !== clock) animation.startTime = clock;
    }
  }

  function place(container) {
    try {
      if (container.querySelector(".teamsty-splash")) return;
      if (!style?.isConnected) {
        style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = SPLASH_CSS;
        (document.head ?? document.documentElement).appendChild(style);
      }
      const svg = build(document, ART, ++instances);
      // Also fires when a hidden copy is shown: its animations restart then.
      svg.addEventListener("animationstart", () => {
        try {
          sync(svg);
        } catch {
          // out of step is still a rabbit
        }
      });
      container.appendChild(svg);
      container.setAttribute("data-teamsty-splash", "");
      hosts.add(container);
    } catch {
      // the loading screen changed shape; leave the Teams logo alone
    }
  }

  const off = observer.observe(".logo-container", place);
  return () => {
    off();
    for (const container of hosts) {
      container.querySelector(".teamsty-splash")?.remove();
      container.removeAttribute("data-teamsty-splash");
    }
    hosts.clear();
    style?.remove();
  };
}

module.exports = { mountSplash, SPLASH_CSS };
