import * as THREE from "three";
import type { Character } from "./cast";
import { type Fight, FLOOR, scaleOf, WORLD } from "./fight";
import { Puppet } from "./puppet";
import { buildStage } from "./stage";

const CAM_Z = 40;
const SPARKS = 24;

export type Lamp = { x: number; y: number; z: number };

/** Draws a Fight with three.js. Holds no fight state of its own. */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private wallMat: THREE.ShaderMaterial;
  private lampLight: THREE.PointLight;
  private lampBulb: THREE.Mesh;
  private lampGlow: THREE.Sprite;
  private cord: THREE.Line;
  private puppets: [Puppet, Puppet] | null = null;
  private cast: [Character, Character] | null = null;
  private scenery: THREE.Mesh;
  private sparks: { s: THREE.Sprite; life: number; vx: number; vy: number; size: number }[] = [];
  private shake = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(0x0c0a12);

    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 200);
    this.camera.position.set(WORLD.w / 2, WORLD.h / 2, CAM_Z);
    this.camera.lookAt(WORLD.w / 2, WORLD.h / 2, 0);

    this.wallMat = new THREE.ShaderMaterial({
      uniforms: { uLamp: { value: new THREE.Vector3() }, uHit: { value: 0 } },
      vertexShader: `
        varying vec2 vPos;
        void main() {
          vPos = (modelMatrix * vec4(position, 1.0)).xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uLamp;
        uniform float uHit;
        varying vec2 vPos;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        void main() {
          vec3 toLamp = uLamp - vec3(vPos, 0.0);
          float d2 = dot(toLamp, toLamp);
          float raw = clamp(toLamp.z / sqrt(d2), 0.0, 1.0) * 140.0 / d2;
          float light = raw / (1.0 + raw);
          vec2 w = abs(fract(vPos * 9.0) - 0.5);
          float weave = 0.965 + 0.035 * smoothstep(0.32, 0.5, max(w.x, w.y));
          float cloth = (0.88 + 0.12 * noise(vPos * 1.7) + 0.04 * noise(vPos * 13.0)) * weave;
          vec2 edge = min(vPos, vec2(${WORLD.w.toFixed(1)}, ${WORLD.h.toFixed(1)}) - vPos);
          float vign = smoothstep(0.0, 3.5, min(edge.x, edge.y));
          vec3 base = vec3(0.99, 0.88, 0.68) * cloth * (0.72 + 0.28 * vign);
          vec3 col = base * (0.07 + 1.05 * light) + vec3(0.25, 0.12, 0.02) * uHit;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.w + 24, WORLD.h + 14), this.wallMat);
    wall.position.set(WORLD.w / 2, WORLD.h / 2, 0);
    this.scene.add(wall);

    // Ground: a dark painted strip the puppets stand on.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.w, FLOOR),
      new THREE.MeshBasicMaterial({ map: groundTexture(), transparent: true, depthWrite: false }),
    );
    ground.position.set(WORLD.w / 2, FLOOR / 2, 0.006);
    this.scene.add(ground);

    // Scenery: pale shadows of a set piece behind the fighters, changed per opponent.
    this.scenery = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.w, WORLD.h - FLOOR),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.32 }),
    );
    this.scenery.position.set(WORLD.w / 2, FLOOR + (WORLD.h - FLOOR) / 2 - 0.02, 0.004);
    this.scene.add(this.scenery);

    this.scene.add(new THREE.AmbientLight(0x6a5a8a, 0.5));
    this.lampLight = new THREE.PointLight(0xffd59a, 220, 0, 2);
    this.scene.add(this.lampLight);
    this.lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 12), new THREE.MeshBasicMaterial({ color: 0xfff2d0 }));
    this.scene.add(this.lampBulb);
    this.lampGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc070, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    this.scene.add(this.lampGlow);
    this.cord = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x3a3048 }),
    );
    this.scene.add(this.cord);
    this.scene.add(buildStage());

    const sparkMat = new THREE.SpriteMaterial({ map: sparkTexture(), color: 0xffd08a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    for (let i = 0; i < SPARKS; i++) {
      const s = new THREE.Sprite(sparkMat.clone());
      s.visible = false;
      s.renderOrder = 60;
      this.scene.add(s);
      this.sparks.push({ s, life: 0, vx: 0, vy: 0, size: 1 });
    }
  }

  /** Sets who is fighting: builds their puppets and the opponent's scenery. */
  setCast(a: Character, b: Character) {
    if (this.cast && this.cast[0].id === a.id && this.cast[1].id === b.id) return;
    if (this.puppets)
      for (const p of this.puppets) {
        this.scene.remove(p.group);
        p.dispose();
      }
    this.cast = [a, b];
    this.puppets = [new Puppet(a.look), new Puppet(b.look)];
    for (const p of this.puppets) this.scene.add(p.group);
    const m = this.scenery.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.map = sceneryTexture(b.id);
    m.needsUpdate = true;
  }

  /** A burst of light where a hit lands; bigger for harder hits. */
  burst(x: number, y: number, power: number, blocked: boolean) {
    const n = blocked ? 3 : 4 + Math.round(power / 3);
    for (let i = 0; i < n; i++) {
      const sp = this.sparks.find((p) => p.life <= 0);
      if (!sp) break;
      const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * (blocked ? 4 : 8);
      sp.life = 1;
      sp.vx = Math.cos(a) * v;
      sp.vy = Math.sin(a) * v;
      sp.size = (i === 0 ? 2.2 + power / 8 : 0.5 + Math.random() * 0.6) * (blocked ? 0.6 : 1);
      sp.s.position.set(x, y, 0.2);
      (sp.s.material as THREE.SpriteMaterial).color.set(blocked ? 0xbfd8ff : 0xffc27a);
      sp.s.visible = true;
    }
    this.shake = Math.max(this.shake, blocked ? 0.06 : Math.min(0.35, power / 40));
    this.wallMat.uniforms.uHit.value = blocked ? 0 : Math.min(0.5, power / 30);
  }

  hurt(i: number) {
    this.puppets?.[i].hurt();
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const margin = 1.1;
    const needH = Math.max((WORLD.h / 2) * margin, ((WORLD.w / 2) * margin) / this.camera.aspect);
    this.camera.fov = (2 * Math.atan(needH / CAM_Z) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  /** Canvas pixel of a point on the screen (z = 0). */
  worldToPixel(x: number, y: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, 0).project(this.camera);
    const c = this.renderer.domElement;
    return { x: ((v.x + 1) / 2) * c.width, y: ((1 - v.y) / 2) * c.height };
  }

  draw(fight: Fight, lamp: Lamp, time: number, dt: number) {
    this.wallMat.uniforms.uLamp.value.set(lamp.x, lamp.y, lamp.z);
    this.wallMat.uniforms.uHit.value *= Math.pow(0.02, dt);
    this.lampLight.position.set(lamp.x, lamp.y, lamp.z);
    this.lampBulb.position.set(lamp.x, lamp.y, lamp.z);
    this.lampGlow.position.set(lamp.x, lamp.y, lamp.z);
    this.lampGlow.scale.setScalar(4.4 * (1 + 0.03 * Math.sin(time * 13) + 0.02 * Math.sin(time * 7.3)));
    const cp = this.cord.geometry.attributes.position as THREE.BufferAttribute;
    cp.setXYZ(0, WORLD.w / 2, WORLD.h + 6, lamp.z);
    cp.setXYZ(1, lamp.x, lamp.y + 0.32, lamp.z);
    cp.needsUpdate = true;
    if (this.puppets) {
      // The puppet nearer the lamp is drawn behind: it is further from the screen.
      fight.fighters.forEach((f, i) => {
        const light = screenLight(lamp, f.x, f.y + 1.2);
        this.puppets![i].update(f, scaleOf(f), time, light);
        this.puppets![i].group.renderOrder = 0;
      });
    }
    for (const p of this.sparks) {
      if (p.life <= 0) continue;
      p.life -= dt * 3.2;
      if (p.life <= 0) {
        p.s.visible = false;
        continue;
      }
      p.s.position.x += p.vx * dt;
      p.s.position.y += p.vy * dt;
      p.vy -= 12 * dt;
      p.s.scale.setScalar(p.size * (0.4 + 0.6 * p.life));
      (p.s.material as THREE.SpriteMaterial).opacity = p.life;
    }
    this.shake *= Math.pow(0.004, dt);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    this.camera.position.set(WORLD.w / 2 + sx, WORLD.h / 2 + sy, CAM_Z);
    this.renderer.render(this.scene, this.camera);
  }
}

/** The same lighting formula as the wall shader, at one point of the screen. */
function screenLight(L: Lamp, x: number, y: number): number {
  const dx = L.x - x, dy = L.y - y, dz = L.z;
  const d2 = dx * dx + dy * dy + dz * dz;
  const raw = (Math.max(0, dz / Math.sqrt(d2)) * 140) / d2;
  return raw / (1 + raw);
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture(): THREE.Texture {
  return canvasTex(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,240,200,1)");
    grad.addColorStop(0.25, "rgba(255,190,110,0.45)");
    grad.addColorStop(1, "rgba(255,160,80,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

function sparkTexture(): THREE.Texture {
  return canvasTex(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,240,1)");
    grad.addColorStop(0.3, "rgba(255,220,160,0.7)");
    grad.addColorStop(1, "rgba(255,180,90,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

/** A strip of dark painted ground with tufts, 32 x FLOOR world units. */
function groundTexture(): THREE.Texture {
  const PX = 40;
  return canvasTex(WORLD.w * PX, Math.round(FLOOR * PX), (g) => {
    const W = WORLD.w * PX, H = Math.round(FLOOR * PX);
    g.fillStyle = "#1a1426";
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, 4);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, 2 + 3 * Math.sin(x * 0.05) + 2 * Math.sin(x * 0.17));
    g.lineTo(W, H);
    g.fill();
    // Punched holes along the ground: cut leather, lit from behind.
    g.fillStyle = "rgba(255,220,160,0.55)";
    for (let x = 30; x < W; x += 46) {
      g.beginPath();
      g.arc(x, H * 0.55 + 6 * Math.sin(x), 3, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Faint set pieces behind the fight, one per opponent. All shapes are dark on transparent. */
function sceneryTexture(id: string): THREE.Texture {
  const PX = 40, W = WORLD.w * PX, H = Math.round((WORLD.h - FLOOR) * PX);
  return canvasTex(W, H, (g) => {
    g.fillStyle = "#1a1426";
    const ground = H;
    const arch = (x: number, w: number, h: number) => {
      g.beginPath();
      g.moveTo(x - w / 2, ground);
      g.lineTo(x - w / 2, ground - h + w / 2);
      g.quadraticCurveTo(x - w / 2, ground - h, x, ground - h - w * 0.35);
      g.quadraticCurveTo(x + w / 2, ground - h, x + w / 2, ground - h + w / 2);
      g.lineTo(x + w / 2, ground);
      g.fill();
    };
    const palm = (x: number, h: number) => {
      g.save();
      g.lineWidth = 14;
      g.strokeStyle = "#1a1426";
      g.beginPath();
      g.moveTo(x, ground);
      g.quadraticCurveTo(x + 30, ground - h / 2, x + 10, ground - h);
      g.stroke();
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI + (i / 6) * Math.PI;
        g.beginPath();
        g.moveTo(x + 10, ground - h);
        g.quadraticCurveTo(x + 10 + Math.cos(a) * 80, ground - h - 50, x + 10 + Math.cos(a) * 150, ground - h + 40 + Math.abs(Math.sin(a)) * -30);
        g.lineWidth = 10;
        g.stroke();
      }
      g.restore();
    };
    switch (id) {
      case "watchman": {
        // A town gate between two towers.
        g.fillRect(W * 0.3, ground - 300, 90, 300);
        g.fillRect(W * 0.62, ground - 300, 90, 300);
        g.fillRect(W * 0.3, ground - 300, W * 0.32 + 90, 60);
        for (let x = W * 0.3; x < W * 0.62 + 90; x += 40) g.fillRect(x, ground - 330, 22, 30);
        g.globalCompositeOperation = "destination-out";
        arch(W * 0.5 + 45, 150, 190);
        g.globalCompositeOperation = "source-over";
        break;
      }
      case "juggler":
        // A market: awnings and hanging lanterns.
        for (const [x, w] of [[0.12, 200], [0.4, 230], [0.72, 210]]) {
          g.fillRect(W * x, ground - 150, w, 150);
          g.beginPath();
          g.moveTo(W * x - 20, ground - 150);
          for (let i = 0; i <= 6; i++) g.lineTo(W * x - 20 + i * ((w + 40) / 6), ground - (i % 2 ? 200 : 170));
          g.lineTo(W * x + w + 20, ground - 150);
          g.fill();
        }
        g.strokeStyle = "#1a1426";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(0, 120);
        g.quadraticCurveTo(W / 2, 220, W, 120);
        g.stroke();
        for (let i = 1; i < 10; i++) {
          const x = (W * i) / 10, y = 120 + 100 * Math.sin((Math.PI * i) / 10);
          g.fillRect(x - 10, y, 20, 28);
        }
        break;
      case "carrier":
        // A well under palms.
        palm(W * 0.15, 360);
        palm(W * 0.82, 300);
        g.fillRect(W * 0.46, ground - 90, 140, 90);
        g.fillRect(W * 0.46 - 10, ground - 220, 14, 130);
        g.fillRect(W * 0.46 + 136, ground - 220, 14, 130);
        g.fillRect(W * 0.46 - 20, ground - 230, 180, 16);
        break;
      case "djinn":
        // A huge bottle with smoke curling from its neck.
        g.beginPath();
        g.moveTo(W * 0.5 - 110, ground);
        g.quadraticCurveTo(W * 0.5 - 160, ground - 200, W * 0.5 - 40, ground - 260);
        g.lineTo(W * 0.5 - 30, ground - 360);
        g.lineTo(W * 0.5 + 30, ground - 360);
        g.lineTo(W * 0.5 + 40, ground - 260);
        g.quadraticCurveTo(W * 0.5 + 160, ground - 200, W * 0.5 + 110, ground);
        g.fill();
        g.lineWidth = 18;
        g.strokeStyle = "#1a1426";
        g.beginPath();
        g.moveTo(W * 0.5, ground - 360);
        g.bezierCurveTo(W * 0.5 - 120, ground - 440, W * 0.5 + 140, ground - 480, W * 0.5 + 20, ground - 560);
        g.stroke();
        break;
      case "dragon":
        // Mountains and a cave mouth.
        g.beginPath();
        g.moveTo(0, ground);
        g.lineTo(W * 0.12, ground - 300);
        g.lineTo(W * 0.24, ground - 180);
        g.lineTo(W * 0.38, ground - 380);
        g.lineTo(W * 0.52, ground - 220);
        g.lineTo(W * 0.66, ground - 420);
        g.lineTo(W * 0.82, ground - 240);
        g.lineTo(W, ground - 340);
        g.lineTo(W, ground);
        g.fill();
        g.globalCompositeOperation = "destination-out";
        arch(W * 0.66, 160, 130);
        g.globalCompositeOperation = "source-over";
        break;
      default:
        // A road with distant hills, for versus fights.
        g.beginPath();
        g.moveTo(0, ground);
        for (let x = 0; x <= W; x += 20) g.lineTo(x, ground - 120 - 60 * Math.sin(x / 180) - 30 * Math.sin(x / 70));
        g.lineTo(W, ground);
        g.fill();
        palm(W * 0.2, 280);
    }
  });
}
