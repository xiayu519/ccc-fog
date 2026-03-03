import { Camera, Vec3 } from "cc";

export function screenPointToWorldOnZ(camera: Camera, screenX: number, screenY: number, planeZ: number, out?: Vec3): Vec3 {
  const ray = camera.screenPointToRay(screenX, screenY);
  if (Math.abs(ray.d.z) <= 1e-6) {
    if (out) {
      out.set(ray.o.x, ray.o.y, ray.o.z);
      return out;
    }
    return new Vec3(ray.o.x, ray.o.y, ray.o.z);
  }
  const t = (planeZ - ray.o.z) / ray.d.z;
  const x = ray.o.x + ray.d.x * t;
  const y = ray.o.y + ray.d.y * t;
  if (out) {
    out.set(x, y, planeZ);
    return out;
  }
  return new Vec3(x, y, planeZ);
}

