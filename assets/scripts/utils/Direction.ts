import { Vec2 } from "cc";

export function getDirectionIndex(direction: Vec2, directionCount: number): number {
  if (directionCount < 1) return 0;
  if (direction.x === 0 && direction.y === 0) return 0;

  const dx = direction.x;
  const dy = direction.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) return 0;
  const nx = dx / len;
  const ny = dy / len;

  const dot = Math.max(-1, Math.min(1, ny));
  let angle = Math.acos(dot);
  if (nx > 0) angle = Math.PI * 2 - angle;

  const halfAnglePerDirection = Math.PI / directionCount;
  let region = Math.floor(angle / halfAnglePerDirection);
  if ((region & 1) !== 0) region++;
  region %= 2 * directionCount;
  return Math.floor(region / 2);
}

