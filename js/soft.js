(function () {
  console.log('soft.js loaded');

  const DEFAULTS = {
    target: '#draw',
    bg: '#f3f3f4',
    colors: ['#7eb6ff','#ffa9c6','#b6f0d3','#cdb6ff','#ffd49e'],
    alpha: 0.16,
    blobCount: 6,
    baseRadius: 220,
    radiusJitter: 0.35,
    speed: 0.05,
    blurPx: 90,
    fpsCap: 60,
    respectReducedMotion: true
  };

  let cfg, canvas, ctx, w, h, dpr, blobs, running = false, rafId = null, prefersReduced, last, acc;

  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const rand = (a,b) => a + Math.random() * (b-a);
  function hexToRgb(hex) {
    const m = hex.replace('#','');
    const full = m.length===3? m.split('').map(x=>x+x).join('') : m;
    const int = parseInt(full,16);
    return { r:(int>>16)&255, g:(int>>8)&255, b:int&255 };
  }

  function ensureCanvas(targetEl) {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    canvas.style.position='fixed';
    canvas.style.inset='0';
    canvas.style.zIndex='-1';
    canvas.style.pointerEvents='none';
    (targetEl||document.body).appendChild(canvas);
    ctx = canvas.getContext('2d');
  }
  function resize() {
    w = canvas.clientWidth = window.innerWidth;
    h = canvas.clientHeight = window.innerHeight;
    dpr = Math.max(1, Math.min(2, window.devicePixelRatio||1));
    canvas.width = Math.floor(w*dpr);
    canvas.height = Math.floor(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  function makeBlob() {
    const r = cfg.baseRadius * rand(1-cfg.radiusJitter,1+cfg.radiusJitter);
    return {
      x:rand(0,w), y:rand(0,h),
      tx:rand(0,w), ty:rand(0,h),
      r, color:pick(cfg.colors),
      t:Math.random()*Math.PI*2,
      wobbleSpeed:rand(.001,.004)
    };
  }
  function moveBlob(b) {
    b.x += (b.tx-b.x)*cfg.speed;
    b.y += (b.ty-b.y)*cfg.speed;
    b.t += b.wobbleSpeed;
    const wobble = 12;
    const ox = Math.cos(b.t)*wobble;
    const oy = Math.sin(b.t*0.8)*wobble;
    if (Math.hypot(b.tx-b.x,b.ty-b.y)<10) { b.tx=rand(0,w); b.ty=rand(0,h); }
    return {x:b.x+ox,y:b.y+oy};
  }
  function drawFrame() {
    ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation='source-over';
    ctx.fillStyle=cfg.bg;
    ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='lighter';
    ctx.filter=`blur(${cfg.blurPx}px)`;
    for(const b of blobs){
      const p=moveBlob(b);
      const g=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,b.r);
      const c=hexToRgb(b.color);
      g.addColorStop(0,`rgba(${c.r},${c.g},${c.b},${cfg.alpha})`);
      g.addColorStop(1,`rgba(${c.r},${c.g},${c.b},0)`);
      ctx.fillStyle=g;
      ctx.beginPath();
      ctx.arc(p.x,p.y,b.r,0,Math.PI*2);
      ctx.fill();
    }
    ctx.filter='none';
  }
  function loop(ts){
    if(!running)return;
    rafId=requestAnimationFrame(loop);
    if(document.hidden)return;
    const reduce = prefersReduced && cfg.respectReducedMotion!==false;
    const targetMs = 1000/Math.max(1,cfg.fpsCap);
    const dt = (last===0?targetMs:ts-last);
    last=ts; acc+=dt;
    if(reduce){ if(acc>=1000){ acc=0; drawFrame(); } return; }
    if(acc>=targetMs){ acc=0; drawFrame(); }
  }

  async function start(options={}){
    if(running) return;
    cfg = Object.assign({}, DEFAULTS, options);
    prefersReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targetEl = typeof cfg.target==='string'? document.querySelector(cfg.target) : cfg.target;
    ensureCanvas(targetEl);
    resize();
    blobs = Array.from({length:cfg.blobCount}, makeBlob);
    window.addEventListener('resize',resize,{passive:true});
    running=true; last=0; acc=0;
    rafId=requestAnimationFrame(loop);
  }
  function stop(){
    running=false;
    if(rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize',resize);
    if(canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    canvas=ctx=null; blobs=[];
  }

  window.SoftColorBG = { start, stop };
})();
