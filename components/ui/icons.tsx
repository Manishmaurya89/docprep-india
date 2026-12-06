import type { SVGProps } from "react";

/** Small inline icon set (stroke icons on a 24px grid). Decorative unless given a title. */
const paths = {
  upload: "M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
  download: "M12 4v12m0 0-4-4m4 4 4-4M4 18v0a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2",
  search: "m21 21-4.3-4.3M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z",
  star: "m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13.5V12l3 2",
  shield: "M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Zm-3 9 2 2 4-4",
  check: "m5 12 4.5 4.5L19 7",
  copy: "M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Zm-4 6H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  x: "M6 6l12 12M18 6 6 18",
  alert: "M12 9v4m0 4h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  info: "M12 16v-5m0-3h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-9-9h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z",
  help: "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5m.1 3h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  menu: "M4 7h16M4 12h16M4 17h16",
  sun: "M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.4 1.4M7 17l-1.4 1.4m0-12.8L7 7m10 10 1.4 1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z",
  monitor: "M4 5h16v11H4zM8 20h8m-4-4v4",
  arrowRight: "M5 12h14m0 0-5-5m5 5-5 5",
  arrowLeft: "M19 12H5m0 0 5-5m-5 5 5 5",
  arrowUp: "M12 19V5m0 0-5 5m5-5 5 5",
  arrowDown: "M12 5v14m0 0-5-5m5 5 5-5",
  chevronDown: "m6 9 6 6 6-6",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3",
  rotateCw: "M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4",
  rotateCcw: "M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4",
  flipH: "M12 3v18M8 7l-5 5 5 5V7Zm8 0 5 5-5 5V7Z",
  flipV: "M3 12h18M7 8l5-5 5 5H7Zm0 8 5 5 5-5H7Z",
  reset: "M4 4v6h6M4.5 15a8 8 0 1 0 1.9-8.3L4 10",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
  unlock: "M7 11V8a5 5 0 0 1 9.6-2M6 11h12v9H6z",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5",
  image: "M4 5h16v14H4zM4 15l4-4 5 5m-1-1 2-2 6 6M15 9.5a1.5 1.5 0 1 1 0-.01",
  resize: "M4 14v6h6M20 10V4h-6M4 20l7-7m9-9-7 7",
  compress: "M4 14h6v6m10-10h-6V4m0 6 7-7M10 14l-7 7",
  crop: "M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14",
  convert: "M4 8h13m0 0-3-3m3 3-3 3M20 16H7m0 0 3-3m-3 3 3 3",
  idPhoto: "M4 4h16v16H4zM12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 6a5 5 0 0 1 10 0",
  merge: "M7 3v5a4 4 0 0 0 4 4h2a4 4 0 0 1 4 4v5M17 3v5a4 4 0 0 1-4 4M7 21v-3",
  split: "M12 3v6m0 0-5 5v7m5-12 5 5v7",
  extract: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM9 14l3 3 3-3m-3 3v-6",
  organize: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  signature: "M3 16c2-3.5 3.5-9 5.5-9 1.6 0-.4 8 1.5 8 1.4 0 2.4-4 3.6-4 1 0 .2 3 1.6 3 1 0 1.8-1.5 2.8-1.5M3 20.5h18",
  idCard: "M5 2h14v20H5zM8 5h8v5.5H8zM8 13.5h8V19H8z",
  cleanSign: "M3 16c2-3.5 3.5-9 5.5-9 1.6 0-.4 8 1.5 8 1.4 0 2.4-4 3.6-4 1 0 .2 3 1.6 3M3 20.5h18M18 3v4M16 5h4M19.5 11v3M18 12.5h3",
  pageNumbers: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M10.2 12.5l-.8 6M13.4 12.5l-.8 6M8.6 14.5h5.6M8.2 16.8h5.6",
  removeDetails: "M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10ZM12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM4 4l16 16",
  batchCompress: "M8 4h11a1 1 0 0 1 1 1v11M4 8h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8Zm3 3 2.5 2.5m0-2.5v2.5H7m6.5 4.5L11 15.5m0 2.5v-2.5h2.5",
  pdfText: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M8.5 12.5h7M8.5 15.5h7M8.5 18.5h4",
  dpi: "M4 4h16v16H4zM8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01",
  splitSize: "M7 3h10v7H7zM7 14h10v7H7zM3 12h2m4 0h2m4 0h2m4 0h0",
  resizePdf: "M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6M14 4h6v6M10 20H4v-6",
  blackWhite: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 7h4M12 11h6M12 15h5",
  photoSheet: "M3 4h8v9H3zM13 4h8v9h-8zM3 15h8v5H3zM13 15h8v5h-8z",
  photoPlusSign: "M4 3h9v11H4zM4 17c2-2 3-2 4 0s2 2 3 0 2-2 3 0M15 6h5M15 10h5",
  mask: "M3 5h18v14H3zM6 13h9v3H6zM6 9h4",
  fillPdf: "M5 3h9l4 4v6M5 3v18h7M8 9h6M8 13h4M14 21l1-3 5-5 2 2-5 5z",
  scanPage: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h8M8 12h8M8 15h5",
  ocr: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8h8M12 8v9",
  watermark: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M8.5 17.5l7-4.5M8.5 13.5l4-2.5",
  imagesPdf: "M3 7h11v13H3zM7 3h11a2 2 0 0 1 2 2v11M3 16l3-3 3 3 2-2 3 3",
  pdfImage: "M10 3H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h1M10 3l4 4v4M10 3v4h4M10 11h11v10H10zM10 19l3-3 2 2 2-2 4 4M18 14h.01",
  camera: "M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  photoBg: "M3 3h18v18H3zM12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5.5 9a5.5 5.5 0 0 1 11 0M3 8l5-5M3 14 14 3M16 3l5 5",
  pdfCompress: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM9 12l3-3 3 3M9 16l3 3 3-3",
  checklist: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  zip: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM11 5h1m-1 3h1m-1 3h1m-1 3h2v3h-2z",
  external: "M14 4h6v6m0-6-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5",
  grip: "M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01",
  userX: "M15 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-4A4.5 4.5 0 0 0 2 18.5V20M8.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM17 8l5 5m0-5-5 5",
  tag: "M3 12.2V4a1 1 0 0 1 1-1h8.2l8.8 8.8-9 9zM7.5 7.5h.01",
  cloudOff: "M3 3l18 18M8.5 8.6A5 5 0 0 0 6 18h11m3.4-1.6A4 4 0 0 0 17 10h-1.3A7 7 0 0 0 9.6 5.3",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, title, className, ...props }: { name: IconName; title?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      className={className ?? "h-5 w-5"}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      <path d={paths[name]} />
    </svg>
  );
}
