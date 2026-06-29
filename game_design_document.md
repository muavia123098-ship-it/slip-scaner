# Game Design Document: Kingdom War

**Project Title:** Kingdom War  
**Genre:** Epic Third-Person Action-RPG & Strategic Conquest  
**Target Platform:** Web Browser (Desktop & Mobile optimized)  
**Aesthetic Theme:** Minimalist Luxury (Matte Black, White, Gold)  
**Visual Style:** Optimized Low-Poly with Soft Lighting & Sharp Shadows  

---

## 1. Executive Summary
*Kingdom War* is a premium web-based 3D action-RPG that combines real-time third-person combat and horseback riding with strategic kingdom management. The player starts as a humble leader of a small, destitute tribe and battles their way up to conquer vast territories, siege grand fortresses, and build a glorious sultanate. 

The game is designed using **Three.js (WebGL)** to deliver high-performance 3D gameplay directly in the browser. The UI/UX features a "Minimalist Luxury" aesthetic using a strict palette of matte black, clean white, and gleaming gold, establishing a highly polished, authoritative feel.

---

## 2. Theme, Story & Narrative Arc
The story follows a classic hero's journey set in a medieval fantasy world:
*   **Act I: The Outcast (Rise of the Tribe):** The player starts in a barren, low-poly desert biome leading a small, starved tribe. They must complete basic survival tasks, gather scarce resources, and defeat local rival skirmishers.
*   **Act II: The Warlord (Territorial Conquest):** The player gains a horse and begins conquering surrounding modular territories, building alliances or subjugating minor chiefs.
*   **Act III: The Sultan (Grand Sieges):** The player wages war against massive fortresses, commanding siege engines and fighting defending lords, culminating in the establishment of a mighty, unified sultanate.

---

## 3. Visual & Graphic Direction
To achieve the **Minimalist Luxury** aesthetic and ensure smooth execution, the game utilizes a specific visual language:
*   **Color Palette:**
    *   `Matte Black (#121212)` - Used for background terrain, deep shadows, and dark UI surfaces.
    *   `Pure/Off-White (#F5F5F5)` - Used for clean ambient lighting, snow caps, UI text, and pathways.
    *   `Gleaming Gold (#FFD700 / #D4AF37)` - Used for interactive elements, royal banners, weapon highlights, player armor trims, and victories.
*   **Aesthetic Style (Optimized Low-Poly):**
    *   All 3D models (characters, trees, horses, castles) are designed with clean geometric edges and low polygon counts.
    *   **No detailed textures** are used; instead, objects use flat shading with material properties (roughness, metalness) to catch lighting beautifully.
    *   Atmospheric soft directional lighting (representing a brilliant sun) casts long, sharp shadows on the matte black terrain.
    *   The sky is a vibrant blue, contrasting with the minimalist terrain, featuring dynamic low-poly clouds drifting slowly.

---

## 4. World & Level Design
The game takes place on an expansive, stylized continent structured as a **pseudo-open world**:
*   **The Barrier:** The continent is enclosed by massive, impassable low-poly mountain ranges on all sides, creating a natural border.
*   **Biomes:** 
    *   *Desert/Badlands (Starting Zone):* Dry flatlands, sparse low-poly rocks, gold-tinted sand dunes.
    *   *Riverlands:* A winding low-poly river running through dark valleys, bridged by stone structures.
    *   *The Sultanate (Core Zone):* Lush low-poly forests (black leaves, gold trunks), leading to grand white-and-gold fortresses.
*   **Modular Territories:** The world map is split into distinct nodes (territories). Each node contains a local settlement or fortress that can be attacked and captured.

---

## 5. Gameplay Mechanics & Systems

### A. Player Controls & Camera
*   **Perspective:** Third-Person camera positioned behind the shoulder. Smooth camera rotation using mouse/touch drag.
*   **Movement:** WASD or Virtual Joystick on mobile.
*   **Horseback Riding:** The player can summon and mount a low-poly horse. Horseback riding increases movement speed and enables high-impact cavalry charges.

### B. Combat System
*   **Weaponry:** 
    *   *Sword & Shield:* Balanced, allows blocking incoming attacks.
    *   *Spear:* High range, excellent for horseback charging.
    *   *Bow:* Ranged combat with a minimalist crosshair.
*   **Mechanics:**
    *   *Attack:* Left-click / tap action button.
    *   *Block:* Right-click / hold shield button. Reduces damage.
    *   *Dodge:* Spacebar / swipe to roll.
    *   *Hit Detection:* Precise 3D bounding box intersections with golden particle effects upon impact.

### C. Strategic Conquest Loop
*   **Tribe Phase:** Manage food, gold, and soldier count. Solve simple quests to level up.
*   **Siege Warfare:** Lead an army against a grand fortress. The player must break the gates (using a ram or ranged weapons) and defeat the defending Lord in the courtyard.
*   **Kingdom Growth:** Upgrading captured castles unlocks better units (Archers, Cavalry) and increases gold production.

---

## 6. Technical Architecture & Tech Stack
To ensure maximum compatibility and performance:
1.  **Rendering Engine:** `Three.js` (WebGL 2.0) with standard shaders (`MeshStandardMaterial`) to handle low-poly lighting, shadows, and reflections.
2.  **UI Overlay:** Modern HTML5/CSS, utilizing CSS variables, backdrop blurs (glassmorphic gold/black panels), and premium fonts (e.g., *Cinzel* or *Montserrat*).
3.  **Physics Engine:** A custom, ultra-lightweight 3D physics script handling heightmap-based terrain collision, bounding box player-enemy collisions, and raycasting for horseback riding height.
4.  **State Management:** Vanilla JavaScript state machine tracking current biome, conquered territories, player level, gold, and soldiers.

---

## 7. Step-by-Step Implementation Roadmap

*   **Phase 1:** Setup basic HTML canvas, Three.js scene, lighting, a flat grid terrain, and a low-poly player block with third-person camera and keyboard controls.
*   **Phase 2:** Implement horseback riding physics, transition animations, and terrain elevation tracking.
*   **Phase 3:** Create enemies (skirmishers), basic combat collisions, health bars, and gold/white hit effects.
*   **Phase 4:** Build the low-poly world terrain with mountains, biomes, dynamic blue sky, and winding rivers.
*   **Phase 5:** Build modular castle fortresses, gates, and siege mechanics.
*   **Phase 6:** Design the Minimalist Luxury UI overlay for managing resources, upgrading the army, and choosing territories to attack.
*   **Phase 7:** Sound design (dramatic battle drums, sword clangs, horse gallops) and mobile responsiveness optimization.
