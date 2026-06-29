import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

// (Debug monitor removed)

// --- GAME STATE ---
const STATE = {
    player: {
        x: -400, // Spawn in valley
        z: 400,
        y: 0,
        yOffset: 0,
        vy: 0,
        isJumping: false,
        speed: 0,
        rotation: 0
    },
    horse: {
        x: -390, // Spawn slightly off to the side of the player
        z: 390,
        y: 0,
        yOffset: 0,
        vy: 0,
        isJumping: false,
        speed: 0,
        rotation: 0
    },
    isMounted: false,
    controls: {
        w: false,
        a: false,
        s: false,
        d: false,
        shift: false
    },
    camera: {
        radius: 12, // Zoomed in closer for the loaded king model
        theta: Math.PI / 4,
        phi: Math.PI / 3.2,
        targetY: 1.2
    }
};

// --- SETUP SCENE, CAMERA, RENDERER ---
const canvas = document.getElementById('game-canvas');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#38bdf8');
scene.fog = new THREE.FogExp2('#38bdf8', 0.0003);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 10000);
const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Global Clock for animations
const clock = new THREE.Clock();

// --- LIGHTING ---
const sunLight = new THREE.DirectionalLight('#ffffff', 1.8);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 2048;
sunLight.shadow.mapSize.height = 2048;
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 1000;

const d = 160;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0003;
scene.add(sunLight);

const ambientLight = new THREE.AmbientLight('#bae6fd', 0.7);
scene.add(ambientLight);

const hemiLight = new THREE.HemisphereLight('#ffffff', '#4d7c0f', 0.5);
scene.add(hemiLight);

// --- WORLD SCALE CONFIGURATION ---
const WORLD_SIZE = 6000; 
const SEGMENTS = 300; 

// --- POND CONFIGURATIONS ---
const PONDS = [
    { x: -500, z: 200, radius: 80, depth: 22 },
    { x: -900, z: 1200, radius: 100, depth: 25 },
    { x: 1400, z: -1100, radius: 95, depth: 24 },
    { x: -1200, z: -800, radius: 75, depth: 18 },
    { x: 800, z: 1500, radius: 85, depth: 20 },
    { x: -1800, z: 200, radius: 110, depth: 28 },
    { x: 1800, z: 900, radius: 90, depth: 22 }
];

const WATER_LEVEL = -16.0;

// --- DIRT PATH GENERATORS ---
function getRoadDistances(x, z) {
    const road1X = Math.sin(z * 0.0015) * 800 + Math.cos(z * 0.0005) * 350;
    const d1 = Math.abs(x - road1X);

    const road2Z = Math.sin(x * 0.0018) * 700 + Math.cos(x * 0.0006) * 450;
    const d2 = Math.abs(z - road2Z);

    return { d1, d2 };
}

// --- HEIGHTMAP GENERATOR ---
function getTerrainHeight(x, z) {
    const borderThreshold = 2700;
    const borderFade = 300;
    const distFromCenter = Math.max(Math.abs(x), Math.abs(z));
    let mountainHeight = 0;
    if (distFromCenter > borderThreshold) {
        const factor = (distFromCenter - borderThreshold) / borderFade;
        mountainHeight = Math.pow(factor, 2.2) * 350;
    }

    const noiseL1 = Math.sin(x * 0.0008) * Math.cos(z * 0.0008) * 110;
    const noiseL2 = Math.sin(x * 0.003) * Math.cos(z * 0.0025) * 35;
    const noiseL3 = Math.sin(x * 0.012) * Math.cos(z * 0.01) * 8;
    const noiseL4 = Math.sin(x * 0.045) * Math.cos(z * 0.04) * 2.2;

    let hillNoise = noiseL1 + noiseL2 + noiseL3 + noiseL4;

    let pondDeformation = 0;
    let flattenFactor = 1.0;

    PONDS.forEach(p => {
        const dx = x - p.x;
        const dz = z - p.z;
        const dist = Math.sqrt(dx*dx + dz*dz);
        
        // Flatten noise near ponds so the lake sits in a closed, flat basin
        const influenceStart = p.radius;
        const influenceEnd = p.radius * 1.6;
        if (dist < influenceStart) {
            flattenFactor = 0;
            
            // Carve pond depression
            const t = dist / p.radius;
            const profile = Math.cos(t * Math.PI) * 0.5 + 0.5;
            pondDeformation -= p.depth * profile;
        } else if (dist < influenceEnd) {
            const t = (dist - influenceStart) / (influenceEnd - influenceStart);
            const f = t * t * (3 - 2 * t); // Smoothstep from 0 to 1
            if (f < flattenFactor) {
                flattenFactor = f;
            }
        }
    });

    let finalHeight = (hillNoise * flattenFactor) + mountainHeight + pondDeformation;

    const { d1, d2 } = getRoadDistances(x, z);
    const minRoadDist = Math.min(d1, d2);
    if (minRoadDist < 40 && distFromCenter < 2600) {
        const t = minRoadDist / 40;
        const flattenFactor = THREE.MathUtils.lerp(0.25, 1.0, t);
        finalHeight = mountainHeight + pondDeformation + (hillNoise * flattenFactor);
    }

    return finalHeight;
}

// --- CREATOR HELPERS (Defined above usage to prevent loading issues) ---
function createPineTree(colorFoliage = '#31572c') {
    const tree = new THREE.Group();
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 1.8, 5);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.85, flatShading: true });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.9;
    trunk.castShadow = true;
    tree.add(trunk);

    const cone1Geo = new THREE.ConeGeometry(0.9, 1.8, 5);
    const coneMat = new THREE.MeshStandardMaterial({ color: colorFoliage, roughness: 0.9, flatShading: true });
    const cone1 = new THREE.Mesh(cone1Geo, coneMat);
    cone1.position.y = 2.0;
    cone1.castShadow = true;
    tree.add(cone1);

    const cone2 = new THREE.Mesh(cone1Geo, coneMat);
    cone2.scale.set(0.75, 0.75, 0.75);
    cone2.position.y = 2.9;
    cone2.castShadow = true;
    tree.add(cone2);

    const cone3 = new THREE.Mesh(cone1Geo, coneMat);
    cone3.scale.set(0.5, 0.5, 0.5);
    cone3.position.y = 3.6;
    cone3.castShadow = true;
    tree.add(cone3);
    return tree;
}

function createLowPolyRock(scale = 1, color = '#6b7280') {
    const rockGeo = new THREE.DodecahedronGeometry(scale, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.8, flatShading: true });
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.castShadow = true;
    rock.receiveShadow = true;
    rock.scale.set(
        1 + (Math.random() - 0.5) * 0.4,
        1 + (Math.random() - 0.5) * 0.4,
        1 + (Math.random() - 0.5) * 0.4
    );
    return rock;
}

function createCloud() {
    const cloud = new THREE.Group();
    const partCount = 6 + Math.floor(Math.random() * 7);
    const cloudMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.95,
        flatShading: true
    });

    for (let i = 0; i < partCount; i++) {
        const size = 12 + Math.random() * 12;
        const geo = new THREE.DodecahedronGeometry(size, 1);
        const mesh = new THREE.Mesh(geo, cloudMat);
        mesh.position.set(
            (i - partCount/2) * 15 + (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 5,
            (Math.random() - 0.5) * 5
        );
        mesh.scale.set(1.2, 0.6 + Math.random() * 0.4, 1);
        cloud.add(mesh);
    }
    return cloud;
}

// --- PROCEDURAL SANDBOX CASTLE ASSETS ---
const stoneMat = new THREE.MeshStandardMaterial({ color: '#5e6168', roughness: 0.85, metalness: 0.1, flatShading: true });
const battlementMat = new THREE.MeshStandardMaterial({ color: '#45484d', roughness: 0.9, flatShading: true });
const roofMat = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.7, flatShading: true }); 
const gateWoodMat = new THREE.MeshStandardMaterial({ color: '#4a3329', roughness: 0.8, flatShading: true });
const flagMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.3, metalness: 0.8, flatShading: true, side: THREE.DoubleSide });

function createCastleTower() {
    const group = new THREE.Group();
    group.name = "castle_tower";

    const shaftGeo = new THREE.CylinderGeometry(1.8, 1.8, 9.0, 8);
    const shaft = new THREE.Mesh(shaftGeo, stoneMat);
    shaft.position.y = 4.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    const crenCount = 6;
    const radius = 1.8;
    for (let i = 0; i < crenCount; i++) {
        const angle = (i / crenCount) * Math.PI * 2;
        const crenGeo = new THREE.BoxGeometry(0.5, 0.7, 0.5);
        const cren = new THREE.Mesh(crenGeo, battlementMat);
        cren.position.set(Math.cos(angle) * radius, 9.0, Math.sin(angle) * radius);
        cren.rotation.y = -angle;
        cren.castShadow = true;
        cren.receiveShadow = true;
        group.add(cren);
    }

    const roofGeo = new THREE.ConeGeometry(2.1, 3.5, 8);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 9.0 + 1.75;
    roof.castShadow = true;
    group.add(roof);

    for (let j = 0; j < 3; j++) {
        const slitGeo = new THREE.BoxGeometry(0.2, 0.8, 0.1);
        const slit = new THREE.Mesh(slitGeo, battlementMat);
        slit.position.set(0, 2.5 + j * 2.0, 1.81);
        group.add(slit);
    }

    return group;
}

function createStoneWall() {
    const group = new THREE.Group();
    group.name = "stone_wall";

    const wallGeo = new THREE.BoxGeometry(7.0, 5.0, 2.0);
    const wall = new THREE.Mesh(wallGeo, stoneMat);
    wall.position.y = 2.5;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const walkGeo = new THREE.BoxGeometry(7.0, 0.2, 1.8);
    const walk = new THREE.Mesh(walkGeo, battlementMat);
    walk.position.y = 5.1;
    walk.receiveShadow = true;
    group.add(walk);

    const batGeo = new THREE.BoxGeometry(1.2, 0.8, 0.2);
    for (let i = 0; i < 3; i++) {
        const xOffset = -2.2 + i * 2.2;
        const batF = new THREE.Mesh(batGeo, battlementMat);
        batF.position.set(xOffset, 5.5, 0.9);
        batF.castShadow = true;
        group.add(batF);

        const batB = new THREE.Mesh(batGeo, battlementMat);
        batB.position.set(xOffset, 5.5, -0.9);
        batB.castShadow = true;
        group.add(batB);
    }

    return group;
}

function createGatehouse() {
    const group = new THREE.Group();
    group.name = "gatehouse";

    const towerL = createCastleTower();
    towerL.position.set(-3.5, 0, 0);
    towerL.scale.set(0.8, 0.8, 0.8);
    group.add(towerL);

    const towerR = createCastleTower();
    towerR.position.set(3.5, 0, 0);
    towerR.scale.set(0.8, 0.8, 0.8);
    group.add(towerR);

    const archGeo = new THREE.BoxGeometry(5.0, 4.0, 1.8);
    const arch = new THREE.Mesh(archGeo, stoneMat);
    arch.position.y = 2.0;
    arch.castShadow = true;
    arch.receiveShadow = true;
    group.add(arch);

    const batGeo = new THREE.BoxGeometry(1.0, 0.7, 0.15);
    for (let i = 0; i < 2; i++) {
        const x = -1.2 + i * 2.4;
        const bat = new THREE.Mesh(batGeo, battlementMat);
        bat.position.set(x, 4.35, 0.85);
        bat.castShadow = true;
        group.add(bat);
    }

    const doorGeo = new THREE.BoxGeometry(1.6, 2.8, 0.15);
    const doorL = new THREE.Mesh(doorGeo, gateWoodMat);
    doorL.position.set(-0.8, 1.4, 0);
    doorL.castShadow = true;
    group.add(doorL);

    const doorR = new THREE.Mesh(doorGeo, gateWoodMat);
    doorR.position.set(0.8, 1.4, 0);
    doorR.castShadow = true;
    group.add(doorR);

    return group;
}

function createFortressKeep() {
    const group = new THREE.Group();
    group.name = "fortress_keep";

    const baseGeo = new THREE.BoxGeometry(10.0, 7.0, 10.0);
    const base = new THREE.Mesh(baseGeo, stoneMat);
    base.position.y = 3.5;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const positions = [
        [4.5, 4.5],
        [-4.5, 4.5],
        [4.5, -4.5],
        [-4.5, -4.5]
    ];
    positions.forEach(([tx, tz]) => {
        const towerGeo = new THREE.CylinderGeometry(1.3, 1.3, 10.0, 8);
        const tower = new THREE.Mesh(towerGeo, stoneMat);
        tower.position.set(tx, 5.0, tz);
        tower.castShadow = true;
        tower.receiveShadow = true;
        group.add(tower);

        const coneGeo = new THREE.ConeGeometry(1.5, 2.8, 8);
        const cone = new THREE.Mesh(coneGeo, roofMat);
        cone.position.set(tx, 10.0 + 1.4, tz);
        cone.castShadow = true;
        group.add(cone);
    });

    const poleGeo = new THREE.CylinderGeometry(0.12, 0.12, 13.0, 5);
    const pole = new THREE.Mesh(poleGeo, battlementMat);
    pole.position.set(0, 6.5, 0);
    pole.castShadow = true;
    group.add(pole);

    const flagGeo = new THREE.BoxGeometry(3.0, 1.5, 0.05);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(1.5, 12.0, 0);
    flag.castShadow = true;
    group.add(flag);

    const gateGeo = new THREE.BoxGeometry(3.5, 4.0, 0.2);
    const gate = new THREE.Mesh(gateGeo, gateWoodMat);
    gate.position.set(0, 2.0, 5.02);
    gate.castShadow = true;
    group.add(gate);

    return group;
}

// --- CREATE TERRAIN MESH ---
const terrainGeometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEGMENTS, SEGMENTS);
terrainGeometry.rotateX(-Math.PI / 2);

const posAttribute = terrainGeometry.attributes.position;
const colors = [];

const colLushGreen1 = new THREE.Color('#4f772d');
const colLushGreen2 = new THREE.Color('#90a955');
const colDarkForest = new THREE.Color('#31572c');
const colDesertSand = new THREE.Color('#ddb892');
const colClayGround = new THREE.Color('#b07d62');
const colPondbed = new THREE.Color('#1e1610');
const colMountainRock = new THREE.Color('#5c5f72');
const colSnowCap = new THREE.Color('#f8fafc');
const colSandyBeach = new THREE.Color('#e6ccb2');
const colDirtPath = new THREE.Color('#a4825e');
const colDirtPathBorder = new THREE.Color('#7a5f45');

for (let i = 0; i < posAttribute.count; i++) {
    const x = posAttribute.getX(i);
    const z = posAttribute.getZ(i);
    const calculatedHeight = getTerrainHeight(x, z);
    posAttribute.setY(i, calculatedHeight);

    let col = colLushGreen1.clone();

    const { d1, d2 } = getRoadDistances(x, z);
    const minRoadDist = Math.min(d1, d2);

    let insidePond = false;
    PONDS.forEach(p => {
        const dist = Math.sqrt((x-p.x)**2 + (z-p.z)**2);
        if (dist < p.radius) insidePond = true;
    });

    const distFromCenter = Math.max(Math.abs(x), Math.abs(z));

    if (insidePond) {
        if (calculatedHeight < WATER_LEVEL) {
            col.copy(colPondbed);
        } else {
            const t = THREE.MathUtils.clamp((calculatedHeight - WATER_LEVEL) / 4, 0, 1);
            col.copy(colSandyBeach).lerp(colLushGreen1, t);
        }
    } 
    else if (minRoadDist < 10 && distFromCenter < 2650) {
        const edgeJitter = Math.sin(x * 0.2) * Math.cos(z * 0.2) * 2.2;
        const pathDist = minRoadDist + edgeJitter;

        if (pathDist < 7) {
            const t = pathDist / 7;
            const roadColor = colDirtPath.clone();
            if (pathDist < 1.6 && Math.sin(x * 0.05) > 0) {
                roadColor.lerp(colLushGreen1, 0.45);
            } else {
                if (Math.sin(x * 0.4) > 0.4) {
                    roadColor.lerp(colDirtPathBorder, 0.3);
                }
            }
            col.copy(roadColor).lerp(colLushGreen1, t);
        } else {
            const grassMix = (Math.sin(x * 0.003) * Math.cos(z * 0.002) + 1) / 2;
            col.copy(colLushGreen1).lerp(colLushGreen2, grassMix);
        }
    }
    else {
        if (x > 350 && distFromCenter < 2600) {
            const transitionFactor = THREE.MathUtils.clamp((x - 350) / 500, 0, 1);
            const sandMix = Math.sin(x * 0.004) * Math.cos(z * 0.004) * 0.35 + 0.65;
            const desertCol = colDesertSand.clone().lerp(colClayGround, 1 - sandMix);
            col.copy(colLushGreen1).lerp(desertCol, transitionFactor);
        } else {
            const n1 = Math.sin(x * 0.003 + z * 0.001);
            const n2 = Math.cos(x * 0.0008 - z * 0.004);
            const n3 = Math.sin(x * 0.015) * Math.cos(z * 0.012) * 0.25;
            const grassMix = (n1 + n2 + n3 + 1.25) / 3.25;
            
            col.copy(colLushGreen1).lerp(colLushGreen2, THREE.MathUtils.clamp(grassMix, 0, 1));

            const forestNoise = Math.cos(x * 0.0015) * Math.sin(z * 0.0015);
            if (forestNoise > 0.4) {
                col.lerp(colDarkForest, (forestNoise - 0.4) * 1.5);
            }
        }
    }

    if (calculatedHeight > 60) {
        const rockFactor = Math.min((calculatedHeight - 60) / 100, 1);
        col.lerp(colMountainRock, rockFactor);
        
        if (calculatedHeight > 140) {
            const snowFactor = Math.min((calculatedHeight - 140) / 80, 1);
            col.lerp(colSnowCap, snowFactor);
        }
    }

    colors.push(col.r, col.g, col.b);
}

terrainGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
terrainGeometry.computeVertexNormals();

// Procedural Grayscale Noise Texture for terrain detail & motion feedback
const terrainNoiseTexture = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    
    // Fill base neutral white
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 128);
    
    // Add light gray speckles
    ctx.fillStyle = '#f3f3f3';
    for (let i = 0; i < 400; i++) {
        const x = Math.random() * 128;
        const y = Math.random() * 128;
        ctx.fillRect(x, y, 2, 2);
    }
    
    // Add slightly darker gray speckles for texture
    ctx.fillStyle = '#dcdcdc';
    for (let i = 0; i < 300; i++) {
        const x = Math.random() * 128;
        const y = Math.random() * 128;
        ctx.fillRect(x, y, 1, 3);
    }
    
    // Add some subtle dirt/grass specs
    ctx.fillStyle = '#e2e2e2';
    for (let i = 0; i < 300; i++) {
        const x = Math.random() * 128;
        const y = Math.random() * 128;
        ctx.fillRect(x, y, 3, 1);
    }
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1200, 1200); // Tile texture densely for high detail up close
    return texture;
})();

const terrainMaterial = new THREE.MeshStandardMaterial({
    map: terrainNoiseTexture,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.05,
    flatShading: true
});

const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

// --- SEPARATE WATER MESHES ---
const waterMeshes = [];
PONDS.forEach(p => {
    // CircleGeometry prevents square water corners from clipping into round hills
    const waterGeo = new THREE.CircleGeometry(p.radius, 24);
    waterGeo.rotateX(-Math.PI / 2);
    
    // Store initial vertex positions so we can wave them
    const positionAttribute = waterGeo.attributes.position;
    const initialY = [];
    for (let i = 0; i < positionAttribute.count; i++) {
        initialY.push(positionAttribute.getY(i));
    }
    waterGeo.userData = { initialY };

    const waterMat = new THREE.MeshStandardMaterial({
        color: '#0e7490', // Vibrant deep cyan-blue
        roughness: 0.08,
        metalness: 0.9,
        flatShading: true,
        transparent: true,
        opacity: 0.65
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(p.x, WATER_LEVEL, p.z);
    waterMesh.receiveShadow = true;
    scene.add(waterMesh);
    waterMeshes.push(waterMesh);
});

// --- DECORATION HELPERS FOR PONDS ---
function createLilyPad() {
    const group = new THREE.Group();
    const radius = 1.2 + Math.random() * 0.8;
    const padGeo = new THREE.CylinderGeometry(radius, radius, 0.05, 8);
    const padMat = new THREE.MeshStandardMaterial({
        color: '#15803d', // Dark green lily pad
        roughness: 0.7,
        flatShading: true
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.receiveShadow = true;
    pad.castShadow = true;
    pad.rotation.y = Math.random() * Math.PI;
    group.add(pad);
    return group;
}

function createReeds() {
    const group = new THREE.Group();
    const count = 3 + Math.floor(Math.random() * 4);
    const reedMat = new THREE.MeshStandardMaterial({
        color: '#22c55e', // Vibrant green reed
        roughness: 0.9,
        flatShading: true
    });
    for (let i = 0; i < count; i++) {
        const height = 1.5 + Math.random() * 2.5;
        const reedGeo = new THREE.CylinderGeometry(0.06, 0.12, height, 4);
        const reed = new THREE.Mesh(reedGeo, reedMat);
        
        const ox = (Math.random() - 0.5) * 1.2;
        const oz = (Math.random() - 0.5) * 1.2;
        const rx = (Math.random() - 0.5) * 0.15;
        const rz = (Math.random() - 0.5) * 0.15;
        
        reed.position.set(ox, height / 2 - 0.15, oz);
        reed.rotation.set(rx, 0, rz);
        reed.castShadow = true;
        reed.receiveShadow = true;
        group.add(reed);
    }
    return group;
}

// --- VEGETATION & ROCK SCATTERING ---
const scatterGroup = new THREE.Group();
scene.add(scatterGroup);

const objectDensity = 2500;
for (let i = 0; i < objectDensity; i++) {
    const rx = (Math.random() - 0.5) * (WORLD_SIZE - 400);
    const rz = (Math.random() - 0.5) * (WORLD_SIZE - 400);
    
    const { d1, d2 } = getRoadDistances(rx, rz);
    const minRoadDist = Math.min(d1, d2);
    if (minRoadDist < 25) continue;

    let nearPond = false;
    let pondRef = null;
    let pondDist = 99999;
    PONDS.forEach(p => {
        const dist = Math.sqrt((rx-p.x)**2 + (rz-p.z)**2);
        if (dist < p.radius + 20) {
            nearPond = true;
            pondRef = p;
            pondDist = dist;
        }
    });

    if (nearPond) {
        // Place pond-specific decorations (lily pads, reeds, shore rocks)
        const ry = WATER_LEVEL;
        
        if (pondDist < pondRef.radius * 0.8) {
            // Floating lily pad
            if (Math.random() < 0.2) {
                const lilyPad = createLilyPad();
                lilyPad.position.set(rx, ry + 0.05, rz);
                scatterGroup.add(lilyPad);
            }
        } else if (pondDist >= pondRef.radius * 0.8 && pondDist <= pondRef.radius * 1.1) {
            // Shoreline reeds
            if (Math.random() < 0.45) {
                const reeds = createReeds();
                const groundY = getTerrainHeight(rx, rz);
                reeds.position.set(rx, groundY, rz);
                scatterGroup.add(reeds);
            }
        } else if (pondDist > pondRef.radius * 1.1 && pondDist < pondRef.radius * 1.3) {
            // Shoreline rocks
            if (Math.random() < 0.3) {
                const rockScale = 1.0 + Math.random() * 2.0;
                const shoreRock = createLowPolyRock(rockScale, '#4b5563');
                const groundY = getTerrainHeight(rx, rz);
                shoreRock.position.set(rx, groundY - (rockScale * 0.1), rz);
                scatterGroup.add(shoreRock);
            }
        }
        continue; // Skip normal pine tree / high rock scatter for pond areas
    }

    const ry = getTerrainHeight(rx, rz);
    
    if (ry > WATER_LEVEL + 3 && ry < 45.0) {
        if (Math.random() > 0.3) {
            let treeColor = '#4f772d';
            if (rx > 350) {
                treeColor = Math.random() > 0.5 ? '#b8860b' : '#a0522d'; 
            } else {
                treeColor = Math.random() > 0.5 ? '#2d6a4f' : '#31572c';
            }

            const tree = createPineTree(treeColor);
            tree.position.set(rx, ry, rz);
            
            const randomScale = 0.8 + Math.random() * 1.3;
            tree.scale.set(randomScale, randomScale, randomScale);
            scatterGroup.add(tree);
        } else {
            const rockColor = rx > 350 ? '#b08d57' : (Math.random() > 0.5 ? '#4b5563' : '#6b7280');
            const rockScale = 0.8 + Math.random() * 4.0;
            const rock = createLowPolyRock(rockScale, rockColor);
            rock.position.set(rx, ry - (rockScale * 0.15), rz);
            scatterGroup.add(rock);
        }
    }
}

// --- ATMOSPHERIC CLOUDS ---
const cloudsGroup = new THREE.Group();
scene.add(cloudsGroup);

const cloudPositions = [];
for (let i = 0; i < 65; i++) {
    const cloud = createCloud();
    const cx = (Math.random() - 0.5) * (WORLD_SIZE - 200);
    const cy = 200 + Math.random() * 80;
    const cz = (Math.random() - 0.5) * (WORLD_SIZE - 200);
    cloud.position.set(cx, cy, cz);
    cloudsGroup.add(cloud);
    
    cloudPositions.push({
        mesh: cloud,
        speed: 0.15 + Math.random() * 0.25,
        xStart: cx
    });
}

// ==========================================
// --- PLAYER & ARMY CONTAINER SYSTEMS ---
// ==========================================
const playerGroup = new THREE.Group();
scene.add(playerGroup);

let mixer = null;
let animations = {};
let currentAction = null;

// Dynamic mapped clip names
let idleClipName = '';
let walkClipName = '';
let runClipName = '';
let runBackClipName = '';
let runLeftClipName = '';
let runRightClipName = '';
let jumpClipName = '';
let swordAttackClipNames = [];
let unarmedAttackClipNames = [];
let comboIndex = 0;

// Sword State Variables
let playerSword = null;
let isSwordDrawn = true;
let idleUnarmedClipName = '';
let idleSwordClipName = '';
let rightHandBone = null;

let isAttacking = false;
let attackTimer = 0;
let currentAttackDuration = 0;

// --- ARMY STATE & CONFIGURATION ---
const NUM_SOLDIERS = 20;
const soldiers = [];
let isArmyFollowing = false;
let kingTemplate = null;
let armorTemplate = null;
let helmetTemplate = null;
let swordTemplate = null;

// --- DEV MODE STATE & GLOBALS ---
let isDevMode = false;
let placedObjects = []; // Stores details: { mesh, type, id, x, z, rotation, scale, radius }
let selectedObject = null; // Ref to current selected object detail from placedObjects
let selectionHelper = null; // BoxHelper outline
let placingType = null; // 'keep', 'tower', 'wall', 'gate'
let previewMesh = null; // Ghost preview mesh
const devCameraTarget = new THREE.Vector3(-400, 0, 400);
let devCameraPhi = Math.PI / 3.5;
let devCameraTheta = Math.PI;
let devCameraRadius = 120.0;
const mouse2D = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

// User-aligned equipment scale and offset coordinates
const EQUIP_CONFIG = {
    armorScale: 0.0050,
    armorX: -0.0002,
    armorY: -0.0001,
    armorZ: 0.0002,
    armorRotX: 0.00,
    armorRotY: -0.04,
    armorRotZ: 0.02,
    
    helmetScale: 0.0000520,
    helmetX: 0.0003,
    helmetY: 0.0028,
    helmetZ: 0.0004,
    helmetRotX: 0.22,
    helmetRotY: -0.06,
    helmetRotZ: -0.06
};

// Soldier follow AI and animation controller
class Soldier {
    constructor(model, index) {
        this.model = model;
        this.index = index;
        this.guardPosition = new THREE.Vector3();
        
        // Rig animation setup
        this.mixer = new THREE.AnimationMixer(model);
        this.animations = {};
        
        // Populate clips from template animations
        kingTemplate.animations.forEach(clip => {
            this.animations[clip.name] = this.mixer.clipAction(clip);
        });
        
        this.currentAction = this.animations['CharacterArmature|Idle'];
        if (this.currentAction) {
            this.currentAction.play();
        }
        
        this.isMoving = false;
        this.isRunning = false;
    }
    
    update(dt, playerPos, playerRotationY, playerMoving, playerRunning) {
        let targetX, targetZ;
        
        if (isArmyFollowing) {
            // 5x4 Grid formation spacing behind player
            const row = Math.floor(this.index / 5) + 1; // row 1 to 4
            const col = (this.index % 5) - 2; // columns -2, -1, 0, 1, 2
            
            const rowSpacing = 8.0;
            const colSpacing = 6.0;
            
            // Calculate world target position relative to player facing angle
            const angle = playerRotationY;
            const dirX = Math.sin(angle);
            const dirZ = Math.cos(angle);
            
            const rightX = Math.cos(angle);
            const rightZ = -Math.sin(angle);
            
            targetX = playerPos.x - dirX * (row * rowSpacing) + rightX * (col * colSpacing);
            targetZ = playerPos.z - dirZ * (row * rowSpacing) + rightZ * (col * colSpacing);
        } else {
            // Move back to starting formation coordinates
            targetX = this.guardPosition.x;
            targetZ = this.guardPosition.z;
        }
        
        const dx = targetX - this.model.position.x;
        const dz = targetZ - this.model.position.z;
        const dist = Math.hypot(dx, dz);
        
        let speed = 0;
        let animName = 'CharacterArmature|Idle_Sword';
        
        if (dist > 1.2) {
            if (isArmyFollowing) {
                // Speed scaling depending on how far behind the soldier is
                if (dist > 60.0) {
                    speed = 15.0; // Sprint to catch up with horse
                    animName = 'CharacterArmature|Run';
                    this.isRunning = true;
                } else if (dist > 30.0) {
                    speed = playerRunning ? 10.0 : 6.0; // Fast run
                    animName = 'CharacterArmature|Run';
                    this.isRunning = true;
                } else if (dist > 10.0) {
                    speed = playerRunning ? 6.0 : 3.5; // Normal run
                    animName = 'CharacterArmature|Run';
                    this.isRunning = true;
                } else if (dist > 2.0) {
                    speed = playerMoving ? (playerRunning ? 4.5 : 2.2) : 1.5;
                    animName = playerRunning ? 'CharacterArmature|Run' : 'CharacterArmature|Walk';
                    this.isRunning = playerRunning;
                } else {
                    speed = playerMoving ? 2.2 : 0;
                    animName = speed > 0 ? 'CharacterArmature|Walk' : 'CharacterArmature|Idle_Sword';
                    this.isRunning = false;
                }
            } else {
                // Returning back to starting formation coordinates
                if (dist > 10.0) {
                    speed = 8.0; // Jog back
                    animName = 'CharacterArmature|Run';
                    this.isRunning = true;
                } else {
                    speed = 3.5; // Walk back
                    animName = 'CharacterArmature|Walk';
                    this.isRunning = false;
                }
            }
            
            const moveDist = speed * dt;
            if (moveDist < dist) {
                this.model.position.x += (dx / dist) * moveDist;
                this.model.position.z += (dz / dist) * moveDist;
            } else {
                this.model.position.x = targetX;
                this.model.position.z = targetZ;
            }
            
            // Collisions with placed sandbox structures
            if (!isDevMode && placedObjects.length > 0) {
                placedObjects.forEach(obj => {
                    const odx = this.model.position.x - obj.x;
                    const odz = this.model.position.z - obj.z;
                    const dist = Math.hypot(odx, odz);
                    const minDist = obj.radius + 1.2;
                    if (dist < minDist) {
                        this.model.position.x = obj.x + (odx / dist) * minDist;
                        this.model.position.z = obj.z + (odz / dist) * minDist;
                    }
                });
            }
            
            // Rotate smoothly to face heading direction
            const targetAngle = Math.atan2(dx, dz);
            const diff = targetAngle - this.model.rotation.y;
            const wrappedDiff = Math.atan2(Math.sin(diff), Math.cos(diff));
            this.model.rotation.y += wrappedDiff * 0.15;
            this.isMoving = true;
        } else {
            this.isMoving = false;
            this.isRunning = false;
            
            // Re-align facing direction when stationary
            if (!isArmyFollowing) {
                // Face exactly forward (rotation 0) in start formation lines
                const diff = 0 - this.model.rotation.y;
                const wrappedDiff = Math.atan2(Math.sin(diff), Math.cos(diff));
                this.model.rotation.y += wrappedDiff * 0.15;
            } else {
                // Face same direction as player
                const diff = playerRotationY - this.model.rotation.y;
                const wrappedDiff = Math.atan2(Math.sin(diff), Math.cos(diff));
                this.model.rotation.y += wrappedDiff * 0.15;
            }
        }
        
        // Clamp soldier height to heightmap terrain
        this.model.position.y = getTerrainHeight(this.model.position.x, this.model.position.z);
        
        // Crossfade animations based on speed state
        const nextAction = this.animations[animName];
        if (nextAction && this.currentAction !== nextAction) {
            this.currentAction.fadeOut(0.25);
            nextAction.reset().fadeIn(0.25).play();
            this.currentAction = nextAction;
        }
        
        this.mixer.update(dt);
    }
}

// Equip individual soldier models with weapons, armor, and helmets
function equipSoldier(soldierModel) {
    soldierModel.traverse((child) => {
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
    });

    soldierModel.scale.set(2.4, 2.4, 2.4);
    
    let sRightHandBone = null;
    let sChestBone = null;
    let sHeadBone = null;
    
    soldierModel.traverse((child) => {
        if (child.name === 'WristR' || child.name === 'Wrist.R' || child.name.includes('Wrist_R')) {
            sRightHandBone = child;
        }
        if (child.name === 'Chest' || child.name === 'Torso') {
            sChestBone = child;
        }
        if (child.name === 'Head') {
            sHeadBone = child;
        }
    });

    // Attach sword to hand bone
    if (sRightHandBone && swordTemplate) {
        const sSword = swordTemplate.clone();
        sSword.scale.set(0.0052, 0.0052, 0.0052);
        sSword.position.set(-0.0006, 0.0007, 0.0003);
        sSword.rotation.set(1.58, 0.40, 1.44);
        sRightHandBone.add(sSword);
    }

    // Attach modular chest armor
    if (sChestBone && armorTemplate) {
        const sArmor = armorTemplate.clone();
        sArmor.name = "equipped_armor";
        sArmor.scale.set(EQUIP_CONFIG.armorScale, EQUIP_CONFIG.armorScale, EQUIP_CONFIG.armorScale);
        sArmor.position.set(EQUIP_CONFIG.armorX, EQUIP_CONFIG.armorY, EQUIP_CONFIG.armorZ);
        sArmor.rotation.set(EQUIP_CONFIG.armorRotX, EQUIP_CONFIG.armorRotY, EQUIP_CONFIG.armorRotZ);
        sChestBone.add(sArmor);
    }

    // Attach viking helmet
    if (sHeadBone && helmetTemplate) {
        const sHelmet = helmetTemplate.clone();
        sHelmet.name = "equipped_helmet";
        sHelmet.scale.set(EQUIP_CONFIG.helmetScale, EQUIP_CONFIG.helmetScale, EQUIP_CONFIG.helmetScale);
        sHelmet.position.set(EQUIP_CONFIG.helmetX, EQUIP_CONFIG.helmetY, EQUIP_CONFIG.helmetZ);
        sHelmet.rotation.set(EQUIP_CONFIG.helmetRotX, EQUIP_CONFIG.helmetRotY, EQUIP_CONFIG.helmetRotZ);
        sHeadBone.add(sHelmet);
    }
}

// Spawns and configures the 20 soldier army in a perfect 4x5 grid behind player spawn
function initializeArmy() {
    const startX = -400;
    const startZ = 400;
    const rowSpacing = 8.0;
    const colSpacing = 6.0;
    
    for (let i = 0; i < NUM_SOLDIERS; i++) {
        // Clone rigged character skeleton with SkeletonUtils
        const soldierModel = SkeletonUtils.clone(kingTemplate);
        
        equipSoldier(soldierModel);
        
        // perfect 4x5 grid behind player spawn
        const row = Math.floor(i / 5) + 1; // row 1 to 4
        const col = (i % 5) - 2; // columns -2, -1, 0, 1, 2
        
        const rx = startX + (col * colSpacing);
        const rz = startZ - (row * rowSpacing);
        const ry = getTerrainHeight(rx, rz);
        soldierModel.position.set(rx, ry, rz);
        
        scene.add(soldierModel);
        
        const soldier = new Soldier(soldierModel, i);
        // Save initial grid formation coordinates
        soldier.guardPosition.set(rx, ry, rz);
        soldiers.push(soldier);
    }
    console.log(`Successfully spawned ${NUM_SOLDIERS} soldiers in starting grid!`);
}

// Initialize player model
function initializePlayer(gltf) {
    const model = gltf.scene;
    
    // Enable shadows for the loaded mesh parts
    model.traverse((child) => {
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
    });
    
    // Scale and orient the model (Quaternius assets look standard at 2.4 scale)
    model.scale.set(2.4, 2.4, 2.4);
    model.rotation.y = 0; // Face forward (away from camera)
    
    // Find right hand bone (WristR or Wrist.R) for attaching sword
    model.traverse((child) => {
        if (child.name === 'WristR' || child.name === 'Wrist.R' || child.name.includes('Wrist_R')) {
            rightHandBone = child;
        }
    });

    // Attach sword to player
    if (rightHandBone && swordTemplate) {
        const sword = swordTemplate.clone();
        sword.scale.set(0.0052, 0.0052, 0.0052);
        sword.position.set(-0.0006, 0.0007, 0.0003);
        sword.rotation.set(1.58, 0.40, 1.44);
        
        rightHandBone.add(sword);
        playerSword = sword; // Store reference globally
        playerSword.visible = isSwordDrawn; // Set visibility based on initial state
        console.log("Sword attached directly to WristR with scale 0.0052");
    } else {
        console.warn("Could not find WristR bone to attach sword!");
    }

    playerGroup.add(model);
    
    // Setup animation system
    mixer = new THREE.AnimationMixer(model);
    const clips = gltf.animations;
    
    console.log("All animations found in king.glb:", clips.map(c => c.name));
    
    clips.forEach(clip => {
        animations[clip.name] = mixer.clipAction(clip);
    });

    const names = clips.map(c => c.name);

    // Map clips dynamically based on names
    idleSwordClipName = names.find(n => n.toLowerCase().includes('idle_sword')) || names[0];
    idleUnarmedClipName = names.find(n => n.toLowerCase() === 'characterarmature|idle' || n.toLowerCase() === 'idle') || names[0];
    
    // Set initial idle to armed (sword drawn)
    idleClipName = idleSwordClipName;
    
    walkClipName = names.find(n => n.toLowerCase().includes('walk')) || idleClipName;
    runClipName = names.find(n => n.toLowerCase().includes('run') && !n.toLowerCase().includes('back') && !n.toLowerCase().includes('left') && !n.toLowerCase().includes('right') && !n.toLowerCase().includes('shoot')) || walkClipName;
    
    // Jump animation: look for 'jump', then 'roll', then fallback to idle
    jumpClipName = names.find(n => n.toLowerCase().includes('jump')) || 
                   names.find(n => n.toLowerCase().includes('roll')) || 
                   idleClipName;
                   
    // Strafe run animations
    runBackClipName = names.find(n => n.toLowerCase().includes('run_back')) || runClipName;
    runLeftClipName = names.find(n => n.toLowerCase().includes('run_left')) || runClipName;
    runRightClipName = names.find(n => n.toLowerCase().includes('run_right')) || runClipName;

    // Collect attack variations categorized by weapon state
    swordAttackClipNames = names.filter(n => 
        n.toLowerCase().includes('sword_slash') || 
        n.toLowerCase().includes('slash') ||
        n.toLowerCase().includes('chop')
    );
    
    unarmedAttackClipNames = names.filter(n => 
        n.toLowerCase().includes('punch') || 
        n.toLowerCase().includes('kick')
    );

    // Play default idle
    if (idleClipName && animations[idleClipName]) {
        currentAction = animations[idleClipName];
        currentAction.play();
    }
}

// --- DEV MODE / SANDBOX EDITOR FUNCTIONS ---

function setPlacingType(type) {
    placingType = type;
    
    // Clear previous preview
    if (previewMesh) {
        scene.remove(previewMesh);
        previewMesh = null;
    }
    
    // De-select current object if any
    selectPlacedObject(null);
    
    // Update active class on build buttons
    const btns = document.querySelectorAll('.build-btn');
    btns.forEach(btn => {
        if (btn.getAttribute('data-type') === type) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    if (type) {
        // Create new preview mesh
        let mesh;
        if (type === 'keep') mesh = createFortressKeep();
        else if (type === 'tower') mesh = createCastleTower();
        else if (type === 'wall') mesh = createStoneWall();
        else if (type === 'gate') mesh = createGatehouse();
        
        if (mesh) {
            previewMesh = mesh;
            // Make semi-transparent ghost preview
            previewMesh.traverse(child => {
                if (child.isMesh) {
                    child.material = child.material.clone();
                    child.material.transparent = true;
                    child.material.opacity = 0.55;
                }
            });
            previewMesh.visible = false; // Hidden until raycast intersects
            scene.add(previewMesh);
        }
    }
}

function selectPlacedObject(detail) {
    selectedObject = detail;
    
    // Remove selection box helper
    if (selectionHelper) {
        scene.remove(selectionHelper);
        selectionHelper = null;
    }
    
    const controls = document.getElementById('transform-controls');
    if (!controls) return;
    
    if (detail) {
        // Create new box helper with golden yellow color
        selectionHelper = new THREE.BoxHelper(detail.mesh, '#ffd700');
        scene.add(selectionHelper);
        
        // Show edit controls
        controls.style.display = 'block';
        
        // Sync sliders
        const scaleSlider = document.getElementById('scale-slider');
        const scaleVal = document.getElementById('scale-val');
        scaleSlider.value = detail.scale;
        scaleVal.innerText = detail.scale.toFixed(1) + 'x';
        
        const rotSlider = document.getElementById('rot-slider');
        const rotVal = document.getElementById('rot-val');
        const deg = Math.round((detail.rotation * 180) / Math.PI);
        rotSlider.value = deg;
        rotVal.innerText = deg + '°';
    } else {
        controls.style.display = 'none';
    }
}

function saveLayoutToLocalStorage() {
    const layout = placedObjects.map(obj => ({
        type: obj.type,
        x: obj.x,
        z: obj.z,
        rotation: obj.rotation,
        scale: obj.scale
    }));
    localStorage.setItem('kingdom_war_layout', JSON.stringify(layout));
}

function loadLayoutFromLocalStorage() {
    try {
        const data = localStorage.getItem('kingdom_war_layout');
        if (!data) return;
        
        const layout = JSON.parse(data);
        layout.forEach(item => {
            let mesh;
            if (item.type === 'keep') mesh = createFortressKeep();
            else if (item.type === 'tower') mesh = createCastleTower();
            else if (item.type === 'wall') mesh = createStoneWall();
            else if (item.type === 'gate') mesh = createGatehouse();
            
            if (mesh) {
                const groundY = getTerrainHeight(item.x, item.z);
                mesh.position.set(item.x, groundY, item.z);
                mesh.rotation.y = item.rotation;
                mesh.scale.setScalar(item.scale);
                scene.add(mesh);
                
                let baseRadius = 2.0;
                if (item.type === 'keep') baseRadius = 6.0;
                else if (item.type === 'gate') baseRadius = 4.0;
                else if (item.type === 'wall') baseRadius = 3.5;
                
                const id = Date.now() + Math.random().toString(36).substr(2, 9);
                placedObjects.push({
                    mesh: mesh,
                    type: item.type,
                    id: id,
                    x: item.x,
                    z: item.z,
                    rotation: item.rotation,
                    scale: item.scale,
                    radius: baseRadius * item.scale
                });
            }
        });
        console.log(`Loaded ${placedObjects.length} structures from LocalStorage!`);
    } catch (e) {
        console.warn("Failed to load layout from LocalStorage:", e);
    }
}

function toggleDevMode() {
    isDevMode = !isDevMode;
    const devModeBtn = document.getElementById('dev-mode-btn');
    const editorPanel = document.getElementById('editor-panel');
    
    if (devModeBtn && editorPanel) {
        if (isDevMode) {
            devModeBtn.classList.add('active');
            editorPanel.style.display = 'block';
            
            // Set dev camera target to player's current position
            const playerPos = STATE.isMounted ? horseGroup.position : playerGroup.position;
            devCameraTarget.copy(playerPos);
            devCameraRadius = 120.0;
            devCameraPhi = Math.PI / 3.5;
            
            // Release pointer lock so cursor is available
            document.exitPointerLock();
            
            // Sheathe sword for clean visual stance
            if (isSwordDrawn) {
                toggleSword();
            }
            
            // Stop player movement
            STATE.player.speed = 0;
            STATE.horse.speed = 0;
            STATE.controls.w = STATE.controls.a = STATE.controls.s = STATE.controls.d = false;
        } else {
            devModeBtn.classList.remove('active');
            editorPanel.style.display = 'none';
            setPlacingType(null);
            selectPlacedObject(null);
        }
    }
    console.log("Dev Mode toggled:", isDevMode);
}

function initSandboxUI() {
    const devModeBtn = document.getElementById('dev-mode-btn');
    const editorPanel = document.getElementById('editor-panel');
    
    if (!devModeBtn || !editorPanel) {
        console.warn("Dev mode UI elements not found!");
        return;
    }
    
    devModeBtn.addEventListener('click', () => {
        toggleDevMode();
    });
    
    // Build buttons
    const buildBtns = document.querySelectorAll('.build-btn');
    buildBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const type = btn.getAttribute('data-type');
            if (placingType === type) {
                setPlacingType(null);
            } else {
                setPlacingType(type);
            }
        });
    });
    
    // Sliders
    const scaleSlider = document.getElementById('scale-slider');
    const scaleVal = document.getElementById('scale-val');
    scaleSlider.addEventListener('input', () => {
        if (selectedObject) {
            const scale = parseFloat(scaleSlider.value);
            scaleVal.innerText = scale.toFixed(1) + 'x';
            selectedObject.scale = scale;
            selectedObject.mesh.scale.setScalar(scale);
            
            let baseRadius = 2.0;
            if (selectedObject.type === 'keep') baseRadius = 6.0;
            else if (selectedObject.type === 'gate') baseRadius = 4.0;
            else if (selectedObject.type === 'wall') baseRadius = 3.5;
            selectedObject.radius = baseRadius * scale;
            
            if (selectionHelper) selectionHelper.update();
            saveLayoutToLocalStorage();
        }
    });
    
    const rotSlider = document.getElementById('rot-slider');
    const rotVal = document.getElementById('rot-val');
    rotSlider.addEventListener('input', () => {
        if (selectedObject) {
            const deg = parseInt(rotSlider.value);
            rotVal.innerText = deg + '°';
            const rad = (deg * Math.PI) / 180;
            selectedObject.rotation = rad;
            selectedObject.mesh.rotation.y = rad;
            
            if (selectionHelper) selectionHelper.update();
            saveLayoutToLocalStorage();
        }
    });
    
    // Delete Button
    const deleteBtn = document.getElementById('delete-btn');
    deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (selectedObject) {
            scene.remove(selectedObject.mesh);
            placedObjects = placedObjects.filter(obj => obj.id !== selectedObject.id);
            selectPlacedObject(null);
            saveLayoutToLocalStorage();
            console.log("Object deleted!");
        }
    });
    
    // Clear All Button
    const clearAllBtn = document.getElementById('clear-all-btn');
    clearAllBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm("Are you sure you want to clear all placed castles and walls?")) {
            placedObjects.forEach(obj => scene.remove(obj.mesh));
            placedObjects = [];
            selectPlacedObject(null);
            saveLayoutToLocalStorage();
            console.log("All placed objects cleared!");
        }
    });
    
    // Mouse click over window to select/place objects
    window.addEventListener('click', (e) => {
        if (!isDevMode) return;
        if (editorPanel.contains(e.target) || e.target.closest('#hud-overlay header')) return;
        
        raycaster.setFromCamera(mouse2D, camera);
        
        if (placingType) {
            const intersects = raycaster.intersectObject(terrainMesh);
            if (intersects.length > 0) {
                const pt = intersects[0].point;
                const groundY = getTerrainHeight(pt.x, pt.z);
                
                let mesh;
                if (placingType === 'keep') mesh = createFortressKeep();
                else if (placingType === 'tower') mesh = createCastleTower();
                else if (placingType === 'wall') mesh = createStoneWall();
                else if (placingType === 'gate') mesh = createGatehouse();
                
                if (mesh) {
                    mesh.position.set(pt.x, groundY, pt.z);
                    scene.add(mesh);
                    
                    const scaleSlider = document.getElementById('scale-slider');
                    const rotSlider = document.getElementById('rot-slider');
                    const scale = parseFloat(scaleSlider.value);
                    const deg = parseInt(rotSlider.value);
                    const rotation = (deg * Math.PI) / 180;
                    
                    mesh.scale.setScalar(scale);
                    mesh.rotation.y = rotation;
                    
                    let baseRadius = 2.0;
                    if (placingType === 'keep') baseRadius = 6.0;
                    else if (placingType === 'gate') baseRadius = 4.0;
                    else if (placingType === 'wall') baseRadius = 3.5;
                    
                    const id = Date.now() + Math.random().toString(36).substr(2, 9);
                    
                    const newObj = {
                        mesh: mesh,
                        type: placingType,
                        id: id,
                        x: pt.x,
                        z: pt.z,
                        rotation: rotation,
                        scale: scale,
                        radius: baseRadius * scale
                    };
                    placedObjects.push(newObj);
                    
                    if (!e.shiftKey) {
                        setPlacingType(null);
                    }
                    saveLayoutToLocalStorage();
                    console.log("Placed structure:", newObj.type);
                }
            }
        } else {
            const meshes = placedObjects.map(obj => obj.mesh);
            const intersects = raycaster.intersectObjects(meshes, true);
            
            if (intersects.length > 0) {
                let clickedGroup = intersects[0].object;
                while (clickedGroup.parent && !meshes.includes(clickedGroup)) {
                    clickedGroup = clickedGroup.parent;
                }
                
                if (meshes.includes(clickedGroup)) {
                    const detail = placedObjects.find(obj => obj.mesh === clickedGroup);
                    if (detail) {
                        selectPlacedObject(detail);
                    }
                }
            } else {
                selectPlacedObject(null);
            }
        }
    });

    // Mouse drag to move selected object on terrain
    let isDraggingObject = false;
    window.addEventListener('mousedown', (e) => {
        if (!isDevMode || placingType || !selectedObject) return;
        if (editorPanel.contains(e.target) || e.target.closest('#hud-overlay header')) return;
        
        raycaster.setFromCamera(mouse2D, camera);
        const intersects = raycaster.intersectObject(selectedObject.mesh, true);
        if (intersects.length > 0) {
            isDraggingObject = true;
            isDragging = false; 
        }
    });
    
    window.addEventListener('mouseup', () => {
        if (isDraggingObject) {
            isDraggingObject = false;
            saveLayoutToLocalStorage();
        }
    });
    
    window.addEventListener('mousemove', (e) => {
        mouse2D.x = (e.clientX / window.innerWidth) * 2 - 1;
        mouse2D.y = -(e.clientY / window.innerHeight) * 2 + 1;
        
        if (isDevMode && isDraggingObject && selectedObject) {
            raycaster.setFromCamera(mouse2D, camera);
            const intersects = raycaster.intersectObject(terrainMesh);
            if (intersects.length > 0) {
                const pt = intersects[0].point;
                const groundY = getTerrainHeight(pt.x, pt.z);
                
                selectedObject.x = pt.x;
                selectedObject.z = pt.z;
                selectedObject.mesh.position.set(pt.x, groundY, pt.z);
                
                if (selectionHelper) selectionHelper.update();
            }
        }
    });

    // Mouse scroll wheel for zooming dev camera
    window.addEventListener('wheel', (e) => {
        if (isDevMode) {
            // Proportional zoom: zoom speed adjusts automatically based on height
            devCameraRadius = THREE.MathUtils.clamp(
                devCameraRadius + e.deltaY * 0.0015 * devCameraRadius, 
                20.0, 
                2500.0 // Increased max radius to 2500.0 for full map view
            );
            e.preventDefault();
        }
    }, { passive: false });

    // Prevent default browser right-click menu in Dev Mode so camera rotation dragging works cleanly
    window.addEventListener('contextmenu', (e) => {
        if (isDevMode) {
            e.preventDefault();
        }
    });

    // Right drag to rotate dev camera
    window.addEventListener('mousedown', (e) => {
        if (isDevMode && e.button === 2) { 
            isDragging = true;
            previousMousePosition = { x: e.clientX, y: e.clientY };
        }
    });
    
    window.addEventListener('mousemove', (e) => {
        if (isDevMode && isDragging && !isDraggingObject) {
            const deltaX = e.clientX - previousMousePosition.x;
            const deltaY = e.clientY - previousMousePosition.y;
            
            devCameraTheta -= deltaX * 0.005;
            devCameraPhi = THREE.MathUtils.clamp(
                devCameraPhi + deltaY * 0.005,
                0.05,
                Math.PI / 2 - 0.05
            );
            previousMousePosition = { x: e.clientX, y: e.clientY };
        }
    });
    
    window.addEventListener('mouseup', (e) => {
        if (isDevMode && e.button === 2) {
            isDragging = false;
        }
    });
}

// Setup GLTF Loader coordinator
const assetLoader = new GLTFLoader();

function loadModelPromise(url) {
    return new Promise((resolve, reject) => {
        assetLoader.load(url, resolve, undefined, reject);
    });
}

Promise.all([
    loadModelPromise('/king.glb'),
    loadModelPromise('/Armor Metal.glb'),
    loadModelPromise('/Viking Helmet.glb'),
    loadModelPromise('/sword.glb')
]).then(([kingGltf, armorGltf, helmetGltf, swordGltf]) => {
    // Save templates
    kingTemplate = kingGltf.scene;
    kingTemplate.animations = kingGltf.animations;
    
    armorTemplate = armorGltf.scene;
    helmetTemplate = helmetGltf.scene;
    swordTemplate = swordGltf.scene;

    // Initialize player
    initializePlayer(kingGltf);
    
    // Initialize 20 soldiers army
    initializeArmy();
    
    // Initialize Sandbox Sandbox Editor UI and load saved objects
    initSandboxUI();
    loadLayoutFromLocalStorage();
}).catch(err => {
    console.error("Error loading assets:", err);
    const errorBox = document.createElement('div');
    errorBox.style.position = 'fixed';
    errorBox.style.top = '10px';
    errorBox.style.left = '10px';
    errorBox.style.backgroundColor = '#ef4444';
    errorBox.style.color = '#ffffff';
    errorBox.style.padding = '20px';
    errorBox.style.zIndex = '9999999';
    errorBox.style.fontFamily = 'monospace';
    errorBox.style.borderRadius = '5px';
    errorBox.style.boxShadow = '0 10px 25px rgba(0,0,0,0.5)';
    errorBox.innerHTML = `<strong>Asset Loader Error:</strong><br>${err.stack || err.message || err}`;
    document.body.appendChild(errorBox);
});


// --- HORSE LOADER & SYSTEM ---
const horseGroup = new THREE.Group();
let isHorseCalling = false;

let horseMixer = null;
const horseAnims = {};
let horseCurrentAction = null;

let horseIdleName = '';
let horseWalkName = '';
let horseGallopName = '';
let horseJumpName = '';

assetLoader.load('/horse.glb', (gltf) => {
    const model = gltf.scene;
    
    model.traverse((child) => {
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
    });
    
    // Scale and orient the horse (Scaled down to 1.3 for realistic human-to-horse proportions)
    model.scale.set(1.3, 1.3, 1.3);
    model.rotation.y = 0;
    horseGroup.add(model);
    
    horseMixer = new THREE.AnimationMixer(model);
    const clips = gltf.animations;
    clips.forEach(clip => {
        horseAnims[clip.name] = horseMixer.clipAction(clip);
    });
    
    const names = clips.map(c => c.name);
    // Find standing idle precisely, avoiding jump_toIdle being matched first
    horseIdleName = names.find(n => n.toLowerCase() === 'idle') || 
                    names.find(n => n.toLowerCase() === 'idle_2') || 
                    names.find(n => n.toLowerCase().includes('idle') && !n.toLowerCase().includes('jump') && !n.toLowerCase().includes('hit') && !n.toLowerCase().includes('headlow')) || 
                    names[0];
    horseWalkName = names.find(n => n.toLowerCase() === 'walk') || 
                    names.find(n => n.toLowerCase().includes('walk')) || 
                    names[0];
    horseGallopName = names.find(n => n.toLowerCase() === 'gallop') || 
                      names.find(n => n.toLowerCase().includes('gallop') && !n.toLowerCase().includes('jump')) || 
                      names[0];
    horseJumpName = names.find(n => n.toLowerCase().includes('gallop_jump') || n.toLowerCase().includes('jump')) || names[0];
    
    if (horseIdleName && horseAnims[horseIdleName]) {
        horseCurrentAction = horseAnims[horseIdleName];
        horseCurrentAction.play();
    }
    
    // Set initial terrain height for horse
    STATE.horse.y = getTerrainHeight(STATE.horse.x, STATE.horse.z);
    STATE.horse.yOffset = STATE.horse.y;
    horseGroup.position.set(STATE.horse.x, STATE.horse.yOffset, STATE.horse.z);
    scene.add(horseGroup);
}, undefined, (error) => {
    console.error("An error occurred while loading horse.glb:", error);
});

// Helper: crossfade horse animations
function fadeHorseAction(name, duration = 0.2) {
    const nextAction = horseAnims[name];
    if (!nextAction) return;
    if (horseCurrentAction === nextAction) return;

    if (horseCurrentAction) {
        horseCurrentAction.fadeOut(duration);
    }
    nextAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(duration).play();
    horseCurrentAction = nextAction;
}

// Toggle Mounting/Dismounting Horse
function toggleMount() {
    if (STATE.isMounted) {
        // Dismount
        STATE.isMounted = false;
        
        // Place player slightly to the left side of the horse
        const sideOffset = 4.0;
        STATE.player.x = STATE.horse.x - Math.cos(STATE.horse.rotation) * sideOffset;
        STATE.player.z = STATE.horse.z + Math.sin(STATE.horse.rotation) * sideOffset;
        STATE.player.y = getTerrainHeight(STATE.player.x, STATE.player.z);
        STATE.player.yOffset = STATE.player.y;
        STATE.player.rotation = STATE.horse.rotation;
        
        // Re-attach player group to the root scene
        scene.add(playerGroup);
        playerGroup.position.set(STATE.player.x, STATE.player.yOffset, STATE.player.z);
        playerGroup.scale.set(1, 1, 1);
        playerGroup.rotation.set(0, STATE.player.rotation, 0);
        
        // Return to standard player animations
        fadeToAction(idleClipName, 0.2);
        
        // Play horse idle
        fadeHorseAction(horseIdleName, 0.2);
    } else {
        // Check distance to horse
        const dx = STATE.player.x - STATE.horse.x;
        const dz = STATE.player.z - STATE.horse.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        
        if (dist < 10) {
            // Mount
            STATE.isMounted = true;
            
            // Attach player group to the horse group at saddle level (sinking legs inside horse body)
            horseGroup.add(playerGroup);
            playerGroup.position.set(0, 2.5, -0.15);
            playerGroup.rotation.set(0, 0, 0);
            
            // Re-align player local scale
            playerGroup.scale.set(1, 1, 1);
            
            // Force player to sit/stand idle on horse
            fadeToAction(idleClipName, 0.1);
        }
    }
}

// Helper: crossfade between animations smoothly
function fadeToAction(name, duration = 0.2) {
    const nextAction = animations[name];
    if (!nextAction) return;
    if (currentAction === nextAction) return;

    if (currentAction) {
        currentAction.fadeOut(duration);
    }
    nextAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(duration).play();
    currentAction = nextAction;
}

// Toggle weapon draw/sheathe state
function toggleSword() {
    if (!playerSword) return;
    isSwordDrawn = !isSwordDrawn;
    playerSword.visible = isSwordDrawn;
    
    // Switch idle animation based on weapon draw state
    idleClipName = isSwordDrawn ? idleSwordClipName : idleUnarmedClipName;
    
    // Crossfade immediately if not moving or jumping or attacking
    const isMoving = STATE.controls.w || STATE.controls.s || STATE.controls.a || STATE.controls.d;
    if (!isAttacking && !STATE.player.isJumping && !isMoving && currentAction) {
        fadeToAction(idleClipName, 0.15);
    }
}

// Combo Attack Chain trigger
// Combo Attack Chain trigger
function triggerAttackCombo() {
    if (STATE.isMounted) return; // Prevent attack combos when riding a horse
    if (!animations) return;
    
    // Choose active animations list based on sword state
    const activeClips = isSwordDrawn ? swordAttackClipNames : unarmedAttackClipNames;
    if (activeClips.length === 0) return;
    
    // Allow chaining to next combo if already attacking and reached 50%+ of the current swipe
    const canChain = isAttacking && (attackTimer > currentAttackDuration * 0.45);
    
    if (!isAttacking || canChain) {
        const attackName = activeClips[comboIndex % activeClips.length];
        comboIndex++;

        const action = animations[attackName];
        if (action) {
            action.reset();
            action.setLoop(THREE.LoopOnce);
            action.clampWhenFinished = true; // wait for transition

            // Make attacking moves fast (1.7x speed scale)
            const speedScale = 1.7;
            action.setEffectiveTimeScale(speedScale);

            if (currentAction) {
                currentAction.fadeOut(0.1);
            }

            action.fadeIn(0.08).play();
            currentAction = action;

            isAttacking = true;
            attackTimer = 0;
            currentAttackDuration = action.getClip().duration / speedScale;
        }
    }
}

// Initial Spawn Position
STATE.player.x = -400;
STATE.player.z = 400;
STATE.player.y = getTerrainHeight(STATE.player.x, STATE.player.z);
STATE.player.yOffset = STATE.player.y;
playerGroup.position.set(STATE.player.x, STATE.player.yOffset, STATE.player.z);

// --- INPUTS ---
window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (e.key === 'Shift') STATE.controls.shift = true;
    if (key === 'w' || key === 'arrowup') STATE.controls.w = true;
    if (key === 's' || key === 'arrowdown') STATE.controls.s = true;
    if (key === 'a' || key === 'arrowleft') STATE.controls.a = true;
    if (key === 'd' || key === 'arrowright') STATE.controls.d = true;
    
    // Horse mount/dismount or call trigger
    if (key === 'f') {
        if (STATE.isMounted) {
            toggleMount(); // Dismount
        } else {
            // Check distance to horse
            const dx = STATE.player.x - STATE.horse.x;
            const dz = STATE.player.z - STATE.horse.z;
            const dist = Math.hypot(dx, dz);
            
            if (dist < 8.0) {
                toggleMount(); // Mount
            } else {
                // Call horse!
                isHorseCalling = true;
                // Teleport horse to 55 units in front of player (in camera view direction)
                // so the player can see it gallop towards them
                const angle = STATE.camera.theta; 
                const spawnX = STATE.player.x - Math.sin(angle) * 55;
                const spawnZ = STATE.player.z - Math.cos(angle) * 55;
                STATE.horse.x = spawnX;
                STATE.horse.z = spawnZ;
                STATE.horse.y = getTerrainHeight(spawnX, spawnZ);
                STATE.horse.yOffset = STATE.horse.y;
                horseGroup.position.set(spawnX, STATE.horse.yOffset, spawnZ);
                console.log("Horse called from distance! Spawning it 55 units away in camera view.");
            }
        }
    }
    
    // Sword draw/sheathe trigger (Key E or R)
    if (key === 'e' || key === 'r') {
        toggleSword();
    }
    
    // Toggle army follow state (Key X)
    if (key === 'x') {
        isArmyFollowing = !isArmyFollowing;
        console.log("Army follow toggled:", isArmyFollowing);
        
        // When halting, update guard positions to current model positions
        if (!isArmyFollowing && typeof soldiers !== 'undefined') {
            soldiers.forEach(soldier => {
                soldier.guardPosition.copy(soldier.model.position);
            });
            console.log("Army halted. Guard positions updated to current positions.");
        }
    }
    
    // Toggle Developer Sandbox Mode (Key B)
    if (key === 'b') {
        toggleDevMode();
    }
    
    // Jump trigger
    if (key === ' ' && !isAttacking) {
        if (STATE.isMounted) {
            if (!STATE.horse.isJumping) {
                STATE.horse.isJumping = true;
                STATE.horse.vy = 0.65;
                fadeHorseAction(horseJumpName, 0.1);
            }
        } else {
            if (!STATE.player.isJumping) {
                STATE.player.isJumping = true;
                STATE.player.vy = 0.58; 
                fadeToAction(jumpClipName, 0.1);
            }
        }
    }
});

window.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    if (e.key === 'Shift') STATE.controls.shift = false;
    if (key === 'w' || key === 'arrowup') STATE.controls.w = false;
    if (key === 's' || key === 'arrowdown') STATE.controls.s = false;
    if (key === 'a' || key === 'arrowleft') STATE.controls.a = false;
    if (key === 'd' || key === 'arrowright') STATE.controls.d = false;
});

// --- POINTER LOCK & INPUTS ---
canvas.addEventListener('click', () => {
    if (isDevMode) return; // Don't pointer lock in dev mode!
    canvas.requestPointerLock();
});

// Mouse Click trigger for attacks
window.addEventListener('mousedown', (e) => {
    if (isDevMode) return; // Don't trigger attacks or pointer lock in Dev Mode
    
    // Also ignore clicks on HUD elements or buttons
    if (e.target.closest('#hud-overlay') || e.target.closest('.interactive') || e.target.closest('#editor-panel')) {
        return;
    }
    
    if (e.button === 0) { // Left-click
        triggerAttackCombo();
        if (document.pointerLockElement !== canvas) {
            canvas.requestPointerLock();
        }
    }
});

// --- CAMERA ORBIT CONTROLS ---
let isDragging = false;
let previousMousePosition = { x: 0, y: 0 };

canvas.addEventListener('mousedown', (e) => {
    if (isDevMode) return;
    if (e.button === 0) return;
    isDragging = true;
    previousMousePosition = { x: e.clientX, y: e.clientY };
});

window.addEventListener('mousemove', (e) => {
    if (isDevMode) return;
    if (document.pointerLockElement === canvas) {
        // Pointer is locked: use movementX/Y for direct aiming rotation
        const sensitivity = 0.002;
        STATE.camera.theta -= e.movementX * sensitivity;
        STATE.camera.phi = THREE.MathUtils.clamp(
            STATE.camera.phi + e.movementY * sensitivity,
            0.15,
            Math.PI / 2 - 0.05
        );
    } else {
        // Fallback drag controls (in case pointer is not locked)
        if (!isDragging) return;
        const deltaX = e.clientX - previousMousePosition.x;
        const deltaY = e.clientY - previousMousePosition.y;
        STATE.camera.theta -= deltaX * 0.005;
        STATE.camera.phi = Math.max(0.1, Math.min(Math.PI / 2 - 0.05, STATE.camera.phi + deltaY * 0.005));
        previousMousePosition = { x: e.clientX, y: e.clientY };
    }
});

window.addEventListener('mouseup', () => { 
    if (isDevMode) return;
    isDragging = false; 
});
window.addEventListener('wheel', (e) => {
    if (isDevMode) return;
    STATE.camera.radius = Math.max(8, Math.min(65, STATE.camera.radius + e.deltaY * 0.02));
});

// Mobile touch
canvas.addEventListener('touchstart', (e) => {
    if (isDevMode) return;
    if (e.touches.length === 1) {
        isDragging = true;
        previousMousePosition = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
});

canvas.addEventListener('touchmove', (e) => {
    if (isDevMode) return;
    if (!isDragging || e.touches.length !== 1) return;
    const deltaX = e.touches[0].clientX - previousMousePosition.x;
    const deltaY = e.touches[0].clientY - previousMousePosition.y;
    STATE.camera.theta -= deltaX * 0.007;
    STATE.camera.phi = Math.max(0.1, Math.min(Math.PI / 2 - 0.05, STATE.camera.phi + deltaY * 0.007));
    previousMousePosition = { x: e.touches[0].clientX, y: e.touches[0].clientY };
});

canvas.addEventListener('touchend', () => { 
    if (isDevMode) return;
    isDragging = false; 
});

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- GAME LOOP ---
function updateGame(dt) {
    // Update horse pathfinding if called
    if (isHorseCalling && !STATE.isMounted) {
        const hdx = STATE.player.x - STATE.horse.x;
        const hdz = STATE.player.z - STATE.horse.z;
        const hdist = Math.hypot(hdx, hdz);
        
        if (hdist > 5.0) {
            // Gallop towards the player
            const speed = 15.0; // Fast gallop speed
            const moveStep = speed * dt;
            STATE.horse.x += (hdx / hdist) * moveStep;
            STATE.horse.z += (hdz / hdist) * moveStep;
            
            // Smoothly rotate horse to face its movement direction
            const targetAngle = Math.atan2(hdx, hdz);
            const diff = targetAngle - STATE.horse.rotation;
            const wrappedDiff = Math.atan2(Math.sin(diff), Math.cos(diff));
            STATE.horse.rotation += wrappedDiff * 0.15;
            horseGroup.rotation.y = STATE.horse.rotation;
            
            fadeHorseAction(horseGallopName, 0.15);
        } else {
            // Arrived!
            isHorseCalling = false;
            fadeHorseAction(horseIdleName, 0.2);
        }
    }

    // Update Water Waves for a premium glistening low-poly look
    if (typeof waterMeshes !== 'undefined' && waterMeshes.length > 0) {
        const time = clock.getElapsedTime();
        waterMeshes.forEach(waterMesh => {
            const geo = waterMesh.geometry;
            const pos = geo.attributes.position;
            const initialY = geo.userData.initialY;
            if (pos && initialY) {
                for (let i = 0; i < pos.count; i++) {
                    const vx = pos.getX(i);
                    const vz = pos.getZ(i);
                    // Wave simulation using sine/cosine combinations
                    const wave = Math.sin(time * 1.5 + vx * 0.04 + vz * 0.04) * 0.45 + 
                                 Math.cos(time * 1.2 - vx * 0.02 + vz * 0.03) * 0.3;
                    pos.setY(i, wave);
                }
                pos.needsUpdate = true;
                geo.computeVertexNormals();
            }
        });
    }
    const isMoving = STATE.controls.w || STATE.controls.s || STATE.controls.a || STATE.controls.d;
    const isRunning = isMoving && STATE.controls.shift;
    
    const getMovementActionName = () => {
        if (!isMoving) return idleClipName;
        if (isRunning) {
            if (STATE.controls.s) return runBackClipName;
            if (STATE.controls.a && !STATE.controls.w) return runLeftClipName;
            if (STATE.controls.d && !STATE.controls.w) return runRightClipName;
            return runClipName;
        }
        return walkClipName;
    };

    // (Aiming body rotation calculations are now moved after dx/dz displacement vectors are computed)

    // 2. Set movement speed dynamically
    let activeSpeed = 0;
    if (isDevMode) {
        activeSpeed = 0;
        STATE.player.speed = 0;
        STATE.horse.speed = 0;
    } else if (STATE.isMounted) {
        if (isMoving) {
            STATE.horse.speed = isRunning ? 16.0 : 6.0;
        } else {
            STATE.horse.speed = 0;
        }
        activeSpeed = STATE.horse.speed;
    } else {
        if (isMoving && !isAttacking) {
            STATE.player.speed = isRunning ? 5.5 : 2.2;
        } else {
            STATE.player.speed = 0;
        }
        activeSpeed = STATE.player.speed;
    }

    // Move relative to camera rotation direction
    let dx = 0;
    let dz = 0;
    if (activeSpeed > 0) {
        const forwardX = -Math.sin(STATE.camera.theta);
        const forwardZ = -Math.cos(STATE.camera.theta);
        
        const rightX = Math.cos(STATE.camera.theta);
        const rightZ = -Math.sin(STATE.camera.theta);

        let moveX = 0;
        let moveZ = 0;

        if (STATE.controls.w) {
            moveX += forwardX;
            moveZ += forwardZ;
        }
        if (STATE.controls.s) {
            moveX -= forwardX;
            moveZ -= forwardZ;
        }
        if (STATE.controls.a) {
            moveX -= rightX;
            moveZ -= rightZ;
        }
        if (STATE.controls.d) {
            moveX += rightX;
            moveZ += rightZ;
        }

        // Normalize movement vector if moving
        const length = Math.sqrt(moveX * moveX + moveZ * moveZ);
        if (length > 0) {
            dx = (moveX / length) * activeSpeed * dt;
            dz = (moveZ / length) * activeSpeed * dt;
        }
    }

    // Apply rotation based on movement direction (for horse) or camera look angle (for player)
    const targetBodyRot = STATE.camera.theta + Math.PI; 
    if (STATE.isMounted) {
        // Rotate horse to face the direction of movement when moving
        if (isMoving && activeSpeed > 0 && (dx !== 0 || dz !== 0)) {
            const movementAngle = Math.atan2(dx, dz);
            STATE.horse.rotation = THREE.MathUtils.lerp(STATE.horse.rotation, movementAngle, 0.12);
        }
        horseGroup.rotation.y = STATE.horse.rotation;
        
        STATE.player.rotation = STATE.horse.rotation;
        playerGroup.rotation.y = 0; // Face forward relative to horse
    } else {
        STATE.player.rotation = THREE.MathUtils.lerp(STATE.player.rotation, targetBodyRot, 0.1);
        playerGroup.rotation.y = STATE.player.rotation;
    }

    const boundaryLimit = (WORLD_SIZE / 2) - 50;

    if (STATE.isMounted) {
        let nextX = STATE.horse.x + dx;
        let nextZ = STATE.horse.z + dz;
        
        // Collisions with placed sandbox structures
        if (!isDevMode && placedObjects.length > 0) {
            placedObjects.forEach(obj => {
                const odx = nextX - obj.x;
                const odz = nextZ - obj.z;
                const dist = Math.hypot(odx, odz);
                const minDist = obj.radius + 2.5; // horse radius padding
                if (dist < minDist) {
                    nextX = obj.x + (odx / dist) * minDist;
                    nextZ = obj.z + (odz / dist) * minDist;
                }
            });
        }
        
        if (Math.abs(nextX) < boundaryLimit && Math.abs(nextZ) < boundaryLimit) {
            STATE.horse.x = nextX;
            STATE.horse.z = nextZ;
        }
        
        // Sync player global coordinate variables
        STATE.player.x = STATE.horse.x;
        STATE.player.z = STATE.horse.z;
    } else {
        let nextX = STATE.player.x + dx;
        let nextZ = STATE.player.z + dz;
        
        // Collisions with placed sandbox structures
        if (!isDevMode && placedObjects.length > 0) {
            placedObjects.forEach(obj => {
                const odx = nextX - obj.x;
                const odz = nextZ - obj.z;
                const dist = Math.hypot(odx, odz);
                const minDist = obj.radius + 1.2; // player radius padding
                if (dist < minDist) {
                    nextX = obj.x + (odx / dist) * minDist;
                    nextZ = obj.z + (odz / dist) * minDist;
                }
            });
        }
        
        if (Math.abs(nextX) < boundaryLimit && Math.abs(nextZ) < boundaryLimit) {
            STATE.player.x = nextX;
            STATE.player.z = nextZ;
        }
    }

    // JUMP PHYSICS & GRAVITY
    if (STATE.isMounted) {
        const horseTerrainY = getTerrainHeight(STATE.horse.x, STATE.horse.z);
        if (STATE.horse.isJumping) {
            STATE.horse.yOffset += STATE.horse.vy;
            STATE.horse.vy -= 0.038;
            
            if (STATE.horse.yOffset <= horseTerrainY) {
                STATE.horse.yOffset = horseTerrainY;
                STATE.horse.isJumping = false;
                STATE.horse.vy = 0;
                
                let target = horseIdleName;
                if (isMoving) {
                    target = isRunning ? horseGallopName : horseWalkName;
                }
                fadeHorseAction(target, 0.15);
            }
        } else {
            STATE.horse.yOffset = THREE.MathUtils.lerp(STATE.horse.yOffset, horseTerrainY, 0.2);
        }
        
        horseGroup.position.set(STATE.horse.x, STATE.horse.yOffset, STATE.horse.z);
        STATE.player.yOffset = STATE.horse.yOffset + 2.5; // player sitting on saddle (legs inside body)
    } else {
        const terrainY = getTerrainHeight(STATE.player.x, STATE.player.z);
        if (STATE.player.isJumping) {
            STATE.player.yOffset += STATE.player.vy;
            STATE.player.vy -= 0.038; 
            
            if (STATE.player.yOffset <= terrainY) {
                STATE.player.yOffset = terrainY;
                STATE.player.isJumping = false;
                STATE.player.vy = 0;
                
                fadeToAction(getMovementActionName(), 0.15);
            }
        } else {
            STATE.player.yOffset = THREE.MathUtils.lerp(STATE.player.yOffset, terrainY, 0.2);
        }
        playerGroup.position.set(STATE.player.x, STATE.player.yOffset, STATE.player.z);
        
        // Update horse height and position when not mounted (for when called)
        const horseTerrainY = getTerrainHeight(STATE.horse.x, STATE.horse.z);
        STATE.horse.yOffset = THREE.MathUtils.lerp(STATE.horse.yOffset, horseTerrainY, 0.2);
        horseGroup.position.set(STATE.horse.x, STATE.horse.yOffset, STATE.horse.z);
    }

    // Follow light & shadow center based on the active player/horse location
    const lightTargetX = STATE.isMounted ? STATE.horse.x : STATE.player.x;
    const lightTargetZ = STATE.isMounted ? STATE.horse.z : STATE.player.z;
    const lightTargetY = STATE.isMounted ? STATE.horse.yOffset : STATE.player.yOffset;
    
    sunLight.position.set(lightTargetX + 300, 450, lightTargetZ + 150);
    sunLight.target.position.set(lightTargetX, lightTargetY, lightTargetZ);

    // 3. ANIMATION CONTROLLER BLENDING (Player & Horse)
    if (mixer) {
        mixer.update(dt);
        
        // Attack timer updates
        if (isAttacking) {
            attackTimer += dt;
            if (attackTimer >= currentAttackDuration) {
                isAttacking = false;
                fadeToAction(getMovementActionName(), 0.2);
            }
        }
        
        // Idle/Walk/Run transitions when not attacking or in mid-jump
        if (!isAttacking && !STATE.player.isJumping) {
            if (STATE.isMounted) {
                fadeToAction(idleClipName, 0.15);
            } else {
                fadeToAction(getMovementActionName(), 0.15);
            }
        }
    }
    
    // Update soldiers follow AI and animations
    if (typeof soldiers !== 'undefined' && soldiers.length > 0) {
        const activePlayerPos = STATE.isMounted ? horseGroup.position : playerGroup.position;
        const activePlayerRotY = STATE.isMounted ? horseGroup.rotation.y : playerGroup.rotation.y;
        soldiers.forEach(soldier => {
            soldier.update(dt, activePlayerPos, activePlayerRotY, isMoving, isRunning);
        });
    }

    if (horseMixer) {
        horseMixer.update(dt);
        
        if (!STATE.horse.isJumping) {
            if (STATE.isMounted && isMoving) {
                if (isRunning) {
                    fadeHorseAction(horseGallopName, 0.15);
                } else {
                    fadeHorseAction(horseWalkName, 0.15);
                }
            } else if (isHorseCalling) {
                // Keep galloping when horse is called
                fadeHorseAction(horseGallopName, 0.15);
            } else {
                fadeHorseAction(horseIdleName, 0.2);
            }
        }
    }

    // (Interactive HUD instructions removed)

    // Update HUD location information
    const hudTerritoryValue = document.querySelector('.resource-value');
    if (hudTerritoryValue) {
        const xCoord = Math.round(STATE.player.x);
        const zCoord = Math.round(STATE.player.z);
        const currentLocY = STATE.isMounted ? STATE.horse.yOffset : STATE.player.yOffset;
        
        let biome = "THE WILDERNESS";
        const { d1, d2 } = getRoadDistances(STATE.player.x, STATE.player.z);
        const minRoadDist = Math.min(d1, d2);

        let nearPond = false;
        PONDS.forEach(p => {
            const dist = Math.sqrt((STATE.player.x - p.x)**2 + (STATE.player.z - p.z)**2);
            if (dist < p.radius) nearPond = true;
        });

        if (nearPond && currentLocY < WATER_LEVEL) {
            biome = "OASIS WATER";
        } else if (minRoadDist < 10 && Math.max(Math.abs(STATE.player.x), Math.abs(STATE.player.z)) < 2650) {
            biome = "WINDING TRAVEL DIRT PATH";
        } else if (Math.abs(STATE.player.x) > 2600 || Math.abs(STATE.player.z) > 2600) {
            biome = "IMPASSABLE MOUNTAIN FRONTIER";
        } else {
            const distFromCenter = Math.max(Math.abs(STATE.player.x), Math.abs(STATE.player.z));
            if (STATE.player.x > 350 && distFromCenter < 2600) {
                biome = "GREAT DESERT BASIN";
            } else if (currentLocY > 40) {
                biome = "ROCKY MOUNTAIN FOOT-HILLS";
            } else {
                biome = "EXPANSIVE GREEN MEADOWS";
            }
        }
        hudTerritoryValue.innerHTML = `${biome} <span style="font-size:0.75rem; color:#888;">[X: ${xCoord}, Z: ${zCoord}]</span>`;
    }

    // Update HUD status label for exploration mode and army/horse state
    const statusLabel = document.querySelector('.status-label');
    if (statusLabel) {
        let horseAction = "";
        if (STATE.isMounted) {
            horseAction = "Press [F] to Dismount";
        } else {
            const hdx = STATE.player.x - STATE.horse.x;
            const hdz = STATE.player.z - STATE.horse.z;
            const hdist = Math.hypot(hdx, hdz);
            if (isHorseCalling) {
                horseAction = "Horse is coming...";
            } else if (hdist < 8.0) {
                horseAction = "Press [F] to Mount";
            } else {
                horseAction = "Press [F] to Call Horse";
            }
        }
        statusLabel.innerHTML = `ARMY: ${isArmyFollowing ? '<span class="gold-text">FOLLOWING</span>' : '<span style="color: #a0a0a0;">HALTED</span>'} (${isArmyFollowing ? 'X to Halt' : 'X to Follow'}) | <span class="gold-text">${horseAction}</span>`;
    }

    // Update sandbox placing preview mesh
    if (isDevMode && placingType && previewMesh) {
        raycaster.setFromCamera(mouse2D, camera);
        const intersects = raycaster.intersectObject(terrainMesh);
        if (intersects.length > 0) {
            const pt = intersects[0].point;
            const groundY = getTerrainHeight(pt.x, pt.z);
            previewMesh.position.set(pt.x, groundY, pt.z);
            previewMesh.visible = true;
            
            const scaleSlider = document.getElementById('scale-slider');
            const rotSlider = document.getElementById('rot-slider');
            if (scaleSlider && rotSlider) {
                const scale = parseFloat(scaleSlider.value);
                const deg = parseInt(rotSlider.value);
                previewMesh.scale.setScalar(scale);
                previewMesh.rotation.y = (deg * Math.PI) / 180;
            }
        } else {
            previewMesh.visible = false;
        }
    } else if (previewMesh) {
        previewMesh.visible = false;
    }

    if (isDevMode) {
        // Dev Mode Camera Panning with WASD
        const panSpeed = 120.0;
        const forwardX = -Math.sin(devCameraTheta);
        const forwardZ = -Math.cos(devCameraTheta);
        const rightX = Math.cos(devCameraTheta);
        const rightZ = -Math.sin(devCameraTheta);
        
        let moveX = 0;
        let moveZ = 0;
        if (STATE.controls.w) { moveX += forwardX; moveZ += forwardZ; }
        if (STATE.controls.s) { moveX -= forwardX; moveZ -= forwardZ; }
        if (STATE.controls.a) { moveX -= rightX; moveZ -= rightZ; }
        if (STATE.controls.d) { moveX += rightX; moveZ += rightZ; }
        
        const len = Math.hypot(moveX, moveZ);
        if (len > 0) {
            devCameraTarget.x += (moveX / len) * panSpeed * dt;
            devCameraTarget.z += (moveZ / len) * panSpeed * dt;
        }
        
        const limit = WORLD_SIZE / 2 - 100;
        devCameraTarget.x = THREE.MathUtils.clamp(devCameraTarget.x, -limit, limit);
        devCameraTarget.z = THREE.MathUtils.clamp(devCameraTarget.z, -limit, limit);
        devCameraTarget.y = getTerrainHeight(devCameraTarget.x, devCameraTarget.z);
        
        const targetCamX = devCameraTarget.x + devCameraRadius * Math.sin(devCameraPhi) * Math.sin(devCameraTheta);
        const targetCamZ = devCameraTarget.z + devCameraRadius * Math.sin(devCameraPhi) * Math.cos(devCameraTheta);
        const targetCamY = devCameraTarget.y + devCameraRadius * Math.cos(devCameraPhi);
        
        camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.15);
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.15);
        camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, 0.15);
        
        camera.lookAt(devCameraTarget);
    } else {
        // Third-person Camera orbit follow
        const followX = STATE.isMounted ? STATE.horse.x : STATE.player.x;
        const followZ = STATE.isMounted ? STATE.horse.z : STATE.player.z;
        const followY = STATE.isMounted ? STATE.horse.yOffset : STATE.player.yOffset;
        const targetYOffset = STATE.isMounted ? 4.3 : STATE.camera.targetY;

        const targetCamX = followX + STATE.camera.radius * Math.sin(STATE.camera.phi) * Math.sin(STATE.camera.theta);
        const targetCamZ = followZ + STATE.camera.radius * Math.sin(STATE.camera.phi) * Math.cos(STATE.camera.theta);
        const targetCamY = followY + STATE.camera.radius * Math.cos(STATE.camera.phi) + targetYOffset;

        camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.08);
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.08);
        camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, 0.08);

        const lookTarget = new THREE.Vector3(followX, followY + targetYOffset, followZ);
        camera.lookAt(lookTarget);
    }

    // Clouds drifting
    cloudPositions.forEach(c => {
        c.mesh.position.x += c.speed;
        if (c.mesh.position.x > WORLD_SIZE / 2) {
            c.mesh.position.x = -WORLD_SIZE / 2;
        }
    });

}

// --- ANIMATE CYCLE ---
function animate() {
    requestAnimationFrame(animate);
    const dt = clock.getDelta();
    // Prevent huge frame-skips if browser loses focus
    const cappedDt = Math.min(dt, 0.1); 
    updateGame(cappedDt);
    renderer.render(scene, camera);
}

animate();
