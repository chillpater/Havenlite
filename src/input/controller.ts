import { samePos } from '../core/grid';
import type { GridPos } from '../core/types';
import { screenToWorld, type IsoCamera } from '../render/isoRenderer';

export interface InputCallbacks {
  getCamera: () => IsoCamera;
  setCamera: (next: IsoCamera) => void;
  getViewport: () => { width: number; height: number };
  getTwoClickConfirm?: () => boolean;
  onHoverTile: (pos: GridPos | null) => void;
  onPendingConfirmChange: (pos: GridPos | null) => void;
  onConfirmTile: (pos: GridPos) => void;
  onHotkey?: (key: string) => void;
}

const DRAG_THRESHOLD_PX = 8;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.6;

/**
 * Unified desktop mouse/keyboard + mobile touch input controller (T2.5).
 * - Desktop: hover previews, single-click confirms (or two-click when enabled in Settings), drag-pan, wheel-zoom, hotkeys.
 * - Mobile touch: two-tap confirm, single-finger drag-pan, two-finger pinch-to-zoom.
 */
export class TacticalInputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly cb: InputCallbacks;
  private readonly activePointers = new Map<number, { x: number; y: number }>();

  private dragging = false;
  private dragMoved = false;
  private lastPanX = 0;
  private lastPanY = 0;
  private lastPinchDist: number | null = null;
  private pendingConfirmTile: GridPos | null = null;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.bindEvents();
  }

  clearPendingConfirm(): void {
    if (this.pendingConfirmTile) {
      this.pendingConfirmTile = null;
      this.cb.onPendingConfirmChange(null);
    }
  }

  confirmPending(): void {
    if (!this.pendingConfirmTile) return;
    const tile = { ...this.pendingConfirmTile };
    this.clearPendingConfirm();
    this.cb.onConfirmTile(tile);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private toTile(clientX: number, clientY: number): GridPos {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const vp = this.cb.getViewport();
    return screenToWorld(sx, sy, this.cb.getCamera(), vp.width, vp.height);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 1) {
      this.dragging = true;
      this.dragMoved = false;
      this.lastPanX = e.clientX;
      this.lastPanY = e.clientY;
      this.lastPinchDist = null;
    } else if (this.activePointers.size === 2) {
      this.dragMoved = true;
      this.lastPinchDist = this.computePinchDistance();
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger pinch zoom
    if (this.activePointers.size === 2) {
      const dist = this.computePinchDistance();
      if (this.lastPinchDist !== null && dist > 0) {
        const ratio = dist / this.lastPinchDist;
        const cam = this.cb.getCamera();
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom * ratio));
        this.cb.setCamera({ ...cam, zoom: nextZoom });
      }
      this.lastPinchDist = dist;
      return;
    }

    // Single-pointer drag pan
    if (this.dragging && this.activePointers.size === 1) {
      const dx = e.clientX - this.lastPanX;
      const dy = e.clientY - this.lastPanY;
      if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        this.dragMoved = true;
      }
      if (this.dragMoved) {
        const cam = this.cb.getCamera();
        this.cb.setCamera({
          ...cam,
          x: cam.x - dx / cam.zoom,
          y: cam.y - dy / cam.zoom,
        });
        this.lastPanX = e.clientX;
        this.lastPanY = e.clientY;
      }
      return;
    }

    // Desktop mouse hover preview (unless locked onto a pending two-click tile)
    if (e.pointerType === 'mouse' && !this.pendingConfirmTile) {
      this.cb.onHoverTile(this.toTile(e.clientX, e.clientY));
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const wasTap = this.dragging && !this.dragMoved && this.activePointers.size === 1;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.dragging = false;
      this.lastPinchDist = null;
    }

    if (!wasTap) return;

    const tile = this.toTile(e.clientX, e.clientY);
    const useTwoStep = e.pointerType === 'touch' || Boolean(this.cb.getTwoClickConfirm?.());

    if (useTwoStep) {
      // Two-tap (touch) or PC two-click confirm: 1st click previews, 2nd click on same tile confirms.
      if (this.pendingConfirmTile && samePos(this.pendingConfirmTile, tile)) {
        this.clearPendingConfirm();
        this.cb.onConfirmTile(tile);
      } else {
        this.pendingConfirmTile = tile;
        this.cb.onPendingConfirmChange(tile);
        this.cb.onHoverTile(tile);
      }
    } else {
      // Default desktop click acts immediately
      this.clearPendingConfirm();
      this.cb.onConfirmTile(tile);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const cam = this.cb.getCamera();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom * factor));
    this.cb.setCamera({ ...cam, zoom: nextZoom });
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      this.clearPendingConfirm();
    }
    this.cb.onHotkey?.(e.key);
  };

  private computePinchDistance(): number {
    const pts = [...this.activePointers.values()];
    const a = pts[0];
    const b = pts[1];
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
