/** Agent token: a Ninja Adventure villager, feet-anchored at the container
 * origin.
 *
 * Each agent = one body sprite (one of 15 base looks by index, cycling with
 * distinct tints for agent 16+ so no two ever coincide). This pack's chibi
 * characters aren't directionally rigged or layer-recolorable, so: movement
 * plays the 4-frame walk cycle with a horizontal flip toward the travel
 * direction (instead of picking a facing row), and agent identity is carried
 * by a tinted ground disc (matching the HUD/chart colour) plus the name pill
 * dot, rather than a recoloured shirt layer. Soft ground shadow, gold crown
 * for the leader, warm pulsing ring for the current actor, red "!" + shake on
 * violations. A white rounded name pill (ink text + agent-colour dot) sits
 * below the feet. Click selects the agent in the store. Bob/animation is
 * allocation-free from the update loop. */

import Phaser from 'phaser';
import type { AgentInfo } from '../../data/types';
import { useVizStore } from '../../state/store';
import { TEX } from './textures';
import { hexToInt } from './colors';
import { NINJA, CHAR, variantFor, walkFrame, idleFrame } from './ninja';

const TEXT_RES = Math.min(globalThis.devicePixelRatio ?? 1, 2);
const ACCENT = 0xc2543a; // terracotta actor ring
const CROWN_SCALE = 1.5;

/** Body top (feet at container y=0, origin 0.88 of a 16px frame at scale). */
const BODY_TOP = -CHAR.frameSize * CHAR.scale * CHAR.originY;
/** Approx head top above the feet (hair sits near the frame top). */
const HEAD_Y = BODY_TOP + 5;
/** Walk cycle: 4 frames at ~8fps. */
const WALK_MS = 125;

export class AgentToken extends Phaser.GameObjects.Container {
  readonly agentId: string;
  readonly info: AgentInfo;
  leader = false;

  private inner: Phaser.GameObjects.Container;
  private bodySprite: Phaser.GameObjects.Image;
  private crown: Phaser.GameObjects.Image;
  private actorRing: Phaser.GameObjects.Graphics;
  private bang: Phaser.GameObjects.Text;
  private variant: number;
  private facingLeft = false;
  private col = 0;
  private idle = true;
  private lastFrameKey = -1;
  private animPhase: number;
  private bobPhase: number;
  private bobSpeed: number;
  private moveTween: Phaser.Tweens.Tween | null = null;
  private crownTween: Phaser.Tweens.Tween | null = null;
  private isActor = false;
  private walking = false;

  constructor(scene: Phaser.Scene, info: AgentInfo, index: number, x: number, y: number) {
    super(scene, x, y);
    this.agentId = info.id;
    this.info = info;
    this.variant = variantFor(index);
    this.animPhase = (index * 3) % 4;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.bobSpeed = 0.0019 + Math.random() * 0.0009;

    // Warm pulsing ground ring — current actor (under the shadow).
    this.actorRing = scene.add.graphics();
    this.actorRing.lineStyle(2, ACCENT, 0.9);
    this.actorRing.strokeEllipse(0, 0, 40, 16);
    this.actorRing.setVisible(false);
    this.add(this.actorRing);

    // Tinted identity disc (this pack's sprites aren't recolorable, so agent
    // colour — matching the HUD/charts — lives here instead of on a shirt).
    const idDisc = scene.add.graphics();
    idDisc.fillStyle(hexToInt(info.color), 0.32);
    idDisc.fillEllipse(0, 1, 30, 10);
    this.add(idDisc);

    // Soft elliptical shadow under the feet.
    const shadow = scene.add.graphics();
    shadow.fillStyle(0x2a2320, 0.2);
    shadow.fillEllipse(0, 0, 26, 8);
    this.add(shadow);

    // Inner container carries bob/shake so walk tweens are undisturbed.
    this.inner = scene.add.container(0, 0);
    this.add(this.inner);

    this.bodySprite = scene.add
      .image(0, 0, NINJA.villagers.key, idleFrame(this.variant, 0))
      .setOrigin(CHAR.originX, CHAR.originY)
      .setScale(CHAR.scale);
    this.inner.add(this.bodySprite);

    // Leader crown above the head.
    this.crown = scene.add
      .image(0, HEAD_Y - 7, TEX.crown)
      .setScale(CROWN_SCALE)
      .setVisible(false);
    this.inner.add(this.crown);

    // Violation "!" (pre-built, shown on demand).
    this.bang = scene.add
      .text(0, HEAD_Y - 4, '!', {
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '16px',
        fontStyle: '800',
        color: '#c22f2f',
      })
      .setOrigin(0.5, 1)
      .setVisible(false);
    this.bang.setResolution(TEXT_RES);
    this.bang.setStroke('#fdfaf3', 3);
    this.inner.add(this.bang);

    // Name tag: white rounded pill with the agent-colour identity dot. Dense
    // clusters stagger the pill by index parity so adjacent labels don't stack
    // on the same line.
    const pillY = 8 + (index % 2) * 12;
    const label = scene.add
      .text(0, 0, info.name, {
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '10.5px',
        fontStyle: '600',
        color: '#2f2a22',
      })
      .setOrigin(0, 0);
    label.setResolution(TEXT_RES);
    const dotR = 3;
    const pw = label.width + 12 + dotR * 2 + 5;
    const ph = label.height + 4;
    const pill = scene.add.graphics();
    pill.fillStyle(0xffffff, 0.94);
    pill.fillRoundedRect(-pw / 2, pillY, pw, ph, ph / 2);
    pill.lineStyle(1, 0x8a7f6d, 0.35);
    pill.strokeRoundedRect(-pw / 2, pillY, pw, ph, ph / 2);
    pill.fillStyle(hexToInt(info.color), 1);
    pill.fillCircle(-pw / 2 + 6 + dotR, pillY + ph / 2, dotR);
    label.setPosition(-pw / 2 + 6 + dotR * 2 + 5, pillY + 2);
    this.add(pill);
    this.add(label);

    this.setInteractive(
      new Phaser.Geom.Rectangle(-22, BODY_TOP, 44, -BODY_TOP + 6),
      Phaser.Geom.Rectangle.Contains
    );
    this.input!.cursor = 'pointer';
    this.on('pointerover', () => {
      this.scene.tweens.add({
        targets: this.inner,
        scaleX: 1.07,
        scaleY: 1.07,
        duration: 130,
        ease: 'Cubic.easeOut',
      });
    });
    this.on('pointerout', () => {
      this.scene.tweens.add({
        targets: this.inner,
        scaleX: 1,
        scaleY: 1,
        duration: 130,
        ease: 'Cubic.easeOut',
      });
    });
    this.on('pointerdown', () => useVizStore.getState().selectAgent(this.agentId));

    scene.add.existing(this);
  }

  /** Apply the current walk/idle frame + facing flip, but only when it
   * actually changed (cheap guard, allocation-free). */
  private syncFrame(): void {
    const key = (this.idle ? 100 : 0) + this.col + (this.facingLeft ? 1000 : 0);
    if (key === this.lastFrameKey) return;
    this.lastFrameKey = key;
    this.bodySprite.setFrame(this.idle ? idleFrame(this.variant, this.col) : walkFrame(this.variant, this.col));
    this.bodySprite.setFlipX(this.facingLeft);
  }

  /** Called from the scene's update loop. Advances the walk cycle while
   * moving; idle = a slow 4-frame breathing loop with a gentle micro-bob. */
  updateBob(time: number): void {
    if (this.walking) {
      this.idle = false;
      this.col = (Math.floor(time / WALK_MS) + this.animPhase) % 4;
      this.inner.y = -Math.abs(Math.sin(time * 0.012)) * 1.6;
    } else {
      this.idle = true;
      this.col = Math.floor(time / (WALK_MS * 3.2)) % 4;
      this.inner.y = Math.sin(time * this.bobSpeed + this.bobPhase) * 1.1;
    }
    this.syncFrame();
    this.setDepth(30 + this.y * 0.01);
  }

  /** Tween to (x, y). Exact duration — callers scale by distance.
   * (Named walkTo: Container already owns a `moveTo(child, index)`.) */
  walkTo(x: number, y: number, duration: number, delay = 0): void {
    this.moveTween?.remove();
    this.moveTween = null;
    this.walking = false;
    const dx = x - this.x;
    const dy = y - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 2 && delay === 0) {
      this.setPosition(x, y);
      return;
    }
    if (Math.abs(dx) > 4) this.facingLeft = dx < 0;
    this.walking = true;
    this.moveTween = this.scene.tweens.add({
      targets: this,
      x,
      y,
      delay,
      duration: Math.max(120, duration),
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.walking = false;
      },
    });
  }

  setActor(on: boolean): void {
    if (on === this.isActor) return;
    this.isActor = on;
    this.actorRing.setVisible(on);
    this.scene.tweens.killTweensOf(this.actorRing);
    if (on) {
      this.actorRing.setAlpha(0.9).setScale(1);
      this.scene.tweens.add({
        targets: this.actorRing,
        alpha: 0.4,
        scaleX: 1.18,
        scaleY: 1.18,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  setLeader(on: boolean, celebrate: boolean): void {
    if (on === this.leader) return;
    this.leader = on;
    this.crownTween?.remove();
    this.crownTween = null;
    this.crown.setVisible(on);
    if (!on) return;
    this.crown.setAlpha(1);
    if (celebrate) {
      this.crown.setScale(0);
      this.crownTween = this.scene.tweens.add({
        targets: this.crown,
        scale: CROWN_SCALE,
        duration: 420,
        ease: 'Back.easeOut',
      });
    } else {
      this.crown.setScale(CROWN_SCALE);
    }
  }

  /** Red "!" above the head + brief flash/shake (over-limit fish / penalty). */
  flashViolation(): void {
    this.scene.tweens.killTweensOf(this.bang);
    this.bang.setVisible(true).setAlpha(0).setY(HEAD_Y - 2);
    this.scene.tweens.add({
      targets: this.bang,
      alpha: 1,
      y: HEAD_Y - 8,
      duration: 160,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.scene.tweens.add({
          targets: this.bang,
          alpha: 0,
          y: HEAD_Y - 14,
          delay: 800,
          duration: 320,
          ease: 'Sine.easeIn',
          onComplete: () => this.bang.setVisible(false),
        });
      },
    });
    const ring = this.scene.add.graphics();
    ring.lineStyle(2, 0xc22f2f, 0.9);
    ring.strokeEllipse(0, 0, 34, 14);
    ring.setPosition(this.x, this.y);
    ring.setDepth(this.depth + 1);
    this.scene.tweens.add({
      targets: ring,
      scale: 2.2,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    this.scene.tweens.add({
      targets: this.inner,
      x: { from: -3, to: 3 },
      duration: 46,
      yoyo: true,
      repeat: 4,
      onComplete: () => {
        this.inner.x = 0;
      },
    });
  }

  /** Small head-shake (reject_invite). */
  wiggle(): void {
    this.scene.tweens.add({
      targets: this.inner,
      angle: { from: -6, to: 6 },
      duration: 90,
      yoyo: true,
      repeat: 2,
      onComplete: () => this.inner.setAngle(0),
    });
  }

  destroy(fromScene?: boolean): void {
    if (!fromScene) {
      this.moveTween?.remove();
      this.crownTween?.remove();
    }
    this.moveTween = null;
    this.crownTween = null;
    super.destroy(fromScene);
  }
}
