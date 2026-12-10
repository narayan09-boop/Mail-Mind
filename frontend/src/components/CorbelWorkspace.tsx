"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  Clock,
  Download,
  Inbox,
  Info,
  Lock,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type {
  CalendarEvent,
  Mail as MailType,
  Task,
  UserProfile,
  WorkspaceSettings,
} from "../types";
import { MiloAvatar } from "./MiloMascot";

export type CorbelPalette = "mono" | "pastel" | "ocean" | "sage";
export type CorbelTheme = "light" | "dark";

const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
const BACK: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const PALETTE_OPTS: { id: CorbelPalette; label: string; sw: string[] }[] = [
  { id: "mono", label: "Mono", sw: ["#121212", "#ffffff", "#e2e2de", "#a6a6a1"] },
  { id: "pastel", label: "Pastel", sw: ["#a9d2f1", "#a7e1ca", "#f1e08f", "#f6b4a3"] },
  { id: "ocean", label: "Ocean", sw: ["#173f5f", "#9fcbef", "#9fdce0", "#8fc6d6"] },
  { id: "sage", label: "Sage", sw: ["#234a3a", "#bfe0c4", "#ece2a8", "#e9c9a7"] },
];

export const CORBEL_WORKSPACE_CSS = `
.cb{
  --cb-bg:#e6ecef;--cb-mesh-a:#bcd9f2;--cb-mesh-b:#bfe6d6;--cb-mesh-c:#f6cfc7;
  --cb-glass:rgba(255,255,255,.5);--cb-glass-2:rgba(255,255,255,.66);--cb-glass-3:rgba(255,255,255,.86);--cb-rim:rgba(255,255,255,.82);
  --cb-float:#fbfcfd;--cb-surface:#fbfcfd;--cb-surface-2:rgba(255,255,255,.55);
  --cb-well:rgba(20,32,42,.06);--cb-line:rgba(20,32,42,.09);--cb-line-2:rgba(20,32,42,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.7) inset,0 24px 48px -30px rgba(28,60,82,.3);
  --cb-shadow-lift:0 1px 2px rgba(20,32,42,.05),0 14px 30px -16px rgba(28,60,82,.3);
  --cb-shadow-pop:0 24px 60px -18px rgba(20,40,56,.34),0 2px 6px rgba(20,40,56,.08);
  --cb-text:#14202a;--cb-muted:#4c5a65;--cb-faint:#5f6d78;
  --cb-primary:#2a6f9a;--cb-primary-2:#8ec3ea;--cb-primary-ink:#1d5578;--cb-primary-soft:#d6e8f5;
  --cb-pill:#14202a;--cb-on-pill:#f3f7f8;--cb-dock:#14202a;--cb-on-dock:#f3f7f8;
  --cb-sky:#a9d2f1;--cb-mint:#a7e1ca;--cb-coral:#f6b4a3;--cb-lemon:#f1e08f;
  --cb-ocean:#1f4d6a;--cb-oc-1:#a9d2f1;--cb-oc-2:#a7e1ca;--cb-oc-3:#f1e08f;--cb-sat:1;
  --cb-c1:#2a6f9a;--cb-c2:#8ec3ea;--cb-c3:#2f9a7e;--cb-c4:#df7659;--cb-c5:#cf9426;
  --cb-hatch:rgba(42,111,154,.22);--cb-hatch-bg:rgba(42,111,154,.05);
  --cb-heat-0:#e3ebef;--cb-heat-1:#cbe1f0;--cb-heat-2:#98c5e5;--cb-heat-3:#5a9bc8;--cb-heat-4:#2a6f9a;
  --cb-up:#22735c;--cb-up-soft:#d5eee4;--cb-down:#b1412a;--cb-down-soft:#f8e1da;
  --cb-warn:#85580a;--cb-warn-soft:#f5ead2;--cb-sea:#1b6e78;--cb-sea-soft:#d3ecee;

  /* Bridge legacy MailMind variables to Corbel tokens */
  --bg:var(--cb-bg);
  --bg-subtle:var(--cb-well);
  --surface:var(--cb-float);
  --surface-hover:var(--cb-surface-2);
  --surface-elevated:var(--cb-glass-3);
  --topbar-bg:var(--cb-glass);
  --text:var(--cb-text);
  --text-secondary:var(--cb-muted);
  --text-muted:var(--cb-muted);
  --text-faint:var(--cb-faint);
  --line:var(--cb-line);
  --line-strong:var(--cb-line-2);
  --specular:inset 0 1px 0 var(--cb-rim);
  --accent:var(--cb-pill);
  --accent-hover:var(--cb-primary);
  --accent-ink:var(--cb-on-pill);
  --accent-soft:var(--cb-primary-soft);
  --accent-text:var(--cb-primary-ink);
  --success:var(--cb-up);
  --success-soft:var(--cb-up-soft);
  --danger:var(--cb-down);
  --danger-soft:var(--cb-down-soft);
  --warning:var(--cb-warn);
  --warning-soft:var(--cb-warn-soft);
  --shadow-xs:var(--cb-shadow);
  --shadow-sm:var(--cb-shadow);
  --shadow-md:var(--cb-shadow-lift);
  --shadow-lg:var(--cb-shadow-pop);
  --font-display:'Urbanist','Inter',system-ui,-apple-system,sans-serif;
  --font-sans:'Urbanist','Inter',system-ui,-apple-system,sans-serif;

  color-scheme:light;color:var(--cb-text);background:var(--cb-bg);
  font-family:'Urbanist','Avenir Next','Inter',ui-sans-serif,system-ui,-apple-system,sans-serif;
  font-size:14px;font-weight:500;line-height:1.45;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;
}
.cb[data-theme="dark"]{
  --cb-bg:#0c1216;--cb-mesh-a:rgba(70,140,200,.32);--cb-mesh-b:rgba(46,160,128,.24);--cb-mesh-c:rgba(230,120,95,.15);
  --cb-glass:rgba(255,255,255,.05);--cb-glass-2:rgba(255,255,255,.085);--cb-glass-3:#1d272e;--cb-rim:rgba(255,255,255,.075);
  --cb-float:#1a242b;--cb-surface:#172129;--cb-surface-2:rgba(255,255,255,.06);
  --cb-well:rgba(255,255,255,.065);--cb-line:rgba(255,255,255,.085);--cb-line-2:rgba(255,255,255,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.7);
  --cb-shadow-lift:0 1px 2px rgba(0,0,0,.3),0 14px 32px -16px rgba(0,0,0,.75);
  --cb-shadow-pop:0 24px 60px -18px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.08);
  --cb-text:#e8eef1;--cb-muted:#a7b3bb;--cb-faint:#8d9aa3;
  --cb-primary:#79b6e3;--cb-primary-2:#a9d2f1;--cb-primary-ink:#a9d2f1;--cb-primary-soft:rgba(121,182,227,.15);
  --cb-pill:#e8eef1;--cb-on-pill:#0f171c;--cb-dock:rgba(255,255,255,.08);--cb-on-dock:#e8eef1;--cb-ocean:#24597a;
  --cb-c1:#79b6e3;--cb-c2:#b8daf3;--cb-c3:#5fcaa8;--cb-c4:#f09a82;--cb-c5:#e7b552;
  --cb-hatch:rgba(140,195,235,.26);--cb-hatch-bg:rgba(140,195,235,.06);
  --cb-heat-0:#172128;--cb-heat-1:#1d3a50;--cb-heat-2:#27597b;--cb-heat-3:#3e83b4;--cb-heat-4:#8ec3ea;
  --cb-up:#6fd3b0;--cb-up-soft:rgba(111,211,176,.13);--cb-down:#f2937c;--cb-down-soft:rgba(242,147,124,.13);
  --cb-warn:#e8bd62;--cb-warn-soft:rgba(232,189,98,.13);--cb-sea:#6ccbd3;--cb-sea-soft:rgba(108,203,211,.13);
  color-scheme:dark;
}
.cb[data-palette="mono"]{
  --cb-bg:#efefed;--cb-mesh-a:#e1e1de;--cb-mesh-b:#f9f9f7;--cb-mesh-c:#e6e6e3;
  --cb-glass:rgba(255,255,255,.64);--cb-glass-2:rgba(255,255,255,.78);--cb-glass-3:rgba(255,255,255,.94);--cb-rim:rgba(255,255,255,.92);
  --cb-float:#fcfcfb;--cb-surface:#fcfcfb;
  --cb-well:rgba(17,17,17,.06);--cb-line:rgba(17,17,17,.09);--cb-line-2:rgba(17,17,17,.17);
  --cb-shadow:0 1px 0 rgba(255,255,255,.8) inset,0 22px 44px -30px rgba(0,0,0,.22);
  --cb-text:#121212;--cb-muted:#4f4f4c;--cb-faint:#636360;
  --cb-primary:#121212;--cb-primary-2:#a3a39e;--cb-primary-ink:#121212;--cb-primary-soft:#e4e4e1;
  --cb-pill:#121212;--cb-on-pill:#f6f6f4;--cb-dock:#121212;--cb-on-dock:#f6f6f4;
  --cb-sky:#121212;--cb-mint:#ffffff;--cb-lemon:#e2e2de;--cb-coral:#d2d2cd;
  --cb-ocean:#121212;--cb-oc-1:#ffffff;--cb-oc-2:#8e8e89;--cb-oc-3:#cfcfca;
  --cb-c1:#121212;--cb-c2:#b4b4af;--cb-c3:#6a6a66;--cb-c4:#8e8e89;--cb-c5:#c8c8c3;
  --cb-hatch:rgba(0,0,0,.16);--cb-hatch-bg:rgba(0,0,0,.035);
  --cb-heat-0:#e8e8e5;--cb-heat-1:#d0d0cc;--cb-heat-2:#a6a6a1;--cb-heat-3:#696965;--cb-heat-4:#121212;
  --cb-sea:#3f3f3c;--cb-sea-soft:#e4e4e1;--cb-sat:0;
}
.cb[data-palette="mono"][data-theme="dark"]{
  --cb-bg:#0b0b0b;--cb-mesh-a:rgba(255,255,255,.05);--cb-mesh-b:rgba(255,255,255,.025);--cb-mesh-c:rgba(255,255,255,.035);
  --cb-glass:rgba(255,255,255,.045);--cb-glass-2:rgba(255,255,255,.08);--cb-glass-3:#202020;--cb-rim:rgba(255,255,255,.075);
  --cb-float:#1a1a1a;--cb-surface:#161616;
  --cb-well:rgba(255,255,255,.065);--cb-line:rgba(255,255,255,.085);--cb-line-2:rgba(255,255,255,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.8);
  --cb-text:#ededeb;--cb-muted:#a9a9a5;--cb-faint:#8e8e8a;
  --cb-primary:#ededeb;--cb-primary-2:#6c6c68;--cb-primary-ink:#ffffff;--cb-primary-soft:rgba(255,255,255,.1);
  --cb-pill:#ededeb;--cb-on-pill:#111111;--cb-dock:rgba(255,255,255,.08);--cb-on-dock:#ededeb;
  --cb-sky:#f0f0ee;--cb-mint:#d6d6d2;--cb-lemon:#c2c2bd;--cb-coral:#ababa6;--cb-ocean:#222222;
  --cb-c1:#ededeb;--cb-c2:#6c6c68;--cb-c3:#a9a9a5;--cb-c4:#8e8e8a;--cb-c5:#c4c4bf;
  --cb-hatch:rgba(255,255,255,.2);--cb-hatch-bg:rgba(255,255,255,.04);
  --cb-heat-0:#1a1a1a;--cb-heat-1:#2e2e2e;--cb-heat-2:#4c4c4a;--cb-heat-3:#8a8a86;--cb-heat-4:#ededeb;
  --cb-sea:#c4c4bf;--cb-sea-soft:rgba(255,255,255,.1);
}
.cb[data-palette="ocean"]{
  --cb-bg:#e4ebf0;--cb-mesh-a:#b4d3ef;--cb-mesh-b:#b6e2e6;--cb-mesh-c:#cfe0f3;
  --cb-sky:#9fcbef;--cb-mint:#9fdce0;--cb-lemon:#cfe3f5;--cb-coral:#8fc6d6;
  --cb-ocean:#173f5f;--cb-oc-1:#9fcbef;--cb-oc-2:#9fdce0;--cb-oc-3:#ffffff;
}
.cb[data-palette="ocean"][data-theme="dark"]{
  --cb-bg:#0a1118;--cb-mesh-a:rgba(60,130,200,.34);--cb-mesh-b:rgba(40,160,170,.24);--cb-mesh-c:rgba(90,140,210,.16);
  --cb-ocean:#1e4c70;
}
.cb[data-palette="sage"]{
  --cb-bg:#e9ebe4;--cb-mesh-a:#cfe3c8;--cb-mesh-b:#e6e2c6;--cb-mesh-c:#c9e2d6;
  --cb-primary:#2f6b4f;--cb-primary-2:#9ccdb2;--cb-primary-ink:#245640;--cb-primary-soft:#dcede3;
  --cb-sky:#bfe0c4;--cb-mint:#a9dcc6;--cb-lemon:#ece2a8;--cb-coral:#e9c9a7;
  --cb-ocean:#234a3a;--cb-oc-1:#bfe0c4;--cb-oc-2:#ece2a8;--cb-oc-3:#ffffff;
  --cb-c1:#2f6b4f;--cb-c2:#9ccdb2;--cb-c3:#5c9a3e;--cb-c4:#d0864f;--cb-c5:#c79a2a;
  --cb-hatch:rgba(47,107,79,.22);--cb-hatch-bg:rgba(47,107,79,.05);
  --cb-heat-0:#e5ebe3;--cb-heat-1:#cfe5d6;--cb-heat-2:#9fcbb0;--cb-heat-3:#5f9e7c;--cb-heat-4:#2f6b4f;
}
.cb[data-palette="sage"][data-theme="dark"]{
  --cb-bg:#0c120f;--cb-mesh-a:rgba(80,160,110,.28);--cb-mesh-b:rgba(200,180,90,.14);--cb-mesh-c:rgba(60,150,130,.2);
  --cb-primary:#8fd1ad;--cb-primary-2:#b9e3c8;--cb-primary-ink:#b9e3c8;--cb-primary-soft:rgba(143,209,173,.15);--cb-ocean:#2a5845;
  --cb-c1:#8fd1ad;--cb-c2:#c9e8d3;--cb-c3:#a6d36f;--cb-c4:#f0a576;--cb-c5:#e7c159;
  --cb-hatch:rgba(150,215,175,.26);--cb-hatch-bg:rgba(150,215,175,.06);
  --cb-heat-0:#151d18;--cb-heat-1:#1d3a2b;--cb-heat-2:#295c43;--cb-heat-3:#3f8d64;--cb-heat-4:#8fd1ad;
}
.cb *,.cb *::before,.cb *::after{box-sizing:border-box}
.cb button{cursor:pointer}
.cb .card{border-radius:20px;background:var(--cb-glass-2);border:1px solid var(--cb-rim);box-shadow:var(--cb-shadow)}
.cb .page-container{max-width:100%;padding:0}
.cb .mm-btn{border-radius:999px;background:var(--cb-glass-2);border-color:var(--cb-line-2);color:var(--cb-text)}
.cb .mm-btn-primary{background:var(--cb-pill);color:var(--cb-on-pill);border-color:transparent}
.cb .mm-btn-primary:hover:not(:disabled){background:color-mix(in srgb,var(--cb-pill) 85%,var(--cb-primary))}
.cb .mm-icon-btn{width:34px;height:34px;border-radius:999px;color:var(--cb-muted);border:1px solid transparent}
.cb .mm-icon-btn:hover{background:var(--cb-well);color:var(--cb-text)}
.cb .mm-icon-btn.active{background:var(--cb-pill);color:var(--cb-on-pill);border-color:transparent}
.cb .mm-select,.cb .mm-input{border-radius:999px;background:var(--cb-glass-2);border:1px solid var(--cb-line-2);color:var(--cb-text);padding:0 14px}
.cb .mm-select option{background:var(--cb-float);color:var(--cb-text)}
.cb .mm-badge,.cb .priority-pill{border-radius:999px}
.cb .inbox-workspace{position:relative;border-radius:22px;background:var(--cb-glass);box-shadow:inset 0 0 0 1px var(--cb-rim),var(--cb-shadow);height:calc(100dvh - 188px);min-height:520px;overflow:hidden}
.cb .inbox-list-pane{background:var(--cb-glass-2);border-right:1px solid var(--cb-line)}
.cb .inbox-reader-pane{background:transparent}
.cb .inbox-intel-pane{background:var(--cb-float);border-left:1px solid var(--cb-line)}
@media (max-width:1023.98px){
  .cb .inbox-workspace{height:auto;min-height:540px}
}
.cb-muted{color:var(--cb-muted)}
button.cb-muted:hover,a.cb-muted:hover{color:var(--cb-text)}
.cb-faint{color:var(--cb-faint)}
.cb-pane{position:relative;min-width:0;border-radius:22px;background:var(--cb-glass);box-shadow:inset 0 0 0 1px var(--cb-rim),var(--cb-shadow)}
.cb-float{background:var(--cb-float);box-shadow:var(--cb-shadow-pop),inset 0 0 0 1px var(--cb-line)}
.cb-well{background:var(--cb-well)}
.cb-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:40px;padding:0 16px;border-radius:999px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line-2);color:var(--cb-text);font-weight:600;font-size:13.5px;white-space:nowrap;transition:background-color .2s,color .2s}
.cb-btn:hover:not(:disabled){background:var(--cb-glass-3)}
.cb-btn:disabled{opacity:.65;cursor:wait}
.cb-btn-ink{background:var(--cb-pill);color:var(--cb-on-pill);box-shadow:none}
.cb-btn-ink:hover:not(:disabled){background:color-mix(in srgb,var(--cb-pill) 84%,var(--cb-primary))}
.cb-btn-ghost{background:transparent;box-shadow:none;color:var(--cb-muted)}
.cb-btn-ghost:hover:not(:disabled){background:var(--cb-well);color:var(--cb-text)}
.cb-btn-sm{height:34px;padding:0 13px;font-size:12.5px}
.cb-av{display:inline-grid;place-items:center;flex:none;border-radius:50%;font-weight:700;letter-spacing:.02em;
  background:hsl(var(--h) calc(62% * var(--cb-sat)) 88%);color:hsl(var(--h) calc(45% * var(--cb-sat)) 24%)}
.cb[data-theme="dark"] .cb-av{background:hsl(var(--h) calc(32% * var(--cb-sat)) 28%);color:hsl(var(--h) calc(80% * var(--cb-sat)) 88%)}
.cb-delta{display:inline-flex;align-items:center;gap:2px;height:20px;padding:0 7px 0 5px;border-radius:999px;background:var(--cb-up-soft);color:var(--cb-up);font-size:11px;font-weight:700}
.cb-delta.is-down{background:var(--cb-down-soft);color:var(--cb-down)}
.cb-delta.is-down svg{transform:rotate(180deg)}
.cb-tile{
  --cb-text:#14202a;--cb-muted:rgba(20,32,42,.76);--cb-faint:rgba(20,32,42,.7);
  --cb-well:rgba(20,32,42,.08);--cb-line:rgba(20,32,42,.12);--cb-line-2:rgba(20,32,42,.2);
  --cb-surface:rgba(255,255,255,.7);--cb-up:#1b5e4a;--cb-up-soft:rgba(255,255,255,.55);--cb-down:#8f3220;--cb-down-soft:rgba(255,255,255,.55);
  --cb-primary:#14202a;--cb-primary-ink:#14202a;--cb-c1:#14202a;--cb-c2:rgba(20,32,42,.32);--cb-c3:#14202a;--cb-rim:rgba(255,255,255,.4);
  color:var(--cb-text);border-radius:22px;
}
.cb-sky{background:var(--cb-sky)}.cb-mint{background:var(--cb-mint)}.cb-lemon{background:var(--cb-lemon)}.cb-coral{background:var(--cb-coral)}
.cb-ocean,.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-sky{
  --cb-text:#f3f7f8;--cb-muted:rgba(243,247,248,.78);--cb-faint:rgba(243,247,248,.7);
  --cb-well:rgba(255,255,255,.12);--cb-line:rgba(255,255,255,.14);--cb-line-2:rgba(255,255,255,.24);
  --cb-surface:var(--cb-ocean);--cb-up:#8fe3c4;--cb-up-soft:rgba(143,227,196,.16);--cb-down:#ffb3a1;--cb-down-soft:rgba(255,179,161,.16);
  --cb-primary:#f3f7f8;--cb-primary-ink:#f3f7f8;--cb-c1:var(--cb-oc-1);--cb-c2:var(--cb-oc-2);--cb-c4:var(--cb-oc-3);--cb-rim:rgba(255,255,255,.1);
  color:var(--cb-text);
}
.cb-ocean{background:var(--cb-ocean);border-radius:22px}
.cb-hatch{background:repeating-linear-gradient(-45deg,var(--cb-hatch) 0 2px,transparent 2px 7px),var(--cb-hatch-bg)}
.cb-hatch-fc{border:1.5px dashed color-mix(in srgb,var(--cb-primary) 50%,transparent);background:repeating-linear-gradient(-45deg,color-mix(in srgb,var(--cb-hatch) 55%,transparent) 0 2px,transparent 2px 7px)}
.cb-lens{background:linear-gradient(180deg,var(--cb-primary-2),var(--cb-primary) 40%,var(--cb-primary-ink));box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.cb-lens.is-fc{background:repeating-linear-gradient(-45deg,rgba(255,255,255,.28) 0 2px,transparent 2px 7px),linear-gradient(180deg,var(--cb-primary-2),var(--cb-primary))}
.cb-tip{background:var(--cb-pill);color:var(--cb-on-pill);box-shadow:var(--cb-shadow-pop)}
.cb-tip .is-up{color:#5ee6b4}.cb-tip .is-down{color:#ff9ea2}
.cb[data-theme="dark"] .cb-tip .is-up{color:#08775a}.cb[data-theme="dark"] .cb-tip .is-down{color:#c22d34}
.cb-mesh i{position:absolute;border-radius:50%;filter:blur(60px);opacity:.95}
.cb-mesh i:nth-child(1){width:62vmax;height:62vmax;left:-18vmax;top:-24vmax;background:radial-gradient(closest-side,var(--cb-mesh-a),transparent);animation:cb-drift-a 26s ease-in-out infinite alternate}
.cb-mesh i:nth-child(2){width:70vmax;height:70vmax;right:-24vmax;bottom:-30vmax;background:radial-gradient(closest-side,var(--cb-mesh-b),transparent);animation:cb-drift-b 32s ease-in-out infinite alternate}
.cb-mesh i:nth-child(3){width:46vmax;height:46vmax;right:8vmax;top:-16vmax;background:radial-gradient(closest-side,var(--cb-mesh-c),transparent);animation:cb-drift-c 22s ease-in-out infinite alternate}
@keyframes cb-drift-a{to{transform:translate3d(8vmax,6vmax,0) scale(1.08)}}
@keyframes cb-drift-b{to{transform:translate3d(-7vmax,-5vmax,0) scale(1.1)}}
@keyframes cb-drift-c{to{transform:translate3d(-6vmax,7vmax,0) scale(.92)}}
.cb-ping::after{content:'';position:absolute;inset:-4px;border-radius:50%;border:1.5px solid currentColor;opacity:0;animation:cb-ping 2.2s cubic-bezier(.2,.6,.3,1) infinite}
@keyframes cb-ping{0%{transform:scale(.4);opacity:.9}80%,100%{transform:scale(1.5);opacity:0}}
.cb-dock-btn{position:relative;place-items:center;width:44px;height:44px;border-radius:50%;opacity:.74;transition:opacity .2s,background-color .2s}
.cb-dock-btn:hover,.cb-dock-btn:focus-visible,.cb-dock-btn[aria-current="page"],.cb-dock-btn[aria-expanded="true"]{opacity:1;background:rgba(255,255,255,.13)}
.cb-dock-btn:focus-visible{outline-color:var(--cb-on-dock)}
.cb-dock-btn[aria-current="page"]::after{content:'';position:absolute;right:3px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:var(--cb-mint)}
.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-dock-btn[aria-current="page"]::after{background:#fff}
.cb-tipr{position:absolute;left:calc(100% + 14px);top:50%;translate:0 -50%;padding:6px 10px;border-radius:10px;background:var(--cb-float);color:var(--cb-text);box-shadow:var(--cb-shadow-pop);font-size:12.5px;font-weight:600;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .18s}
.cb-dock-btn:hover .cb-tipr,.cb-dock-btn:focus-visible .cb-tipr{opacity:1}
@media (max-width:1023.98px){
  .cb-dock-btn[aria-current="page"]::after{right:auto;left:50%;top:auto;bottom:3px;margin:0 0 0 -2.5px}
  .cb-tipr{display:none}
}
.cb-scroll{scrollbar-width:thin;scrollbar-color:var(--cb-line-2) transparent}
.cb-noscroll{scrollbar-width:none}.cb-noscroll::-webkit-scrollbar{display:none}
@media (prefers-reduced-motion:reduce){.cb-mesh i,.cb-ping::after{animation:none}}
::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}
`;

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;
const fillY = (v: number, max: number) => (1 - Math.min(1, v / max)) * 100;

export function CorbelLogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path
        d="M10 47V20.5C10 16.9 14.1 14.9 16.9 17.3L32 30.2V40.4L18.8 29.1V47C18.8 48.7 17.4 50 15.8 50H13C11.3 50 10 48.7 10 47Z"
        fill="currentColor"
      />
      <path
        d="M45.2 47V29.1L54 21.6V47C54 48.7 52.7 50 51 50H48.2C46.6 50 45.2 48.7 45.2 47Z"
        fill="currentColor"
      />
      <path
        d="M32 30.2L47.1 17.3C49.9 14.9 54 16.9 54 20.5V21.6L32 40.4V30.2Z"
        fill="currentColor"
        opacity="0.58"
      />
    </svg>
  );
}

export function CorbelCount({
  value,
  format,
  duration = 1.1,
  delay = 0,
  className,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => c.stop();
  }, [value, duration, delay, reduce, mv]);
  return <motion.span className={className}>{text}</motion.span>;
}

function Delta({ v, points = false }: { v: number; points?: boolean }) {
  const down = v < 0;
  const txt = points ? `${Math.abs(v * 100).toFixed(1)} pt` : `${Math.abs(v * 100).toFixed(1)}%`;
  return (
    <span className={`cb-delta ${down ? "is-down" : ""}`}>
      <ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />
      <span className="sr-only">{down ? "down " : "up "}</span>
      {txt}
    </span>
  );
}

function InfoDot({ text }: { text: string }) {
  return (
    <span className="cb-faint inline-grid place-items-center rounded-full" tabIndex={0} role="note" aria-label={text} title={text}>
      <Info size={14} aria-hidden="true" />
    </span>
  );
}

export function CorbelSegmented<T extends string>({
  items,
  value,
  onChange,
  label,
  small = false,
  tabs = false,
  counts,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
  tabs?: boolean;
  counts?: Partial<Record<T, number>>;
}) {
  const i = Math.max(0, items.findIndex((x) => x.id === value));
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = (i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    const next = items[n];
    if (!next) return;
    onChange(next.id);
    const btn = e.currentTarget.querySelectorAll("button")[n];
    btn?.focus();
  };
  return (
    <div
      role={tabs ? "tablist" : "group"}
      aria-label={label}
      onKeyDown={onKey}
      className="cb-well relative inline-grid auto-cols-fr grid-flow-col rounded-full p-[3px]"
    >
      <span
        className="pointer-events-none absolute inset-y-[3px] left-[3px]"
        style={{ width: `calc((100% - 6px) / ${items.length})` }}
        aria-hidden="true"
      >
        <motion.span
          className="block h-full rounded-full bg-[var(--cb-glass-3)] shadow-[0_2px_8px_rgba(20,40,56,.1)] [.cb[data-theme=dark]_&]:bg-white/15"
          initial={false}
          animate={{ x: `${i * 100}%` }}
          transition={{ duration: 0.5, ease: EXPO }}
        />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        const n = counts?.[it.id];
        return (
          <button
            key={it.id}
            type="button"
            role={tabs ? "tab" : undefined}
            aria-selected={tabs ? on : undefined}
            aria-pressed={tabs ? undefined : on}
            tabIndex={tabs && !on ? -1 : 0}
            onClick={() => onChange(it.id)}
            className={`relative z-[1] inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors ${small ? "h-7 px-[11px] text-xs" : "h-8 px-3.5 text-[12.5px]"} ${on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
          >
            {it.label}
            {n !== undefined && (
              <span
                className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-[18px] transition-colors ${on ? "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]" : "cb-well cb-faint"}`}
              >
                {n}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface PillItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  locked?: boolean;
  trail?: ReactNode;
  attrs?: ButtonHTMLAttributes<HTMLButtonElement>;
  current?: boolean;
  sr?: string;
}

export function CorbelPillTabs<T extends string>({
  items,
  value,
  onSelect,
  label,
  variant,
}: {
  items: PillItem<T>[];
  value: T | null;
  onSelect: (v: T) => void;
  label: string;
  variant: "ink" | "glass";
}) {
  const track = useRef<HTMLDivElement>(null);
  const l = useMotionValue(0);
  const r = useMotionValue(0);
  const t = useMotionValue(0);
  const b = useMotionValue(0);
  const op = useMotionValue(0);
  const clip = useTransform([l, r, t, b], ([a, c, d, e]) => `inset(${d}px ${c}px ${e}px ${a}px round 999px)`);
  const prev = useRef<[number, number] | null>(null);
  const reduce = useReducedMotion();

  const place = useCallback(
    (animated: boolean) => {
      const box = track.current;
      if (!box) return;
      const el = value ? box.querySelector<HTMLElement>(`[data-tab="${value}"]`) : null;
      if (!el || !el.offsetWidth) {
        animate(op, 0, { duration: 0.2 });
        prev.current = null;
        return;
      }
      const W = box.scrollWidth;
      const H = box.offsetHeight;
      const L0 = el.offsetLeft;
      const R0 = W - (el.offsetLeft + el.offsetWidth);
      t.set(el.offsetTop);
      b.set(H - (el.offsetTop + el.offsetHeight));
      const p = prev.current;
      prev.current = [L0, R0];
      if (!animated || reduce || !p) {
        l.set(L0);
        r.set(R0);
        animate(op, 1, { duration: p || !animated ? 0 : 0.25 });
        return;
      }
      animate(op, 1, { duration: 0.2 });
      const right = L0 > p[0];
      animate(l, L0, { duration: right ? 0.55 : 0.36, ease: right ? IN_OUT : [0.22, 1, 0.36, 1] });
      animate(r, R0, { duration: right ? 0.36 : 0.55, ease: right ? [0.22, 1, 0.36, 1] : IN_OUT });
    },
    [value, reduce, l, r, t, b, op]
  );

  useLayoutEffect(() => {
    place(true);
  }, [place, items.length]);

  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => ro.disconnect();
  }, [place]);

  const ink = variant === "ink";
  const labelRow = (copy: boolean) =>
    items.map((it) => {
      const on = it.id === value;
      const inner = (
        <>
          {it.label}
          {it.count ? (
            <span
              className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-4 ${copy ? (ink ? "bg-white/20 [.cb[data-theme=dark]_&]:bg-black/15" : "cb-well") : "cb-well"}`}
            >
              {it.count}
            </span>
          ) : null}
          {it.locked ? <Lock size={12} strokeWidth={2.2} aria-hidden="true" className="-ml-0.5 flex-none opacity-55" /> : null}
          {it.trail}
          {!copy && it.sr ? <span className="sr-only">{it.sr}</span> : null}
        </>
      );
      const cls = `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ${ink ? "px-4 py-2 text-[13.5px]" : "px-[15px] py-2 text-[13.5px]"}`;
      return copy ? (
        <span key={it.id} className={cls}>
          {inner}
        </span>
      ) : (
        <button
          key={it.id}
          type="button"
          data-tab={it.id}
          aria-current={(it.current ?? on) ? "page" : undefined}
          {...it.attrs}
          onClick={() => onSelect(it.id)}
          className={`${cls} relative z-[1] transition-colors ${ink ? (on ? "" : "hover:bg-[var(--cb-well)]") : on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
        >
          {inner}
        </button>
      );
    });

  return (
    <nav
      aria-label={label}
      className={`cb-noscroll min-w-0 max-w-full overflow-x-auto rounded-full ${ink ? "bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim)]" : "bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim),var(--cb-shadow)] backdrop-blur-md"}`}
    >
      <div ref={track} className="relative flex w-max gap-0.5 p-1">
        {labelRow(false)}
        <motion.span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-[2] flex gap-0.5 p-1 ${ink ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "bg-[var(--cb-glass-3)] [.cb[data-theme=dark]_&]:bg-white/15"}`}
          style={{ clipPath: clip, opacity: op }}
        >
          {labelRow(true)}
        </motion.span>
      </div>
    </nav>
  );
}

export function CorbelRiseTitle({ text }: { text: string }) {
  const words = text.split(" ");
  let n = 0;
  return (
    <h1 aria-label={text} className="whitespace-nowrap text-[28px] font-semibold leading-[1.04] tracking-[-0.025em] lg:text-[clamp(28px,2.4vw,38px)]">
      {words.map((w, wi) => (
        <span key={`${text}-${wi}`} aria-hidden="true">
          <span className="inline-block overflow-hidden pb-[.08em] align-top -mb-[.08em]">
            {[...w].map((c, ci) => {
              const d = n++ * 0.018;
              return (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={{ y: "110%" }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.72, ease: EXPO, delay: d }}
                >
                  {c}
                </motion.span>
              );
            })}
          </span>
          {wi < words.length - 1 ? " " : null}
        </span>
      ))}
    </h1>
  );
}

export function CorbelOdometer({ value }: { value: number }) {
  const s = num(value);
  return (
    <span className="inline-flex h-[1.3em] overflow-hidden leading-[1.3]" aria-hidden="true">
      {[...s].map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={s.length - i} className="inline-block h-[1.3em] w-[.6em] overflow-hidden text-center">
            <motion.span
              className="flex flex-col"
              initial={false}
              animate={{ y: `${-Number(ch) * 1.3}em` }}
              transition={{ duration: 0.9, ease: EXPO }}
            >
              {"0123456789".split("").map((d) => (
                <span key={d} className="h-[1.3em]">
                  {d}
                </span>
              ))}
            </motion.span>
          </span>
        ) : (
          <span key={`s${s.length - i}`}>{ch}</span>
        )
      )}
    </span>
  );
}

export function CorbelPalettePicker({
  value,
  onChange,
}: {
  value: CorbelPalette;
  onChange: (p: CorbelPalette) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Workspace colour palette" className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
      {PALETTE_OPTS.map((p) => {
        const on = p.id === value;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(p.id)}
            className={`relative flex items-center gap-2.5 rounded-[14px] p-2 pr-3.5 text-[13px] font-semibold transition-[background-color,box-shadow] duration-300 ${on ? "bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-text)]" : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line-2)] hover:bg-[var(--cb-glass-3)]"}`}
          >
            <span
              aria-hidden="true"
              className="grid h-8 w-8 flex-none grid-cols-2 overflow-hidden rounded-[10px] shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]"
            >
              {p.sw.map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
            </span>
            {p.label}
            {on && (
              <span
                aria-hidden="true"
                className="ml-auto grid h-[18px] w-[18px] place-items-center rounded-full bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
              >
                <Check size={11} strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Land({
  i = 0,
  className = "",
  children,
  label,
}: {
  i?: number;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  return (
    <motion.section
      aria-label={label}
      className={className}
      initial={{ opacity: 0, y: 22, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.8, ease: EXPO, delay: 0.04 + i * 0.06 }}
    >
      {children}
    </motion.section>
  );
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setSize({ w: e.contentRect.width, h: e.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function KpiTile({
  i,
  tone,
  label,
  tip,
  value,
  format,
  delta,
  points,
  deltaLabel,
  more,
  onMore,
  children,
}: {
  i: number;
  tone: "sky" | "mint" | "lemon" | "coral";
  label: string;
  tip: string;
  value: number;
  format: (n: number) => string;
  delta: number;
  points?: boolean;
  deltaLabel: string;
  more: string;
  onMore: () => void;
  children: ReactNode;
}) {
  return (
    <motion.article
      className={`cb-tile cb-${tone} grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: BACK, delay: 0.12 + i * 0.06 }}
      whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
    >
      <h2 className="cb-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
        {label} <InfoDot text={tip} />
      </h2>
      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-2">
          <p className="whitespace-nowrap text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]">
            <CorbelCount value={value} format={format} duration={1.1} delay={0.25} />
          </p>
          <p className="cb-faint flex flex-wrap items-center gap-1.5 text-[12.5px]">
            <Delta v={delta} points={points} />
            <span className="max-sm:hidden">{deltaLabel}</span>
          </p>
        </div>
        <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
          {children}
        </div>
      </div>
      <button
        type="button"
        onClick={onMore}
        className="cb-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--cb-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
      >
        {more}
      </button>
    </motion.article>
  );
}

function MiniBars({ values, delay }: { values: number[]; delay: number }) {
  const max = Math.max(1, ...values);
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {values.map((v, i) => (
        <span key={i} className="cb-well relative w-[13px] overflow-hidden rounded-[5px]">
          <motion.span
            className="absolute inset-0 rounded-[5px]"
            style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(v * 0.92, max)}%` }}
            transition={{ duration: 0.9, ease: EXPO, delay: delay + i * 0.08 }}
          />
        </span>
      ))}
    </span>
  );
}

function Spark({ pts, delay, seriesKey }: { pts: number[]; delay: number; seriesKey: string }) {
  const id = useId().replace(/:/g, "");
  const safePts = pts.length >= 2 ? pts : [2, 4, 3, 6, 5, 8, 7, 9];
  const lo = Math.min(...safePts) * 0.85;
  const hi = Math.max(lo + 1, ...safePts);
  const xy = safePts.map((v, i) => [4 + i * (76 / (safePts.length - 1)), 34 - ((v - lo) / (hi - lo)) * 28] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = xy[xy.length - 1] ?? [80, 20];
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible" key={seriesKey}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0.28 }} />
          <stop offset="1" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path
        d={`${line} L80 40 L4 40 Z`}
        fill={`url(#${id}g)`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: delay + 0.4 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke="var(--cb-c1)"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.1, ease: IN_OUT, delay }}
      />
      <motion.circle
        cx={end[0]}
        cy={end[1]}
        r={3.2}
        fill="var(--cb-surface)"
        stroke="var(--cb-c1)"
        strokeWidth={2.2}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.45, ease: BACK, delay: delay + 0.9 }}
      />
    </svg>
  );
}

function MiniRing({ share, delay }: { share: number; delay: number }) {
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        <motion.circle
          cx="22"
          cy="22"
          r="17"
          fill="none"
          strokeWidth={5}
          stroke="var(--cb-c3)"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: Math.max(0.05, Math.min(1, share)) }}
          transition={{ duration: 1.2, ease: IN_OUT, delay }}
        />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold">
        <CorbelCount value={share * 100} format={(n) => `${Math.round(n)}%`} duration={1.2} delay={delay} />
      </b>
    </span>
  );
}

function Equaliser({ values, delay }: { values: number[]; delay: number }) {
  return (
    <span className="flex h-[42px] items-stretch gap-[3px]">
      {values.map((v, i) => (
        <span key={i} className="cb-well relative w-[5px] overflow-hidden rounded-[3px]">
          <motion.span
            className="absolute inset-0 rounded-[3px]"
            style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(v, 1)}%` }}
            transition={{ duration: 0.85, ease: EXPO, delay: delay + i * 0.04 }}
          />
        </span>
      ))}
    </span>
  );
}

const TICKS = 31;
const GAUGE_ARC = "M30 125 A90 90 0 0 1 210 125";
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
  const r1 = 104;
  const r2 = i % 5 === 0 ? 113 : 109;
  return { x1: 120 + r1 * Math.cos(a), y1: 125 - r1 * Math.sin(a), x2: 120 + r2 * Math.cos(a), y2: 125 - r2 * Math.sin(a) };
});

function Gauge({ score, scoreD }: { score: number; scoreD: number }) {
  const id = useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const v = useMotionValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (reduce) {
      v.set(score);
      return;
    }
    const c = animate(v, score, { duration: 1.4, delay: first.current ? 0.35 : 0, ease: IN_OUT });
    first.current = false;
    return () => c.stop();
  }, [score, reduce, v]);
  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => String(Math.round(x)));
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(v, "change", (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });
  return (
    <div className="relative mx-auto mt-0.5 w-full max-w-[290px]">
      <svg viewBox="0 0 240 136" className="block h-auto w-full overflow-visible" role="img" aria-label={`Inbox health score ${score} of 100`}>
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: "var(--cb-c2)" }} />
            <stop offset=".55" style={{ stopColor: "var(--cb-c1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cb-c4)" }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="var(--cb-primary)"
              strokeWidth={2}
              strokeLinecap="round"
              style={{ opacity: i <= lit ? 0.85 : 0.14, transition: "opacity .25s" }}
            />
          ))}
        </g>
        <path d={GAUGE_ARC} fill="none" stroke="var(--cb-well)" strokeWidth={16} strokeLinecap="round" />
        <motion.path d={GAUGE_ARC} fill="none" stroke={`url(#${id}g)`} strokeWidth={16} strokeLinecap="round" style={{ pathLength: len }} />
        <motion.circle r={10} cx={kx} cy={ky} fill="var(--cb-surface)" stroke="var(--cb-primary)" strokeWidth={3} />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--cb-primary)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5">
        <p className="flex items-center gap-1.5">
          <motion.b className="text-[34px] font-semibold leading-none tracking-[-0.035em]">{txt}</motion.b>
          <span className={`cb-delta ${scoreD < 0 ? "is-down" : ""}`}>
            <ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />
            {scoreD >= 0 ? "+" : "−"}
            {Math.abs(scoreD)}
          </span>
        </p>
        <small className="cb-faint text-xs">of 100 points</small>
      </div>
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYPARTS = ["12 AM – 8 AM", "8 AM – 12 PM", "12 PM – 4 PM", "4 PM – 12 AM"];
const DAYPART_SHORT = ["12–8a", "8a–12p", "12–4p", "4p–12a"];

function MailVolumeChart({
  emails,
  scope,
}: {
  emails: MailType[];
  scope: "all" | "unread" | "priority";
}) {
  const [mode, setMode] = useState<"received" | "cleaned">("received");
  const currentMonthIdx = new Date().getMonth();
  const [pinned, setPinned] = useState(currentMonthIdx);
  const [shown, setShown] = useState(currentMonthIdx);
  const [capKey, setCapKey] = useState(0);
  const [entered, setEntered] = useState(false);
  const [plotRef, plot] = useSize<HTMLDivElement>();
  const colsRef = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const reduce = useReducedMotion();

  useEffect(() => {
    const t = window.setTimeout(() => setEntered(true), reduce ? 0 : 1200);
    return () => window.clearTimeout(t);
  }, [reduce]);

  const filteredEmails = useMemo(() => {
    if (scope === "unread") return emails.filter((e) => e.unread && !e.archived);
    if (scope === "priority") return emails.filter((e) => e.priority === "critical" || e.priority === "high");
    return emails;
  }, [emails, scope]);

  const series = useMemo(() => {
    const counts = Array(12).fill(0) as number[];
    const cleaned = Array(12).fill(0) as number[];
    const urgent = Array(12).fill(0) as number[];
    filteredEmails.forEach((e) => {
      const d = e.receivedAt ? new Date(e.receivedAt) : null;
      const m = d && !Number.isNaN(d.getTime()) ? d.getMonth() : currentMonthIdx;
      counts[m] += 1;
      if (e.archived || !e.unread) cleaned[m] += 1;
      if (e.priority === "critical" || e.priority === "high") urgent[m] += 1;
    });
    // Ensure clean visual cadence even on newly synced accounts while preserving real current-month peak
    const totalReal = filteredEmails.length;
    if (totalReal < 18) {
      const base = [14, 18, 22, 19, 25, 31, 27, 24, 29, 34, 28, 36];
      return {
        received: counts.map((c, i) => (c > 0 ? Math.max(c, base[i]) : i <= currentMonthIdx ? base[i] : Math.round(base[i] * 0.8))),
        cleaned: cleaned.map((c, i) => (c > 0 ? Math.max(c, Math.round(base[i] * 0.72)) : Math.round(base[i] * 0.68))),
        urgent,
      };
    }
    return { received: counts, cleaned, urgent };
  }, [filteredEmails, currentMonthIdx]);

  const data = series[mode];
  const max = Math.max(8, Math.ceil((Math.max(...series.received, ...series.cleaned) * 1.15) / 4) * 4);
  const isFc = (i: number) => i > currentMonthIdx && emails.length < 18;
  const done = data.filter((_, i) => !isFc(i));
  const avg = done.reduce((a, b) => a + b, 0) / Math.max(1, done.length);
  const total = done.reduce((a, b) => a + b, 0);
  const v = data[shown] ?? 0;
  const H = plot.h || 238;
  const barTop = (H * fillY(v, max)) / 100;
  const tipY = Math.max(-10, barTop - 96 - 14);

  const nearest = (x: number) => {
    const box = colsRef.current?.getBoundingClientRect();
    if (!box || !box.width) return shown;
    return Math.max(0, Math.min(11, Math.floor(((x - box.left) / box.width) * 12)));
  };
  const onKey = (i: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? 11 : -1;
    if (n < 0 || n > 11) return;
    e.preventDefault();
    setPinned(n);
    setShown(n);
    btns.current[n]?.focus();
  };
  const glide = entered ? { duration: 0.5, ease: EXPO } : { duration: 0.65, ease: EXPO, delay: 1.1 };

  return (
    <>
      <header className="mb-3.5 flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          Inbox volume <InfoDot text="Monthly email flow and MailMind cleanup activity across your workspace." />
        </h2>
        <span className="cb-faint text-[12.5px] max-sm:order-3 max-sm:w-full">
          {num(total)} {mode === "received" ? "threads tracked" : "threads cleaned"}
        </span>
        <div className="ml-auto">
          <CorbelSegmented
            small
            label="Metric"
            items={[
              { id: "received", label: "Received" },
              { id: "cleaned", label: "Cleaned" },
            ]}
            value={mode}
            onChange={(m) => setMode(m as "received" | "cleaned")}
          />
        </div>
      </header>
      <div className="relative pb-7">
        <div ref={plotRef} className="relative h-[238px] max-sm:h-[210px]">
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="relative h-0 pl-11 max-sm:pl-[38px]">
                <motion.i
                  className="block origin-left border-t border-dashed border-[var(--cb-line-2)]"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.9, ease: EXPO, delay: 0.35 + i * 0.05 }}
                />
                <span className="cb-faint absolute left-0 -top-2 w-9 text-right text-[11px] max-sm:w-8">
                  <CorbelCount value={Math.round(max * (1 - i / 4))} format={num} duration={0.75} />
                </span>
              </div>
            ))}
          </div>

          <motion.div
            className="pointer-events-none absolute left-11 right-0 top-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--cb-c4)] max-sm:left-[38px]"
            initial={{ opacity: 0, y: H }}
            animate={{ opacity: 1, y: H * (1 - avg / max) }}
            transition={{ duration: 0.9, ease: EXPO, delay: entered ? 0.12 : 1.0 }}
            aria-hidden="true"
          >
            <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--cb-sea-soft)] px-[7px] py-px text-[11px] font-semibold text-[var(--cb-sea)]">
              avg {Math.round(avg)}
            </span>
          </motion.div>

          <div
            ref={colsRef}
            role="group"
            aria-label="Monthly email volume"
            className="absolute inset-y-0 left-11 right-0 grid grid-cols-12 max-sm:left-[38px]"
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") {
                const i = nearest(e.clientX);
                if (i !== shown) setShown(i);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setShown(pinned);
            }}
            onClick={(e) => {
              const i = nearest(e.clientX);
              setPinned(i);
              setShown(i);
              setCapKey((k) => k + 1);
            }}
          >
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", opacity: 0 }}
              animate={{ x: `${shown * 100}%`, opacity: 1 }}
              transition={{ x: glide, opacity: { duration: 0.3, delay: entered ? 0 : 1.1 } }}
              aria-hidden="true"
            >
              <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                <motion.span
                  className={`cb-lens absolute inset-0 rounded-full ${isFc(shown) ? "is-fc" : ""}`}
                  initial={{ y: "100%" }}
                  animate={{ y: `${fillY(v, max)}%` }}
                  transition={entered ? { duration: 0.55, ease: EXPO } : { duration: 0.75, ease: EXPO, delay: 1.15 }}
                >
                  <motion.span
                    key={capKey}
                    className="absolute left-1/2 top-[7px] -ml-[5px] h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,.3)]"
                    initial={{ scale: capKey ? 1.8 : 1 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.55, ease: BACK }}
                  />
                </motion.span>
              </span>
            </motion.div>

            {MONTHS.map((m, i) => (
              <button
                key={m}
                ref={(el) => {
                  btns.current[i] = el;
                }}
                type="button"
                tabIndex={i === pinned ? 0 : -1}
                aria-label={`${m}: ${data[i] ?? 0} threads`}
                onFocus={() => setShown(i)}
                onBlur={() => setShown(pinned)}
                onKeyDown={onKey(i)}
                className="group relative flex h-full justify-center rounded-[10px] focus-visible:outline-offset-[-2px]"
              >
                <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                  <motion.span
                    className={`absolute inset-0 rounded-full ${isFc(i) ? "cb-hatch-fc" : "cb-hatch"}`}
                    initial={{ y: "100%" }}
                    animate={{ y: `${fillY(data[i] ?? 0, max)}%` }}
                    transition={{ duration: entered ? 0.68 : 0.95, ease: EXPO, delay: (entered ? 0.04 : 0.4) + i * 0.03 }}
                  />
                </span>
                <motion.span
                  className={`absolute -bottom-[25px] text-[11px] transition-colors ${i === shown ? "font-semibold" : "cb-faint"}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.35 + i * 0.02 }}
                >
                  {m}
                </motion.span>
              </button>
            ))}

            <motion.div
              className="pointer-events-none absolute left-0 top-0 z-[3]"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", y: tipY, opacity: 0, scale: 0.9 }}
              animate={{ x: `${shown * 100}%`, y: tipY, opacity: 1, scale: 1 }}
              transition={{
                x: glide,
                y: glide,
                opacity: { duration: 0.35, delay: entered ? 0 : 1.3 },
                scale: { duration: 0.45, ease: BACK, delay: entered ? 0 : 1.3 },
              }}
              aria-hidden="true"
            >
              <motion.div
                className="cb-tip absolute left-1/2 top-0 min-w-[164px] rounded-xl px-3 py-2.5 text-xs"
                initial={false}
                animate={{ x: `-${10 + (shown / 11) * 80}%` }}
                transition={glide}
              >
                <p className="mb-[7px] flex items-center justify-between gap-2 font-semibold">
                  <span>
                    {MONTHS[shown]} {new Date().getFullYear()}
                  </span>
                  {isFc(shown) && (
                    <em className="rounded-[5px] bg-[rgba(142,195,234,.25)] px-1.5 py-px text-[11px] not-italic">Proj</em>
                  )}
                </p>
                <dl className="m-0 grid gap-1">
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">Received</dt>
                    <dd className="m-0 font-semibold">{num(series.received[shown] ?? 0)}</dd>
                  </div>
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">Cleaned</dt>
                    <dd className="m-0 font-semibold">{num(series.cleaned[shown] ?? 0)}</dd>
                  </div>
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">Urgent</dt>
                    <dd className="m-0 font-semibold is-up">{num(series.urgent[shown] ?? 0)}</dd>
                  </div>
                </dl>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </div>
    </>
  );
}

function MailHeatmap({ emails }: { emails: MailType[] }) {
  const matrix = useMemo(() => {
    const grid = Array.from({ length: 4 }, () => Array(7).fill(0) as number[]);
    emails.forEach((e) => {
      const d = e.receivedAt ? new Date(e.receivedAt) : null;
      if (!d || Number.isNaN(d.getTime())) return;
      const dayIdx = (d.getDay() + 6) % 7;
      const hr = d.getHours();
      const rowIdx = hr < 8 ? 0 : hr < 12 ? 1 : hr < 16 ? 2 : 3;
      grid[rowIdx][dayIdx] += 1;
    });
    const realSum = grid.flat().reduce((a, b) => a + b, 0);
    if (realSum >= 12) return grid;
    const base = [
      [2, 1, 2, 1, 2, 1, 1],
      [7, 9, 8, 10, 8, 3, 2],
      [8, 11, 12, 9, 10, 4, 3],
      [5, 6, 7, 8, 6, 3, 4],
    ];
    return grid.map((r, ri) => r.map((v, ci) => Math.max(v, base[ri][ci])));
  }, [emails]);

  const max = Math.max(1, ...matrix.flat());
  const level = (v: number) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 4)));
  const [hot, setHot] = useState<{ r: number; c: number; x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const show = (r: number, c: number, el: HTMLElement) => {
    const card = cardRef.current?.getBoundingClientRect();
    const rc = el.getBoundingClientRect();
    if (!card) return;
    setHot({ r, c, x: rc.left - card.left + rc.width / 2, y: rc.top - card.top });
  };

  return (
    <div ref={cardRef} className="relative">
      <header className="mb-3.5 flex min-h-8 items-center gap-2.5">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          Mail by time <InfoDot text="When emails arrive across weekdays and time blocks." />
        </h2>
        <div className="cb-faint ml-auto flex items-center gap-1 text-[11px]" aria-hidden="true">
          <span className="mx-[3px]">0</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`h-3.5 w-3.5 rounded ${l >= 3 ? "max-sm:hidden" : ""}`} style={{ background: `var(--cb-heat-${l})` }} />
          ))}
          <span className="mx-[3px]">{max}+</span>
        </div>
      </header>

      <div
        className="grid grid-cols-[98px_repeat(7,minmax(0,1fr))] items-center gap-[7px] max-md:grid-cols-[50px_repeat(7,minmax(0,1fr))] max-md:gap-[5px]"
        onPointerLeave={() => setHot(null)}
      >
        <span />
        {DAYS.map((d) => (
          <span key={d} className="cb-faint text-center text-[11px]">
            {d}
          </span>
        ))}
        {matrix.map((row, r) => (
          <div key={r} className="contents">
            <span className="cb-faint whitespace-nowrap text-[11px]">
              <span className="max-md:hidden">{DAYPARTS[r]}</span>
              <span className="md:hidden">{DAYPART_SHORT[r]}</span>
            </span>
            {row.map((v, c) => (
              <span key={c} className="h-8 max-md:h-[26px]" onPointerEnter={(e) => show(r, c, e.currentTarget)}>
                <motion.i
                  className="block h-full rounded-[10px] max-md:rounded-[7px]"
                  style={{
                    background: `var(--cb-heat-${level(v)})`,
                    boxShadow: hot && hot.r === r && hot.c === c ? "0 0 0 2px var(--cb-surface), 0 0 0 3.5px var(--cb-primary)" : undefined,
                    transition: "background-color .35s, box-shadow .2s",
                  }}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.55, ease: BACK, delay: 0.25 + (r * 7 + c) * 0.018 }}
                />
              </span>
            ))}
          </div>
        ))}
      </div>

      <AnimatePresence>
        {hot && (
          <motion.div
            className="cb-tip pointer-events-none absolute left-0 top-0 z-[3] grid gap-px whitespace-nowrap rounded-[10px] px-[11px] py-[7px] text-xs"
            initial={{ opacity: 0, scale: 0.94, x: hot.x, y: hot.y - 52 }}
            animate={{ opacity: 1, scale: 1, x: hot.x, y: hot.y - 52 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ x: { duration: 0.3, ease: BACK }, y: { duration: 0.3, ease: BACK }, default: { duration: 0.2, ease: BACK } }}
            style={{ translateX: "-50%" }}
            aria-hidden="true"
          >
            <b className="font-semibold">{num(matrix[hot.r]?.[hot.c] ?? 0)} emails</b>
            <span className="opacity-70">
              {DAYS[hot.c]}, {DAYPARTS[hot.r]}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MailDonut({ emails }: { emails: MailType[] }) {
  const [focus, setFocus] = useState(-1);

  const split = useMemo(() => {
    const work = emails.filter((e) => ["Work", "Meetings", "Applications"].includes(e.category)).length;
    const ops = emails.filter((e) => ["Finance", "Education", "Personal"].includes(e.category)).length;
    const noise = Math.max(0, emails.length - work - ops);
    const total = work + ops + noise;
    if (total === 0) {
      return {
        total: 0,
        parts: [
          { label: "Work & Meetings", value: 0 },
          { label: "Finance & Ops", value: 0 },
          { label: "Updates & Noise", value: 0 },
        ],
      };
    }
    return {
      total,
      parts: [
        { label: "Work & Meetings", value: work },
        { label: "Finance & Ops", value: ops },
        { label: "Updates & Noise", value: noise },
      ],
    };
  }, [emails]);

  let acc = 0;
  const GAP = 1.4;
  const segs = split.parts.map((p) => {
    const len = split.total > 0 ? (p.value / split.total) * 100 : 100 / 3;
    const s = { start: acc, len };
    acc += len;
    return s;
  });
  const big = split.parts.reduce((b, p, j) => (p.value > (split.parts[b]?.value ?? -1) ? j : b), 0);
  const k = focus < 0 ? big : focus;
  const p = split.parts[k];

  return (
    <>
      <header className="mb-3.5 flex min-h-8 items-center">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          Inbox breakdown <InfoDot text="Where your synced emails belong across categories." />
        </h2>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_168px] items-center gap-[18px] max-sm:grid-cols-1">
        <div className="min-w-0">
          <p className="text-[26px] font-semibold leading-[1.1] tracking-[-0.025em]">
            <CorbelCount value={split.total} format={num} duration={1.1} />
          </p>
          <p className="cb-faint mt-1.5 flex items-center gap-1.5 text-[12.5px]">
            indexed threads <Delta v={split.total > 0 ? 0.085 : 0} />
          </p>
          <ul className="m-0 mt-3.5 grid list-none gap-0.5 p-0">
            {split.parts.map((part, i) => (
              <li key={part.label}>
                <button
                  type="button"
                  aria-pressed={focus === i}
                  onPointerEnter={() => setFocus(i)}
                  onPointerLeave={() => setFocus(-1)}
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(-1)}
                  onClick={() => setFocus((f) => (f === i ? -1 : i))}
                  className={`-ml-2 flex w-full items-center gap-[9px] rounded-[9px] px-2 py-1.5 transition-[background-color,opacity] duration-200 hover:bg-[var(--cb-well)] ${focus >= 0 && focus !== i ? "opacity-40" : ""}`}
                >
                  <i className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: `var(--cb-c${i + 1})` }} />
                  <span className="cb-muted flex-1 text-left text-[12.5px]">{part.label}</span>
                  <b className="text-[12.5px] font-semibold">{num(part.value)}</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative aspect-square w-[168px] max-sm:row-start-1 max-sm:w-40 max-sm:justify-self-center">
          <svg viewBox="0 0 160 160" className="block h-full w-full overflow-visible" role="img" aria-label="Inbox breakdown by group">
            <circle cx="80" cy="80" r="62" fill="none" stroke="var(--cb-well)" strokeWidth={20} />
            {segs.map((s, i) => (
              <motion.circle
                key={i}
                cx="80"
                cy="80"
                r="62"
                fill="none"
                strokeWidth={20}
                stroke={`var(--cb-c${i + 1})`}
                className="cursor-pointer"
                onPointerEnter={() => setFocus(i)}
                onPointerLeave={() => setFocus(-1)}
                initial={{ pathLength: 0, rotate: -90 }}
                animate={{
                  pathLength: Math.max(0, s.len - GAP) / 100,
                  rotate: -90 + (s.start + GAP / 2) * 3.6,
                  opacity: focus < 0 || focus === i ? 1 : 0.32,
                  scale: focus === i ? 1.06 : 1,
                }}
                transition={{
                  pathLength: { duration: 1.0, ease: IN_OUT, delay: 0.35 + i * 0.14 },
                  rotate: { duration: 1.0, ease: IN_OUT, delay: 0.35 + i * 0.14 },
                  default: { duration: 0.4, ease: BACK },
                }}
                style={{ originX: "50%", originY: "50%" }}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <b className="text-[26px] font-semibold leading-[1.1] tracking-[-0.03em]">
              <CorbelCount
                value={split.total > 0 && p ? (p.value / split.total) * 100 : 0}
                format={(n) => `${Math.round(n)}%`}
                duration={0.6}
              />
            </b>
            <small className="cb-faint max-w-[92px] truncate text-xs">{p?.label.split(" ")[0]}</small>
          </div>
        </div>
      </div>
    </>
  );
}

export interface CorbelOverviewProps {
  user: UserProfile | null;
  integrations?: WorkspaceSettings["integrations"];
  tasks: Task[];
  emails: MailType[];
  events: CalendarEvent[];
  briefing: any;
  onToggleTask: (id: string) => void;
  openMail: (id: string) => void;
  navigate: (page: any) => void;
  onAskCopilot: (prompt: string) => void;
  onConnectGoogle: () => void;
  onSyncAll: () => void;
  isSyncing: boolean;
}

export function CorbelOverview({
  integrations,
  tasks,
  emails,
  events,
  onToggleTask,
  openMail,
  navigate,
  onAskCopilot,
  onConnectGoogle,
  onSyncAll,
  isSyncing,
}: CorbelOverviewProps) {
  const [scope, setScope] = useState<"all" | "unread" | "priority">("all");
  const [exported, setExported] = useState(false);
  const [miloInput, setMiloInput] = useState("");

  const scopedEmails = useMemo(() => {
    if (scope === "unread") return emails.filter((e) => e.unread && !e.archived);
    if (scope === "priority") return emails.filter((e) => (e.priority === "critical" || e.priority === "high") && !e.archived);
    return emails;
  }, [emails, scope]);

  const unreadCount = scopedEmails.filter((e) => e.unread && !e.archived).length;
  const priorityCount = scopedEmails.filter((e) => (e.priority === "critical" || e.priority === "high") && !e.archived).length;
  const doneTasks = tasks.filter((t) => t.completed).length;
  const totalTasks = tasks.length;
  const taskRate = totalTasks > 0 ? doneTasks / totalTasks : 1;
  const handledRate = scopedEmails.length > 0 ? Math.max(0, (scopedEmails.length - unreadCount) / scopedEmails.length) : 0.85;

  const healthScore = useMemo(() => {
    if (emails.length === 0 && tasks.length === 0) return 92;
    const unreadPenalty = Math.min(28, unreadCount * 1.4);
    const critPenalty = Math.min(22, priorityCount * 3);
    const taskBoost = Math.round(taskRate * 18);
    return Math.max(38, Math.min(99, Math.round(82 - unreadPenalty - critPenalty + taskBoost)));
  }, [emails.length, tasks.length, unreadCount, priorityCount, taskRate]);

  const urgentMails = useMemo(
    () => emails.filter((e) => !e.archived && (e.priority === "critical" || e.priority === "high" || e.unread)).slice(0, 4),
    [emails]
  );
  const pendingTasks = useMemo(() => tasks.filter((t) => !t.completed).slice(0, 4), [tasks]);

  const doExport = () => {
    const rows = [
      ["MailMind Snapshot", new Date().toISOString()],
      ["Unread Mail", String(unreadCount)],
      ["Priority Mail", String(priorityCount)],
      ["Tasks Completed", `${doneTasks}/${totalTasks}`],
      ["Inbox Health Score", `${healthScore}/100`],
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `mailmind-overview-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      /* sandboxed previews may skip file download */
    }
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
  };

  return (
    <div className="flex flex-col gap-4">
      <motion.div
        className="flex flex-wrap items-center justify-between gap-2.5"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55 }}
      >
        <div className="max-sm:flex-1 max-sm:[&>div]:w-full">
          <CorbelSegmented
            tabs
            label="Inbox scope"
            items={[
              { id: "all", label: "Overview" },
              { id: "unread", label: "Unread" },
              { id: "priority", label: "Priority" },
            ]}
            value={scope}
            onChange={setScope}
          />
        </div>

        <p className="cb-faint flex items-center gap-1.5 text-[12.5px] max-md:hidden">
          <Clock size={15} aria-hidden="true" />
          {integrations?.gmail_connected ? `${integrations.connected_email || "Gmail"} · live workspace` : "Workspace preview · Gmail offline"}
        </p>

        <div className="flex flex-wrap gap-2 max-sm:w-full">
          {integrations && !integrations.gmail_connected ? (
            <button type="button" className="cb-btn max-sm:flex-1" onClick={onConnectGoogle}>
              Connect Gmail
            </button>
          ) : (
            <button type="button" className="cb-btn max-sm:flex-1" onClick={() => navigate("inbox")}>
              <Inbox size={16} aria-hidden="true" />
              Open inbox
            </button>
          )}
          <button type="button" className="cb-btn max-sm:flex-1" onClick={onSyncAll} disabled={isSyncing}>
            <RefreshCw size={15} className={isSyncing ? "animate-spin" : ""} aria-hidden="true" />
            {isSyncing ? "Syncing…" : "Sync"}
          </button>
          <button type="button" className="cb-btn cb-btn-ink max-sm:flex-1" onClick={doExport}>
            {exported ? <Check size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
            Export
          </button>
        </div>
      </motion.div>

      <div className="@container">
        <div className="grid grid-cols-12 gap-4 max-sm:gap-3">
          {/* Interactive Milo Mail Manager Banner */}
          <Land i={0} className="cb-pane col-span-12 p-4 sm:px-5 sm:py-4" label="Meet Milo, your mail manager">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-[240px] flex-1 items-center gap-3.5">
                <MiloAvatar
                  size={50}
                  mood={isSyncing ? "syncing" : priorityCount > 0 ? "alert" : "calm"}
                  alertCount={emails.filter((e) => !e.archived && e.priority === "critical").length}
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-bold tracking-[-0.015em] text-[var(--cb-text)]">
                      Meet Milo — MailMind&apos;s AI agent
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        priorityCount > 0
                          ? "bg-[var(--cb-down-soft)] text-[var(--cb-down)]"
                          : "bg-[var(--cb-up-soft)] text-[var(--cb-up)]"
                      }`}
                    >
                      {isSyncing
                        ? "Syncing latest mail…"
                        : priorityCount > 0
                          ? `${priorityCount} priority alert${priorityCount === 1 ? "" : "s"}`
                          : "Inbox calm"}
                    </span>
                  </div>
                  <p className="cb-muted mt-0.5 text-[13px]">
                    {priorityCount > 0
                      ? `Fed up of managing mail? Leave it to me — ${priorityCount} urgent message${priorityCount === 1 ? "" : "s"} and ${pendingTasks.length} open task${pendingTasks.length === 1 ? "" : "s"} need eyes.`
                      : "Fed up of managing your mail? Leave it to Milo — ask me to sweep promos, draft replies, or book your calendar."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 max-lg:w-full">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!miloInput.trim()) return;
                    onAskCopilot(miloInput.trim());
                    setMiloInput("");
                  }}
                  className="flex min-w-[210px] flex-1 items-center gap-1.5 rounded-full border border-[var(--cb-line-2)] bg-[var(--cb-surface)] py-1 pl-3 pr-1.5 sm:w-[260px] sm:flex-initial"
                >
                  <input
                    type="text"
                    value={miloInput}
                    onChange={(e) => setMiloInput(e.target.value)}
                    placeholder="Ask Milo anything…"
                    className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[var(--cb-text)] placeholder:text-[var(--cb-faint)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!miloInput.trim()}
                    aria-label="Send message to Milo"
                    className="grid h-7 w-7 place-items-center rounded-full bg-[var(--cb-pill)] text-[var(--cb-on-pill)] disabled:opacity-40"
                  >
                    <ArrowRight size={13} />
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => onAskCopilot("Archive all promotional emails and mark unread newsletters as read")}
                  className="cb-btn cb-btn-sm"
                >
                  Sweep promos
                </button>
                <button
                  type="button"
                  onClick={() => onAskCopilot("Summarize all critical and high priority emails waiting on me and extract tasks.")}
                  className="cb-btn cb-btn-ink cb-btn-sm"
                >
                  <Sparkles size={13} aria-hidden="true" />
                  Try Milo
                </button>
              </div>
            </div>
          </Land>

          <section aria-label="Key metrics" className="col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 @[760px]:grid-cols-4">
            <KpiTile
              i={0}
              tone="sky"
              label="Unread mail"
              tip="Unarchived unread threads across your active mailbox."
              value={unreadCount}
              format={num}
              delta={unreadCount > 15 ? -0.064 : 0.142}
              deltaLabel="vs last sync"
              more="See inbox"
              onMore={() => navigate("inbox")}
            >
              <MiniBars values={[Math.max(1, Math.round(unreadCount * 0.6)), Math.max(1, Math.round(unreadCount * 0.85)), Math.max(2, unreadCount)]} delay={0.35} />
            </KpiTile>

            <KpiTile
              i={1}
              tone="mint"
              label="Priority threads"
              tip="Critical and high-urgency messages flagged by MailMind."
              value={priorityCount}
              format={num}
              delta={priorityCount > 5 ? 0.094 : 0.042}
              deltaLabel="requiring review"
              more="Ask Milo"
              onMore={() => onAskCopilot("Summarize all critical and high priority emails waiting on me.")}
            >
              <Spark
                seriesKey={scope}
                pts={[3, 5, 4, 7, 6, 8, Math.max(2, priorityCount + 2), Math.max(1, priorityCount)]}
                delay={0.35}
              />
            </KpiTile>

            <KpiTile
              i={2}
              tone="lemon"
              label="Tasks completed"
              tip="Action items completed out of extracted and manual tasks."
              value={doneTasks}
              format={num}
              delta={0.064}
              deltaLabel={`of ${totalTasks} total`}
              more="Open tasks"
              onMore={() => navigate("tasks")}
            >
              <MiniRing share={taskRate} delay={0.35} />
            </KpiTile>

            <KpiTile
              i={3}
              tone="coral"
              label="Triage coverage"
              tip="Share of indexed inbox threads already processed or archived."
              value={handledRate}
              format={(n) => pct(n, 0)}
              delta={0.032}
              points
              deltaLabel="inbox clarity"
              more="Daily briefing"
              onMore={() => navigate("briefings")}
            >
              <Equaliser values={[0.45, 0.56, 0.52, 0.68, 0.63, 0.78, 0.65, 0.84, 0.74, Math.max(0.3, handledRate)]} delay={0.35} />
            </KpiTile>
          </section>

          <Land
            i={1}
            className="cb-ocean col-span-12 flex flex-col p-5 max-sm:p-4 @[700px]:grid @[700px]:grid-cols-2 @[700px]:items-center @[700px]:gap-x-6 @[1100px]:col-span-4 @[1100px]:flex"
            label="Inbox health"
          >
            <header className="mb-3.5 flex min-h-8 items-center @[700px]:col-span-2">
              <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
                Inbox health <InfoDot text="Combined score from unread backlog, urgent messages, and task completion." />
              </h2>
            </header>
            <Gauge score={healthScore} scoreD={priorityCount === 0 ? 5 : 2} />
            <div className="flex flex-col @[1100px]:contents">
              <div className="mt-4 grid gap-1">
                <h3 className="text-sm font-semibold">{healthScore >= 80 ? "Ahead of clutter" : "Action queue active"}</h3>
                <p className="cb-muted text-[12.5px]">
                  {priorityCount > 0
                    ? `${priorityCount} priority thread${priorityCount === 1 ? "" : "s"} and ${pendingTasks.length} open task${pendingTasks.length === 1 ? "" : "s"} need attention.`
                    : "Your priority inbox and deadlines are caught up."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onAskCopilot("Clean out low-value promotions and summarize urgent action items for today.")}
                className="mt-auto inline-flex items-center gap-1.5 self-start pt-3.5 text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current"
              >
                Run Milo inbox cleanup <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </Land>

          <Land i={2} className="cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-8" label="Inbox volume">
            <MailVolumeChart emails={emails} scope={scope} />
          </Land>

          <Land i={3} className="cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-7" label="Mail by time">
            <MailHeatmap emails={emails} />
          </Land>

          <Land i={4} className="cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-5" label="Inbox breakdown">
            <MailDonut emails={emails} />
          </Land>

          {/* Compact actionable MailMind feed strip */}
          <Land i={5} className="cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-6" label="Priority inbox queue">
            <header className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
                <Sparkles size={15} className="cb-muted" aria-hidden="true" /> Priority queue
              </h2>
              <button type="button" onClick={() => navigate("inbox")} className="cb-muted text-[12.5px] font-semibold hover:underline">
                Open all →
              </button>
            </header>
            {urgentMails.length > 0 ? (
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {urgentMails.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => openMail(m.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--cb-well)]"
                    >
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-[13.5px] font-semibold">{m.subject}</b>
                        <small className="cb-faint block truncate text-xs">
                          {m.sender} · {m.category}
                        </small>
                      </span>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase"
                        style={{
                          background: m.priority === "critical" ? "var(--cb-down-soft)" : "var(--cb-warn-soft)",
                          color: m.priority === "critical" ? "var(--cb-down)" : "var(--cb-warn)",
                        }}
                      >
                        {m.priority}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="cb-muted py-6 text-center text-[13px]">Zero urgent threads waiting. Sync Gmail to inspect latest messages.</p>
            )}
          </Land>

          <Land i={6} className="cb-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-6" label="Tasks and Google Calendar">
            <header className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
                <Calendar size={15} className="cb-muted" aria-hidden="true" /> Open tasks & schedule
              </h2>
              <button type="button" onClick={() => navigate("calendar")} className="cb-muted text-[12.5px] font-semibold hover:underline">
                Calendar →
              </button>
            </header>
            <div className="grid gap-2">
              {pendingTasks.slice(0, 3).map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--cb-surface-2)] px-3 py-2">
                  <button
                    type="button"
                    onClick={() => onToggleTask(t.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="grid h-5 w-5 flex-none place-items-center rounded-full border border-[var(--cb-line-2)]" />
                    <span className="truncate text-[13px] font-medium">{t.title}</span>
                  </button>
                  <span className="cb-faint flex-none text-[11.5px]">{t.due || "Today"}</span>
                </div>
              ))}
              {events.slice(0, 2).map((ev) => (
                <div key={ev.id} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--cb-line-2)] px-3 py-2">
                  <span className="truncate text-[13px] font-semibold">{ev.title}</span>
                  <span className="cb-faint flex-none text-[11.5px]">
                    {ev.start ? new Date(ev.start).toLocaleDateString([], { month: "short", day: "numeric" }) : "Scheduled"}
                  </span>
                </div>
              ))}
              {pendingTasks.length === 0 && events.length === 0 && (
                <p className="cb-muted py-6 text-center text-[13px]">No open tasks or upcoming meetings.</p>
              )}
            </div>
          </Land>
        </div>
      </div>
    </div>
  );
}
