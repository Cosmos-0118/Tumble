import Matter from "matter-js";
import type { BallType, Tool } from "../types";

interface PhysicsEngineOptions {
  onCountsChange: (balls: number, parts: number) => void;
  playTone: (freq: number, vol?: number, type?: OscillatorType) => void;
  onPointerDown?: () => void;
}

interface BodyMeta {
  kind: "ball" | "part" | "static";
  ballType?: BallType;
  lastSoundAt?: number;
}

type MatterBody = Matter.Body & { plugin: { meta?: BodyMeta } };

const { Bodies, Body, Composite, Events, Engine, Render, Runner } = Matter;

const WORLD_W = 1600;
const WORLD_H = 900;
const BALL_RADIUS = 16;
const BALL_MASS = 0.003;
const MIN_SOUND_GAP = 24;
const MIN_IMPACT_SPEED = 0.35;

export class PhysicsEngine {
  private readonly engine = Engine.create({ enableSleeping: false });
  private readonly render: Matter.Render;
  private readonly runner = Runner.create();
  private readonly canvas: HTMLCanvasElement;
  private readonly wrapper: HTMLDivElement;
  private readonly options: PhysicsEngineOptions;
  private readonly parts = new Set<MatterBody>();
  private readonly balls = new Set<MatterBody>();
  private tool: Tool = "ball";
  private ballType: BallType = "normal";
  private dupSize = 140;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement, wrapper: HTMLDivElement, options: PhysicsEngineOptions) {
    this.canvas = canvas;
    this.wrapper = wrapper;
    this.options = options;

    this.engine.gravity.y = 1;
    this.engine.positionIterations = 8;
    this.engine.velocityIterations = 6;
    this.engine.constraintIterations = 4;

    this.render = Render.create({
      canvas: this.canvas,
      engine: this.engine,
      options: {
        width: WORLD_W,
        height: WORLD_H,
        wireframes: false,
        background: "transparent",
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      },
    });

    this.setupWorld();
    this.bindEvents();
    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.wrapper);
    Render.run(this.render);
    Runner.run(this.runner, this.engine);
  }

  private setupWorld() {
    const staticMeta: BodyMeta = { kind: "static" };
    const floor = Bodies.rectangle(WORLD_W / 2, WORLD_H + 40, WORLD_W + 400, 80, { isStatic: true, friction: 0.9, restitution: 0.2 });
    const ceiling = Bodies.rectangle(WORLD_W / 2, -40, WORLD_W + 400, 80, { isStatic: true });
    const leftWall = Bodies.rectangle(-40, WORLD_H / 2, 80, WORLD_H + 400, { isStatic: true });
    const rightWall = Bodies.rectangle(WORLD_W + 40, WORLD_H / 2, 80, WORLD_H + 400, { isStatic: true });
    for (const body of [floor, ceiling, leftWall, rightWall] as MatterBody[]) body.plugin.meta = staticMeta;
    Composite.add(this.engine.world, [floor, ceiling, leftWall, rightWall]);
  }

  private bindEvents() {
    Events.on(this.engine, "collisionStart", (event) => {
      for (const pair of event.pairs) this.handleCollision(pair.bodyA as MatterBody, pair.bodyB as MatterBody);
    });
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
  }

  private handlePointerDown = () => {
    this.options.onPointerDown?.();
    void this.options.playTone(420, 0.01, "sine");
  };

  private handleCollision(bodyA: MatterBody, bodyB: MatterBody) {
    const ball = this.getBall(bodyA) ?? this.getBall(bodyB);
    if (!ball) return;

    const other = ball === bodyA ? bodyB : bodyA;
    const otherMeta = other.plugin.meta;
    const now = performance.now();
    const lastSoundAt = ball.plugin.meta?.lastSoundAt ?? 0;
    const impactSpeed = Math.abs(Matter.Vector.magnitude(Vector.sub(ball.velocity, other.velocity)));
    if (now - lastSoundAt < MIN_SOUND_GAP || impactSpeed < MIN_IMPACT_SPEED) return;

    ball.plugin.meta = { ...ball.plugin.meta, lastSoundAt: now };
    const pitch = Math.max(140, Math.min(1200, 160 + impactSpeed * 180));
    const volume = Math.max(0.01, Math.min(0.11, impactSpeed * 0.013));
    this.options.playTone(pitch, volume, ball.plugin.meta?.ballType === "perfect" ? "triangle" : "sine");

    if (otherMeta?.kind === "part") this.applyPartImpact(other);
  }

  private applyPartImpact(body: MatterBody) {
    const jitter = (Math.random() - 0.5) * 0.02;
    Body.setAngularVelocity(body, body.angularVelocity + jitter);
  }

  private getBall(body: MatterBody) {
    return body.plugin.meta?.kind === "ball" ? body : null;
  }

  private handleResize() {
    const rect = this.wrapper.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.render.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.render.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    this.render.canvas.style.width = `${rect.width}px`;
    this.render.canvas.style.height = `${rect.height}px`;
    this.render.options.width = rect.width;
    this.render.options.height = rect.height;
    Render.setPixelRatio(this.render, dpr);
  }

  public setTool(tool: Tool) { this.tool = tool; }
  public setBallType(ballType: BallType) { this.ballType = ballType; }
  public setDupSize(size: number) { this.dupSize = size; }

  public rainBalls() { for (let i = 0; i < 18; i++) this.spawnBall(180 + i * 44, 80 + (i % 4) * 10); }

  public clearBalls() { for (const ball of [...this.balls]) this.removeBody(ball); }
  public clearAll() { for (const body of [...this.parts, ...this.balls]) this.removeBody(body); }

  private spawnBall(x: number, y: number) {
    const ball = Bodies.circle(x, y, BALL_RADIUS, {
      restitution: this.ballType === "perfect" ? 0.96 : this.ballType === "bouncy" ? 0.9 : 0.75,
      friction: 0.01,
      frictionAir: 0.002,
      density: BALL_MASS,
      render: { fillStyle: this.ballType === "perfect" ? "#a78bfa" : this.ballType === "bouncy" ? "#38bdf8" : "#f8fafc" },
    }) as MatterBody;
    ball.plugin.meta = { kind: "ball", ballType: this.ballType };
    this.balls.add(ball);
    Composite.add(this.engine.world, ball);
    Body.setVelocity(ball, { x: (Math.random() - 0.5) * 6, y: -2 });
    this.emitCounts();
  }

  private removeBody(body: MatterBody) {
    Composite.remove(this.engine.world, body);
    this.balls.delete(body);
    this.parts.delete(body);
    this.emitCounts();
  }

  private emitCounts() { this.options.onCountsChange(this.balls.size, this.parts.size); }

  public destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    Runner.stop(this.runner);
    Render.stop(this.render);
    Composite.clear(this.engine.world, false, true);
    Engine.clear(this.engine);
  }
}
