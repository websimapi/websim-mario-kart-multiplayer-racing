import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// Kart movement constants
const MAX_SPEED = 50.0 / 10; // Match 50 kph display, converted to internal units.
const ACCELERATION = 0.2; 
const DECELERATION = 0.15; 
const TURN_SPEED = 0.08;
const GRAVITY = -0.5;
const KART_BODY_HEIGHT = 1.0; // An offset to cast rays from above the kart's base.
const WALL_COLLISION_THRESHOLD = 4.0; 

// NEW: Define a camera scaling factor to adjust camera with player model size
const CAMERA_OFFSET_SCALE_FACTOR = 8.0; // Adjusted to match KART_MODEL_SCALE

export class PlayerControls {
  constructor(scene, room, options = {}) {
    // Increased camera far plane to ensure large track models are visible
    this.camera = options.camera || new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 50000);
    this.scene = scene;
    this.room = room;
    this.renderer = options.renderer;
    this.domElement = this.renderer ? this.renderer.domElement : document.body;
    this.playerModel = options.playerModel;
    this.isKart = options.isKart || false;
    this.lastPosition = new THREE.Vector3();
    this.collidableMesh = options.collidableMesh;
    
    // Kart physics state
    this.velocity = new THREE.Vector3();
    this.speed = 0;
    this.turnAngle = 0;
    this.verticalVelocity = 0;
    this.isGrounded = false;
    this.keysPressed = new Set();
    this.isMobile = /Android|webOS|iPhone|iPad|IPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    
    // Mobile control variables
    this.joystick = null;
    this.moveForward = 0;
    this.moveRight = 0;
    this.boostButtonPressed = false;
    
    // Initial player position
    const initialPos = options.initialPosition || {};
    this.playerX = initialPos.x || 0;
    this.playerY = initialPos.y || 0; // Set initial Y to 0 for imported track
    this.playerZ = initialPos.z || 0;
    
    // Set initial player model position
    if (this.playerModel) {
      this.playerModel.position.set(this.playerX, this.playerY, this.playerZ);
      this.lastPosition.set(this.playerX, this.playerY, this.playerZ);
    }
    
    // Raycaster for collision detection
    this.raycaster = new THREE.Raycaster();
    
    // Set camera to follow kart, adjusted by CAMERA_OFFSET_SCALE_FACTOR
    this.camera.position.set(
      this.playerX,
      this.playerY + (3 * CAMERA_OFFSET_SCALE_FACTOR), // Increased height
      this.playerY + (8 * CAMERA_OFFSET_SCALE_FACTOR) // Increased distance
    );
    this.camera.lookAt(this.playerX, this.playerY + (1 * CAMERA_OFFSET_SCALE_FACTOR), this.playerZ); // Increased lookAt height
    this.cameraOffset = new THREE.Vector3(0, 3 * CAMERA_OFFSET_SCALE_FACTOR, 8 * CAMERA_OFFSET_SCALE_FACTOR); // Update offset
    
    // Initialize controls
    this.initializeControls();
    
    // Setup event listeners
    this.setupEventListeners();
    
    // Initialize multiplayer presence
    if (this.room) {
      this.room.updatePresence({
        x: this.playerX,
        y: this.playerY,
        z: this.playerZ,
        rotation: 0,
        speed: 0
      });
    }
    
    this.enabled = true;
  }
  
  initializeControls() {
    if (this.isMobile) {
      this.initializeMobileControls();
    } else {
      this.initializeDesktopControls();
    }
  }
  
  initializeDesktopControls() {
    // Use OrbitControls for camera
    this.controls = new OrbitControls(this.camera, this.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.minDistance = 5 * (CAMERA_OFFSET_SCALE_FACTOR / 2); // Scale min/max distance
    this.controls.maxDistance = 15 * (CAMERA_OFFSET_SCALE_FACTOR / 2); // Scale min/max distance
    
    // Add instructions
    const instructionsDiv = document.createElement("div");
    instructionsDiv.className = "instructions";
    instructionsDiv.innerHTML = "Click to begin racing! <br>Use WASD to drive, Space to boost.";
    document.getElementById('game-container').appendChild(instructionsDiv);
    
    // Hide instructions on first click
    document.addEventListener('click', () => {
      if (document.querySelector(".instructions")) {
        document.querySelector(".instructions").style.display = 'none';
      }
    }, { once: true });
  }
  
  initializeMobileControls() {
    // Setup camera
    this.camera.position.set(this.playerX, this.playerY + (3 * CAMERA_OFFSET_SCALE_FACTOR), this.playerZ + (8 * CAMERA_OFFSET_SCALE_FACTOR)); // Scaled
    this.camera.lookAt(this.playerX, this.playerY + (1 * CAMERA_OFFSET_SCALE_FACTOR), this.playerZ); // Scaled
    
    // Initialize OrbitControls for mobile
    this.controls = new OrbitControls(this.camera, this.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.minDistance = 5 * (CAMERA_OFFSET_SCALE_FACTOR / 2); // Scale min/max distance
    this.controls.maxDistance = 15 * (CAMERA_OFFSET_SCALE_FACTOR / 2); // Scale min/max distance
    
    // Add mobile controls
    const joystickContainer = document.getElementById('joystick-container');
    if (!joystickContainer) {
      const newJoystickContainer = document.createElement('div');
      newJoystickContainer.id = 'joystick-container';
      document.body.appendChild(newJoystickContainer);
    }
    
    // Change jump button to boost button
    let boostButton = document.getElementById('jump-button');
    if (!boostButton) {
      boostButton = document.createElement('div');
      boostButton.id = 'jump-button';
      document.body.appendChild(boostButton);
    }
    boostButton.innerText = 'BOOST';
    
    // Boost button event listeners
    boostButton.addEventListener('touchstart', (event) => {
      this.boostButtonPressed = true;
      event.preventDefault();
    });
    
    boostButton.addEventListener('touchend', (event) => {
      this.boostButtonPressed = false;
      event.preventDefault();
    });
    
    // Initialize joystick
    this.joystick = nipplejs.create({
      zone: document.getElementById('joystick-container'),
      mode: 'static',
      position: { left: '50%', top: '50%' },
      color: 'rgba(255, 255, 255, 0.5)',
      size: 120
    });
    
    // Joystick events
    this.joystick.on('move', (evt, data) => {
      const force = Math.min(data.force, 1);
      const angle = data.angle.radian;
      
      this.moveForward = Math.cos(angle - Math.PI/2) * force;
      this.moveRight = Math.sin(angle - Math.PI/2) * force;
    });
    
    this.joystick.on('end', () => {
      this.moveForward = 0;
      this.moveRight = 0;
    });
  }
  
  setupEventListeners() {
    // Keyboard controls
    document.addEventListener("keydown", (e) => {
      this.keysPressed.add(e.key.toLowerCase());
    });

    document.addEventListener("keyup", (e) => {
      this.keysPressed.delete(e.key.toLowerCase());
    });
    
    // Handle window resize
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      if (this.renderer) {
        this.renderer.setSize(window.innerWidth, window.innerHeight);
      }
    });
  }
  
  processKartMovement() {
    if (!this.enabled || !this.playerModel) return;
    
    let accelerating = false;
    let braking = false;
    let turningLeft = false;
    let turningRight = false;
    let boosting = false;
    
    if (this.isMobile) {
      accelerating = this.moveForward > 0.3;
      braking = this.moveForward < -0.3;
      turningLeft = this.moveRight < -0.3;
      turningRight = this.moveRight > 0.3;
      boosting = this.boostButtonPressed;
    } else {
      accelerating = this.keysPressed.has("w") || this.keysPressed.has("arrowup");
      braking = this.keysPressed.has("s") || this.keysPressed.has("arrowdown");
      turningLeft = this.keysPressed.has("a") || this.keysPressed.has("arrowleft");
      turningRight = this.keysPressed.has("d") || this.keysPressed.has("arrowright");
      boosting = this.keysPressed.has(" ");
    }
    
    // Acceleration/Deceleration
    if (accelerating && this.isGrounded) {
      this.speed = Math.min(this.speed + ACCELERATION, MAX_SPEED);
      if (boosting) {
        this.speed = Math.min(this.speed * 1.5, MAX_SPEED * 1.3);
      }
    } else if (braking && this.isGrounded) {
      this.speed = Math.max(this.speed - DECELERATION * 2, -MAX_SPEED * 0.5);
    } else if (this.isGrounded) {
      // Natural deceleration on ground
      if (this.speed > 0) {
        this.speed = Math.max(this.speed - DECELERATION, 0);
      } else if (this.speed < 0) {
        this.speed = Math.min(this.speed + DECELERATION, 0);
      }
    }
    
    // Turning (only when moving and on ground)
    if (Math.abs(this.speed) > 0.01 && this.isGrounded) {
      const turnFactor = this.speed > 0 ? 1 : -1; // Reverse steering when reversing
      if (turningLeft) {
        this.turnAngle += TURN_SPEED * (Math.abs(this.speed) / MAX_SPEED) * turnFactor;
      }
      if (turningRight) {
        this.turnAngle -= TURN_SPEED * (Math.abs(this.speed) / MAX_SPEED) * turnFactor;
      }
    }
    
    // --- Collision Detection and Physics ---
    
    // 1. Calculate potential next position
    const moveX = Math.sin(this.turnAngle) * this.speed;
    const moveZ = Math.cos(this.turnAngle) * this.speed;
    
    let newX = this.playerModel.position.x + moveX;
    let newY = this.playerModel.position.y;
    let newZ = this.playerModel.position.z + moveZ;

    // 2. Wall Collision Detection
    if (this.collidableMesh && this.speed > 0) {
        const forwardDirection = new THREE.Vector3(moveX, 0, moveZ).normalize();
        this.raycaster.set(this.playerModel.position, forwardDirection);
        this.raycaster.far = WALL_COLLISION_THRESHOLD;
        const wallIntersects = this.raycaster.intersectObject(this.collidableMesh, true);

        if (wallIntersects.length > 0) {
            this.speed = 0; // Stop movement into wall
            newX = this.playerModel.position.x;
            newZ = this.playerModel.position.z;
        }
    }
    
    // 3. Ground detection and Gravity
    this.isGrounded = false;
    if (this.collidableMesh) {
      const downDirection = new THREE.Vector3(0, -1, 0);
      // Start the ray from slightly above the kart's current position to look downwards.
      const rayOrigin = new THREE.Vector3(this.playerModel.position.x, this.playerModel.position.y + KART_BODY_HEIGHT, this.playerModel.position.z);
      this.raycaster.set(rayOrigin, downDirection);
      const groundIntersects = this.raycaster.intersectObject(this.collidableMesh, true);
      
      if (groundIntersects.length > 0) {
        const groundY = groundIntersects[0].point.y;
        const groundDistance = this.playerModel.position.y - groundY;

        // Check if the kart is close enough to the ground, or falling towards it
        if (this.verticalVelocity <= 0 && groundDistance < KART_BODY_HEIGHT) {
            newY = groundY; // Snap to ground
            this.isGrounded = true;
            this.verticalVelocity = 0; // Reset vertical velocity when on ground
        }
      }
    }
    
    if (!this.isGrounded) {
      this.verticalVelocity += GRAVITY;
      newY += this.verticalVelocity;
    }
    
    // --- Update Position and Rotation ---
    this.playerModel.position.set(newX, newY, newZ);
    if (this.isGrounded) {
      this.playerModel.rotation.y = this.turnAngle;
    }
    
    // Update camera to follow kart
    const targetPosition = new THREE.Vector3(newX, newY + (1 * CAMERA_OFFSET_SCALE_FACTOR), newZ);
    this.controls.target.copy(targetPosition);
    
    // Position camera behind kart
    const cameraPos = new THREE.Vector3(
      newX - Math.sin(this.turnAngle) * (8 * CAMERA_OFFSET_SCALE_FACTOR),
      newY + (3 * CAMERA_OFFSET_SCALE_FACTOR),
      newZ - Math.cos(this.turnAngle) * (8 * CAMERA_OFFSET_SCALE_FACTOR)
    );
    this.camera.position.lerp(cameraPos, 0.1); // Smooth camera movement
    
    // Update multiplayer presence
    if (this.room && (
        Math.abs(this.lastPosition.x - newX) > 0.01 ||
        Math.abs(this.lastPosition.z - newZ) > 0.01 ||
        Math.abs(this.lastPosition.y - newY) > 0.01
      )) {
      this.room.updatePresence({
        x: newX,
        y: newY,
        z: newZ,
        rotation: this.turnAngle,
        speed: this.speed
      });
      
      this.lastPosition.set(newX, newY, newZ);
    }
  }
  
  update() {
    if (this.isKart) {
      this.processKartMovement();
    }
    
    if (this.controls) {
      this.controls.update();
    }
  }
  
  getCamera() {
    return this.camera;
  }
  
  getSpeed() {
    return Math.abs(this.speed);
  }
  
  getPlayerModel() {
    return this.playerModel;
  }
}