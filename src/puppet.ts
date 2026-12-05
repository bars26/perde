// A fighter as a jointed shadow-play puppet: coloured, punched leather pieces
// pinned at the hip and shoulder, each character with its own colours, hat and
// hand-held prop. Poses follow the fight state; the whole puppet grows and
// darkens as it leans back toward the lamp.
import * as THREE from "three";
import type { Look } from "./cast";
import { type Fighter, FLOOR, K, MOVES } from "./fight";

const PX = 200; // canvas pixels per world unit
const BASE = 1.7 * K; // drawn size at depth 0, matching the collision box's height

type Part = { pivot: THREE.Group; mesh: THREE.Mesh };

export class Puppet {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private legF: Part;
  private legB: Part;
  private armF: Part;
  private armB: Part;
  private halo: THREE.Mesh;
  private mats: THREE.MeshBasicMaterial[] = [];
  private phase = 0;
  private lastTime = 0;
  private flash = 0;

  constructor(look: Look) {
    // A soft dark blur behind the puppet: the out-of-focus edge a puppet casts when held away from the screen.
    this.halo = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 2.2),
      new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false, color: 0x120a18 }),
    );
    this.halo.position.set(0, 0.8, -0.01);
    this.halo.renderOrder = 10;
    this.group.add(this.halo);
    this.group.add(this.body);
    const leg = legTexture(look), arm = armTexture(look, false), armBack = armTexture(look, true);
    this.legB = this.part(leg, 0.2, 0.52, -0.02, 0.48, 0.28, 0.62);
    this.armB = this.part(armBack, 0.2, 0.62, -0.03, 0.95, 0.3, 0.62);
    const torso = this.plane(torsoTexture(look), 0.9, 1.15, 1);
    torso.position.set(0, 0.42 + 0.575, 0);
    torso.renderOrder = 22;
    this.body.add(torso);
    this.legF = this.part(leg, 0.2, 0.52, 0.03, 0.48, 0.34, 1);
    this.armF = this.part(arm, 0.3, 0.72, 0.02, 0.95, 0.36, 1);
  }

  private part(map: THREE.Texture, w: number, h: number, px: number, py: number, order: number, shade: number): Part {
    const pivot = new THREE.Group();
    pivot.position.set(px, py, 0);
    const mesh = this.plane(map, w, h, shade);
    mesh.position.set(0, -h / 2 + 0.05, 0);
    mesh.renderOrder = 20 + order * 10;
    pivot.add(mesh);
    this.body.add(pivot);
    return { pivot, mesh };
  }

  private plane(map: THREE.Texture, w: number, h: number, shade: number): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
    mat.userData.shade = shade;
    this.mats.push(mat);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }

  /** Frees the puppet's GPU memory (geometries, materials, textures); the booth swaps puppets all day. */
  dispose() {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
    });
  }

  /** Called on a clean hit: the puppet flashes pale for a moment. */
  hurt() {
    this.flash = 1;
  }

  /** Poses the puppet for a fighter. `light` is how brightly the lamp lights the screen there (0..1). */
  update(f: Fighter, scale: number, time: number, light: number) {
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.flash = Math.max(0, this.flash - dt * 6);
    const speed = Math.abs(f.vx);
    let legF = 0, legB = 0, armF = 0, armB = 0, lean = 0, bob = 0, tilt = 0, lift = 0;
    switch (f.state) {
      case "air":
        legF = f.vy > 0 ? 0.55 : 0.3;
        legB = -legF;
        armF = f.vy > 0 ? -1.1 : -0.6;
        armB = 0.6;
        lean = 0.05;
        break;
      case "walk": {
        this.phase += speed * dt * 2.1;
        legF = Math.sin(this.phase) * 0.6 * Math.min(1, speed / 5);
        legB = -legF;
        armF = 0.5 - legF * 0.5;
        armB = legF * 0.5;
        lean = 0.06;
        bob = Math.abs(Math.cos(this.phase)) * 0.05;
        break;
      }
      case "guard":
        // Crouched behind a raised forearm.
        armF = 2.3;
        armB = 1.4;
        legF = 0.35;
        legB = -0.35;
        lean = -0.12;
        bob = -0.08;
        break;
      case "attack": {
        const m = f.move ? MOVES[f.move] : null;
        const t = m ? f.moveT : 0;
        if (f.move === "light" && m) {
          // A quick straight jab.
          armF = t < m.startup ? 0.4 - (0.4 * t) / m.startup : t < m.startup + m.active ? 1.6 : 1.6 * (1 - (t - m.startup - m.active) / m.recovery);
          lean = t < m.startup + m.active ? 0.15 : 0.05;
          legF = 0.25;
          legB = -0.2;
        } else if (f.move === "heavy" && m) {
          // A wide overhead swing: wind back, then bring the prop down through the target.
          if (t < m.startup) {
            armF = -0.6 - 2.2 * (t / m.startup);
            lean = -0.15;
          } else if (t < m.startup + m.active) {
            armF = 2.2 - 0.25 * (t - m.startup);
            lean = 0.28;
          } else {
            armF = 1.2 * (1 - (t - m.startup - m.active) / m.recovery);
            lean = 0.15;
          }
          legF = 0.45;
          legB = -0.35;
        } else {
          // Air kick.
          legF = t < (m?.startup ?? 4) ? 0.6 : 1.5;
          legB = -0.4;
          armF = -0.9;
          armB = 0.9;
          lean = -0.1;
        }
        armB = armB || -armF * 0.3;
        break;
      }
      case "hitstun":
      case "blockstun":
        lean = -0.3;
        armF = -0.5;
        armB = 0.7;
        legF = 0.2;
        break;
      case "ko":
        tilt = f.y > FLOOR + 0.05 ? -1.0 : -1.45;
        lift = 0.15;
        armF = -1.6;
        armB = 1.2;
        legF = 0.4;
        break;
      case "win":
        armF = 2.9 + Math.sin(time * 4) * 0.12;
        armB = -0.4;
        lean = -0.08;
        bob = Math.abs(Math.sin(time * 4)) * 0.08;
        break;
      default:
        legF = Math.sin(time * 1.3) * 0.04;
        legB = -legF;
        armF = 0.45 + Math.sin(time * 1.7) * 0.08;
        armB = 0.2;
        lean = Math.sin(time * 1.1) * 0.025;
        bob = Math.sin(time * 2.6) * 0.02;
    }
    this.legF.pivot.rotation.z = legF;
    this.legB.pivot.rotation.z = legB;
    this.armF.pivot.rotation.z = armF;
    this.armB.pivot.rotation.z = armB;
    this.body.rotation.z = -lean + tilt;
    this.body.position.y = bob + lift;
    const s = BASE * scale;
    this.group.position.set(f.x, f.y, 0.03 + f.depth * 0.02);
    this.group.scale.set(f.facing * s, s, 1);
    // Further from the screen, the shadow is dimmer and its colours fade toward the dark.
    const k = (0.62 + 0.45 * light) * (1 - 0.42 * f.depth);
    for (const m of this.mats) {
      const v = Math.min(1, k * (m.userData.shade as number));
      m.color.setRGB(Math.min(1, v + this.flash), Math.min(1, v + this.flash * 0.8), Math.min(1, v + this.flash * 0.5));
    }
    const hm = this.halo.material as THREE.MeshBasicMaterial;
    hm.opacity = 0.15 + 0.6 * f.depth;
    this.halo.scale.setScalar(1 + 0.35 * f.depth);
  }
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.round(w * PX);
  c.height = Math.round(h * PX);
  const g = c.getContext("2d")!;
  g.lineJoin = "round";
  g.lineCap = "round";
  return [c, g];
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const INK = "#1b0f0a";
const SKIN = "#e9b47a";

function leather(g: CanvasRenderingContext2D, path: () => void, fill: string, holes: [number, number][] = []) {
  g.beginPath();
  path();
  g.fillStyle = fill;
  g.globalAlpha = 0.93;
  g.fill();
  g.globalAlpha = 1;
  g.lineWidth = 5;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = "rgba(255,240,200,0.85)";
  for (const [x, y] of holes) {
    g.beginPath();
    g.arc(x, y, 3.2, 0, Math.PI * 2);
    g.fill();
  }
}

function pin(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = "#d8a24a";
  g.beginPath();
  g.arc(x, y, 6, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.stroke();
}

function haloTexture(): THREE.Texture {
  const [c, g] = canvas(0.9, 1.1);
  const grad = g.createRadialGradient(90, 110, 10, 90, 110, 100);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.6, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 180, 220);
  return tex(c);
}

/** Head, hat and coat, 0.9 x 1.15 world units; bottom edge at the hip, facing right. */
function torsoTexture(L: Look): THREE.Texture {
  const [c, g] = canvas(0.9, 1.15);
  const cx = 90, top = 20; // head drawn 20 px lower than in a 1.05-tall sheet, leaving room for hats
  leather(g, () => {
    g.moveTo(cx - 26, 104 + top);
    g.quadraticCurveTo(cx - 34, 150 + top, cx - 40, 206 + top);
    g.lineTo(cx + 40, 206 + top);
    g.quadraticCurveTo(cx + 34, 150 + top, cx + 28, 104 + top);
    g.quadraticCurveTo(cx, 94 + top, cx - 26, 104 + top);
  }, L.coat, [[cx - 20, 150 + top], [cx - 24, 172 + top], [cx - 28, 194 + top], [cx + 22, 150 + top], [cx + 26, 172 + top], [cx + 30, 194 + top]]);
  leather(g, () => {
    g.moveTo(cx - 4, 104 + top);
    g.lineTo(cx + 8, 206 + top);
    g.lineTo(cx + 20, 206 + top);
    g.lineTo(cx + 8, 104 + top);
  }, L.trim);
  leather(g, () => {
    g.moveTo(cx - 34, 160 + top);
    g.lineTo(cx + 36, 160 + top);
    g.lineTo(cx + 37, 176 + top);
    g.lineTo(cx - 36, 176 + top);
    g.closePath();
  }, L.sash, [[cx - 20, 168 + top], [cx, 168 + top], [cx + 20, 168 + top]]);
  const skin = L.hat === "horns" ? "#8fd8e8" : L.hat === "hood" ? "#7aa84a" : SKIN;
  leather(g, () => {
    g.moveTo(cx - 10, 106 + top);
    g.lineTo(cx - 8, 86 + top);
    g.bezierCurveTo(cx - 34, 84 + top, cx - 34, 36 + top, cx - 4, 34 + top);
    g.bezierCurveTo(cx + 18, 32 + top, cx + 26, 44 + top, cx + 26, 54 + top);
    if (L.hat === "hood") {
      // A long snout with teeth.
      g.lineTo(cx + 58, 62 + top);
      g.lineTo(cx + 56, 76 + top);
      g.lineTo(cx + 24, 80 + top);
    } else {
      g.lineTo(cx + 38, 64 + top);
      g.lineTo(cx + 25, 70 + top);
      g.quadraticCurveTo(cx + 26, 82 + top, cx + 14, 88 + top);
    }
    g.lineTo(cx + 12, 106 + top);
    g.closePath();
  }, skin);
  g.strokeStyle = INK;
  g.lineWidth = 4;
  if (L.beard) {
    leather(g, () => {
      g.moveTo(cx + 24, 70 + top);
      g.quadraticCurveTo(cx + 22, 100 + top, cx + 4, 108 + top);
      g.quadraticCurveTo(cx - 2, 90 + top, cx + 4, 76 + top);
      g.closePath();
    }, "#3a2a20");
  } else if (L.hat !== "hood") {
    g.beginPath();
    g.moveTo(cx + 22, 74 + top);
    g.quadraticCurveTo(cx + 8, 80 + top, cx + 2, 72 + top);
    g.stroke();
  } else {
    g.fillStyle = "#fff4d8";
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(cx + 30 + i * 7, 76 + top);
      g.lineTo(cx + 33 + i * 7, 84 + top);
      g.lineTo(cx + 36 + i * 7, 76 + top);
      g.fill();
    }
  }
  g.fillStyle = L.hat === "horns" || L.hat === "hood" ? "#ff6a2a" : INK;
  g.beginPath();
  g.ellipse(cx + 12, 52 + top, 5, 3.5, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.beginPath();
  g.moveTo(cx + 4, 44 + top);
  g.lineTo(cx + 20, L.hat === "horns" || L.hat === "hood" ? 50 + top : 46 + top);
  g.stroke();
  const y = top;
  switch (L.hat) {
    case "cap":
      leather(g, () => {
        g.moveTo(cx - 26, 44 + y);
        g.quadraticCurveTo(cx - 30, 14 + y, cx - 46, 2 + y);
        g.quadraticCurveTo(cx - 6, 4 + y, cx + 22, 40 + y);
        g.quadraticCurveTo(cx, 34 + y, cx - 26, 44 + y);
      }, L.hatColor, [[cx - 20, 30 + y], [cx - 6, 30 + y]]);
      break;
    case "turban":
      leather(g, () => {
        g.moveTo(cx - 30, 48 + y);
        g.bezierCurveTo(cx - 40, 0 + y, cx + 30, -6 + y, cx + 26, 44 + y);
        g.quadraticCurveTo(cx, 36 + y, cx - 30, 48 + y);
      }, L.hatColor, [[cx - 14, 26 + y], [cx + 4, 20 + y], [cx + 14, 32 + y]]);
      leather(g, () => g.arc(cx - 2, 8 + y, 7, 0, Math.PI * 2), L.trim);
      break;
    case "helmet":
      leather(g, () => {
        g.moveTo(cx - 32, 50 + y);
        g.quadraticCurveTo(cx - 30, 6 + y, cx, 4 + y);
        g.quadraticCurveTo(cx + 28, 6 + y, cx + 28, 46 + y);
        g.lineTo(cx + 34, 50 + y);
        g.closePath();
      }, L.hatColor, [[cx - 16, 30 + y], [cx, 24 + y], [cx + 14, 30 + y]]);
      leather(g, () => {
        g.moveTo(cx - 2, 4 + y);
        g.lineTo(cx + 2, -14 + y);
        g.lineTo(cx + 6, 4 + y);
      }, L.trim);
      break;
    case "crest":
      leather(g, () => {
        g.moveTo(cx - 26, 44 + y);
        g.quadraticCurveTo(cx - 20, 20 + y, cx, 24 + y);
        g.quadraticCurveTo(cx + 20, 22 + y, cx + 24, 42 + y);
        g.closePath();
      }, L.hatColor);
      for (const [dx, h] of [[-18, 30], [-4, 40], [10, 32]]) {
        leather(g, () => {
          g.moveTo(cx + dx - 6, 28 + y);
          g.quadraticCurveTo(cx + dx - 10, 24 + y - h, cx + dx + 4, 22 + y - h);
          g.quadraticCurveTo(cx + dx + 2, 10 + y, cx + dx + 6, 28 + y);
        }, L.trim);
      }
      break;
    case "horns":
      for (const [dx, s] of [[-18, -1], [10, 1]]) {
        leather(g, () => {
          g.moveTo(cx + dx - 6, 40 + y);
          g.quadraticCurveTo(cx + dx + s * 24, 20 + y, cx + dx + s * 14, -4 + y);
          g.quadraticCurveTo(cx + dx + s * 10, 22 + y, cx + dx + 8, 38 + y);
          g.closePath();
        }, L.hatColor);
      }
      break;
    case "hood":
      leather(g, () => {
        g.moveTo(cx - 34, 70 + y);
        g.lineTo(cx - 44, 50 + y);
        g.lineTo(cx - 30, 44 + y);
        g.lineTo(cx - 40, 24 + y);
        g.lineTo(cx - 22, 24 + y);
        g.lineTo(cx - 26, 4 + y);
        g.lineTo(cx - 6, 18 + y);
        g.lineTo(cx + 2, 2 + y);
        g.lineTo(cx + 8, 30 + y);
        g.quadraticCurveTo(cx - 20, 30 + y, cx - 34, 70 + y);
      }, L.trim);
      break;
  }
  pin(g, cx - 2, 104 + top);
  return tex(c);
}

/** A leg with a pointed slipper, 0.2 x 0.52; the hip is at the top. */
function legTexture(L: Look): THREE.Texture {
  const [c, g] = canvas(0.2, 0.52);
  leather(g, () => {
    g.moveTo(6, 6);
    g.lineTo(34, 6);
    g.quadraticCurveTo(40, 50, 30, 80);
    g.lineTo(26, 88);
    g.lineTo(14, 88);
    g.quadraticCurveTo(0, 50, 6, 6);
  }, L.legs, [[20, 30], [20, 50], [20, 68]]);
  leather(g, () => {
    g.moveTo(10, 86);
    g.lineTo(28, 86);
    g.quadraticCurveTo(36, 96, 39, 92);
    g.lineTo(38, 100);
    g.lineTo(8, 100);
    g.closePath();
  }, L.trim);
  pin(g, 20, 14);
  return tex(c);
}

/**
 * An arm, shoulder at the top. The front arm (0.3 x 0.72) carries the
 * character's prop; the back arm (0.2 x 0.62) has an empty hand.
 */
function armTexture(L: Look, back: boolean): THREE.Texture {
  const [c, g] = back ? canvas(0.2, 0.62) : canvas(0.3, 0.72);
  const ax = back ? 20 : 30;
  leather(g, () => {
    g.moveTo(ax - 10, 6);
    g.lineTo(ax + 10, 6);
    g.lineTo(ax + 6, 70);
    g.lineTo(ax - 6, 70);
    g.closePath();
  }, L.coat, [[ax, 26], [ax, 48]]);
  const skin = L.hat === "horns" ? "#8fd8e8" : L.hat === "hood" ? "#7aa84a" : SKIN;
  leather(g, () => g.arc(ax, 76, 8, 0, Math.PI * 2), skin);
  if (back) {
    pin(g, ax, 12);
    return tex(c);
  }
  switch (L.weapon) {
    case "lantern":
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(ax, 84);
      g.lineTo(ax, 92);
      g.stroke();
      leather(g, () => {
        g.moveTo(ax - 8, 92);
        g.lineTo(ax + 8, 92);
        g.lineTo(ax + 12, 104);
        g.lineTo(ax + 8, 118);
        g.lineTo(ax - 8, 118);
        g.lineTo(ax - 12, 104);
        g.closePath();
      }, "#ffd27a");
      g.fillStyle = "#ff9a3a";
      g.beginPath();
      g.ellipse(ax, 106, 4, 7, 0, 0, Math.PI * 2);
      g.fill();
      break;
    case "staff":
      leather(g, () => {
        g.moveTo(ax - 4, 60);
        g.lineTo(ax + 4, 60);
        g.lineTo(ax + 4, 142);
        g.lineTo(ax - 4, 142);
        g.closePath();
      }, "#8a5a2c");
      leather(g, () => g.arc(ax, 136, 7, 0, Math.PI * 2), "#c9b27a");
      break;
    case "clubs":
      leather(g, () => {
        g.moveTo(ax - 3, 80);
        g.lineTo(ax + 3, 80);
        g.quadraticCurveTo(ax + 14, 116, ax + 6, 132);
        g.lineTo(ax - 6, 132);
        g.quadraticCurveTo(ax - 14, 116, ax - 3, 80);
      }, L.trim, [[ax, 110]]);
      break;
    case "jug":
      leather(g, () => {
        g.moveTo(ax - 6, 84);
        g.lineTo(ax + 6, 84);
        g.quadraticCurveTo(ax + 26, 110, ax + 12, 132);
        g.lineTo(ax - 12, 132);
        g.quadraticCurveTo(ax - 26, 110, ax - 6, 84);
      }, "#b86a3a", [[ax - 8, 112], [ax, 116], [ax + 8, 112]]);
      break;
    case "claw":
      for (const dx of [-8, 0, 8]) {
        leather(g, () => {
          g.moveTo(ax + dx - 3, 80);
          g.lineTo(ax + dx + 3, 80);
          g.lineTo(ax + dx + dx * 0.4, 112);
          g.closePath();
        }, L.trim);
      }
      break;
    case "fire":
      leather(g, () => {
        g.moveTo(ax, 80);
        g.quadraticCurveTo(ax + 22, 104, ax + 10, 136);
        g.quadraticCurveTo(ax + 6, 116, ax, 128);
        g.quadraticCurveTo(ax - 6, 116, ax - 10, 136);
        g.quadraticCurveTo(ax - 22, 104, ax, 80);
      }, "#ff8a2a", [[ax, 104]]);
      break;
  }
  pin(g, ax, 12);
  return tex(c);
}
