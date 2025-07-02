import * as THREE from 'three';
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";

// Define a consistent scale factor for the kart model
const KART_MODEL_SCALE = 8.0; // Increased significantly

export async function createKartModel(THREE, username) {
    const kartGroup = new THREE.Group();
    
    try {
        // Try to load the Mario Kart model
        const mtlLoader = new MTLLoader();
        const objLoader = new OBJLoader();
        
        // Load materials first
        const materials = await new Promise((resolve, reject) => {
            mtlLoader.load('mk_kart/mk_kart.mtl', resolve, undefined, reject);
        });
        
        materials.preload();
        objLoader.setMaterials(materials);
        
        // Load the model
        const kartModel = await new Promise((resolve, reject) => {
            objLoader.load('mk_kart/mk_kart.obj', resolve, undefined, reject);
        });
        
        // Scale and position the loaded model
        kartModel.scale.set(KART_MODEL_SCALE, KART_MODEL_SCALE, KART_MODEL_SCALE);
        kartModel.position.y = 0; // Model is already adjusted to sit on ground
        
        // Enable shadows
        kartModel.traverse((child) => {
            if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
            }
        });
        
        kartGroup.add(kartModel);
        
    } catch (error) {
        console.log('Could not load Mario Kart model, creating fallback kart');
        
        // Create a simple fallback kart
        // Pass the same scale factor to the fallback kart creation for consistency
        const kartBody = createFallbackKart(THREE, username, KART_MODEL_SCALE);
        kartGroup.add(kartBody);
    }
    
    return kartGroup;
}

// Modified to accept a scaleFactor argument
function createFallbackKart(THREE, username, scaleFactor = 1) {
    const kartGroup = new THREE.Group();
    
    // Generate consistent color from username
    const hash = username.split('').reduce((a, b) => {
        a = ((a << 5) - a) + b.charCodeAt(0);
        return a & a;
    }, 0);
    const color = new THREE.Color(Math.abs(hash) % 0xffffff);
    
    // Kart body
    const bodyGeometry = new THREE.BoxGeometry(1.5 * scaleFactor, 0.6 * scaleFactor, 2.5 * scaleFactor);
    const bodyMaterial = new THREE.MeshStandardMaterial({ color });
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.position.y = 0.5 * scaleFactor;
    body.castShadow = true;
    body.receiveShadow = true;
    kartGroup.add(body);
    
    // Driver (simple character)
    const driverGeometry = new THREE.BoxGeometry(0.4 * scaleFactor, 0.8 * scaleFactor, 0.4 * scaleFactor);
    const driverMaterial = new THREE.MeshStandardMaterial({ color: 0xff6b6b });
    const driver = new THREE.Mesh(driverGeometry, driverMaterial);
    driver.position.set(0, 1.2 * scaleFactor, -0.3 * scaleFactor);
    driver.castShadow = true;
    kartGroup.add(driver);
    
    // Driver head
    const headGeometry = new THREE.SphereGeometry(0.25 * scaleFactor, 8, 8);
    const headMaterial = new THREE.MeshStandardMaterial({ color: 0xffdbac });
    const head = new THREE.Mesh(headGeometry, headMaterial);
    head.position.set(0, 1.8 * scaleFactor, -0.3 * scaleFactor);
    head.castShadow = true;
    kartGroup.add(head);
    
    // Wheels
    const wheelRadius = 0.4 * scaleFactor;
    const wheelHeight = 0.2 * scaleFactor;
    const wheelGeometry = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelHeight, 8);
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x333333 });
    
    // Front wheels
    const frontLeftWheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    frontLeftWheel.position.set(-0.8 * scaleFactor, 0.2 * scaleFactor, 1 * scaleFactor);
    frontLeftWheel.rotation.z = Math.PI / 2;
    frontLeftWheel.castShadow = true;
    kartGroup.add(frontLeftWheel);
    
    const frontRightWheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    frontRightWheel.position.set(0.8 * scaleFactor, 0.2 * scaleFactor, 1 * scaleFactor);
    frontRightWheel.rotation.z = Math.PI / 2;
    frontRightWheel.castShadow = true;
    kartGroup.add(frontRightWheel);
    
    // Back wheels
    const backLeftWheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    backLeftWheel.position.set(-0.8 * scaleFactor, 0.2 * scaleFactor, -1 * scaleFactor);
    backLeftWheel.rotation.z = Math.PI / 2;
    backLeftWheel.castShadow = true;
    kartGroup.add(backLeftWheel);
    
    const backRightWheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
    backRightWheel.position.set(0.8 * scaleFactor, 0.2 * scaleFactor, -1 * scaleFactor);
    backRightWheel.rotation.z = Math.PI / 2;
    backRightWheel.castShadow = true;
    kartGroup.add(backRightWheel);
    
    return kartGroup;
}