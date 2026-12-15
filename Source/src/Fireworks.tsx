// Fireworks over the whole screen for a few seconds, for the player who won.
// Drawn on a canvas that taps pass straight through. Not shown to someone who
// has asked their device for less motion.
import { useEffect, useRef } from 'react';

const COLOURS = ['#ff5a36', '#2a9d8f', '#ffc83d', '#7b6cf6', '#ff8fab'];
const SECONDS_OF_LAUNCHES = 4;

interface Spark {
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  life: number; // 1 when new, 0 when gone
  colour: string;
}

export function Fireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext('2d');
    if (!context || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const scale = Math.min(devicePixelRatio || 1, 2);
    const width = innerWidth;
    const height = innerHeight;
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.scale(scale, scale);

    let sparks: Spark[] = [];
    function burst() {
      const x = width * (0.15 + Math.random() * 0.7);
      const y = height * (0.12 + Math.random() * 0.4);
      const colour = COLOURS[Math.floor(Math.random() * COLOURS.length)];
      for (let index = 0; index < 56; index++) {
        const angle = (index / 56) * Math.PI * 2;
        const speed = 90 + Math.random() * 190;
        sparks.push({ x, y, speedX: Math.cos(angle) * speed, speedY: Math.sin(angle) * speed, life: 1, colour });
      }
    }

    const started = performance.now();
    let before = started;
    let nextBurst = started;
    let frame = 0;
    function draw(now: number) {
      const seconds = Math.min((now - before) / 1000, 0.05);
      before = now;
      if (now >= nextBurst && now - started < SECONDS_OF_LAUNCHES * 1000) {
        burst();
        nextBurst = now + 280 + Math.random() * 320;
      }

      context!.clearRect(0, 0, width, height);
      for (const spark of sparks) {
        spark.speedX *= 0.985;
        spark.speedY = spark.speedY * 0.985 + 140 * seconds; // slows, and falls
        spark.x += spark.speedX * seconds;
        spark.y += spark.speedY * seconds;
        spark.life -= seconds * 0.75;
        context!.globalAlpha = Math.max(spark.life, 0);
        context!.fillStyle = spark.colour;
        context!.beginPath();
        context!.arc(spark.x, spark.y, 2.6, 0, Math.PI * 2);
        context!.fill();
      }
      sparks = sparks.filter((spark) => spark.life > 0);

      if (sparks.length > 0 || now - started < SECONDS_OF_LAUNCHES * 1000) frame = requestAnimationFrame(draw);
      else context!.clearRect(0, 0, width, height);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvasRef} className="fireworks" aria-hidden="true" />;
}
