// landing.js - Neural Network Canvas + Scroll Animations

(function() {
  const canvas = document.getElementById('neural-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let width, height, nodes = [];
  let mouse = { x: -9999, y: -9999 };
  const NODE_COUNT = 85;
  const MAX_DIST = 175;

  const COLORS = [
    [262, 83, 65],   // purple
    [217, 91, 65],   // blue
    [329, 86, 65],   // pink
    [142, 70, 55],   // green
  ];

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }

  function makeNode() {
    const col = COLORS[Math.floor(Math.random() * COLORS.length)];
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.38,
      vy: (Math.random() - 0.5) * 0.38,
      r: Math.random() * 1.8 + 0.8,
      h: col[0], s: col[1], l: col[2],
      phase: Math.random() * Math.PI * 2,
      speed: 0.018 + Math.random() * 0.02
    };
  }

  function initNodes() {
    nodes = Array.from({ length: NODE_COUNT }, makeNode);
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < MAX_DIST) {
          const alpha = (1 - dist / MAX_DIST) * 0.16;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = `hsla(262,60%,70%,${alpha})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
    }

    for (const node of nodes) {
      const dx = node.x - mouse.x, dy = node.y - mouse.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 220) {
        const alpha = (1 - dist / 220) * 0.4;
        ctx.beginPath();
        ctx.moveTo(node.x, node.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.strokeStyle = `hsla(262,83%,70%,${alpha})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    for (const node of nodes) {
      node.phase += node.speed;
      const glow = (Math.sin(node.phase) + 1) / 2;
      const r = node.r + glow * 1.2;
      const alpha = 0.35 + glow * 0.55;

      ctx.beginPath();
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${node.h},${node.s}%,${node.l}%,${alpha})`;
      ctx.fill();

      if (glow > 0.6) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, r * 3.5, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${node.h},${node.s}%,${node.l}%,${(glow - 0.6) * 0.07})`;
        ctx.fill();
      }

      node.x += node.vx;
      node.y += node.vy;
      if (node.x < 0 || node.x > width) node.vx *= -1;
      if (node.y < 0 || node.y > height) node.vy *= -1;
    }

    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', () => { resize(); initNodes(); });
  window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });

  resize();
  initNodes();
  draw();

  // Intersection observer for scroll-reveal
  const observer = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        observer.unobserve(e.target);
      }
    });
  }, { threshold: 0.12 });

  document.querySelectorAll('.fade-in').forEach(el => observer.observe(el));
})();
