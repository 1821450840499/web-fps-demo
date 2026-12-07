import * as THREE from 'three';

/* =========================================================
   战地前线 · Web FPS Demo
   全部场景由 Three.js 程序化生成，不依赖外部模型资源
   ========================================================= */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);
const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const dom = {
  hud: $('hud'), start: $('start-screen'), pause: $('pause-screen'), gameover: $('gameover-screen'), loading: $('loading'),
  healthNum: $('health-num'), healthBar: $('health-bar'), armorNum: $('armor-num'), armorBar: $('armor-bar'),
  compass: $('compass'), zoneTimer: $('zone-timer'), killCount: $('kill-count'), aliveCount: $('alive-count'),
  killfeed: $('killfeed'), zoneWarning: $('zone-warning'), crosshair: $('crosshair'), hitmarker: $('hitmarker'),
  minimap: $('minimap'), ammo: $('ammo'), reserve: $('reserve'), reloadHint: $('reload-hint'),
  vignette: $('damage-vignette'), finalKills: $('final-kills'), finalTime: $('final-time'),
};
const mapCtx = dom.minimap.getContext('2d');

/* ---------------- 渲染器 / 场景 ---------------- */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa7baa8);
scene.fog = new THREE.FogExp2(0xa7baa8, 0.0075);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.08, 900);
camera.rotation.order = 'YXZ';
scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('game').appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xd7e6ff, 0x4b5338, 1.05));
const sun = new THREE.DirectionalLight(0xffe7b8, 1.35);
sun.position.set(70, 110, 45);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -170; sun.shadow.camera.right = 170;
sun.shadow.camera.top = 170; sun.shadow.camera.bottom = -170;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 320;
sun.shadow.bias = -0.0002;
scene.add(sun);

/* ---------------- 地形 ---------------- */
function terrainHeight(x, z) {
  return Math.sin(x * 0.021) * 1.7 + Math.cos(z * 0.018) * 1.35 + Math.sin((x + z) * 0.035) * 0.45;
}

const terrainGeo = new THREE.PlaneGeometry(520, 520, 96, 96);
terrainGeo.rotateX(-Math.PI / 2);
const pos = terrainGeo.attributes.position;
const colors = [];
const cLow = new THREE.Color(0x5f7046), cHigh = new THREE.Color(0x879163), cDirt = new THREE.Color(0x77694a);
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i);
  const h = terrainHeight(x, z);
  pos.setY(i, h);
  const n = (Math.sin(x * 0.7) * Math.cos(z * 0.65) + 1) / 2;
  const col = cLow.clone().lerp(cHigh, clamp((h + 3) / 6, 0, 1) * 0.7 + n * 0.3);
  if (n > 0.82) col.lerp(cDirt, 0.4);
  colors.push(col.r, col.g, col.b);
}
terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
terrainGeo.computeVertexNormals();
const ground = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);

/* ---------------- 世界物体 ---------------- */
const worldGroup = new THREE.Group();
scene.add(worldGroup);
const colliders = [];   // {minX,maxX,minZ,maxZ,minY,maxY}
const shootables = [];  // 可挡子弹的 mesh
const matCache = new Map();
function mat(color, metalness = 0.05, roughness = 0.9) {
  const key = `${color}-${metalness}-${roughness}`;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  return matCache.get(key);
}
shootables.push(ground);

function addBox(w, h, d, color, x, baseY, z, solid = true, parent = worldGroup) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.position.set(x, baseY + h / 2, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh);
  if (solid) {
    const y = terrainHeight(x, z);
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y + baseY - 1, maxY: y + baseY + h + 1 });
    shootables.push(mesh);
  }
  return mesh;
}

function createBuilding(x, z, w, d, h, wallColor = 0xa9a08b) {
  const y = terrainHeight(x, z);
  const t = 0.45;
  // 四面墙，前墙留门洞
  addBox(w, h, t, wallColor, x - w / 4 + t / 2, y, z - d / 2, true);
  addBox(w, h, t, wallColor, x + w / 4 - t / 2, y, z - d / 2, true);
  addBox(t, h, d, wallColor, x - w / 2, y, z, true);
  addBox(t, h, d, wallColor, x + w / 2, y, z, true);
  addBox(w, h, t, wallColor, x, y, z + d / 2, true);
  // 门楣
  addBox(w / 2, h - 2.4, t, wallColor, x, y + 2.4, z - d / 2, true);
  // 屋顶与檐口
  addBox(w + 0.6, 0.4, d + 0.6, 0x69675c, x, y + h, z, false);
  addBox(w + 0.9, 0.35, 0.4, 0x54534a, x, y + h - 0.4, z - d / 2 - 0.2, false);
  // 窗户装饰
  const winMat = mat(0x38413c, 0.3, 0.4);
  for (const side of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 0.08), winMat);
    win.position.set(x + side * w * 0.27, y + 1.6, z + d / 2 + 0.06);
    worldGroup.add(win);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.1), mat(0x41372a));
  door.position.set(x, y + 1.1, z - d / 2 - 0.08);
  worldGroup.add(door);
}

function createContainer(x, z, color) {
  const y = terrainHeight(x, z);
  const w = 12, h = 2.9, d = 2.9;
  addBox(w, h, d, color, x, y, z, true);
  const ribMat = mat(new THREE.Color(color).multiplyScalar(0.75).getHex());
  for (let i = -5; i <= 5; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.09, h - 0.25, 0.07), ribMat);
    rib.position.set(x + i, y + h / 2, z + d / 2 + 0.04);
    worldGroup.add(rib);
    const rib2 = rib.clone(); rib2.position.z = z - d / 2 - 0.04; worldGroup.add(rib2);
  }
}

function createCrate(x, z, size = 1.7) {
  const y = terrainHeight(x, z);
  addBox(size, size, size, 0x8b6f43, x, y, z, true);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(size + 0.02, 0.1, size + 0.02), mat(0x6b5536));
  stripe.position.set(x, y + size * 0.6, z);
  worldGroup.add(stripe);
}

function createTree(x, z, scale = 1) {
  const y = terrainHeight(x, z);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.4 * scale, 4.6 * scale, 7), mat(0x5b4631));
  trunk.position.set(x, y + 2.3 * scale, z);
  trunk.castShadow = true; worldGroup.add(trunk); shootables.push(trunk);
  colliders.push({ minX: x - 0.4 * scale, maxX: x + 0.4 * scale, minZ: z - 0.4 * scale, maxZ: z + 0.4 * scale, minY: y - 1, maxY: y + 5 * scale });
  for (let i = 0; i < 3; i++) {
    const foliage = new THREE.Mesh(new THREE.ConeGeometry((2.3 - i * 0.45) * scale, 2.6 * scale, 8), mat(i % 2 ? 0x3f5b37 : 0x355030));
    foliage.position.set(x, y + (3.6 + i * 1.15) * scale, z);
    foliage.castShadow = true; worldGroup.add(foliage);
  }
}

function createRock(x, z, s = 1) {
  const y = terrainHeight(x, z);
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), mat(0x777970));
  rock.position.set(x, y + s * 0.45, z);
  rock.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
  rock.scale.y = 0.7; rock.castShadow = true; worldGroup.add(rock); shootables.push(rock);
  colliders.push({ minX: x - s * 0.8, maxX: x + s * 0.8, minZ: z - s * 0.8, maxZ: z + s * 0.8, minY: y - 1, maxY: y + s });
}

function createTower(x, z) {
  const y = terrainHeight(x, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(0.45, 8, 0.45, 0x6c5a3f, x + sx * 2.4, y, z + sz * 2.4, true);
  addBox(6, 0.4, 6, 0x7c6747, x, y + 7.8, z, false);
  addBox(6, 0.25, 6, 0x5d4d39, x, y + 8.8, z, false);
  for (const sz of [-1, 1]) addBox(6, 1.1, 0.25, 0x7c6747, x, y + 8.1, z + sz * 3, false);
}

// 固定建筑布局
createBuilding(-44, -30, 14, 11, 5);
createBuilding(38, -48, 12, 14, 6);
createBuilding(62, 26, 16, 10, 4.5);
createBuilding(-62, 42, 11, 13, 5.5);
createBuilding(4, -78, 13, 10, 4.5);
createBuilding(-18, 66, 10, 12, 4);
createContainer(18, -18, 0x9c4636);
createContainer(18, -21, 0x3f6472);
createContainer(29, -19, 0x6b7543);
createContainer(-30, 12, 0x8b6a38);
createTower(-8, -34);
createTower(48, 58);
[[-10, -14], [-12, -15], [24, -30], [26, -32], [-50, 8], [55, -12], [10, 45], [-36, 62], [66, -60], [-70, -55]].forEach(([x, z]) => createCrate(x, z));

// 树木与岩石（避开中心出生点）
for (let i = 0; i < 75; i++) {
  const x = rand(-190, 190), z = rand(-190, 190);
  if (Math.hypot(x, z) < 28) continue;
  if (Math.abs(x) < 75 && Math.abs(z) < 90 && Math.random() < 0.65) continue;
  createTree(x, z, rand(0.8, 1.35));
}
for (let i = 0; i < 26; i++) {
  const x = rand(-160, 160), z = rand(-160, 160);
  if (Math.hypot(x, z) < 20) continue;
  createRock(x, z, rand(0.8, 2.2));
}

/* ---------------- 第一人称武器模型 ---------------- */
const weapon = new THREE.Group();
weapon.position.set(0.32, -0.29, -0.58);
weapon.rotation.set(0.02, -0.05, 0);
camera.add(weapon);

const gunDark = mat(0x2a2e2a, 0.6, 0.45);
const gunMid = mat(0x454b45, 0.55, 0.5);
const gunWood = mat(0x6b563c, 0.1, 0.8);
function gunPart(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z); weapon.add(m); return m;
}
gunPart(0.13, 0.13, 0.62, gunDark, 0, 0, -0.1);      // 机匣
gunPart(0.15, 0.1, 0.42, gunWood, 0, -0.01, -0.55);  // 护木
gunPart(0.09, 0.09, 0.35, gunMid, 0, 0.01, -0.86);   // 枪管
gunPart(0.1, 0.22, 0.14, gunDark, 0, -0.16, -0.08);  // 弹匣
gunPart(0.12, 0.11, 0.28, gunWood, 0, -0.02, 0.29);  // 枪托
gunPart(0.05, 0.05, 0.1, gunMid, 0, 0.11, -0.12);    // 照门
gunPart(0.05, 0.05, 0.08, gunMid, 0, 0.11, -0.78);   // 准星
const muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.28, 6), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95 }));
muzzle.rotation.x = -Math.PI / 2;
muzzle.position.set(0, 0.01, -1.06);
muzzle.visible = false;
weapon.add(muzzle);
const muzzleLocal = new THREE.Vector3(0, 0.01, -1.08);

/* ---------------- 状态 ---------------- */
const state = {
  started: false, dead: false, reloading: false, firing: false, ads: false,
  health: 100, armor: 100, ammo: 30, reserve: 150, kills: 0, elapsed: 0,
  nextWave: 60, wave: 1,
};
const player = {
  pos: new THREE.Vector3(0, terrainHeight(0, 0) + 1.7, 0),
  vel: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: true,
  recoil: 0, recoilYaw: 0, bob: 0, gunKick: 0,
};
const keys = Object.create(null);
const enemies = [];
const effects = [];
const raycaster = new THREE.Raycaster();
let lastShot = 0, lastHitTime = 0, muzzleTime = 0;

/* ---------------- 音效（WebAudio 合成，无外部资源） ---------------- */
let audioCtx = null;
function initAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}
function noiseBurst(duration, volume, cutoff) {
  if (!audioCtx) return;
  const len = Math.floor(audioCtx.sampleRate * duration);
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource(); src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = cutoff;
  const gain = audioCtx.createGain(); gain.gain.value = volume;
  src.connect(filter); filter.connect(gain); gain.connect(audioCtx.destination);
  src.start();
}
function beep(freq, duration, volume) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator(); osc.type = 'sine'; osc.frequency.value = freq;
  const gain = audioCtx.createGain(); gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain); gain.connect(audioCtx.destination); osc.start(); osc.stop(audioCtx.currentTime + duration);
}

/* ---------------- 敌人 ---------------- */
class Enemy {
  constructor(x, z, wave = 1) {
    this.group = new THREE.Group();
    this.y = terrainHeight(x, z);
    this.group.position.set(x, this.y, z);
    this.health = 100;
    this.alive = true;
    this.speed = rand(2.1, 3.2) + wave * 0.12;
    this.shootTimer = rand(1, 2.5);
    this.losTimer = 0;
    this.hasLOS = false;
    this.wander = new THREE.Vector2(rand(-25, 25), rand(-25, 25));
    this.wanderTimer = rand(3, 8);

    const vestColors = [0x8d3f35, 0x9a6a34, 0x4c5a48, 0x6b4b6a];
    const vest = vestColors[Math.floor(Math.random() * vestColors.length)];
    const skin = 0xc4a07c;
    const add = (geo, material, px, py, pz, part) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(px, py, pz); m.castShadow = true;
      m.userData.enemy = this; m.userData.part = part;
      this.group.add(m); this.hitMeshes = this.hitMeshes || []; this.hitMeshes.push(m);
      return m;
    };
    add(new THREE.SphereGeometry(0.27, 12, 10), mat(skin), 0, 1.68, 0, 'head');
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x3f4a3a));
    helmet.position.y = 1.74; this.group.add(helmet);
    add(new THREE.BoxGeometry(0.68, 0.82, 0.38), mat(vest), 0, 1.08, 0, 'body');
    add(new THREE.BoxGeometry(0.2, 0.65, 0.22), mat(skin), -0.44, 1.12, 0, 'body');
    add(new THREE.BoxGeometry(0.2, 0.65, 0.22), mat(skin), 0.44, 1.12, 0, 'body');
    add(new THREE.BoxGeometry(0.24, 0.78, 0.26), mat(0x363b32), -0.18, 0.4, 0, 'body');
    add(new THREE.BoxGeometry(0.24, 0.78, 0.26), mat(0x363b32), 0.18, 0.4, 0, 'body');
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.75), gunDark);
    gun.position.set(0.38, 1.2, -0.42); this.group.add(gun);
    this.muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
    this.muzzle.position.set(0.38, 1.2, -0.85); this.muzzle.visible = false; this.group.add(this.muzzle);

    scene.add(this.group);
  }

  takeDamage(amount, part) {
    if (!this.alive) return;
    this.health -= amount;
    if (this.health <= 0) this.die();
    else beep(660, 0.05, 0.08);
  }

  die() {
    this.alive = false;
    scene.remove(this.group);
    state.kills++;
    addFeed(`你  淘汰  对手`);
    showHitmarker(true);
    beep(880, 0.16, 0.12);
    setTimeout(() => { if (state.started && !state.dead) spawnEnemy(state.wave); }, 2600);
  }

  update(dt) {
    if (!this.alive) return;
    const pos = this.group.position;
    const dx = player.pos.x - pos.x, dz = player.pos.z - pos.z;
    const dist = Math.hypot(dx, dz);

    // 视线检测（每 0.25 秒）
    this.losTimer -= dt;
    if (this.losTimer <= 0) {
      this.losTimer = 0.25;
      const origin = new THREE.Vector3(pos.x, pos.y + 1.5, pos.z);
      const target = new THREE.Vector3(player.pos.x, player.pos.y - 0.2, player.pos.z);
      const dir = target.clone().sub(origin); const d = dir.length(); dir.normalize();
      this.losRay = this.losRay || new THREE.Raycaster();
      this.losRay.set(origin, dir); this.losRay.far = d;
      const hits = this.losRay.intersectObjects(shootables, false);
      this.hasLOS = hits.length === 0 || hits[0].distance >= d - 1.5;
    }

    // 移动：发现玩家则接近，否则巡逻
    let tx, tz;
    if (this.hasLOS && dist < 85) {
      if (dist > 13) { tx = dx / dist; tz = dz / dist; }
      else { tx = 0; tz = 0; }
    } else {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) { this.wander.set(rand(-30, 30), rand(-30, 30)); this.wanderTimer = rand(4, 9); }
      const wd = Math.hypot(this.wander.x, this.wander.y) || 1;
      tx = this.wander.x / wd; tz = this.wander.y / wd;
    }
    if (tx || tz) {
      const step = this.speed * dt;
      let nx = pos.x + tx * step, nz = pos.z + tz * step;
      const r = 0.45;
      for (const c of colliders) {
        if (c.maxY < pos.y || c.minY > pos.y + 2) continue;
        const cx = clamp(nx, c.minX, c.maxX), cz = clamp(nz, c.minZ, c.maxZ);
        const ox = nx - cx, oz = nz - cz, dd = ox * ox + oz * oz;
        if (dd < r * r && dd > 0.0001) { const o = Math.sqrt(dd); nx += (ox / o) * (r - o); nz += (oz / o) * (r - o); }
      }
      pos.x = clamp(nx, -230, 230); pos.z = clamp(nz, -230, 230);
      pos.y = terrainHeight(pos.x, pos.z);
      this.group.rotation.y = Math.atan2(-tx, -tz);
    }

    // 开火
    this.shootTimer -= dt;
    if (this.hasLOS && dist < 70 && this.shootTimer <= 0) {
      this.shootTimer = rand(1.1, 1.9);
      this.muzzle.visible = true;
      setTimeout(() => { if (this.alive) this.muzzle.visible = false; }, 70);
      const from = new THREE.Vector3(pos.x + 0.38, pos.y + 1.2, pos.z - 0.8);
      const to = player.pos.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.4, 0.6), rand(-0.5, 0.5)));
      spawnTracer(from, to, 0xff8866);
      const hitChance = clamp(0.78 - dist * 0.008, 0.12, 0.7);
      if (Math.random() < hitChance) damagePlayer(7 + state.wave * 1.5);
    }
  }
}

function spawnEnemy(wave = 1) {
  let x, z, tries = 0;
  do {
    const a = rand(0, Math.PI * 2), r = rand(45, 85);
    x = clamp(player.pos.x + Math.cos(a) * r, -190, 190);
    z = clamp(player.pos.z + Math.sin(a) * r, -190, 190);
    tries++;
  } while (Math.hypot(x - player.pos.x, z - player.pos.z) < 35 && tries < 20);
  enemies.push(new Enemy(x, z, wave));
}
for (let i = 0; i < 5; i++) spawnEnemy(1);

/* ---------------- 特效 ---------------- */
function spawnTracer(from, to, color = 0xffe08a) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 }));
  scene.add(line);
  effects.push({ obj: line, life: 0.09, max: 0.09, type: 'tracer' });
}
function spawnImpact(point) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffd08a }));
  mesh.position.copy(point); scene.add(mesh);
  effects.push({ obj: mesh, life: 0.28, max: 0.28, type: 'impact' });
}
function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i]; e.life -= dt;
    if (e.life <= 0) { scene.remove(e.obj); e.obj.geometry.dispose(); e.obj.material.dispose(); effects.splice(i, 1); continue; }
    e.obj.material.opacity = e.life / e.max;
    if (e.type === 'impact') e.obj.scale.setScalar(1 + (1 - e.life / e.max) * 2.5);
  }
}
function showHitmarker(kill = false) {
  dom.hitmarker.classList.toggle('kill', kill);
  dom.hitmarker.classList.add('show');
  clearTimeout(lastHitTime);
  lastHitTime = setTimeout(() => dom.hitmarker.classList.remove('show'), 110);
}
function addFeed(text) {
  const div = document.createElement('div'); div.textContent = text;
  dom.killfeed.appendChild(div);
  setTimeout(() => div.remove(), 5000);
}

/* ---------------- 射击 / 换弹 / 伤害 ---------------- */
function shoot() {
  const now = performance.now();
  if (!state.started || state.dead || state.reloading || !state.firing) return;
  if (now - lastShot < 125) return;
  if (state.ammo <= 0) { autoReload(); return; }
  lastShot = now; state.ammo--;

  noiseBurst(0.13, 0.32, 1800);
  muzzle.visible = true; muzzleTime = now;
  player.recoil += 0.028; player.recoilYaw += rand(-0.008, 0.008); player.gunKick = 0.09;

  const moving = Math.hypot(player.vel.x, player.vel.z) > 2;
  const spread = (state.ads ? 0.0035 : 0.013) * (moving ? 1.9 : 1);
  const dir = camera.getWorldDirection(new THREE.Vector3());
  dir.x += rand(-spread, spread); dir.y += rand(-spread, spread); dir.z += rand(-spread, spread); dir.normalize();

  raycaster.set(camera.position, dir); raycaster.far = 250;
  const targets = [];
  for (const e of enemies) if (e.alive) targets.push(...e.hitMeshes);
  const hits = raycaster.intersectObjects([...targets, ...shootables], false);
  let end = camera.position.clone().addScaledVector(dir, 200);
  if (hits.length) {
    const hit = hits[0]; end = hit.point;
    const enemy = hit.object.userData.enemy;
    if (enemy && enemy.alive) {
      const head = hit.object.userData.part === 'head';
      enemy.takeDamage(head ? 100 : 26, head ? 'head' : 'body');
      showHitmarker(enemy.health <= 0);
    } else {
      spawnImpact(hit.point.clone().addScaledVector(dir, 0.02));
    }
  }
  weapon.updateWorldMatrix(true, false);
  const muzzleWorld = weapon.localToWorld(muzzleLocal.clone());
  spawnTracer(muzzleWorld, end);
}
function autoReload() { if (state.ammo <= 0 && state.reserve > 0 && !state.reloading) reload(); }
function reload() {
  if (state.reloading || state.ammo === 30 || state.reserve <= 0) return;
  state.reloading = true;
  beep(420, 0.07, 0.08);
  setTimeout(() => {
    const need = 30 - state.ammo, take = Math.min(need, state.reserve);
    state.ammo += take; state.reserve -= take; state.reloading = false;
    beep(760, 0.09, 0.1);
  }, 1800);
}
function damagePlayer(amount, silent = false) {
  if (state.dead) return;
  const absorb = Math.min(state.armor, amount * 0.55);
  state.armor -= absorb;
  state.health -= amount - absorb;
  if (!silent) {
    dom.vignette.classList.add('active');
    setTimeout(() => dom.vignette.classList.remove('active'), 220);
  }
  if (state.health <= 0) die();
}
function die() {
  state.dead = true;
  dom.gameover.classList.remove('hidden');
  dom.finalKills.textContent = state.kills;
  dom.finalTime.textContent = fmtTime(state.elapsed);
  if (document.pointerLockElement) document.exitPointerLock();
}

/* ---------------- 玩家更新 ---------------- */
function resolveCollisions() {
  const r = 0.42;
  for (const c of colliders) {
    if (c.maxY < player.pos.y - 1.7 || c.minY > player.pos.y + 0.2) continue;
    const cx = clamp(player.pos.x, c.minX, c.maxX), cz = clamp(player.pos.z, c.minZ, c.maxZ);
    const ox = player.pos.x - cx, oz = player.pos.z - cz;
    const d2 = ox * ox + oz * oz;
    if (d2 < r * r) {
      if (d2 > 0.0001) {
        const d = Math.sqrt(d2), push = r - d;
        player.pos.x += (ox / d) * push; player.pos.z += (oz / d) * push;
      } else {
        const dl = player.pos.x - c.minX, dr = c.maxX - player.pos.x;
        const db = player.pos.z - c.minZ, df = c.maxZ - player.pos.z;
        const m = Math.min(dl, dr, db, df);
        if (m === dl) player.pos.x = c.minX - r;
        else if (m === dr) player.pos.x = c.maxX + r;
        else if (m === db) player.pos.z = c.minZ - r;
        else player.pos.z = c.maxZ + r;
      }
    }
  }
}
function updatePlayer(dt) {
  const fz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const rx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const dir = new THREE.Vector3(-Math.sin(player.yaw) * fz + Math.cos(player.yaw) * rx, 0, -Math.cos(player.yaw) * fz - Math.sin(player.yaw) * rx);
  if (dir.lengthSq() > 0) dir.normalize();
  const sprint = (keys.ShiftLeft || keys.ShiftRight) && fz > 0 && !state.ads;
  const speed = state.ads ? 4 : sprint ? 10.5 : 6.3;
  const accel = player.onGround ? 14 : 5;
  player.vel.x += (dir.x * speed - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (dir.z * speed - player.vel.z) * Math.min(1, accel * dt);
  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;
  resolveCollisions();
  player.pos.x = clamp(player.pos.x, -235, 235);
  player.pos.z = clamp(player.pos.z, -235, 235);

  // 重力 / 跳跃
  if (player.onGround && keys.Space) { player.vel.y = 7.2; player.onGround = false; }
  player.vel.y -= 19 * dt;
  player.pos.y += player.vel.y * dt;
  const groundY = terrainHeight(player.pos.x, player.pos.z) + 1.7;
  if (player.pos.y <= groundY) { player.pos.y = groundY; player.vel.y = 0; player.onGround = true; }

  // 视角后坐力恢复
  player.recoil *= Math.max(0, 1 - dt * 9);
  player.recoilYaw *= Math.max(0, 1 - dt * 9);
  player.gunKick *= Math.max(0, 1 - dt * 12);
  camera.rotation.y = player.yaw + player.recoilYaw;
  camera.rotation.x = clamp(player.pitch + player.recoil, -1.5, 1.5);
  const moving = Math.hypot(player.vel.x, player.vel.z) > 1;
  player.bob += moving && player.onGround ? dt * (sprint ? 13 : 9) : 0;
  const bobY = moving && player.onGround ? Math.sin(player.bob) * 0.045 : 0;
  camera.position.set(player.pos.x, player.pos.y + bobY, player.pos.z);

  const targetFov = state.ads ? 48 : 75;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
  camera.updateProjectionMatrix();
  const targetPos = state.ads ? new THREE.Vector3(0, -0.16, -0.4) : new THREE.Vector3(0.32, -0.29, -0.58);
  weapon.position.lerp(targetPos, Math.min(1, dt * 12));
  weapon.position.z += player.gunKick;
  weapon.rotation.x = player.gunKick * 1.4;
  dom.crosshair.classList.toggle('ads', state.ads);
}

/* ---------------- 安全区 ---------------- */
function zoneRadius() { return 170 - Math.min(1, state.elapsed / 300) * 155; }
function updateZone(dt) {
  const outside = Math.hypot(player.pos.x, player.pos.z) > zoneRadius();
  dom.zoneWarning.classList.toggle('hidden', !outside);
  if (outside) damagePlayer(6 * dt, true);
  const toShrink = Math.max(0, 300 - state.elapsed);
  dom.zoneTimer.textContent = toShrink > 0 ? `安全区将在 ${fmtTime(toShrink)} 后缩小` : '安全区已缩小 · 进入中心区域';
}

/* ---------------- 小地图 / HUD ---------------- */
function drawMinimap() {
  const ctx = mapCtx, S = 180, scale = 0.52;
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = 'rgba(30,40,29,.78)'; ctx.fillRect(0, 0, S, S);
  ctx.save();
  ctx.translate(S / 2, S / 2); ctx.rotate(player.yaw); ctx.scale(scale, scale);
  ctx.translate(-player.pos.x, -player.pos.z);

  // 安全区
  ctx.beginPath(); ctx.arc(0, 0, zoneRadius(), 0, Math.PI * 2);
  ctx.strokeStyle = '#59b7e8'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = 'rgba(70,160,220,.06)'; ctx.fill();

  // 建筑 / 集装箱 / 掩体
  ctx.fillStyle = 'rgba(215,210,185,.45)';
  for (const c of colliders) {
    if (c.maxY - c.minY < 1.5) continue;
    ctx.fillRect(c.minX, c.minZ, c.maxX - c.minX, c.maxZ - c.minZ);
  }
  // 敌人
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.group.position.x - player.pos.x, e.group.position.z - player.pos.z);
    if (d > 75) continue;
    ctx.beginPath(); ctx.arc(e.group.position.x, e.group.position.z, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#e8604c'; ctx.fill();
  }
  ctx.restore();

  // 玩家箭头（始终朝上）
  ctx.save(); ctx.translate(S / 2, S / 2);
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
  ctx.fillStyle = '#f5f0dc'; ctx.fill(); ctx.restore();

  // 边框刻度
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(i * 45, 0); ctx.lineTo(i * 45, S); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * 45); ctx.lineTo(S, i * 45); ctx.stroke(); }
}
function updateHUD() {
  dom.healthNum.textContent = Math.max(0, Math.ceil(state.health));
  dom.healthBar.style.width = `${clamp(state.health, 0, 100)}%`;
  dom.armorNum.textContent = Math.max(0, Math.ceil(state.armor));
  dom.armorBar.style.width = `${clamp(state.armor, 0, 100)}%`;
  dom.ammo.textContent = state.ammo;
  dom.reserve.textContent = state.reserve;
  dom.reloadHint.classList.toggle('hidden', !state.reloading && state.ammo > 0);
  if (state.reloading) dom.reloadHint.textContent = '换弹中...';
  else dom.reloadHint.textContent = '按 R 换弹';
  dom.killCount.textContent = state.kills;
  dom.aliveCount.textContent = `存活 ${enemies.filter(e => e.alive).length}`;
  const bearing = ((-player.yaw * 180 / Math.PI) % 360 + 360) % 360;
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  dom.compass.textContent = names[Math.round(bearing / 45) % 8];
  drawMinimap();
}

/* ---------------- 输入 ---------------- */
document.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') reload();
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
});
document.addEventListener('keyup', (e) => { keys[e.code] = false; });
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement || !state.started || state.dead) return;
  const sens = state.ads ? 0.0013 : 0.0022;
  player.yaw -= e.movementX * sens;
  player.pitch = clamp(player.pitch - e.movementY * sens, -1.45, 1.45);
});
document.addEventListener('mousedown', (e) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  if (e.button === 0) state.firing = true;
  if (e.button === 2) state.ads = true;
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) state.firing = false;
  if (e.button === 2) state.ads = false;
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === renderer.domElement) {
    dom.start.classList.add('hidden'); dom.pause.classList.add('hidden'); dom.gameover.classList.add('hidden');
    if (!state.started) { state.started = true; }
    initAudio();
  } else if (state.started && !state.dead) {
    dom.pause.classList.remove('hidden');
    state.firing = false;
  }
});
function lockPointer() {
  const el = renderer.domElement;
  if (el.requestPointerLock) {
    const p = el.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  }
}
$('start-btn').addEventListener('click', () => { dom.start.classList.add('hidden'); lockPointer(); });
$('resume-btn').addEventListener('click', () => { dom.pause.classList.add('hidden'); lockPointer(); });
$('restart-btn').addEventListener('click', () => {
  for (const e of enemies) scene.remove(e.group);
  enemies.length = 0;
  state.dead = false; state.reloading = false; state.firing = false; state.ads = false;
  state.health = 100; state.armor = 100; state.ammo = 30; state.reserve = 150;
  state.kills = 0; state.elapsed = 0; state.wave = 1; state.nextWave = 60;
  player.pos.set(0, terrainHeight(0, 0) + 1.7, 0);
  player.vel.set(0, 0, 0); player.yaw = 0; player.pitch = 0;
  dom.gameover.classList.add('hidden'); dom.killfeed.innerHTML = '';
  for (let i = 0; i < 5; i++) spawnEnemy(1);
  lockPointer();
});

/* ---------------- 主循环 ---------------- */
let lastFrame = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  const active = state.started && !state.dead && document.pointerLockElement === renderer.domElement;
  if (active) {
    state.elapsed += dt;
    updatePlayer(dt);
    shoot();
    for (const e of enemies) e.update(dt);
    updateZone(dt);
    if (state.elapsed >= state.nextWave && state.wave < 4) {
      state.wave++; state.nextWave += 60;
      spawnEnemy(state.wave);
      addFeed(`空投增援 · 第 ${state.wave} 波`);
    }
    if (muzzle.visible && now - muzzleTime > 60) muzzle.visible = false;
    updateEffects(dt);
    updateHUD();
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
setTimeout(() => dom.loading.classList.add('hidden'), 500);
