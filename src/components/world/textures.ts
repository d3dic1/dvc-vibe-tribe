import * as THREE from "three";

/** Canvas textures for floors, signs and mainframe screens, drawn once and cached. */

const cache = new Map<string, THREE.CanvasTexture>();

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function mix(a: string, b: string, t: number) {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return "#" + ca.lerp(cb, t).getHexString();
}

function tex(key: string, make: () => HTMLCanvasElement, opts: { repeat?: boolean } = {}) {
  const hit = cache.get(key);
  if (hit) return hit;
  const t = new THREE.CanvasTexture(make());
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.set(key, t);
  return t;
}

export function floorTexture(pattern: string, tone: string) {
  return tex(`floor:${pattern}:${tone}`, () => {
    const [c, g] = canvas(512, 512);
    const dark = mix(tone, "#5b4a6e", 0.18);
    const light = mix(tone, "#ffffff", 0.35);
    g.fillStyle = tone;
    g.fillRect(0, 0, 512, 512);
    g.lineWidth = 3;
    switch (pattern) {
      case "boards": {
        for (let i = 0; i < 8; i++) {
          g.fillStyle = i % 2 ? tone : mix(tone, "#ffffff", 0.12);
          g.fillRect(0, i * 64, 512, 64);
          g.strokeStyle = dark;
          g.beginPath();
          g.moveTo(0, i * 64);
          g.lineTo(512, i * 64);
          const off = (i * 173) % 512;
          g.moveTo(off, i * 64);
          g.lineTo(off, i * 64 + 64);
          g.stroke();
        }
        break;
      }
      case "tiles":
      case "checker": {
        const n = pattern === "tiles" ? 8 : 4;
        const s = 512 / n;
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            g.fillStyle = pattern === "checker" ? ((x + y) % 2 ? dark : light) : (x + y) % 3 === 0 ? light : tone;
            g.fillRect(x * s, y * s, s, s);
            g.strokeStyle = mix(tone, "#ffffff", 0.55);
            g.strokeRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
          }
        break;
      }
      case "carpet": {
        g.strokeStyle = light;
        g.lineWidth = 10;
        g.strokeRect(36, 36, 440, 440);
        g.lineWidth = 3;
        g.strokeRect(62, 62, 388, 388);
        for (let i = 0; i < 2600; i++) {
          g.fillStyle = Math.random() > 0.5 ? dark : light;
          g.globalAlpha = 0.18;
          g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
        }
        g.globalAlpha = 1;
        break;
      }
      case "grass": {
        for (let i = 0; i < 1800; i++) {
          g.strokeStyle = Math.random() > 0.5 ? dark : light;
          g.globalAlpha = 0.5;
          const x = Math.random() * 512;
          const y = Math.random() * 512;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.random() * 4 - 2, y - 7);
          g.stroke();
        }
        g.globalAlpha = 1;
        break;
      }
      case "terrazzo": {
        const chips = ["#ffffff", dark, "#F7B7C8", "#A9C7F2", "#FFD27A"];
        for (let i = 0; i < 420; i++) {
          g.fillStyle = chips[i % chips.length];
          g.globalAlpha = 0.55;
          g.beginPath();
          const x = Math.random() * 512;
          const y = Math.random() * 512;
          const r = 2 + Math.random() * 6;
          g.ellipse(x, y, r, r * (0.5 + Math.random() * 0.5), Math.random() * 3, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;
        break;
      }
      default: {
        // concrete
        for (let i = 0; i < 3000; i++) {
          g.fillStyle = Math.random() > 0.5 ? dark : light;
          g.globalAlpha = 0.12;
          g.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
        }
        g.globalAlpha = 0.5;
        g.strokeStyle = light;
        g.strokeRect(256, 0, 0.5, 512);
        g.strokeRect(0, 256, 512, 0.5);
        g.globalAlpha = 1;
      }
    }
    return c;
  });
}

export function signTexture(text: string, style: string, accent: string) {
  return tex(`sign:${text}:${style}:${accent}`, () => {
    const [c, g] = canvas(512, 160);
    const display = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "sans-serif";
    if (style === "neon") {
      g.fillStyle = "#2D2346";
      g.beginPath();
      g.roundRect(0, 0, 512, 160, 28);
      g.fill();
      g.shadowColor = accent;
      g.shadowBlur = 26;
      g.fillStyle = mix(accent, "#ffffff", 0.45);
    } else if (style === "marquee") {
      g.fillStyle = "#FFF4E6";
      g.beginPath();
      g.roundRect(0, 0, 512, 160, 22);
      g.fill();
      for (let i = 0; i < 22; i++) {
        g.fillStyle = i % 2 ? accent : "#FFD27A";
        const x = 18 + i * 22.6;
        g.beginPath();
        g.arc(x, 14, 6, 0, Math.PI * 2);
        g.arc(x, 146, 6, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#2D2346";
    } else {
      g.fillStyle = "#E9C9A0";
      g.beginPath();
      g.roundRect(0, 0, 512, 160, 18);
      g.fill();
      g.strokeStyle = "#B98E62";
      g.lineWidth = 8;
      g.strokeRect(12, 12, 488, 136);
      g.fillStyle = "#4A3424";
    }
    let size = 84;
    g.font = `700 ${size}px ${display}`;
    while (g.measureText(text).width > 450 && size > 30) {
      size -= 4;
      g.font = `700 ${size}px ${display}`;
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 84);
    return c;
  });
}

/** mainframe screen; `frame` lets terminals blink and clocks tick */
export function drawScreen(g: CanvasRenderingContext2D, mode: string, text: string | undefined, accent: string, frame: number) {
  const W = 256,
    H = 192;
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#2D2346");
  grad.addColorStop(1, "#43306B");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  const ink = mix(accent, "#ffffff", 0.35);
  g.fillStyle = ink;
  g.strokeStyle = ink;
  g.lineWidth = 6;
  g.font = `600 22px ui-monospace, monospace`;
  switch (mode) {
    case "terminal": {
      const lines = ["$ vibe up", "> ready", `> ${text ?? "ok"}`];
      lines.forEach((l, i) => g.fillText(l, 18, 46 + i * 34));
      if (frame % 2) g.fillRect(18, 132, 14, 24);
      break;
    }
    case "play": {
      g.beginPath();
      g.moveTo(106, 60);
      g.lineTo(166, 96);
      g.lineTo(106, 132);
      g.closePath();
      g.fill();
      g.globalAlpha = 0.4;
      g.fillRect(24, 160, W - 48, 6);
      g.globalAlpha = 1;
      g.fillRect(24, 160, ((frame % 10) / 10) * (W - 48), 6);
      break;
    }
    case "chart": {
      const bars = [40, 62, 54, 88, 76, 112, 128];
      bars.forEach((b, i) => {
        const h = b * (0.85 + 0.15 * Math.sin(frame * 0.7 + i));
        g.fillRect(26 + i * 31, 168 - h, 20, h);
      });
      break;
    }
    case "wave": {
      g.beginPath();
      for (let x = 0; x <= W; x += 4) {
        const y = 96 + Math.sin(x / 18 + frame * 0.9) * 34 * Math.sin(x / 70);
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
      break;
    }
    case "clock": {
      const d = new Date();
      g.font = `700 56px ui-monospace, monospace`;
      g.textAlign = "center";
      g.fillText(`${String(d.getHours()).padStart(2, "0")}${frame % 2 ? ":" : " "}${String(d.getMinutes()).padStart(2, "0")}`, W / 2, 116);
      g.textAlign = "start";
      break;
    }
    default: {
      g.font = `700 34px ui-monospace, monospace`;
      g.textAlign = "center";
      g.fillText(text ?? "hello", W / 2, 108);
      g.textAlign = "start";
    }
  }
}

export function noiseTexture() {
  return tex("rock", () => {
    const [c, g] = canvas(256, 256);
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(90,70,110,${0.03 + Math.random() * 0.05})`;
      g.fillRect(0, Math.random() * 256, 256, 2 + Math.random() * 8);
    }
    return c;
  }, { repeat: true });
}
