# Havenlite
Adventure against the miasma.

## Play Locally
Open `index.html` directly in a desktop or mobile browser, or serve the repository with any static file server:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Current Vertical Slice (`index.html`)
- **Setting:** High-fantasy post-apocalyptic village defense at Oakhaven Gate.
- **Perspectives:** Switch live between **Isometric 2.5D** and **Top-Down 2D**.
- **Combat & Timeline:** Othercide-style AP pool (8 max AP, Burst delay threshold at 4 AP) and turn-order timeline with live ghost preview.
- **Classless Muster & Gear:** Permanent playthrough difficulty (**Easy / Normal / Hard**) with a point-buy muster screen to activate 1–4 villagers and equip weapons & items that grant their battle skills.
- **Rescue & Abductions:** Rally cowering villagers (`Send Safe`, 1 AP) toward the gate safe zone, and stop goblins from hoisting incapacitated villagers into the southern miasma.
