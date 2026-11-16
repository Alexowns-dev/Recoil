import {
  Color,
  type Material,
  type MeshBasicMaterial,
  type MeshLambertMaterial,
  type MeshStandardMaterial,
} from 'three';
import { applyCrewSurfaces } from './crewSurfaces';
import {
  ARM_YAW_L,
  ARM_YAW_R,
  ELBOW_Y,
  FIRST_GUN,
  HIP_Y,
  LAST_GUN,
  PART_COUNT,
  PIVOTS,
  POSE_SIZE,
  Part,
} from './figureParts';

const poseShader = /* glsl */ `
  attribute float aPart;
  attribute vec3 aPivot;
  attribute float aDye;
  uniform float uPose[${POSE_SIZE}];
  uniform vec3 uTorsoPivot;
  uniform vec3 uArmPivot;
  uniform float uHipY;
  uniform float uElbowY;
  uniform vec3 uCrewTint;
  uniform float uCrewTintStrength;
  vec3 rotX(vec3 v, float a) {
    float s = sin(a);
    float c = cos(a);
    return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
  }
  vec3 rotY(vec3 v, float a) {
    float s = sin(a);
    float c = cos(a);
    return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  }
  // Own joint first (a forearm or gun bends at the elbow, then swings with its upper arm),
  // then head and arms follow the torso, then the whole upper body twists on the hip (the
  // legs keep pointing where the figure runs).
  vec3 posePoint(vec3 p) {
    int part = int(aPart + 0.5);
    if (part >= ${FIRST_GUN} && part <= ${LAST_GUN}) {
      // A gun: shown at its scale around the hand, then it moves like the right forearm.
      p = aPivot + (p - aPivot) * uPose[part];
      vec3 elbow = vec3(uArmPivot.x, uElbowY, 0.0);
      p = elbow + rotX(p - elbow, uPose[${Part.forearmR}]);
      p = uArmPivot + rotX(p - uArmPivot, uPose[${Part.armR}]);
      p = uArmPivot + rotY(p - uArmPivot, uPose[${ARM_YAW_R}]);
      part = ${Part.armR};
    } else if (part == ${Part.forearmL} || part == ${Part.forearmR}) {
      bool left = part == ${Part.forearmL};
      p = aPivot + rotX(p - aPivot, uPose[part]);
      vec3 shoulder = vec3(aPivot.x, uArmPivot.y, 0.0);
      part = left ? ${Part.armL} : ${Part.armR};
      p = shoulder + rotX(p - shoulder, uPose[part]);
      p = shoulder + rotY(p - shoulder, uPose[left ? ${ARM_YAW_L} : ${ARM_YAW_R}]);
    } else {
      p = aPivot + rotX(p - aPivot, uPose[part]);
      // Arms also turn in at the shoulder.
      if (part == ${Part.armL}) p = aPivot + rotY(p - aPivot, uPose[${ARM_YAW_L}]);
      if (part == ${Part.armR}) p = aPivot + rotY(p - aPivot, uPose[${ARM_YAW_R}]);
    }
    if (part == ${Part.shinL} || part == ${Part.shinR}) {
      // Shin: the knee bend first, then the thigh's swing at the hip.
      vec3 hip = vec3(aPivot.x, uHipY, aPivot.z);
      p = hip + rotX(p - hip, uPose[part - 3]);
    }
    if (part >= 1 && part <= 3) p = uTorsoPivot + rotX(p - uTorsoPivot, uPose[0]);
    if (part <= 3) p = rotY(p, uPose[${PART_COUNT}]);
    return p;
  }
  vec3 poseNormal(vec3 n) {
    int part = int(aPart + 0.5);
    if (part >= ${FIRST_GUN} && part <= ${LAST_GUN}) {
      n = rotX(n, uPose[${Part.forearmR}]);
      part = ${Part.armR};
    } else if (part == ${Part.forearmL} || part == ${Part.forearmR}) {
      n = rotX(n, uPose[part]);
      part = part == ${Part.forearmL} ? ${Part.armL} : ${Part.armR};
    }
    n = rotX(n, uPose[part]);
    if (part == ${Part.armL}) n = rotY(n, uPose[${ARM_YAW_L}]);
    if (part == ${Part.armR}) n = rotY(n, uPose[${ARM_YAW_R}]);
    if (part == ${Part.shinL} || part == ${Part.shinR}) n = rotX(n, uPose[part - 3]);
    if (part >= 1 && part <= 3) n = rotX(n, uPose[0]);
    if (part <= 3) n = rotY(n, uPose[${PART_COUNT}]);
    return n;
  }
`;

/** The dye of a posable material: the dyed parts (`aDye`) mix toward `color` by `strength`. */
export interface CrewTint {
  color: { value: Color };
  strength: { value: number };
}

/** The dye uniforms `posable` gave a material. */
export function crewTint(material: Material): CrewTint {
  return material.userData.crewTint as CrewTint;
}

/**
 * Makes a standard material pose its figure from `pose` (vertex animation: one draw call
 * per mesh however many parts move). `height` as in createFigure. Standard materials also
 * get the crew robots' fabric, paint and metal surfaces (`crewSurfaces.ts`).
 */
export function posable<M extends MeshLambertMaterial | MeshStandardMaterial | MeshBasicMaterial>(
  material: M,
  pose: Float32Array,
  height: number,
): M {
  const scale = height / 1.8;
  const [, pivotY] = PIVOTS[Part.torso] as [number, number, number];
  const torsoPivot = { value: [0, pivotY * scale, 0] };
  const [ax, ay, az] = PIVOTS[Part.armR] as [number, number, number];
  const armPivot = { value: [ax * scale, ay * scale, az] };
  const tint: CrewTint = { color: { value: new Color(0xffffff) }, strength: { value: 0 } };
  material.userData.crewTint = tint;
  (material as Material).onBeforeCompile = (shader) => {
    shader.uniforms.uPose = { value: pose };
    shader.uniforms.uTorsoPivot = torsoPivot;
    shader.uniforms.uArmPivot = armPivot;
    shader.uniforms.uHipY = { value: HIP_Y * scale };
    shader.uniforms.uElbowY = { value: ELBOW_Y * scale };
    shader.uniforms.uCrewTint = tint.color;
    shader.uniforms.uCrewTintStrength = tint.strength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${poseShader}`)
      .replace(
        '#include <color_vertex>',
        '#include <color_vertex>\n#ifdef USE_COLOR\nvColor.rgb = mix(vColor.rgb, uCrewTint, aDye * uCrewTintStrength);\n#endif',
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nobjectNormal = poseNormal(objectNormal);',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed = posePoint(transformed);',
      );
    if ((material as MeshStandardMaterial).isMeshStandardMaterial) applyCrewSurfaces(shader);
  };
  (material as Material).customProgramCacheKey = () => 'posable-crew-figure';
  return material;
}
