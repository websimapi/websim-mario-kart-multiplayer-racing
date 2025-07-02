import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { PlayerControls } from "./controls.js";
import { createKartModel } from "./player.js";

// Define track model scale
const TRACK_MODEL_SCALE = 8.0; // Matching kart scale for consistency

async function main() {
  // Initialize WebsimSocket for multiplayer functionality
  const room = new WebsimSocket();
  await room.initialize();
  
  // Generate a random player name if not available
  const playerInfo = room.peers[room.clientId] || {};
  const playerName = playerInfo.username || `Racer${Math.floor(Math.random() * 1000)}`;
  
  // Setup Three.js scene
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87CEEB); // Light sky blue background

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('game-container').appendChild(renderer.domElement);
  
  // Load Mario Circuit track model
  let marioCourseModel;
  let playerX = 0; // Default initial position
  let playerZ = 0; // Default initial position
  let initialPlayerY = 100.0; // Fallback initial player Y position

  try {
    const mtlLoader = new MTLLoader();
    const objLoader = new OBJLoader();

    // Set base path for textures within the MTL
    mtlLoader.setPath('DS DSi - Mario Kart DS - Mario Circuit/');
    objLoader.setPath('DS DSi - Mario Kart DS - Mario Circuit/');

    const materials = await new Promise((resolve, reject) => {
      mtlLoader.load('mario_course.obj.mtl', resolve, undefined, reject);
    });
    
    materials.preload();
    objLoader.setMaterials(materials);
    
    // Load the model
    marioCourseModel = await new Promise((resolve, reject) => {
      objLoader.load('mario_course.obj', resolve, undefined, reject);
    });
    
    // Scale the track model
    marioCourseModel.scale.set(TRACK_MODEL_SCALE, TRACK_MODEL_SCALE, TRACK_MODEL_SCALE);
    
    // Position the track
    // The previous arbitrary offset of -48 is retained to keep the track roughly aligned as before.
    marioCourseModel.position.set(0, -48, 0); 
    
    // Enable shadows and ensure materials display correctly for the track
    marioCourseModel.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true; 
        child.receiveShadow = true;

        // Ensure materials display correctly
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach(mat => {
          if (mat instanceof THREE.Material) {
            // If the material has a texture map, ensure its base color is white
            // This prevents the texture from appearing too dark or being tinted by a dark base color.
            if (mat.map) {
              mat.color.set(0xffffff); // Set base color to white
            }
            
            // Ensure material is fully opaque and visible
            mat.opacity = 1;
            mat.transparent = false;
            mat.visible = true;

            // Force an update to the material's uniforms
            mat.needsUpdate = true;
          }
        });
      }
    });
    scene.add(marioCourseModel);

    // Get the bounding box of the loaded and positioned track model
    const box = new THREE.Box3().setFromObject(marioCourseModel);
    trackLowestY = box.min.y; // Store the lowest Y coordinate of the track model in world space

    // --- Debugging: Visualize bounding box of the loaded track model ---
    const helper = new THREE.BoxHelper(marioCourseModel, 0xffff00); // Yellow helper
    scene.add(helper);
    console.log('Mario Course Bounding Box:', box.min, box.max);
    // -----------------------------------------------------------------

    // Set player initial position on the new track.
    // These are world coordinates, relative to the scene's origin (0,0,0).
    playerX = 0 * TRACK_MODEL_SCALE;
    playerZ = -170 * TRACK_MODEL_SCALE; 
    
    // Raycast to find the correct starting height for the player
    const startRaycaster = new THREE.Raycaster();
    const rayOrigin = new THREE.Vector3(playerX, 1000, playerZ); // Start ray from high above
    const rayDirection = new THREE.Vector3(0, -1, 0);
    startRaycaster.set(rayOrigin, rayDirection);
    
    const intersects = startRaycaster.intersectObject(marioCourseModel, true);
    
    if (intersects.length > 0) {
      initialPlayerY = intersects[0].point.y + 5.0; // Place kart well above the surface to ensure it falls onto it.
    } else {
      console.warn("Could not find starting ground position via raycasting. Using fallback Y.");
      // Fallback Y remains 100.0
    }
    
  } catch (error) {
    console.error('Error loading Mario Circuit model:', error);
    // If model fails to load, player will start at (0,0,0) on a green plane.
    initialPlayerY = 100.0;
  }
  
  // Object to store other players
  const otherPlayers = {};
  const playerLabels = {};
  const chatMessages = {};
  
  // Create player kart model
  const playerKart = await createKartModel(THREE, playerName);
  scene.add(playerKart);
  
  // Initialize player controls
  const playerControls = new PlayerControls(scene, room, {
    renderer: renderer,
    initialPosition: {
      x: playerX,
      y: initialPlayerY, // Use calculated initial Y position
      z: playerZ
    },
    playerModel: playerKart,
    isKart: true,
    collidableMesh: marioCourseModel // Pass track model for collision detection
  });
  const camera = playerControls.getCamera();
  
  // Ambient light
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);
  
  // Directional light (sun)
  const dirLight = new THREE.DirectionalLight(0xffffff, 1);
  dirLight.position.set(200 * TRACK_MODEL_SCALE, 300 * TRACK_MODEL_SCALE, 100 * TRACK_MODEL_SCALE); // Scaled much higher and further
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 4096; // Increased shadow map size for better quality
  dirLight.shadow.mapSize.height = 4096;
  
  // Adjust camera frustum for shadows to cover the large track
  const shadowMapSize = 250 * TRACK_MODEL_SCALE; // Adjust based on track size
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 50000; // Increased to match camera.far in controls.js
  dirLight.shadow.camera.left = -shadowMapSize;
  dirLight.shadow.camera.right = shadowMapSize;
  dirLight.shadow.camera.top = shadowMapSize;
  dirLight.shadow.camera.bottom = -shadowMapSize;
  dirLight.shadow.bias = -0.0001; // Reduce shadow acne
  scene.add(dirLight);
  
  // Create DOM element for player name label
  function createPlayerLabel(playerId, username) {
    const label = document.createElement('div');
    label.className = 'player-name';
    label.textContent = username;
    document.getElementById('game-container').appendChild(label);
    return label;
  }
  
  // Create DOM element for chat message
  function createChatMessage(playerId) {
    const message = document.createElement('div');
    message.className = 'chat-message';
    message.style.display = 'none';
    document.getElementById('game-container').appendChild(message);
    return message;
  }
  
  // Create chat input container
  const chatInputContainer = document.createElement('div');
  chatInputContainer.id = 'chat-input-container';
  const chatInput = document.createElement('input');
  chatInput.id = 'chat-input';
  chatInput.type = 'text';
  chatInput.maxLength = 100;
  chatInput.placeholder = 'Type a message...';
  chatInputContainer.appendChild(chatInput);
  
  // Add close button for chat input
  const closeChat = document.createElement('div');
  closeChat.id = 'close-chat';
  closeChat.innerHTML = '✕';
  chatInputContainer.appendChild(closeChat);
  
  document.getElementById('game-container').appendChild(chatInputContainer);
  
  // Create chat button for all devices
  const chatButton = document.createElement('div');
  chatButton.id = 'chat-button';
  chatButton.innerText = 'CHAT';
  document.getElementById('game-container').appendChild(chatButton);
  
  // Chat event listeners
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && chatInputContainer.style.display !== 'block') {
      e.preventDefault();
      openChatInput();
    } else if (e.key === 'Escape' && chatInputContainer.style.display === 'block') {
      closeChatInput();
    } else if (e.key === 'Enter' && chatInputContainer.style.display === 'block') {
      sendChatMessage();
    }
  });
  
  closeChat.addEventListener('click', () => {
    closeChatInput();
  });
  
  chatButton.addEventListener('click', (e) => {
    e.preventDefault();
    if (chatInputContainer.style.display === 'block') {
      closeChatInput();
    } else {
      openChatInput();
    }
  });
  
  function openChatInput() {
    chatInputContainer.style.display = 'block';
    chatInput.focus();
    
    // Disable player controls while chatting
    if (playerControls) {
      playerControls.enabled = false;
    }
  }
  
  function closeChatInput() {
    chatInputContainer.style.display = 'none';
    chatInput.value = '';
    
    // Re-enable player controls
    if (playerControls) {
      playerControls.enabled = true;
    }
  }
  
  function sendChatMessage() {
    const message = chatInput.value.trim();
    if (message) {
      // Send chat message to all players
      room.updatePresence({
        chat: {
          message: message,
          timestamp: Date.now()
        }
      });
      
      // Show message for local player too
      chatMessages[room.clientId].textContent = message;
      chatMessages[room.clientId].style.display = 'block';
      
      // Hide message after 5 seconds
      setTimeout(() => {
        if (chatMessages[room.clientId]) {
          chatMessages[room.clientId].style.display = 'none';
        }
      }, 5000);
      
      // Clear and close input
      chatInput.value = '';
      closeChatInput();
    }
  }
  
  chatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      sendChatMessage();
    } else if (e.key === 'Escape') {
      closeChatInput();
    }
  });
  
  // Subscribe to presence updates
  room.subscribePresence(async (presence) => {
    for (const clientId in presence) {
      if (clientId === room.clientId) continue;
      
      const playerData = presence[clientId];
      if (!playerData) continue;
      
      // Create new player if needed
      if (!otherPlayers[clientId] && playerData.x !== undefined && playerData.z !== undefined) {
        const peerInfo = room.peers[clientId] || {};
        const peerName = peerInfo.username || `Racer${clientId.substring(0, 4)}`;
        
        const kartModel = await createKartModel(THREE, peerName);
        kartModel.position.set(playerData.x, playerData.y || 0, playerData.z); 
        if (playerData.rotation !== undefined) {
          kartModel.rotation.y = playerData.rotation;
        }
        scene.add(kartModel);
        otherPlayers[clientId] = kartModel;
        
        // Create name label
        playerLabels[clientId] = createPlayerLabel(clientId, peerName);
        
        // Create chat message element
        chatMessages[clientId] = createChatMessage(clientId);
      }
      
      // Update existing player
      else if (otherPlayers[clientId] && playerData.x !== undefined && playerData.z !== undefined) {
        otherPlayers[clientId].position.set(playerData.x, playerData.y || 0, playerData.z); 
        if (playerData.rotation !== undefined) {
          otherPlayers[clientId].rotation.y = playerData.rotation;
        }
        
        // Update chat message if present
        if (playerData.chat && playerData.chat.message) {
          chatMessages[clientId].textContent = playerData.chat.message;
          chatMessages[clientId].style.display = 'block';
          
          // Hide message after 5 seconds
          setTimeout(() => {
            if (chatMessages[clientId]) {
              chatMessages[clientId].style.display = 'none';
            }
          }, 5000);
        }
      }
    }
    
    // Remove disconnected players
    for (const clientId in otherPlayers) {
      if (!presence[clientId]) {
        scene.remove(otherPlayers[clientId]);
        delete otherPlayers[clientId];
        
        if (playerLabels[clientId]) {
          document.getElementById('game-container').removeChild(playerLabels[clientId]);
          delete playerLabels[clientId];
        }
        
        if (chatMessages[clientId]) {
          document.getElementById('game-container').removeChild(chatMessages[clientId]);
          delete chatMessages[clientId];
        }
      }
    }
  });

  // Create a chat message element for local player
  chatMessages[room.clientId] = createChatMessage(room.clientId);

  // UI elements
  const speedText = document.getElementById('speed-text');
  const lapText = document.getElementById('lap-text');

  // Web Audio API for background music
  const audioContext = new (window.AudioContext || window.webkitAudioContext)();
  let musicBuffer;

  // Load music
  async function loadMusic(url) {
    try {
      const response = await fetch(url);
      const arrayBuffer = await response.arrayBuffer();
      musicBuffer = await audioContext.decodeAudioData(arrayBuffer);
      console.log('Music loaded successfully');
    } catch (error) {
      console.error('Error loading music:', error);
    }
  }

  // Play music
  function playMusic() {
    if (!musicBuffer) {
      console.warn('Music not loaded yet.');
      return;
    }

    // Check if audioContext is suspended (common for autoplay policies)
    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }

    const source = audioContext.createBufferSource();
    source.buffer = musicBuffer;
    source.loop = true; // Loop the music
    source.connect(audioContext.destination);
    source.start(0); // Play immediately
    console.log('Music started');
  }

  // Load the music file
  loadMusic('/11. Figure-8 Circuit, Mario Circuit.mp3');

  // Event listener for user interaction to start music
  // This helps bypass browser autoplay policies
  document.addEventListener('click', function _listener() {
    playMusic();
    document.removeEventListener('click', _listener); // Remove listener after first interaction
  }, { once: true }); // Use { once: true } for modern browsers too

  // Animation loop
  function animate() {
    requestAnimationFrame(animate);
    playerControls.update();
    
    // Update UI
    const speed = Math.round(playerControls.getSpeed() * 10); // Convert to KPH
    speedText.textContent = `${speed} KPH`;
    
    // Update name labels and chat messages for all players
    for (const clientId in otherPlayers) {
      if (playerLabels[clientId] && otherPlayers[clientId]) {
        const screenPosition = getScreenPosition(otherPlayers[clientId].position, camera, renderer);
        if (screenPosition) {
          playerLabels[clientId].style.left = `${screenPosition.x}px`;
          playerLabels[clientId].style.top = `${screenPosition.y - 20}px`;
          playerLabels[clientId].style.display = screenPosition.visible ? 'block' : 'none';
          
          // Position chat message above name label
          if (chatMessages[clientId]) {
            chatMessages[clientId].style.left = `${screenPosition.x}px`;
            chatMessages[clientId].style.top = `${screenPosition.y - 45}px`;
            if (chatMessages[clientId].textContent && screenPosition.visible) {
              chatMessages[clientId].style.display = 'block';
            }
          }
        } else {
          playerLabels[clientId].style.display = 'none';
          if (chatMessages[clientId]) {
            chatMessages[clientId].style.display = 'none';
          }
        }
      }
    }
    
    // Update local player's chat message position
    if (chatMessages[room.clientId] && playerKart) {
      const screenPosition = getScreenPosition(playerKart.position, camera, renderer);
      if (screenPosition && chatMessages[room.clientId].textContent) {
        chatMessages[room.clientId].style.left = `${screenPosition.x}px`;
        chatMessages[room.clientId].style.top = `${screenPosition.y - 45}px`;
        chatMessages[room.clientId].style.display = screenPosition.visible ? 'block' : 'none';
      } else {
        chatMessages[room.clientId].style.display = 'none';
      }
    }
    
    renderer.render(scene, camera);
  }
  
  // Helper function to convert 3D position to screen coordinates
  function getScreenPosition(position, camera, renderer) {
    const vector = new THREE.Vector3();
    const widthHalf = renderer.domElement.width / 2;
    const heightHalf = renderer.domElement.height / 2;
    
    // Adjusted offset for player name and chat message based on new model size
    const LABEL_OFFSET_Y = 10.0; // Increased from 6.0 for better placement with large kart
    vector.copy(position);
    vector.y += LABEL_OFFSET_Y;
    
    vector.project(camera);
    
    const isInFront = vector.z < 1;
    
    return {
      x: (vector.x * widthHalf) + widthHalf,
      y: -(vector.y * heightHalf) + heightHalf,
      visible: isInFront
    };
  }

  animate();
}

main();