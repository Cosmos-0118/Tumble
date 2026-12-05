import Matter from "matter-js";
import { PENTATONIC, BALL_COLORS, MAX_BALLS } from "../constants";
import type { BallType, Tool } from "../types";

interface BlastParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  radius: number;
}

interface PhysicsEngineOptions {
  onCountsChange: (balls: number, parts: number) => void;
  playTone: (freq: number, vol?: number, type?: OscillatorType) => void;
  playBlast: (freq: number, intensity: number) => void;
  onPointerDown?: () => void;
}

const BODY_THICKNESS = 20;
const BLAST_SPEED = 30;
const BLAST_MED_SPEED = 18;
const BLAST_COOLDOWN = 350;
const CORNER_PROXIMITY = 40;
const BALL_RADIUS = 16;
const BALL_MASS = 0.003;
const MIN_SOUND_GAP = 24;
const MIN_IMPACT_SPEED = 0.35;

function ballRestitution(type: BallType): number {
  if (type === "perfect") return 1.0;
  if (type === "bouncy") return 0.98;
  return 0.85;
}

function ballFriction(type: BallType): number {
  if (type === "perfect") return 0;
  if (type === "bouncy") return 0.001;
  return 0.01;
}

function ballFrictionAir(type: BallType): number {
  if (type === "perfect") return 0;
  if (type === "bouncy") return 0.001;
  return 0.003;
}

export class PhysicsEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly wrapper: HTMLDivElement;
  private readonly options: PhysicsEngineOptions;

  private engine!: Matter.Engine;
  private render!: Matter.Render;
  private runner!: Matter.Runner;

  private currentTool: Tool = "ball";
  private currentBallType: BallType = "normal";
  private currentDupSize = 140;

  private dragStart: { x: number; y: number } | null = null;
  private dragCur: { x: number; y: number } | null = null;
  private ballCountSeq = 0;
  private groupCounter = 1;

  private selectedBodies: Matter.Body[] | null = null;
  private selectAnchor: {
    x: number;
    y: number;
    bodies: { body: Matter.Body; ox: number; oy: number }[];
  } | null = null;
  private rotateAnchor: {
    cx: number;
    cy: number;
    startAngle: number;
    bodies: { body: Matter.Body; startBodyAngle: number; ox: number; oy: number }[];
  } | null = null;
  private destroyed = false;
  private viewW = 0;
  private viewH = 0;

  private walls: Matter.Body[] = [];

  private intervalId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private lastBlastAt = 0;
  private particles: BlastParticle[] = [];

  constructor(canvas: HTMLCanvasElement, wrapper: HTMLDivElement, options: PhysicsEngineOptions) {
    this.canvas = canvas;
    this.wrapper = wrapper;
    this.options = options;
    this.init();
  }

  public setTool(tool: Tool) {
    this.currentTool = tool;
  }
  public setBallType(type: BallType) {
    this.currentBallType = type;
  }
  public setDupSize(size: number) {
    this.currentDupSize = size;
  }

  private init() {
    const w = this.wrapper.clientWidth;
    const h = this.wrapper.clientHeight;
    this.viewW = w;
    this.viewH = h;

    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 1, scale: 0.0012 },
    });
    this.engine.positionIterations = 16;
    this.engine.velocityIterations = 16;

    this.render = Matter.Render.create({
      canvas: this.canvas,
      engine: this.engine,
      options: {
        width: w,
        height: h,
        wireframes: false,
        background: "transparent",
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      },
    });

    Matter.Render.run(this.render);
    this.runner = Matter.Runner.create();
    Matter.Runner.run(this.runner, this.engine);

    this.walls = this.buildWalls(w, h);
    Matter.Composite.add(this.engine.world, this.walls);

    Matter.Composite.add(this.engine.world, [
      this.seedRamp(w * 0.25, h * 0.35, 220, 0.35),
      this.seedRamp(w * 0.7, h * 0.5, 260, -0.3),
      this.seedRamp(w * 0.4, h * 0.72, 220, 0.22),
    ]);

    const seedSpinner = Matter.Bodies.rectangle(w * 0.82, h * 0.28, 140, BODY_THICKNESS, {
      isStatic: true,
      friction: 0.02,
      render: { fillStyle: "#ffd166" },
      label: "spinner",
    });
    Matter.Composite.add(this.engine.world, seedSpinner);

    this.setupEvents();
    this.updateCounts();
    this.intervalId = window.setInterval(() => this.updateCounts(), 250);

    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    window.addEventListener("pointerup", this.handlePointerUp);
    window.addEventListener("resize", this.handleResize);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.wrapper);
    }
  }

  private updateCounts() {
    const bodies = Matter.Composite.allBodies(this.engine.world);
    const balls = bodies.filter((b) => b.label === "ball").length;
    const parts = bodies.filter(
      (b) => b.label !== "ball" && b.label !== "wall" && b.label !== "particle",
    ).length;
    this.options.onCountsChange(balls, parts);
  }

  private getPos(ev: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    return { x, y };
  }

  private eraseAt(x: number, y: number) {
    const hit = this.findBodyAt(x, y);
    if (hit) {
      const group = this.getGroup(hit);
      group.forEach((b) => Matter.Composite.remove(this.engine.world, b));
    }
  }

  private getGroup(hit: Matter.Body): Matter.Body[] {
    const gid = (hit as any).groupId;
    if (gid) {
      return Matter.Composite.allBodies(this.engine.world).filter(
        (b) => (b as any).groupId === gid,
      );
    }
    return [hit];
  }

  private buildWalls(w: number, h: number): Matter.Body[] {
    const wallOpts = {
      isStatic: true,
      friction: 0.02,
      restitution: 0.6,
      render: { fillStyle: "rgba(255,255,255,0.04)" },
      label: "wall",
    };
    const t = 400;
    return [
      Matter.Bodies.rectangle(w / 2, -t / 2, w + t * 2, t, wallOpts),
      Matter.Bodies.rectangle(w / 2, h + t / 2 - 1, w + t * 2, t, wallOpts),
      Matter.Bodies.rectangle(-t / 2, h / 2, t, h * 2 + t * 2, wallOpts),
      Matter.Bodies.rectangle(w + t / 2, h / 2, t, h * 2 + t * 2, wallOpts),
    ];
  }

  private seedRamp(
    x: number,
    y: number,
    len: number,
    angle: number,
    color = "#3b4566",
  ): Matter.Body {
    return Matter.Bodies.rectangle(x, y, len, BODY_THICKNESS, {
      isStatic: true,
      angle,
      friction: 0.02,
      render: { fillStyle: color },
      label: "ramp",
    });
  }

  private setupEvents() {
    Matter.Events.on(this.engine, "beforeUpdate", () => {
      const bodies = Matter.Composite.allBodies(this.engine.world);
      const w = this.wrapper.clientWidth;
      const h = this.wrapper.clientHeight;

      for (const b of bodies) {
        if (b.label === "spinner") {
          Matter.Body.setAngularVelocity(b, 0.09);
          Matter.Body.setAngle(b, b.angle + 0.09);
        }
        if (b.label === "ball") {
          const bType = (b as any).ballType as BallType | undefined;
          if (bType === "perfect" && b.speed > 0.5) {
            const factor = 1 + 0.00015 * (b.speed / 5);
            b.velocity.x *= factor;
            b.velocity.y *= factor;
          }
          if (
            b.position.y > h + 500 ||
            b.position.y < -500 ||
            b.position.x < -500 ||
            b.position.x > w + 500
          ) {
            Matter.Composite.remove(this.engine.world, b);
          }
        }
      }

      this.updateParticles();
      this.checkClusterBlast();
    });

    Matter.Events.on(this.engine, "collisionStart", (e) => {
      for (const pair of e.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        const involvesBall = a.label === "ball" || b.label === "ball";
        if (!involvesBall) continue;
        const ball = a.label === "ball" ? a : b;
        const other = ball === a ? b : a;
        const speed = Math.hypot(ball.velocity.x, ball.velocity.y);
        const impactSpeed = Math.abs(
          Matter.Vector.magnitude(Matter.Vector.sub(ball.velocity, other.velocity)),
        );

        if (other.label === "duplicator-arc") {
          const now = performance.now();
          const last = (ball as any).lastDup ?? 0;
          if (now - last > 220) {
            (ball as any).lastDup = now;
            this.cloneBall(ball);
            const note = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)] * 2;
            this.options.playTone(note, 0.06, "triangle");
          }
          continue;
        }

        // collision-based blast triggers
        if (this.shouldBlast(ball, other, impactSpeed)) {
          this.blastBall(ball, impactSpeed);
          continue;
        }

        if (speed < 1.2) continue;

        const baseIdx = (ball as any).pitchIdx ?? Math.floor(Math.random() * PENTATONIC.length);
        let idx = baseIdx;
        let waveform: OscillatorType = "sine";
        if (other.label === "bumper") {
          idx = (baseIdx + 4) % PENTATONIC.length;
          waveform = "triangle";
        } else if (other.label === "spinner") {
          idx = (baseIdx + 7) % PENTATONIC.length;
          waveform = "triangle";
        } else if (other.label === "ramp") {
          idx = baseIdx;
          waveform = "sine";
        } else if (other.label === "ball") {
          idx = (baseIdx + 2) % PENTATONIC.length;
          waveform = "sine";
        }
        const freq = PENTATONIC[idx];
        const vol = Math.min(0.12, 0.015 + speed * 0.01);
        const now = performance.now();
        const lastSound = (ball as any).lastSound ?? 0;
        if (now - lastSound > 60) {
          (ball as any).lastSound = now;
          this.options.playTone(freq, vol, waveform);
        }

        if (other.label === "bumper") {
          const dx = ball.position.x - other.position.x;
          const dy = ball.position.y - other.position.y;
          const m = Math.hypot(dx, dy) || 1;
          const force =
            (ball as any).ballType === "perfect"
              ? 0.1
              : (ball as any).ballType === "bouncy"
                ? 0.09
                : 0.07;
          Matter.Body.applyForce(ball, ball.position, { x: (dx / m) * force, y: (dy / m) * force });
        }
      }
    });

    Matter.Events.on(this.render, "afterRender", () => {
      this.drawOverlays();
      this.drawParticles();
    });
  }

  private shouldBlast(ball: Matter.Body, other: Matter.Body, impactSpeed: number): boolean {
    const now = performance.now();
    const lastBlast = (ball as any).lastBlastAt ?? 0;
    if (now - lastBlast < BLAST_COOLDOWN) return false;

    if (impactSpeed >= BLAST_SPEED) return true;

    if (impactSpeed >= BLAST_MED_SPEED && other.label === "wall") {
      if (this.isCornerTrapped(ball)) return true;
    }

    return false;
  }

  private isCornerTrapped(ball: Matter.Body): boolean {
    const w = this.wrapper.clientWidth;
    const h = this.wrapper.clientHeight;
    const x = ball.position.x;
    const y = ball.position.y;

    const nearLeft = x < CORNER_PROXIMITY;
    const nearRight = x > w - CORNER_PROXIMITY;
    const nearTop = y < CORNER_PROXIMITY;
    const nearBottom = y > h - CORNER_PROXIMITY;

    return (nearLeft || nearRight) && (nearTop || nearBottom);
  }

  private blastBall(ball: Matter.Body, impactSpeed: number) {
    const now = performance.now();
    (ball as any).lastBlastAt = now;

    const px = ball.position.x;
    const py = ball.position.y;

    this.spawnBlastParticles(px, py, impactSpeed);

    const nearby = Matter.Composite.allBodies(this.engine.world).filter(
      (b) => b.label === "ball" && b !== ball,
    );
    for (const b of nearby) {
      const dx = b.position.x - px;
      const dy = b.position.y - py;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 180) {
        const t = 1 - Math.min(dist / 180, 1);
        const force = 0.02 + t * 0.06;
        Matter.Body.applyForce(b, b.position, {
          x: (dx / dist) * force,
          y: (dy / dist) * force - 0.015 * t,
        });
      }
    }

    // ring burst particles
    const ringCount = 8 + Math.floor(impactSpeed * 0.5);
    for (let i = 0; i < ringCount; i++) {
      const angle = (i / ringCount) * Math.PI * 2;
      const hue = Math.random() * 60 + 30;
      this.particles.push({
        x: px,
        y: py,
        vx: Math.cos(angle) * (3 + Math.random() * 6),
        vy: Math.sin(angle) * (3 + Math.random() * 6),
        life: 0.3 + Math.random() * 0.35,
        maxLife: 0.3 + Math.random() * 0.35,
        color: `hsl(${hue}, 95%, ${60 + Math.random() * 20}%)`,
        radius: 2 + Math.random() * 4,
      });
    }

    const intensity = Math.min(1, 0.4 + impactSpeed * 0.035);
    this.options.playBlast(180 + Math.random() * 140, intensity);

    Matter.Composite.remove(this.engine.world, ball);
  }

  private checkClusterBlast() {
    const now = performance.now();
    if (now - this.lastBlastAt < BLAST_COOLDOWN) return;

    const balls = Matter.Composite.allBodies(this.engine.world).filter((b) => b.label === "ball");
    if (balls.length < 12) return;

    const unchecked = new Set(balls);
    while (unchecked.size > 0) {
      const seed = unchecked.values().next().value!;
      unchecked.delete(seed);
      const cluster: Matter.Body[] = [seed];

      let head = 0;
      while (head < cluster.length) {
        const current = cluster[head++];
        for (const other of [...unchecked]) {
          const dx = other.position.x - current.position.x;
          const dy = other.position.y - current.position.y;
          if (dx * dx + dy * dy < 70 * 70) {
            cluster.push(other);
            unchecked.delete(other);
          }
        }
      }

      if (cluster.length < 12) continue;

      let totalSpeed = 0;
      for (const b of cluster) totalSpeed += Math.hypot(b.velocity.x, b.velocity.y);
      if (totalSpeed / cluster.length < 14) continue;

      this.triggerClusterBlast(cluster);
      break;
    }
  }

  private triggerClusterBlast(cluster: Matter.Body[]) {
    this.lastBlastAt = performance.now();

    let cx = 0,
      cy = 0;
    for (const b of cluster) {
      cx += b.position.x;
      cy += b.position.y;
    }
    cx /= cluster.length;
    cy /= cluster.length;

    for (const b of cluster) {
      this.spawnBlastParticles(b.position.x, b.position.y, 12);
      Matter.Composite.remove(this.engine.world, b);
    }

    const nearby = Matter.Composite.allBodies(this.engine.world).filter((b) => b.label === "ball");
    for (const b of nearby) {
      const dx = b.position.x - cx;
      const dy = b.position.y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 200) {
        const t = 1 - Math.min(dist / 200, 1);
        Matter.Body.applyForce(b, b.position, {
          x: (dx / dist) * 0.05 * t,
          y: (dy / dist) * 0.05 * t - 0.02 * t,
        });
      }
    }

    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const hue = Math.random() * 60 + 30;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * (4 + Math.random() * 8),
        vy: Math.sin(angle) * (4 + Math.random() * 8),
        life: 0.5 + Math.random() * 0.4,
        maxLife: 0.5 + Math.random() * 0.4,
        color: `hsl(${hue}, 90%, ${60 + Math.random() * 20}%)`,
        radius: 3 + Math.random() * 5,
      });
    }

    this.options.playBlast(150, 0.8 + Math.random() * 0.2);
  }

  private spawnBlastParticles(x: number, y: number, intensity: number) {
    const count = 6 + Math.floor(Math.random() * 6);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * intensity * 0.35;
      const hue = [280, 340, 190, 50, 120][Math.floor(Math.random() * 5)];
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        life: 0.2 + Math.random() * 0.4,
        maxLife: 0.2 + Math.random() * 0.4,
        color: `hsl(${hue}, 90%, ${55 + Math.random() * 30}%)`,
        radius: 1.5 + Math.random() * 3,
      });
    }
  }

  private updateParticles() {
    for (const p of this.particles) {
      p.life -= 1 / 60;
      p.x += p.vx * 0.6;
      p.y += p.vy * 0.6;
      p.vy += 0.15;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private drawOverlays() {
    const ctx = this.render.context;
    const s = this.dragStart;
    const c = this.dragCur;
    const t = this.currentTool;

    if (s && c && t === "ramp") {
      ctx.save();
      ctx.strokeStyle = "rgba(166,245,106,0.8)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.restore();
    }

    if (t === "duplicator") {
      const scx = s ? s.x : c ? c.x : -9999;
      const scy = s ? s.y : c ? c.y : -9999;
      const dragR = s && c ? Math.hypot(c.x - s.x, c.y - s.y) : 0;
      const r = dragR > 25 ? dragR : this.currentDupSize;
      if (scx > -9000) {
        ctx.save();
        ctx.strokeStyle = "rgba(195,155,255,0.6)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(scx, scy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(166,245,106,0.9)";
        ctx.lineWidth = 5;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(scx, scy, r, Math.PI / 2 - 0.5, Math.PI / 2 + 0.5);
        ctx.stroke();
        ctx.restore();
      }
    }

    const sel = this.selectedBodies;
    if (sel && (t === "select" || t === "rotate")) {
      ctx.save();
      ctx.strokeStyle = t === "rotate" ? "rgba(255,209,102,0.95)" : "rgba(94,228,255,0.95)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const b of sel) {
        minX = Math.min(minX, b.bounds.min.x);
        minY = Math.min(minY, b.bounds.min.y);
        maxX = Math.max(maxX, b.bounds.max.x);
        maxY = Math.max(maxY, b.bounds.max.y);
      }
      ctx.strokeRect(minX - 4, minY - 4, maxX - minX + 8, maxY - minY + 8);
      if (t === "rotate") {
        const rcx = (minX + maxX) / 2;
        const rcy = (minY + maxY) / 2;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(rcx, rcy, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawParticles() {
    if (!this.particles.length) return;
    const ctx = this.render.context;
    ctx.save();
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      const size = p.radius * alpha;
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private cloneBall(source: Matter.Body) {
    const bodies = Matter.Composite.allBodies(this.engine.world);
    if (bodies.filter((b) => b.label === "ball").length >= MAX_BALLS) return;

    const r = (source as any).circleRadius || 10;
    const color = (source.render as any).fillStyle || "#5ee4ff";
    const sType: BallType = (source as any).ballType || "normal";
    const now = performance.now();

    const ox = (Math.random() - 0.5) * 4;
    const oy = -r * 2.4;

    const ball = Matter.Bodies.circle(source.position.x + ox, source.position.y + oy, r, {
      restitution: ballRestitution(sType),
      friction: ballFriction(sType),
      frictionStatic: ballFriction(sType),
      frictionAir: ballFrictionAir(sType),
      density: 0.0012,
      inertia: sType === "perfect" ? Infinity : undefined,
      label: "ball",
      render: {
        fillStyle: color,
        strokeStyle:
          sType === "perfect" ? "#a6f56a" : sType === "bouncy" ? "#fff" : "rgba(255,255,255,0.4)",
        lineWidth: sType === "normal" ? 2 : 3,
      },
    });

    (ball as any).pitchIdx =
      (source as any).pitchIdx ?? Math.floor(Math.random() * PENTATONIC.length);
    (ball as any).ballType = sType;
    (ball as any).lastDup = now;

    const boostY = sType === "perfect" ? 20 : sType === "bouncy" ? 16 : 10;
    const boostX = sType === "perfect" ? 8 : 4;

    Matter.Body.setVelocity(ball, {
      x: source.velocity.x * 0.5 + (Math.random() - 0.5) * boostX,
      y: -Math.abs(source.velocity.y) * 0.5 - boostY,
    });
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
  }

  private handlePointerDown = (ev: PointerEvent) => {
    this.options.onPointerDown?.();
    const { x, y } = this.getPos(ev);
    const t = this.currentTool;

    if (t === "ramp" || t === "duplicator") {
      this.dragStart = { x, y };
      this.dragCur = { x, y };
    } else if (t === "ball") {
      this.dropBall(x, y, this.currentBallType);
    } else if (t === "bumper") {
      this.placeBumper(x, y);
    } else if (t === "funnel") {
      this.placeFunnel(x, y);
    } else if (t === "spinner") {
      this.placeSpinner(x, y);
    } else if (t === "erase") {
      this.eraseAt(x, y);
    } else if (t === "select") {
      const hit = this.findBodyAt(x, y);
      if (hit) {
        const group = this.getGroup(hit);
        this.selectedBodies = group;
        this.selectAnchor = {
          x,
          y,
          bodies: group.map((b: Matter.Body) => ({
            body: b,
            ox: b.position.x - x,
            oy: b.position.y - y,
          })),
        };
      } else {
        this.selectedBodies = null;
      }
    } else if (t === "rotate") {
      const hit = this.findBodyAt(x, y);
      if (hit) {
        const group = this.getGroup(hit);
        const gcx = group.reduce((s: number, b: Matter.Body) => s + b.position.x, 0) / group.length;
        const gcy = group.reduce((s: number, b: Matter.Body) => s + b.position.y, 0) / group.length;
        this.selectedBodies = group;
        this.rotateAnchor = {
          cx: gcx,
          cy: gcy,
          startAngle: Math.atan2(y - gcy, x - gcx),
          bodies: group.map((b: Matter.Body) => ({
            body: b,
            startBodyAngle: b.angle,
            ox: b.position.x - gcx,
            oy: b.position.y - gcy,
          })),
        };
      } else {
        this.selectedBodies = null;
      }
    }
  };

  private handlePointerMove = (ev: PointerEvent) => {
    const t = this.currentTool;
    const p = this.getPos(ev);

    if ((t === "ramp" || t === "duplicator") && this.dragStart) {
      this.dragCur = p;
    } else if (t === "select" && this.selectAnchor) {
      for (const item of this.selectAnchor.bodies) {
        Matter.Body.setPosition(item.body, { x: p.x + item.ox, y: p.y + item.oy });
        Matter.Body.setVelocity(item.body, { x: 0, y: 0 });
      }
    } else if (t === "rotate" && this.rotateAnchor) {
      const a = this.rotateAnchor;
      const cur = Math.atan2(p.y - a.cy, p.x - a.cx);
      const delta = cur - a.startAngle;
      const cos = Math.cos(delta);
      const sin = Math.sin(delta);
      for (const item of a.bodies) {
        const nx = a.cx + item.ox * cos - item.oy * sin;
        const ny = a.cy + item.ox * sin + item.oy * cos;
        Matter.Body.setPosition(item.body, { x: nx, y: ny });
        Matter.Body.setAngle(item.body, item.startBodyAngle + delta);
      }
    }
  };

  private handlePointerUp = (ev: PointerEvent) => {
    const t = this.currentTool;
    const s = this.dragStart;
    const { x, y } = this.getPos(ev);

    if (s && t === "ramp") {
      if (Math.hypot(x - s.x, y - s.y) > 20) {
        this.placeRamp(s.x, s.y, x, y);
      }
    } else if (s && t === "duplicator") {
      const dragR = Math.hypot(x - s.x, y - s.y);
      const r = dragR > 25 ? dragR : this.currentDupSize;
      this.placeDuplicator(s.x, s.y, r);
    }

    this.dragStart = null;
    this.dragCur = null;
    this.selectAnchor = null;
    this.rotateAnchor = null;
  };

  private handleResize = () => {
    if (this.destroyed) return;
    const w = this.wrapper.clientWidth;
    const h = this.wrapper.clientHeight;
    if (w === this.viewW && h === this.viewH) return;
    this.viewW = w;
    this.viewH = h;

    this.render.options.width = w;
    this.render.options.height = h;
    this.render.bounds.max.x = w;
    this.render.bounds.max.y = h;
    Matter.Render.setPixelRatio(this.render, Math.min(window.devicePixelRatio || 1, 2));

    this.walls.forEach((wbody) => Matter.Composite.remove(this.engine.world, wbody));
    this.walls = this.buildWalls(w, h);
    Matter.Composite.add(this.engine.world, this.walls);

    // Pull anything now outside the visible area back inside.
    const margin = 30;
    for (const b of Matter.Composite.allBodies(this.engine.world)) {
      if (b.label === "wall") continue;
      const nx = Math.min(Math.max(b.position.x, margin), Math.max(margin, w - margin));
      const ny = Math.min(Math.max(b.position.y, margin), Math.max(margin, h - margin));
      if (nx !== b.position.x || ny !== b.position.y) {
        Matter.Body.setPosition(b, { x: nx, y: ny });
      }
    }
  };

  public dropBall(x: number, y: number, type: BallType) {
    const bodies = Matter.Composite.allBodies(this.engine.world);
    if (bodies.filter((b) => b.label === "ball").length >= MAX_BALLS) return;

    this.ballCountSeq += 1;
    const color =
      type === "bouncy"
        ? "#ff6fae"
        : type === "perfect"
          ? "#ffffff"
          : BALL_COLORS[this.ballCountSeq % BALL_COLORS.length];
    const radius = type === "normal" ? 10 + Math.random() * 8 : 12;
    const pitchIdx = Math.floor(Math.random() * PENTATONIC.length);

    const ball = Matter.Bodies.circle(x, y, radius, {
      restitution: ballRestitution(type),
      friction: ballFriction(type),
      frictionStatic: ballFriction(type),
      frictionAir: ballFrictionAir(type),
      density: 0.0012,
      inertia: type === "perfect" ? Infinity : undefined,
      label: "ball",
      render: {
        fillStyle: color,
        strokeStyle:
          type === "perfect" ? "#a6f56a" : type === "bouncy" ? "#fff" : "rgba(255,255,255,0.4)",
        lineWidth: type === "normal" ? 2 : 3,
      },
    });

    (ball as any).pitchIdx = pitchIdx;
    (ball as any).ballType = type;

    Matter.Composite.add(this.engine.world, ball);
  }

  public placeBumper(x: number, y: number) {
    const body = Matter.Bodies.circle(x, y, 20, {
      isStatic: true,
      restitution: 1.0,
      friction: 0.02,
      label: "bumper",
      render: { fillStyle: "#ff6fae", strokeStyle: "#fff", lineWidth: 2 },
    });
    Matter.Composite.add(this.engine.world, body);
  }

  public placeFunnel(x: number, y: number) {
    const gid = this.groupCounter++;
    const left = Matter.Bodies.rectangle(x - 28, y, 70, 16, {
      isStatic: true,
      angle: 0.55,
      friction: 0.02,
      render: { fillStyle: "#5ee4ff" },
      label: "funnel",
    });
    const right = Matter.Bodies.rectangle(x + 28, y, 70, 16, {
      isStatic: true,
      angle: -0.55,
      friction: 0.02,
      render: { fillStyle: "#5ee4ff" },
      label: "funnel",
    });
    (left as any).groupId = gid;
    (right as any).groupId = gid;
    Matter.Composite.add(this.engine.world, [left, right]);
  }

  public placeSpinner(x: number, y: number) {
    const body = Matter.Bodies.rectangle(x, y, 130, BODY_THICKNESS, {
      isStatic: true,
      friction: 0.02,
      render: { fillStyle: "#ffd166" },
      label: "spinner",
    });
    Matter.Composite.add(this.engine.world, body);
  }

  public placeDuplicator(cx: number, cy: number, radius: number) {
    const r = Math.max(40, Math.min(radius, 360));
    const circumference = Math.PI * 2 * r;
    const segments = Math.max(28, Math.round(circumference / 18));
    const openingHalf = 0.45;
    const dupHalf = 0.5;
    const bodies: Matter.Body[] = [];
    const gid = this.groupCounter++;

    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2 - Math.PI / 2;
      if (a > -Math.PI / 2 - openingHalf && a < -Math.PI / 2 + openingHalf) continue;
      const isDup = a > Math.PI / 2 - dupHalf && a < Math.PI / 2 + dupHalf;
      const segLen = (Math.PI * 2 * r) / segments + 4;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;

      const body = Matter.Bodies.rectangle(x, y, segLen, 14, {
        isStatic: true,
        angle: a + Math.PI / 2,
        restitution: isDup ? 0.3 : 0.5,
        friction: 0.02,
        render: {
          fillStyle: isDup ? "#a6f56a" : "rgba(195,155,255,0.85)",
          strokeStyle: isDup ? "#ffffff" : undefined,
          lineWidth: isDup ? 2 : 0,
        },
        label: isDup ? "duplicator-arc" : "funnel",
      });
      (body as any).groupId = gid;
      bodies.push(body);
    }
    Matter.Composite.add(this.engine.world, bodies);
  }

  public placeRamp(x1: number, y1: number, x2: number, y2: number) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    const body = Matter.Bodies.rectangle((x1 + x2) / 2, (y1 + y2) / 2, len, BODY_THICKNESS, {
      isStatic: true,
      angle,
      friction: 0.02,
      render: { fillStyle: "#a6f56a" },
      label: "ramp",
    });
    Matter.Composite.add(this.engine.world, body);
  }

  private applyPartImpact(body: Matter.Body) {
    const jitter = (Math.random() - 0.5) * 0.02;
    Matter.Body.setAngularVelocity(body, body.angularVelocity + jitter);
  }

  private findBodyAt(x: number, y: number): Matter.Body | null {
    const selectable = ["ramp", "bumper", "funnel", "spinner", "duplicator-arc"];
    const bodies = Matter.Composite.allBodies(this.engine.world).filter((b) =>
      selectable.includes(b.label),
    );
    const hit = Matter.Query.point(bodies, { x, y })[0];
    if (hit) return hit;
    return bodies.find((b) => Matter.Bounds.contains(b.bounds, { x, y })) || null;
  }

  public rainBalls() {
    const w = this.wrapper.clientWidth;
    const type = this.currentBallType;

    for (let i = 0; i < 25; i++) {
      setTimeout(() => {
        const bodies = Matter.Composite.allBodies(this.engine.world);
        if (bodies.filter((b) => b.label === "ball").length >= MAX_BALLS) return;

        const x = Math.random() * w;
        this.ballCountSeq += 1;
        const color =
          type === "bouncy"
            ? "#ff6fae"
            : type === "perfect"
              ? "#ffffff"
              : BALL_COLORS[this.ballCountSeq % BALL_COLORS.length];
        const radius = type === "normal" ? 10 + Math.random() * 8 : 12;

        const ball = Matter.Bodies.circle(x, 20, radius, {
          restitution: ballRestitution(type),
          friction: ballFriction(type),
          frictionStatic: ballFriction(type),
          frictionAir: ballFrictionAir(type),
          density: 0.0012,
          inertia: type === "perfect" ? Infinity : undefined,
          label: "ball",
          render: {
            fillStyle: color,
            strokeStyle:
              type === "perfect" ? "#a6f56a" : type === "bouncy" ? "#fff" : "rgba(255,255,255,0.4)",
            lineWidth: type === "normal" ? 2 : 3,
          },
        });
        (ball as any).pitchIdx = Math.floor(Math.random() * PENTATONIC.length);
        (ball as any).ballType = type;
        Matter.Composite.add(this.engine.world, ball);
      }, i * 40);
    }
  }

  public clearBalls() {
    Matter.Composite.allBodies(this.engine.world)
      .filter((b) => b.label === "ball")
      .forEach((b) => Matter.Composite.remove(this.engine.world, b));
    this.particles = [];
  }

  public clearAll() {
    Matter.Composite.allBodies(this.engine.world)
      .filter((b) => b.label !== "wall")
      .forEach((b) => Matter.Composite.remove(this.engine.world, b));
    this.particles = [];
  }

  public destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.intervalId !== null) window.clearInterval(this.intervalId);
    this.resizeObserver?.disconnect();
    window.removeEventListener("pointerup", this.handlePointerUp);
    window.removeEventListener("resize", this.handleResize);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    Matter.Runner.stop(this.runner);
    Matter.Render.stop(this.render);
    Matter.Composite.clear(this.engine.world, false, true);
    Matter.Engine.clear(this.engine);
  }
}
