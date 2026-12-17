// emmi-tusk battle bot — original controller by Tim Muse Mad.
// v2: 3-MBT squad holds centre objective together, BFS terrain-aware pathing,
// objective entry before duelling, fire only in effective range while steady.
const FP = 65536;
let H = null, fields = [], mem = new Map(), unblock = new Map();

function passable(x, y) {
  if (x < 0 || y < 0 || x >= H.map.width || y >= H.map.height) return false;
  const c = H.map.terrain[y * H.map.width + x];
  const ts = H.rules.terrainSpeed;
  if (ts && ts[c] !== undefined) return ts[c] > 0;
  return c !== 2 && c !== 4 && c !== 6 && c !== 8;
}
function fieldFor(obj) {
  const W = H.map.width, N = W * H.map.height;
  const dist = new Float64Array(N).fill(1e18);
  const sx = Math.floor(obj.x / FP), sy = Math.floor(obj.y / FP);
  // find nearest passable seed tile
  let seed = -1;
  outer: for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (passable(sx + dx, sy + dy)) { seed = (sy + dy) * W + sx + dx; break outer; }
  }
  if (seed < 0) return dist;
  dist[seed] = 0;
  const q = [seed]; let head = 0;
  const ts = H.rules.terrainSpeed || [];
  while (head < q.length) {
    const cur = q[head++], cx = cur % W, cy = (cur / W) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + [1, -1, 0, 0][d], ny = cy + [0, 0, 1, -1][d];
      if (!passable(nx, ny)) continue;
      const ni = ny * W + nx, c = H.map.terrain[ni];
      const sp = ts[c] > 0 ? ts[c] : 1;
      const nd = dist[cur] + 1 / Math.max(0.2, sp);
      if (nd < dist[ni] - 1e-9) { dist[ni] = nd; q.push(ni); }
    }
  }
  return dist;
}
function angDiff(a, b) { let d = (a - b) % 4096; if (d > 2048) d -= 4096; if (d < -2048) d += 4096; return d; }
function steerTo(u, tx, ty) {
  const want = Math.atan2(ty - u.y, tx - u.x) * 4096 / (2 * Math.PI);
  const d = angDiff(want, u.heading);
  const tr=(H.rules.units[u.kind]||{}).turnRate||34; return { steer: Math.max(-FP, Math.min(FP, Math.round(d/tr*FP))), diff: Math.abs(d) };
}
function allyInLane(u, tx, ty, units) {
  for (const a of units) {
    if (!a.alive || a.id === u.id || a.kind === 'drone') continue;
    const vx = tx - u.x, vy = ty - u.y, L2 = vx * vx + vy * vy || 1;
    let t = ((a.x - u.x) * vx + (a.y - u.y) * vy) / L2;
    if (t < 0.08 || t > 0.92) continue;
    const px = u.x + vx * t - a.x, py = u.y + vy * t - a.y;
    if (px * px + py * py < (1.6 * FP) * (1.6 * FP)) return true;
  }
  return false;
}


globalThis.controller = {
  draft(h) { return ["mbt", "mbt", "mbt"]; },
  hello(h) {
    H = h; mem = new Map(); unblock = new Map();
    fields = h.objectives.map(fieldFor);
  },
  tick(o) {
    if (!H) return { units: [] };
    const units = o.units.filter(u => u.alive);
    for (const c of o.contacts) mem.set(c.id, { ...c, seen: o.tick });
    for (const [id, m] of mem) if (o.tick - m.seen > 120) mem.delete(id);
    const contacts = [...mem.values()];
    const objs = H.objectives.map((ob, i) => ({ ...ob, i, state: o.objectives[i] ? o.objectives[i].state : 'empty', owner: o.objectives[i] ? o.objectives[i].owner : null }));
    const centre = [...objs].sort((a,b)=>b.weight-a.weight)[0];
    const flanks = objs.filter(x=>x.i!==centre.i).sort((a,b)=>b.weight-a.weight);
    // assignment: scouts split flanks, heavies centre; lone scout takes nearer flank
    const scouts = units.filter(u=>u.kind==='scout'||u.kind==='drone');
    const heavies = units.filter(u=>!(u.kind==='scout'||u.kind==='drone'));
    const assign = new Map();
    scouts.forEach((u,idx)=>{
      let dest = centre;
      // one scout grabs nearest flank early, returns if centre contested/lost
      if (idx===0 && flanks.length && o.tick<900) {
        const near=[...flanks].sort((a,b)=>Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y))[0];
        if (near.owner!==o.side) dest=near;
      }
      assign.set(u.id, dest);
    });
    heavies.forEach((u,idx)=>{
      let dest = centre;
      // before centre opens, nearest heavy stages centre, others grab nearest flank
      // heavies stay together at centre
      assign.set(u.id, dest);
    });
    const orders = [];
    const slotOf = new Map(); units.forEach((u,i)=>slotOf.set(u.id,i));
    for (const u of o.units) {
      if (!u.alive) continue;
      const rules = H.rules.units[u.kind] || {};
      const gun = rules.gun || {};
      const range = gun.maxRange || 18 * FP;
      let tgt = null, td = 1e18;
      for (const c of contacts) {
        const d = Math.hypot(c.x - u.x, c.y - u.y);
        const score = d / FP + (c.hpFrac / FP) * 6;
        if (score < td) { td = score; tgt = c; }
      }
      const tgtDist = tgt ? Math.hypot(tgt.x - u.x, tgt.y - u.y) : 1e18;
      const fresh = tgt && o.tick - tgt.seen <= 2;
      const dest = assign.get(u.id) || centre;
      // spread slots inside objective radius
      const slot = slotOf.get(u.id) || 0;
      const offs = [[0,0],[3,2],[-3,2],[2,-3],[-2,-3]];
      const off = offs[slot % offs.length];
      const gx = dest.x + off[0]*FP, gy = dest.y + off[1]*FP;
      const W = H.map.width, f = fields[dest.i];
      const ux = Math.floor(u.x / FP), uy = Math.floor(u.y / FP);
      let wx = gx, wy = gy, best = f[uy * W + ux];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = ux + dx, ny = uy + dy;
        if (!passable(nx, ny)) continue;
        const v = f[ny * W + nx] + Math.hypot(dx, dy) * 0.01;
        if (v < best) { best = v; wx = (nx + 0.5) * FP; wy = (ny + 0.5) * FP; }
      }
      const distObj = Math.hypot(dest.x - u.x, dest.y - u.y);
      const inObj = distObj < (dest.radius || 4 * FP) * 0.92;
      let tx = wx, ty = wy, throttle = FP;
      if (inObj) {
        // hold the point: settle to slot, then halt and face threat
        if (Math.hypot(gx-u.x, gy-u.y) > 1.6*FP) { tx=gx; ty=gy; }
        else throttle = 0;
        if (u.kind==='scout' && fresh && tgtDist < 7*FP && u.hp < u.maxHp*0.45) {
          tx = u.x*2-tgt.x; ty = u.y*2-tgt.y; throttle = FP;
        }
      } else if (fresh && tgtDist < 8*FP && u.kind!=='scout') {
        // point-blank heavy: halt and fight rather than drive past
        throttle = 0;
      }
      for (const inc of (o.incoming || [])) {
        if (Math.hypot(inc.x - u.x, inc.y - u.y) < 5 * FP && inc.ticks < 30) {
          tx = u.x + (u.y - inc.y); ty = u.y - (u.x - inc.x); throttle = FP;
        }
      }
      const ub = unblock.get(u.id) || 0;
      if (u.blocked && o.tick > ub) unblock.set(u.id, o.tick + 14);
      let order = { id: u.id };
      if (o.tick < (unblock.get(u.id) || 0) && u.blocked) {
        order.throttle = -FP; order.steer = (slot%2? FP : -FP);
      } else {
        const s = steerTo(u, tx, ty);
        order.steer = s.steer;
        order.throttle = throttle === 0 ? 0 : (s.diff > 700 ? Math.round(FP * 0.3) : FP);
        if (!o.canMove) { delete order.throttle; delete order.steer; }
      }
      // fire discipline: effective range only, halted or close, aimed, lane clear
      const fireFrac = u.kind==='mbt' ? 0.72 : 0.88;
      const steady = Math.abs(u.speed||0) < 900 || tgtDist < 10*FP;
      if (fresh && tgtDist < range * fireFrac && u.reload <= 0 && u.ammo !== 0 && steady) {
        const shell = gun.shellSpeed || 2.5 * FP;
        const lead = Math.min(24, tgtDist / Math.max(1, shell));
        const vx = Math.cos(tgt.heading * 2 * Math.PI / 4096) * (tgt.speed || 0);
        const vy = Math.sin(tgt.heading * 2 * Math.PI / 4096) * (tgt.speed || 0);
        const ax = Math.round(tgt.x + vx * lead), ay = Math.round(tgt.y + vy * lead);
        order.aimAt = [ax, ay];
        const wantA = Math.atan2(ay-u.y, ax-u.x)*4096/(2*Math.PI);
        const aimed = Math.abs(angDiff(wantA, u.turret)) <= Math.max(20,(gun.aimTolerance||50));
        if (aimed && !allyInLane(u, ax, ay, units)) order.fire = true;
        if (u.kind === 'scout' && throttle===0) { const s = steerTo(u, ax, ay); order.steer = s.steer; }
      } else if (tgt && tgtDist < range * 1.2) {
        order.aimAt = [Math.round(tgt.x), Math.round(tgt.y)];
      }
      orders.push(order);
    }
    return { units: orders };
  }
};
