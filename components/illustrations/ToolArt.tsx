import type { ToolIcon } from "@/lib/tools/registry";
import { PALETTE as C } from "./palette";

/**
 * A small "before → after" picture for each tool, so people can tell what a
 * tool does without reading its description.
 */
export function ToolArt({ icon, className = "h-16 w-24", target }: { icon: ToolIcon; className?: string; /** Size shown as the result, e.g. "200 KB". */ target?: string }) {
  return (
    <svg viewBox="0 0 96 64" className={className} aria-hidden="true">
      <rect width="96" height="64" rx="12" fill={icon === "id-photo" ? C.amberSoft : C.bluePale} />
      <Scene icon={icon} target={target} />
    </svg>
  );
}

const arrow = (x: number, y = 32) => (
  <path d={`M${x} ${y}h10m-4-4 4 4-4 4`} fill="none" stroke={C.blue} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
);

function Photo({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx="1.5" fill={C.blueSoft} />
      <circle cx={x + w * 0.7} cy={y + h * 0.32} r={Math.min(w, h) * 0.1} fill={C.amber} />
      <path d={`M${x + 3} ${y + h - 3}l${w * 0.3} ${-h * 0.35} ${w * 0.2} ${h * 0.18} ${w * 0.15} ${-h * 0.1} ${w * 0.35 - 6} ${h * 0.27}z`} fill={C.blue} opacity="0.7" />
    </>
  );
}

/** A small ID card: the front has a photo, the back has lines and a QR code. */
function IdCard({ x, y, w, h, back = false, stroke = 1.4 }: { x: number; y: number; w: number; h: number; back?: boolean; stroke?: number }) {
  const photo = h * 0.62;
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={h * 0.14} fill={C.white} stroke={C.slate} strokeWidth={stroke} />
      {back ? (
        <>
          <rect x={x + w * 0.1} y={y + h * 0.25} width={w * 0.5} height={h * 0.1} rx={h * 0.05} fill={C.line} />
          <rect x={x + w * 0.1} y={y + h * 0.48} width={w * 0.38} height={h * 0.1} rx={h * 0.05} fill={C.line} />
          <rect x={x + w * 0.66} y={y + h * 0.22} width={h * 0.52} height={h * 0.52} fill={C.slate} opacity="0.55" />
        </>
      ) : (
        <>
          <rect x={x + w * 0.08} y={y + (h - photo) / 2} width={photo * 0.8} height={photo} rx={h * 0.05} fill={C.blueSoft} />
          <circle cx={x + w * 0.08 + photo * 0.4} cy={y + h * 0.45} r={h * 0.12} fill={C.skin} />
          <rect x={x + w * 0.45} y={y + h * 0.3} width={w * 0.45} height={h * 0.1} rx={h * 0.05} fill={C.line} />
          <rect x={x + w * 0.45} y={y + h * 0.52} width={w * 0.32} height={h * 0.1} rx={h * 0.05} fill={C.line} />
        </>
      )}
    </>
  );
}

function Doc({ x, y, w = 22, h = 30, fill = C.white, label }: { x: number; y: number; w?: number; h?: number; fill?: string; label?: string }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="3" fill={fill} stroke={C.slate} strokeWidth="1.5" />
      <rect x={x + 4} y={y + 7} width={w - 8} height="2.5" rx="1.25" fill={C.line} />
      <rect x={x + 4} y={y + 12} width={w - 11} height="2.5" rx="1.25" fill={C.line} />
      {label ? (
        <text x={x + w / 2} y={y + h - 5} textAnchor="middle" fontSize="7" fontWeight="700" fill={C.red}>
          {label}
        </text>
      ) : null}
    </>
  );
}

function Pill({ x, y, text, tone }: { x: number; y: number; text: string; tone: "red" | "green" | "blue" }) {
  const bg = tone === "red" ? C.redSoft : tone === "green" ? C.greenSoft : C.blueSoft;
  const fg = tone === "red" ? C.red : tone === "green" ? C.greenDark : C.blue;
  return (
    <>
      <rect x={x} y={y} width="30" height="13" rx="6.5" fill={bg} />
      <text x={x + 15} y={y + 9.5} textAnchor="middle" fontSize="7.5" fontWeight="700" fill={fg}>
        {text}
      </text>
    </>
  );
}

function Scene({ icon, target }: { icon: ToolIcon; target?: string }) {
  switch (icon) {
    case "resize":
      return (
        <>
          <Photo x={10} y={12} w={34} h={40} />
          {arrow(48)}
          <Photo x={64} y={22} w={20} h={24} />
        </>
      );
    case "compress":
      return (
        <>
          <Photo x={8} y={10} w={30} h={34} />
          <Pill x={8} y={46} text="4 MB" tone="red" />
          {arrow(43, 28)}
          <Photo x={60} y={14} w={26} h={30} />
          <Pill x={58} y={46} text={target ?? "50 KB"} tone="green" />
        </>
      );
    case "crop":
      return (
        <>
          <Photo x={22} y={10} w={52} h={44} />
          <rect x="32" y="16" width="30" height="32" fill="none" stroke={C.white} strokeWidth="2" />
          <path d="M28 22v-10h10M56 12h10v10M66 42v10H56M38 52H28V42" fill="none" stroke={C.blue} strokeWidth="2.6" strokeLinecap="round" />
        </>
      );
    case "convert":
      return (
        <>
          <Doc x={12} y={14} w={26} h={34} />
          <text x="25" y="42" textAnchor="middle" fontSize="8" fontWeight="700" fill={C.amberDark}>
            PNG
          </text>
          {arrow(43)}
          <Doc x={58} y={14} w={26} h={34} />
          <text x="71" y="42" textAnchor="middle" fontSize="8" fontWeight="700" fill={C.blue}>
            JPG
          </text>
        </>
      );
    case "id-photo":
      return (
        <>
          <rect x="30" y="8" width="36" height="44" rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <rect x="33" y="11" width="30" height="33" fill={C.blueSoft} />
          <path d="M37 44c1-9 5-12 11-12s10 3 11 12z" fill={C.shirt} />
          <circle cx="48" cy="25" r="6.5" fill={C.skin} />
          <circle cx="70" cy="48" r="9" fill={C.green} />
          <path d="M66 48l3 3 5-6" fill="none" stroke={C.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="48" y="60" textAnchor="middle" fontSize="6.5" fontWeight="700" fill={C.muted}>
            200 × 230
          </text>
        </>
      );
    case "merge":
      return (
        <>
          <Doc x={8} y={8} w={18} h={22} />
          <Doc x={8} y={34} w={18} h={22} />
          <path d="M30 19c8 0 8 13 16 13M30 45c8 0 8-13 16-13" fill="none" stroke={C.blue} strokeWidth="2.4" strokeLinecap="round" />
          {arrow(46)}
          <Doc x={62} y={14} w={24} h={36} />
        </>
      );
    case "split":
      return (
        <>
          <Doc x={8} y={14} w={24} h={36} />
          <path d="M36 32h6c8 0 8-13 16-13M42 32c8 0 8 13 16 13" fill="none" stroke={C.blue} strokeWidth="2.4" strokeLinecap="round" />
          <Doc x={66} y={8} w={18} h={22} />
          <Doc x={66} y={34} w={18} h={22} />
        </>
      );
    case "extract":
      return (
        <>
          <Doc x={10} y={18} w={20} h={28} />
          <Doc x={16} y={14} w={20} h={28} />
          <Doc x={22} y={10} w={20} h={28} />
          {arrow(48)}
          <Doc x={64} y={16} w={22} h={30} fill={C.greenSoft} />
        </>
      );
    case "organize":
      return (
        <>
          <Doc x={18} y={6} w={16} h={22} />
          <Doc x={38} y={6} w={16} h={22} />
          <Doc x={18} y={34} w={16} h={22} fill={C.redSoft} />
          <path d="M22 41l8 8m0-8-8 8" stroke={C.red} strokeWidth="2" strokeLinecap="round" />
          <g transform="rotate(90 46 45)">
            <Doc x={38} y={34} w={16} h={22} />
          </g>
          <path d="M66 22a12 12 0 1 1-3 16" fill="none" stroke={C.blue} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M60 32l3 6 6-3" fill="none" stroke={C.blue} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "images-pdf":
      return (
        <>
          <g transform="rotate(-8 24 30)">
            <Photo x={10} y={14} w={26} h={22} />
          </g>
          <Photo x={14} y={30} w={26} h={22} />
          {arrow(44)}
          <Doc x={60} y={12} w={26} h={38} />
          <text x="73" y="44" textAnchor="middle" fontSize="8" fontWeight="700" fill={C.red}>
            PDF
          </text>
        </>
      );
    case "id-card":
      return (
        <>
          {/* The two sides of a card become one A4 page with both. */}
          <g transform="rotate(-6 21 20)">
            <IdCard x={6} y={10} w={30} h={19} />
          </g>
          <IdCard x={10} y={34} w={30} h={19} back />
          {arrow(43)}
          <rect x="58" y="7" width="33" height="50" rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <IdCard x={63} y={14} w={23} h={14.5} stroke={1} />
          <IdCard x={63} y={35} w={23} h={14.5} back stroke={1} />
        </>
      );
    case "sign":
      return (
        <>
          <Doc x={10} y={8} w={30} h={46} />
          <path d="M14 46h22" stroke={C.slate} strokeWidth="1.2" strokeDasharray="2 2" />
          {arrow(43)}
          <Doc x={58} y={8} w={30} h={46} />
          <path d="M62 46h22" stroke={C.slate} strokeWidth="1.2" />
          <path d="M63 44c2-4 3-8.5 5-8.5 1.5 0-.5 7 1.5 7 1.4 0 2.2-3.5 3.4-3.5s.3 3 1.7 3c1 0 1.8-1.4 3.2-1.4" fill="none" stroke={C.blue} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "clean-sign":
      return (
        <>
          {/* A grey, shadowed photo of a signature becomes clean ink on white. */}
          <rect x="6" y="12" width="34" height="40" rx="3" fill="#d4d0c8" stroke={C.slate} strokeWidth="1.5" />
          <path d="M6 40l34-14v26H6z" fill="#b9b4aa" opacity="0.6" />
          <path d="M11 38c2-4 3-9 5-9 1.5 0-.5 7 1.5 7 1.4 0 2.2-3.5 3.4-3.5s.3 3 1.7 3c1 0 1.8-1.4 3.2-1.4" fill="none" stroke="#3b3b44" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          {arrow(43)}
          <rect x="56" y="12" width="34" height="40" rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <path d="M61 38c2-4 3-9 5-9 1.5 0-.5 7 1.5 7 1.4 0 2.2-3.5 3.4-3.5s.3 3 1.7 3c1 0 1.8-1.4 3.2-1.4" fill="none" stroke={C.ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "page-numbers":
      return (
        <>
          {/* Plain pages become numbered pages. */}
          <Doc x={6} y={10} w={24} h={34} />
          <Doc x={14} y={18} w={24} h={34} />
          {arrow(43)}
          <Doc x={58} y={10} w={24} h={34} />
          <Doc x={66} y={18} w={24} h={34} />
          <text x="70" y="40" textAnchor="middle" fontSize="6" fontWeight="700" fill={C.blue}>1</text>
          <text x="78" y="48" textAnchor="middle" fontSize="6" fontWeight="700" fill={C.blue}>2</text>
        </>
      );
    case "remove-details":
      return (
        <>
          {/* A photo carrying a location pin and tags becomes the same photo without them. */}
          <Photo x={6} y={14} w={30} h={36} />
          <path d="M34 8.5c-3.3 0-6 2.6-6 5.8 0 4.3 6 9.7 6 9.7s6-5.4 6-9.7c0-3.2-2.7-5.8-6-5.8Z" fill={C.red} />
          <circle cx="34" cy="14.3" r="2.2" fill={C.white} />
          <rect x="8" y="53" width="18" height="3" rx="1.5" fill={C.slate} />
          {arrow(43)}
          <Photo x={58} y={14} w={30} h={36} />
        </>
      );
    case "batch-compress":
      return (
        <>
          {/* Several large photos become several small ones. */}
          <Photo x={4} y={8} w={24} h={28} />
          <Photo x={12} y={14} w={24} h={28} />
          <Pill x={6} y={46} text="3 MB" tone="red" />
          {arrow(43, 28)}
          <Photo x={58} y={12} w={20} h={23} />
          <Photo x={65} y={17} w={20} h={23} />
          <Pill x={58} y={46} text="50 KB" tone="green" />
        </>
      );
    case "unlock-pdf":
      return (
        <>
          {/* A PDF with a closed padlock becomes the same PDF with it open. */}
          <Doc x={10} y={14} />
          <path d="M25 38v-4a4.5 4.5 0 0 1 9 0v4" fill="none" stroke={C.red} strokeWidth="2.2" />
          <rect x="22" y="37" width="15" height="12" rx="2.5" fill={C.red} />
          {arrow(43)}
          <Doc x={62} y={14} />
          <path d="M77 38v-4a4.5 4.5 0 0 1 8.6-1.8" fill="none" stroke={C.greenDark} strokeWidth="2.2" />
          <rect x="74" y="37" width="15" height="12" rx="2.5" fill={C.greenDark} />
        </>
      );
    case "protect-pdf":
      return (
        <>
          {/* A PDF and a password make a locked PDF. */}
          <Doc x={10} y={14} />
          <rect x="6" y="46" width="30" height="11" rx="5.5" fill={C.white} stroke={C.slate} strokeWidth="1.2" />
          <text x="21" y="54" textAnchor="middle" fontSize="8" fontWeight="700" fill={C.slate}>
            ••••
          </text>
          {arrow(43)}
          <Doc x={62} y={14} />
          <path d="M77 38v-4a4.5 4.5 0 0 1 9 0v4" fill="none" stroke={C.blue} strokeWidth="2.2" />
          <rect x="74" y="37" width="15" height="12" rx="2.5" fill={C.blue} />
        </>
      );
    case "pdf-text":
      return (
        <>
          {/* A PDF page becomes lines of plain text. */}
          <Doc x={10} y={12} w={26} h={38} />
          <text x="23" y="44" textAnchor="middle" fontSize="8" fontWeight="700" fill={C.red}>
            PDF
          </text>
          {arrow(41)}
          <rect x={56} y={14} width={30} height={36} rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <text x="61" y="25" fontSize="7" fontWeight="700" fill={C.blue}>Aa</text>
          <rect x={60} y={30} width={22} height="2.5" rx="1.25" fill={C.slate} opacity="0.55" />
          <rect x={60} y={36} width={22} height="2.5" rx="1.25" fill={C.slate} opacity="0.55" />
          <rect x={60} y={42} width={14} height="2.5" rx="1.25" fill={C.slate} opacity="0.55" />
        </>
      );
    case "dpi":
      return (
        <>
          {/* The same photo, now marked 300 DPI. */}
          <Photo x={10} y={16} w={26} h={32} />
          {arrow(41)}
          <Photo x={56} y={16} w={26} h={32} />
          <rect x={58} y={40} width={30} height={12} rx="3" fill={C.blue} />
          <text x="73" y="49" textAnchor="middle" fontSize="7" fontWeight="700" fill={C.white}>
            300 DPI
          </text>
        </>
      );
    case "split-size":
      return (
        <>
          {/* One big PDF becomes parts under the limit. */}
          <Doc x={8} y={12} w={24} h={40} label="9 MB" />
          {arrow(36)}
          <Doc x={52} y={8} w={18} h={23} />
          <Doc x={74} y={8} w={18} h={23} />
          <Pill x={52} y={40} text="2 MB" tone="green" />
        </>
      );
    case "resize-pdf":
      return (
        <>
          {/* Pages of mixed sizes all land on A4. */}
          <Doc x={8} y={18} w={20} h={22} />
          <Doc x={14} y={30} w={14} h={22} />
          {arrow(36)}
          <Doc x={54} y={8} w={30} h={42} label="A4" />
        </>
      );
    case "black-white":
      return (
        <>
          {/* A colour page becomes a crisp black and white one. */}
          <Photo x={8} y={16} w={28} h={32} />
          {arrow(40)}
          <rect x={56} y={16} width={30} height={32} rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <rect x={60} y={21} width={22} height="3" rx="1.5" fill="#111827" />
          <rect x={60} y={27} width={16} height="3" rx="1.5" fill="#111827" />
          <rect x={60} y={33} width={20} height="3" rx="1.5" fill="#111827" />
          <rect x={60} y={39} width={12} height="3" rx="1.5" fill="#111827" />
        </>
      );
    case "photo-sheet":
      return (
        <>
          {/* One photo becomes a sheet of copies to cut. */}
          <Photo x={8} y={18} w={22} h={28} />
          {arrow(36)}
          <rect x={52} y={10} width={40} height={44} rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <Photo x={55} y={13} w={10} h={12} />
          <Photo x={67} y={13} w={10} h={12} />
          <Photo x={79} y={13} w={10} h={12} />
          <Photo x={55} y={27} w={10} h={12} />
          <Photo x={67} y={27} w={10} h={12} />
          <Photo x={79} y={27} w={10} h={12} />
        </>
      );
    case "photo-plus-sign":
      return (
        <>
          {/* A photo and a signature become one picture. */}
          <Photo x={6} y={10} w={20} h={24} />
          <path d="M6 48c4-5 7-5 9-1s5 4 8 0 5-4 7-1" fill="none" stroke={C.ink} strokeWidth="2" strokeLinecap="round" />
          {arrow(38)}
          <rect x={56} y={6} width={30} height={52} rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <Photo x={61} y={10} w={20} h={24} />
          <path d="M60 48c4-5 7-5 9-1s5 4 8 0 4-3 5-1" fill="none" stroke={C.ink} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case "mask":
      return (
        <>
          {/* An ID card with its number covered by a black bar. */}
          <IdCard x={6} y={20} w={34} h={22} />
          {arrow(43)}
          <IdCard x={57} y={20} w={34} h={22} />
          <rect x={72} y={35} width={16} height={4.5} rx="1" fill="#111827" />
        </>
      );
    case "fill-pdf":
      return (
        <>
          {/* A form gets typed answers and a tick. */}
          <Doc x={10} y={8} w={30} h={46} />
          {arrow(44)}
          <rect x={58} y={8} width={30} height={46} rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <rect x={62} y={16} width={22} height={6} rx="1" fill={C.bluePale} stroke={C.blue} strokeWidth="0.8" />
          <text x={64} y={21} fontSize="5" fontWeight="700" fill={C.ink}>ASHA</text>
          <rect x={62} y={27} width={22} height={6} rx="1" fill={C.bluePale} stroke={C.blue} strokeWidth="0.8" />
          <rect x={62} y={38} width={6} height={6} rx="1" fill={C.white} stroke={C.slate} strokeWidth="0.8" />
          <path d="M63 41l2 2 3-4" fill="none" stroke={C.green} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case "scan":
      return (
        <>
          {/* A tilted photo of a page comes out straight and clean. */}
          <rect x={8} y={8} width={32} height={46} rx="4" fill={C.slate} />
          <path d="M14 17 L34 14 L36 47 L12 45 Z" fill={C.white} stroke={C.blue} strokeWidth="1" />
          <path d="M17 23 L30 21.5 M17.5 28 L31 26.5 M18 33 L26 32" stroke={C.slate} strokeWidth="1.2" strokeLinecap="round" />
          <circle cx={14} cy={17} r="1.8" fill={C.blue} />
          <circle cx={34} cy={14} r="1.8" fill={C.blue} />
          <circle cx={36} cy={47} r="1.8" fill={C.blue} />
          <circle cx={12} cy={45} r="1.8" fill={C.blue} />
          {arrow(44)}
          <Doc x={58} y={8} w={30} h={46} />
        </>
      );
    case "ocr":
      return (
        <>
          {/* Printed lines in a photo become text you can copy. */}
          <rect x={8} y={8} width={32} height={46} rx="4" fill={C.bluePale} stroke={C.slate} strokeWidth="1.5" />
          <path d="M14 18h20M14 25h20M14 32h14M14 39h18" stroke={C.slate} strokeWidth="2.4" strokeLinecap="round" />
          {arrow(44)}
          <rect x={58} y={8} width={30} height={46} rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <text x={62} y={20} fontSize="6" fontWeight="700" fill={C.ink}>Aa</text>
          <text x={74} y={20} fontSize="6" fontWeight="700" fill={C.blue}>अ</text>
          <path d="M62 28h22M62 34h22M62 40h14" stroke={C.blue} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case "watermark":
      return (
        <>
          {/* A card becomes the same card with "only for KYC" lines across it. */}
          <IdCard x={6} y={20} w={34} h={22} />
          {arrow(43)}
          <IdCard x={57} y={20} w={34} h={22} />
          <g stroke={C.red} strokeWidth="2" strokeLinecap="round" opacity="0.8">
            <path d="M58 39l15-8.5M75 29.5l14-8M60 46l14-8M76 37l13-7.5M57 31.5l11-6.3" />
          </g>
        </>
      );
    case "photo-bg":
      return (
        <>
          {/* A portrait on a busy background becomes the same portrait on white and on red. */}
          <rect x="6" y="10" width="30" height="40" rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <rect x="9" y="13" width="24" height="34" fill={C.blueSoft} />
          <path d="M9 30l7-9 6 6 4-4 7 7v17H9z" fill={C.green} opacity="0.55" />
          <circle cx="28" cy="18" r="2.5" fill={C.amber} />
          <path d="M12 47c1-8 4.5-11 9-11s8 3 9 11z" fill={C.shirt} />
          <circle cx="21" cy="29" r="5.5" fill={C.skin} />
          <path d="M15.5 28c0-4 2.5-6.5 5.5-6.5s5.5 2.5 5.5 6.5c-1.5-2-3.3-3-5.5-3s-4 1-5.5 3z" fill={C.hair} />
          {arrow(40)}
          <rect x="55" y="8" width="26" height="34" rx="3" fill={C.white} stroke={C.slate} strokeWidth="1.5" />
          <path d="M58.5 39c1-7 3.8-9.5 7.5-9.5s6.5 2.5 7.5 9.5z" fill={C.shirt} />
          <circle cx="66" cy="23.5" r="4.8" fill={C.skin} />
          <path d="M61.2 22.6c0-3.4 2.2-5.6 4.8-5.6s4.8 2.2 4.8 5.6c-1.3-1.7-2.9-2.6-4.8-2.6s-3.5.9-4.8 2.6z" fill={C.hair} />
          <rect x="68" y="34" width="20" height="24" rx="2.5" fill={C.white} stroke={C.slate} strokeWidth="1.2" />
          <rect x="70" y="36" width="16" height="20" fill="#d62828" />
          <path d="M71.5 56c.6-4.5 2.4-6 5-6s4.4 1.5 5 6z" fill={C.shirt} />
          <circle cx="76.5" cy="46.5" r="3.2" fill={C.skin} />
          <path d="M73.3 45.9c0-2.3 1.4-3.7 3.2-3.7s3.2 1.4 3.2 3.7c-.9-1.1-1.9-1.7-3.2-1.7s-2.3.6-3.2 1.7z" fill={C.hair} />
        </>
      );
    case "pdf-image":
      return (
        <>
          <Doc x={10} y={12} w={26} h={38} />
          <text x="23" y="44" textAnchor="middle" fontSize="8" fontWeight="700" fill={C.red}>
            PDF
          </text>
          {arrow(41)}
          <Photo x={56} y={14} w={30} h={26} />
          <Pill x={56} y={44} text="JPG" tone="blue" />
        </>
      );
    case "pdf-compress":
      return (
        <>
          <Doc x={10} y={8} w={26} h={38} />
          <text x="23" y="40" textAnchor="middle" fontSize="8" fontWeight="700" fill={C.red}>
            PDF
          </text>
          <Pill x={8} y={48} text="5 MB" tone="red" />
          {arrow(42, 26)}
          <Doc x={62} y={14} w={22} h={30} />
          <Pill x={58} y={48} text={target ?? "300 KB"} tone="green" />
        </>
      );
  }
}
