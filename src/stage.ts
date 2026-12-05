// The shadow-play stage around the screen: a carved wooden frame with an
// inlaid border, and velvet curtains beyond it for wide windows. Every
// texture is drawn here on a canvas, so no image files are needed.
import * as THREE from "three";
import { WORLD } from "./fight";

const BAND = 0.72; // frame width in world units
const FRAME_Z = 0.12;

export function buildStage(): THREE.Group {
  const g = new THREE.Group();
  const border = borderTexture();
  const wood = new THREE.MeshStandardMaterial({ map: border, roughness: 0.55, metalness: 0.15 });

  // Four rails, each a thin box whose front face carries the border pattern.
  const rail = (len: number, x: number, y: number, vertical: boolean) => {
    const tex = border.clone();
    tex.needsUpdate = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(len / (BAND * 5), 1);
    const mat = wood.clone();
    mat.map = tex;
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, BAND, 0.3), mat);
    m.position.set(x, y, FRAME_Z);
    if (vertical) m.rotation.z = Math.PI / 2;
    g.add(m);
  };
  const W = WORLD.w, H = WORLD.h, b = BAND / 2;
  rail(W + BAND * 2, W / 2, -b, false);
  rail(W + BAND * 2, W / 2, H + b, false);
  rail(H, -b, H / 2, true);
  rail(H, W + b, H / 2, true);

  // Brass rosettes on the corners.
  const rosette = new THREE.MeshStandardMaterial({ map: rosetteTexture(), roughness: 0.4, metalness: 0.5, transparent: true });
  for (const [x, y] of [[-b, -b], [W + b, -b], [-b, H + b], [W + b, H + b]]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(BAND * 0.62, 32), rosette);
    m.position.set(x, y, FRAME_Z + 0.16);
    g.add(m);
  }

  // Velvet curtains and a valance, seen only when the window is wider or taller than the stage.
  const velvet = curtainTexture();
  const side = (x: number) => {
    const tex = velvet.clone();
    tex.needsUpdate = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(14, H + 20),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
    );
    m.position.set(x, H / 2, FRAME_Z + 0.05);
    g.add(m);
  };
  side(-BAND - 7);
  side(W + BAND + 7);
  const valanceTex = velvet.clone();
  valanceTex.needsUpdate = true;
  valanceTex.wrapS = THREE.RepeatWrapping;
  valanceTex.repeat.set(10, 1);
  const valance = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 40, 10),
    new THREE.MeshStandardMaterial({ map: valanceTex, roughness: 0.9 }),
  );
  valance.position.set(W / 2, H + BAND + 5, FRAME_Z + 0.04);
  g.add(valance);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 40, 10),
    new THREE.MeshStandardMaterial({ color: 0x1c130e, roughness: 1 }),
  );
  floor.position.set(W / 2, -BAND - 5, FRAME_Z + 0.04);
  g.add(floor);
  return g;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** One tile of the frame: walnut with gold rules and an inlaid chain of lozenges. */
function borderTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(320, 64);
  const wood = g.createLinearGradient(0, 0, 0, 64);
  wood.addColorStop(0, "#5a3520");
  wood.addColorStop(0.5, "#3b2214");
  wood.addColorStop(1, "#2a170d");
  g.fillStyle = wood;
  g.fillRect(0, 0, 320, 64);
  // Grain.
  g.globalAlpha = 0.18;
  g.strokeStyle = "#1a0c05";
  for (let i = 0; i < 14; i++) {
    const y = 4 + i * 4.3;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 320; x += 20) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 1.2);
    g.stroke();
  }
  g.globalAlpha = 1;
  // Gold rules.
  g.fillStyle = "#d8a24a";
  g.fillRect(0, 7, 320, 2);
  g.fillRect(0, 55, 320, 2);
  // Lozenges with a red heart and gold dots between them.
  for (let i = 0; i < 5; i++) {
    const cx = 32 + i * 64;
    g.fillStyle = "#d8a24a";
    diamond(g, cx, 32, 22, 19);
    g.fillStyle = "#2a170d";
    diamond(g, cx, 32, 17, 14);
    g.fillStyle = "#a8322a";
    diamond(g, cx, 32, 11, 9);
    g.fillStyle = "#3a6e8c";
    diamond(g, cx, 32, 4, 3.5);
    g.fillStyle = "#d8a24a";
    dot(g, cx - 32, 32, 3);
    dot(g, cx - 32, 22, 1.6);
    dot(g, cx - 32, 42, 1.6);
  }
  return tex(c);
}

function rosetteTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const rings: [number, string][] = [[62, "#d8a24a"], [54, "#7a4a1c"], [48, "#d8a24a"], [30, "#a8322a"], [18, "#d8a24a"], [8, "#3a6e8c"]];
  for (const [r, col] of rings) {
    g.fillStyle = col;
    dot(g, 64, 64, r);
  }
  g.fillStyle = "#f3d38a";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    dot(g, 64 + Math.cos(a) * 39, 64 + Math.sin(a) * 39, 4.5);
  }
  return tex(c);
}

/** Deep red velvet: soft vertical folds. */
function curtainTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 64);
  const grad = g.createLinearGradient(0, 0, 256, 0);
  for (let i = 0; i <= 8; i++) {
    const k = i / 8;
    grad.addColorStop(k, i % 2 ? "#4a0c14" : "#8c1c26");
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 64);
  return tex(c);
}

function diamond(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  g.beginPath();
  g.moveTo(x - rx, y);
  g.lineTo(x, y - ry);
  g.lineTo(x + rx, y);
  g.lineTo(x, y + ry);
  g.closePath();
  g.fill();
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

/** Plain wood for the props: warm boxwood with a fine grain and a darker rim. */
export function propTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = "#c8874a";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(90,45,15,0.28)";
  for (let i = 0; i < 22; i++) {
    const y = i * 6 + 2;
    g.lineWidth = 0.6 + (i % 3) * 0.5;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 128; x += 8) g.lineTo(x, y + Math.sin(x * 0.07 + i * 1.7) * 2);
    g.stroke();
  }
  g.strokeStyle = "rgba(60,28,8,0.6)";
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  g.fillStyle = "#e9c27a";
  for (const [x, y] of [[12, 12], [116, 12], [12, 116], [116, 116]]) dot(g, x, y, 3);
  return tex(c);
}
