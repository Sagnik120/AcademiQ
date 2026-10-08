"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

export type Pose = { yaw: number; pitch: number };

type SceneProps = {
  /** Pointer position in -1..1 on each axis, relative to the stage. */
  pointer: React.RefObject<{ x: number; y: number }>;
  present: boolean;
  companion: boolean;
  onPose: (pose: Pose) => void;
};

const SKIN = "#f0c8a4";
const HAIR = "#12382b";
const SHIRT = "#1a8a61";

function Eye({ x }: { x: number }) {
  const lid = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    // A quick blink every few seconds
    const t = clock.elapsedTime % 4.2;
    const closed = t > 4.05 ? 0.12 : 1;
    if (lid.current) lid.current.scale.y = THREE.MathUtils.lerp(lid.current.scale.y, closed, 0.5);
  });
  return (
    <group ref={lid} position={[x, 0.08, 0.86]}>
      <mesh>
        <sphereGeometry args={[0.13, 24, 24]} />
        <meshStandardMaterial color="#ffffff" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0, 0.09]}>
        <sphereGeometry args={[0.065, 20, 20]} />
        <meshStandardMaterial color="#0e1f19" roughness={0.2} />
      </mesh>
    </group>
  );
}

function Person({ pointer, onPose, scale = 1, position = [0, 0, 0], shirt = SHIRT, hair = HAIR, tracking = true }: {
  pointer?: SceneProps["pointer"]; onPose?: SceneProps["onPose"]; scale?: number; position?: [number, number, number]; shirt?: string; hair?: string; tracking?: boolean;
}) {
  const head = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const lastReport = useRef(0);

  useFrame(({ clock }) => {
    if (!head.current || !body.current) return;
    const t = clock.elapsedTime;
    const px = tracking ? (pointer?.current?.x ?? 0) : Math.sin(t * 0.6) * 0.25;
    const py = tracking ? (pointer?.current?.y ?? 0) : 0;
    // Up to ±48° of yaw and ±30° of pitch, eased so the head has weight
    head.current.rotation.y = THREE.MathUtils.lerp(head.current.rotation.y, px * 0.84, 0.09);
    head.current.rotation.x = THREE.MathUtils.lerp(head.current.rotation.x, -py * 0.52, 0.09);
    body.current.rotation.y = THREE.MathUtils.lerp(body.current.rotation.y, px * 0.18, 0.05);
    body.current.position.y = Math.sin(t * 1.4) * 0.018;

    if (onPose && t - lastReport.current > 0.1) {
      lastReport.current = t;
      onPose({
        yaw: THREE.MathUtils.radToDeg(head.current.rotation.y),
        pitch: -THREE.MathUtils.radToDeg(head.current.rotation.x),
      });
    }
  });

  return (
    <group position={position} scale={scale}>
      <group ref={body}>
        {/* Shoulders and torso */}
        <mesh position={[0, -1.72, 0]} scale={[1.55, 1, 0.82]}>
          <sphereGeometry args={[1.05, 48, 32, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={shirt} roughness={0.75} />
        </mesh>
        <mesh position={[0, -0.86, 0]}>
          <cylinderGeometry args={[0.3, 0.36, 0.5, 32]} />
          <meshStandardMaterial color={SKIN} roughness={0.6} />
        </mesh>
        {/* Collar */}
        <mesh position={[0, -1.03, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.4, 0.09, 16, 40]} />
          <meshStandardMaterial color="#ffffff" roughness={0.6} />
        </mesh>

        <group ref={head}>
          <mesh scale={[0.96, 1.08, 0.98]}>
            <sphereGeometry args={[1, 64, 64]} />
            <meshStandardMaterial color={SKIN} roughness={0.55} />
          </mesh>
          {/* Hair: a cap over the top and back of the skull */}
          <mesh position={[0, 0.1, -0.06]} rotation={[-0.62, 0, 0]} scale={[1.0, 1.1, 1.03]}>
            <sphereGeometry args={[1.02, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshStandardMaterial color={hair} roughness={0.85} />
          </mesh>
          {/* Fringe */}
          <mesh position={[0.16, 0.86, 0.5]} rotation={[0.5, 0, -0.22]} scale={[0.9, 0.3, 0.5]}>
            <sphereGeometry args={[0.7, 32, 24]} />
            <meshStandardMaterial color={hair} roughness={0.85} />
          </mesh>
          <Eye x={-0.34} />
          <Eye x={0.34} />
          {/* Brows */}
          {[-0.34, 0.34].map((x) => (
            <mesh key={x} position={[x, 0.36, 0.9]} rotation={[0, 0, Math.PI / 2 + (x < 0 ? 0.14 : -0.14)]}>
              <capsuleGeometry args={[0.03, 0.2, 6, 12]} />
              <meshStandardMaterial color={hair} />
            </mesh>
          ))}
          {/* Nose */}
          <mesh position={[0, -0.1, 1.0]} scale={[0.85, 1.1, 1]}>
            <sphereGeometry args={[0.12, 24, 24]} />
            <meshStandardMaterial color="#e6b790" roughness={0.6} />
          </mesh>
          {/* Smile */}
          <mesh position={[0, -0.42, 0.86]} rotation={[0.2, 0, Math.PI]}>
            <torusGeometry args={[0.2, 0.032, 12, 32, Math.PI]} />
            <meshStandardMaterial color="#8a3b32" roughness={0.5} />
          </mesh>
          {/* Ears */}
          {[-0.94, 0.94].map((x) => (
            <mesh key={x} position={[x, 0.02, 0.02]} scale={[0.5, 1, 0.7]}>
              <sphereGeometry args={[0.2, 20, 20]} />
              <meshStandardMaterial color={SKIN} roughness={0.6} />
            </mesh>
          ))}
          {/* Glasses */}
          {[-0.34, 0.34].map((x) => (
            <mesh key={x} position={[x, 0.08, 0.95]}>
              <torusGeometry args={[0.2, 0.022, 12, 40]} />
              <meshStandardMaterial color="#0e1f19" metalness={0.4} roughness={0.3} />
            </mesh>
          ))}
          <mesh position={[0, 0.1, 1.0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.018, 0.018, 0.3, 8]} />
            <meshStandardMaterial color="#0e1f19" metalness={0.4} roughness={0.3} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function Stage({ pointer, present, companion, onPose }: SceneProps) {
  const main = useRef<THREE.Group>(null);
  const second = useRef<THREE.Group>(null);
  useFrame(() => {
    // Leaving the frame slides the candidate out; a second person slides in from the side
    if (main.current) main.current.position.x = THREE.MathUtils.lerp(main.current.position.x, present ? 0 : -6.2, 0.07);
    if (second.current) second.current.position.x = THREE.MathUtils.lerp(second.current.position.x, companion ? 2.25 : 6.5, 0.07);
  });
  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <directionalLight position={[-4, 2, 2]} intensity={0.5} color="#f8cf63" />
      <group ref={main}>
        <Person pointer={pointer} onPose={onPose} />
      </group>
      <group ref={second} position={[6.5, 0, -1.2]}>
        <Person scale={0.82} position={[0, -0.25, 0]} shirt="#eda91c" hair="#3b2a1a" tracking={false} />
      </group>
    </>
  );
}

export default function AvatarScene(props: SceneProps) {
  return (
    <Canvas camera={{ position: [0, -0.15, 5.4], fov: 38 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <Stage {...props} />
    </Canvas>
  );
}
