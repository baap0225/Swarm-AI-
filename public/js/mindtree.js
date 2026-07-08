/**
 * Futuristic Mindtree Node Graph Canvas Engine
 * Replicates the glowing node circles, curved connecting lines, drifting starfield,
 * and animated particle flow lines from the reference design.
 */

class Starfield {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.stars = [];
    this.init(120);
  }

  init(count) {
    for (let i = 0; i < count; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: Math.random() * 1.5,
        speed: 0.05 + Math.random() * 0.15,
        alpha: 0.1 + Math.random() * 0.6
      });
    }
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  update() {
    this.stars.forEach(star => {
      star.y -= star.speed;
      if (star.y < 0) {
        star.y = this.height;
        star.x = Math.random() * this.width;
      }
    });
  }

  draw(ctx) {
    ctx.save();
    this.stars.forEach(star => {
      ctx.fillStyle = `rgba(255, 255, 255, ${star.alpha})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}

class MindNode {
  constructor(id, label, type, color, size = 16, isCore = false) {
    this.id = id;
    this.label = label;
    this.type = type; // 'core', 'agent', 'job'
    this.color = color; // HSL color string
    this.size = size;
    this.isCore = isCore;
    
    // Physics
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.tx = 0; // Target X
    this.ty = 0; // Target Y
    
    this.active = false;
    this.expanded = false;
    this.visible = true;
    this.parent = null;
    this.children = [];
    
    this.pulse = 0;
    this.alpha = 0; // for entry fade
    this.targetAlpha = 1;
  }

  update() {
    // Spring physics towards target
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    this.vx += dx * 0.08;
    this.vy += dy * 0.08;
    
    // Friction
    this.vx *= 0.75;
    this.vy *= 0.75;
    
    this.x += this.vx;
    this.y += this.vy;

    // Pulse animation for active nodes
    if (this.active) {
      this.pulse += 0.08;
    } else {
      this.pulse = 0;
    }

    // Alpha fade
    this.alpha += (this.targetAlpha - this.alpha) * 0.1;
  }

  draw(ctx, hoverNode, selectedNode) {
    if (!this.visible || this.alpha < 0.05) return;

    ctx.save();
    ctx.globalAlpha = this.alpha;

    const isHovered = hoverNode === this;
    const isSelected = selectedNode === this;

    // Outer Glow if active, hovered, or selected
    if (this.active || isHovered || isSelected) {
      ctx.shadowColor = this.color;
      ctx.shadowBlur = isHovered ? 20 : 12;
    }

    // Animated pulse ring
    if (this.active) {
      const ringRadius = this.size + Math.sin(this.pulse) * 6;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(this.x, this.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw main circle (hollow ring style like the video)
    ctx.fillStyle = '#03050a';
    ctx.strokeStyle = this.color;
    ctx.lineWidth = isSelected ? 3 : (isHovered ? 2.5 : 1.5);
    
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Center dot for jobs, or glowing core
    if (this.isCore) {
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size * 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.type === 'agent') {
      // Glow dot inside
      ctx.fillStyle = this.active ? this.color : 'rgba(255, 255, 255, 0.15)';
      ctx.beginPath();
      ctx.arc(this.x, this.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Labels
    ctx.shadowBlur = 0; // turn off shadow for text
    ctx.fillStyle = isHovered || isSelected ? '#ffffff' : '#94a3b8';
    ctx.font = this.isCore 
      ? 'semibold 14px "Outfit", sans-serif'
      : (this.type === 'agent' ? '500 12px "Outfit", sans-serif' : '400 11px "Inter", sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    
    // Draw label below node
    ctx.fillText(this.label, this.x, this.y + this.size + 8);
    
    ctx.restore();
  }
}

class Edge {
  constructor(source, target) {
    this.source = source;
    this.target = target;
    this.particles = [];
  }

  update() {
    // Update active transmission particles
    this.particles.forEach((p, idx) => {
      p.t += p.speed;
      if (p.t >= 1) {
        this.particles.splice(idx, 1);
        this.target.active = true; // light up target when packet arrives
        setTimeout(() => { this.target.active = false; }, 800);
      }
    });
  }

  emitParticle(speed = 0.02, size = 3) {
    this.particles.push({
      t: 0,
      speed: speed,
      size: size
    });
  }

  draw(ctx) {
    if (!this.source.visible || !this.target.visible) return;

    ctx.save();
    
    // Draw curved lines (Cubic Bezier for sleek connections)
    const midX = (this.source.x + this.target.x) / 2;
    const cp1x = midX;
    const cp1y = this.source.y;
    const cp2x = midX;
    const cp2y = this.target.y;

    const isActive = this.source.active || this.target.active;
    
    // Glowing gradient line
    const grad = ctx.createLinearGradient(this.source.x, this.source.y, this.target.x, this.target.y);
    grad.addColorStop(0, this.source.color);
    grad.addColorStop(1, this.target.color);

    ctx.strokeStyle = grad;
    ctx.lineWidth = isActive ? 1.5 : 0.8;
    ctx.globalAlpha = isActive ? 0.8 : 0.25;

    ctx.beginPath();
    ctx.moveTo(this.source.x, this.source.y);
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, this.target.x, this.target.y);
    ctx.stroke();

    // Draw active particle flows
    this.particles.forEach(p => {
      const pos = this.getBezierPoint(p.t, this.source, cp1x, cp1y, cp2x, cp2y, this.target);
      ctx.shadowColor = this.target.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  getBezierPoint(t, p0, cp1x, cp1y, cp2x, cp2y, p3) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;

    return {
      x: uuu * p0.x + 3 * uu * t * cp1x + 3 * u * tt * cp2x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * cp1y + 3 * u * tt * cp2y + ttt * p3.y
    };
  }
}

class SwarmMindtree {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;

    this.ctx = this.canvas.getContext('2d');
    
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = this.width;
    this.canvas.height = this.height;

    this.starfield = new Starfield(this.width, this.height);
    this.nodes = [];
    this.edges = [];
    
    // Zoom/Pan state
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.isDragging = false;
    this.startX = 0;
    this.startY = 0;

    // Node selection
    this.hoverNode = null;
    this.selectedNode = null;

    this.initGraph();
    this.bindEvents();
    this.startLoop();
  }

  initGraph() {
    this.nodes = [];
    this.edges = [];

    // Colors HSL
    const cCore = 'hsl(262, 85%, 65%)'; // Purple
    const cArch = 'hsl(262, 80%, 55%)'; // Violet
    const cDes = 'hsl(329, 86%, 56%)';  // Pink
    const cDev = 'hsl(217, 91%, 56%)';  // Blue
    const cTest = 'hsl(142, 70%, 45%)';  // Green
    const cRev = 'hsl(38, 92%, 50%)';   // Amber

    // Create Core Node
    const core = new MindNode('core', 'Swarm Brain', 'core', cCore, 24, true);
    core.tx = 0;
    core.ty = 0;
    core.x = 0;
    core.y = 0;
    this.nodes.push(core);

    // Create 5 Agent Hub Nodes
    const agents = [
      { id: 'architect', label: 'Architect', color: cArch, angle: -Math.PI / 2 },
      { id: 'designer', label: 'Designer', color: cDes, angle: -Math.PI / 6 },
      { id: 'developer', label: 'Developer', color: cDev, angle: Math.PI / 6 },
      { id: 'tester', label: 'Tester', color: cTest, angle: 5 * Math.PI / 6 },
      { id: 'reviewer', label: 'Reviewer', color: cRev, angle: -5 * Math.PI / 6 }
    ];

    const agentRadius = 150;

    agents.forEach(a => {
      const node = new MindNode(a.id, a.label, 'agent', a.color, 16);
      // Position around circle
      node.tx = Math.cos(a.angle) * agentRadius;
      node.ty = Math.sin(a.angle) * agentRadius;
      node.x = node.tx * 0.2; // animate outward on init
      node.y = node.ty * 0.2;
      node.parent = core;
      
      this.nodes.push(node);
      this.edges.push(new Edge(core, node));

      // Create Sub Job Nodes
      this.createJobNodes(node, a.angle, a.color);
    });
  }

  initCSuiteGraph() {
    this.nodes = [];
    this.edges = [];

    // Colors HSL
    const cCore = 'hsl(262, 85%, 65%)'; // Purple (C-Suite Swarm)
    const cCeo = 'hsl(262, 80%, 55%)';  // Violet
    const cCmo = 'hsl(329, 86%, 56%)';  // Pink
    const cCfo = 'hsl(38, 92%, 50%)';   // Amber
    const cCoo = 'hsl(217, 91%, 56%)';  // Blue
    const cCoord = 'hsl(0, 86%, 56%)';  // Crimson/Red
    const cBoard = 'hsl(142, 70%, 45%)';  // Green

    const core = new MindNode('core', 'C-Suite Swarm', 'core', cCore, 24, true);
    core.tx = 0;
    core.ty = 0;
    core.x = 0;
    core.y = 0;
    this.nodes.push(core);

    const agents = [
      { id: 'ceo', label: 'CEO (Strategy)', color: cCeo, angle: -Math.PI / 2 },
      { id: 'cmo', label: 'CMO (Marketing)', color: cCmo, angle: -Math.PI / 6 },
      { id: 'cfo', label: 'CFO (Finance)', color: cCfo, angle: Math.PI / 6 },
      { id: 'coo', label: 'COO (Operations)', color: cCoo, angle: 5 * Math.PI / 6 },
      { id: 'coordinator', label: 'Coordinator', color: cCoord, angle: -5 * Math.PI / 6 },
      { id: 'product_reviewer', label: 'Product Reviewer', color: cBoard, angle: Math.PI }
    ];

    const agentRadius = 180;

    agents.forEach(a => {
      const node = new MindNode(a.id, a.label, 'agent', a.color, 16);
      node.tx = Math.cos(a.angle) * agentRadius;
      node.ty = Math.sin(a.angle) * agentRadius;
      node.x = node.tx * 0.2;
      node.y = node.ty * 0.2;
      node.parent = core;
      
      this.nodes.push(node);
      this.edges.push(new Edge(core, node));

      this.createJobNodes(node, a.angle, a.color);
    });
  }

  createJobNodes(parent, angle, color) {
    const jobs = {
      architect: ['Requirements spec', 'API Contracts', 'File Blueprints'],
      designer: ['HSL Stylesheet', 'Glass Surfaces', 'Motion Physics'],
      developer: ['Routing Logic', 'API endpoints', 'Error Boundaries'],
      tester: ['Jest Test Suite', 'Mock Assertions', 'Shell Checks'],
      reviewer: ['Syntax Audit', 'RAGAS Scorecard', 'Security Check'],
      ceo: ['CEO Strategy (strategy.md)'],
      cmo: ['GTM Plan (marketing.md)', 'Content Design (content_design.md)', 'LinkedIn Copy (content_copy.md)'],
      cfo: ['Financial Plan (financials.md)', 'Scenarios Model (financial_model.md)'],
      coo: ['Ops Roadmap (operations.md)', 'Bi-Weekly Checklist (weekly_plan.md)'],
      coordinator: ['Contradiction Audit (conflicts.md)'],
      product_reviewer: ['Blunt Pre-Mortem (product_review.md)']
    };

    const jobList = jobs[parent.id] || [];
    const jobRadius = 100;
    const spreadAngle = Math.PI / 3;

    jobList.forEach((jobName, idx) => {
      const childAngle = angle - spreadAngle / 2 + (idx / (jobList.length - 1 || 1)) * spreadAngle;
      const childNode = new MindNode(`${parent.id}-job-${idx}`, jobName, 'job', color, 8);
      
      // Calculate child position relative to parent
      childNode.tx = parent.tx + Math.cos(childAngle) * jobRadius;
      childNode.ty = parent.ty + Math.sin(childAngle) * jobRadius;
      
      // Place them collapsed at parent first
      childNode.x = parent.tx;
      childNode.y = parent.ty;
      childNode.parent = parent;
      childNode.visible = false; // hidden until parent expands
      childNode.targetAlpha = 0;

      parent.children.push(childNode);
      this.nodes.push(childNode);
      this.edges.push(new Edge(parent, childNode));
    });
  }

  toggleNode(node) {
    if (node.type !== 'agent') return;

    node.expanded = !node.expanded;
    
    // Collapse other agents to keep the mindtree clean
    this.nodes.forEach(n => {
      if (n.type === 'agent' && n !== node) {
        n.expanded = false;
        n.children.forEach(c => {
          c.visible = false;
          c.targetAlpha = 0;
          // snap back to parent coordinates
          c.tx = n.x;
          c.ty = n.y;
        });
      }
    });

    node.children.forEach(c => {
      c.visible = node.expanded;
      c.targetAlpha = node.expanded ? 1 : 0;
      if (node.expanded) {
        // spring out to original target position
        const idx = node.children.indexOf(c);
        const parentAngle = Math.atan2(node.ty, node.tx);
        const childAngle = parentAngle - (Math.PI / 6) + (idx / (node.children.length - 1)) * (Math.PI / 3);
        c.tx = node.tx + Math.cos(childAngle) * 90;
        c.ty = node.ty + Math.sin(childAngle) * 90;
      } else {
        c.tx = node.x;
        c.ty = node.y;
      }
    });

    this.selectedNode = node;
    this.updateOverlayPanel(node);
  }

  updateOverlayPanel(node) {
    const panel = document.getElementById('map-details-card');
    if (!panel) return;

    panel.classList.add('visible');

    const title = document.getElementById('details-title');
    const role = document.getElementById('details-role');
    const tasks = document.getElementById('details-tasks');
    const status = document.getElementById('details-status');

    title.textContent = node.label;
    role.textContent = node.type.toUpperCase();
    
    if (node.isCore) {
      status.textContent = 'Active Sync';
      status.style.color = 'var(--color-brand)';
      tasks.innerHTML = '<li>Coordinates Architect, Designer, Developer, Tester, and Reviewer loops.</li>';
      return;
    }

    status.textContent = node.active ? 'Active Processing' : 'Standby Mode';
    status.style.color = node.active ? 'var(--color-success)' : 'var(--color-text-muted)';

    if (node.type === 'agent') {
      const descriptions = {
        architect: ['Constructs system blueprints', 'Maps file routes', 'Designs API structures'],
        designer: ['Lays out styling templates', 'Creates CSS design systems', 'Adjusts animation easing curves'],
        developer: ['Implements functional logic', 'Creates Express controller actions', 'Applies security sanitizers'],
        tester: ['Writes automated test scripts', 'Executes local unit/e2e test suites', 'Inspects code coverage'],
        reviewer: ['Performs RAGAS metrics analysis', 'Ensures style guide adherence', 'Audit checks dependencies'],
        ceo: ['Formulates strategic roadmap', 'Sets INR budget caps', 'Produces strategy.md'],
        cmo: ['Designs marketing briefs', 'Outlines GTM channels', 'Publishes marketing.md'],
        cfo: ['Prepares unit economics', 'Determines runway safety limits', 'Drafts financials.md'],
        coo: ['Lays out milestones checklist', 'Coordinates week-by-week delivery', 'Writes operations.md'],
        coordinator: ['Analyzes cross-functional overlaps', 'Exposes budget & timeline conflicts', 'Drafts conflicts.md'],
        product_reviewer: ['Reviews all planning documents', 'Exposes competitive threats', 'Consolidates critique in product_review.md']
      };
      const desc = descriptions[node.id] || [];
      tasks.innerHTML = desc.map(d => `<li>${d}</li>`).join('');
    } else {
      tasks.innerHTML = `<li>Task step inside Swarm pipeline.</li>`;
    }
  }

  triggerPulseAnimation(agentId) {
    const cSuiteRoles = ['ceo', 'cfo', 'cmo', 'coo', 'product_reviewer', 'coordinator', 'content_designer', 'content_writer', 'financial_analyst', 'ops_planner'];
    if (cSuiteRoles.includes(agentId) && !this.nodes.some(n => n.id === 'ceo')) {
      this.initCSuiteGraph();
    }

    const agentNode = this.nodes.find(n => n.id === agentId);
    if (!agentNode) return;

    agentNode.active = true;
    
    // Find edge from core to this agent
    const edge = this.edges.find(e => e.source.id === 'core' && e.target.id === agentId);
    if (edge) {
      edge.emitParticle(0.025, 4);
    }

    // Expand agent node if not already
    if (!agentNode.expanded) {
      this.toggleNode(agentNode);
    }

    // If expanded, emit particles to children
    setTimeout(() => {
      agentNode.children.forEach(child => {
        const childEdge = this.edges.find(e => e.source === agentNode && e.target === child);
        if (childEdge) {
          childEdge.emitParticle(0.04, 2.5);
        }
      });
    }, 600);
  }

  stopAllActivity() {
    this.nodes.forEach(n => { n.active = false; });
  }

  bindEvents() {
    // Resize
    window.addEventListener('resize', () => {
      this.width = this.canvas.clientWidth;
      this.height = this.canvas.clientHeight;
      this.canvas.width = this.width;
      this.canvas.height = this.height;
      this.starfield.resize(this.width, this.height);
    });

    // Mouse Panning & Zooming
    this.canvas.addEventListener('mousedown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      // Check click on nodes
      const clicked = this.getNodeAtPosition(mouseX, mouseY);
      if (clicked) {
        this.toggleNode(clicked);
      } else {
        this.isDragging = true;
        this.startX = e.clientX - this.offsetX;
        this.startY = e.clientY - this.offsetY;
      }
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      // Handle hover states
      this.hoverNode = this.getNodeAtPosition(mouseX, mouseY);

      // Handle dragging (pan)
      if (this.isDragging) {
        this.offsetX = e.clientX - this.startX;
        this.offsetY = e.clientY - this.startY;
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    // Zoom
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = 1.05;
      if (e.deltaY < 0) {
        this.scale = Math.min(this.scale * zoomFactor, 3);
      } else {
        this.scale = Math.max(this.scale / zoomFactor, 0.4);
      }
    });
  }

  getNodeAtPosition(x, y) {
    // Transform coordinates back to original world space
    const worldX = (x - this.width / 2 - this.offsetX) / this.scale;
    const worldY = (y - this.height / 2 - this.offsetY) / this.scale;

    for (let i = this.nodes.length - 1; i >= 0; i--) {
      const node = this.nodes[i];
      if (!node.visible) continue;
      
      const dx = worldX - node.x;
      const dy = worldY - node.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      
      if (dist <= node.size + 10) { // buffer area for click
        return node;
      }
    }
    return null;
  }

  update() {
    this.starfield.update();

    // Node physics updates
    this.nodes.forEach(n => n.update());

    // Repulsion physics to prevent nodes from overlapping
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {
        const n1 = this.nodes[i];
        const n2 = this.nodes[j];
        if (!n1.visible || !n2.visible) continue;

        const dx = n2.x - n1.x;
        const dy = n2.y - n1.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const minDist = n1.size + n2.size + 30;

        if (dist < minDist && dist > 0) {
          const force = (minDist - dist) * 0.03;
          const forceX = (dx / dist) * force;
          const forceY = (dy / dist) * force;

          // Push them apart
          if (!n1.isCore) {
            n1.vx -= forceX;
            n1.vy -= forceY;
          }
          if (!n2.isCore) {
            n2.vx += forceX;
            n2.vy += forceY;
          }
        }
      }
    }

    // Edge/Particle updates
    this.edges.forEach(e => e.update());
  }

  draw() {
    this.ctx.clearRect(0, 0, this.width, this.height);

    // 1. Draw Starfield
    this.starfield.draw(this.ctx);

    // 2. Draw Graph elements (Pan and Zoom transformed)
    this.ctx.save();
    
    // Shift center to middle of canvas
    this.ctx.translate(this.width / 2 + this.offsetX, this.height / 2 + this.offsetY);
    this.ctx.scale(this.scale, this.scale);

    // Draw Edges
    this.edges.forEach(e => e.draw(this.ctx));

    // Draw Nodes
    this.nodes.forEach(n => n.draw(this.ctx, this.hoverNode, this.selectedNode));

    this.ctx.restore();
  }

  startLoop() {
    const loop = () => {
      this.update();
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

// Export mapping to window
window.SwarmMindtree = SwarmMindtree;
