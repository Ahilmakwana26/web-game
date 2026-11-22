export class Minimap {
  constructor(world, parent) {
    this.world = world;
    const panel = document.createElement('div');
    panel.className = 'minimap';
    panel.innerHTML = '<div class="minimap-heading">PALM QUARTER <span>N ↑</span></div><canvas width="360" height="360" aria-label="Neighborhood map showing your position and facing direction"></canvas><div class="minimap-caption">You <span class="map-key"></span> · Explore the gardens</div>';
    parent.appendChild(panel);
    this.canvas = panel.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.extent = world.half + 5;
    this.background = document.createElement('canvas');
    this.background.width = this.background.height = 360;
    const ctx = this.background.getContext('2d');
    ctx.fillStyle = '#42634a';
    ctx.fillRect(0,0,360,360);
    const rect = (r, color, margin=0) => {
      ctx.fillStyle = color;
      const [x,z] = this.point(r.minX-margin,r.minZ-margin);
      ctx.fillRect(x,z,(r.maxX-r.minX+margin*2)*this.scale,(r.maxZ-r.minZ+margin*2)*this.scale);
    };
    for(const r of world.roadRects) rect(r,'#b4b7aa',2.5);
    for(const r of world.roadRects) rect(r,'#424d53');
    for(const r of world.colliders) rect(r,'#d1bda0');
    world.group.traverse(o => {
      if(o.name === 'Palm' || o.name === 'Tree') {
        const [x,z] = this.point(o.position.x,o.position.z);
        ctx.beginPath();ctx.arc(x,z,5,0,Math.PI*2);ctx.fillStyle='#739f58';ctx.fill();
      }
    });
  }
  get scale() { return 360/(this.extent*2); }
  point(x,z) { return [(x+this.extent)*this.scale,(z+this.extent)*this.scale]; }
  update(player, yaw) {
    const ctx = this.ctx;
    const [px,py] = this.point(player.position.x,player.position.z);
    ctx.fillStyle = '#42634a';
    ctx.fillRect(0,0,360,360);
    ctx.drawImage(this.background,180-px,180-py);
    const x=180, y=180;
    ctx.save();ctx.translate(x,y);ctx.rotate(-yaw);
    ctx.fillStyle='rgba(102,223,232,.18)';
    ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,33,-Math.PI*.7,-Math.PI*.3);ctx.closePath();ctx.fill();
    ctx.shadowColor='#000';ctx.shadowBlur=5;
    ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(7,8);ctx.lineTo(0,4);ctx.lineTo(-7,8);ctx.closePath();
    ctx.fillStyle='#7de5eb';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
    ctx.restore();
  }
}
