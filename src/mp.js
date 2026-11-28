// Separate bundle (loaded on demand): on-device landmark detection with MediaPipe Tasks Vision (CPU, offline).
import { FilesetResolver, FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
let fsP, faceP, poseP;
const fs = () => fsP || (fsP = FilesetResolver.forVisionTasks('mp'));
window.JPMP = {
  async face(img) {
    faceP = faceP || fs().then(f => FaceLandmarker.createFromOptions(f, { baseOptions: { modelAssetPath: 'mp/face_landmarker.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1 }));
    const r = (await faceP).detect(img); return r.faceLandmarks && r.faceLandmarks[0] ? r.faceLandmarks[0].map(p => [p.x, p.y]) : null;
  },
  async pose(img) {
    poseP = poseP || fs().then(f => PoseLandmarker.createFromOptions(f, { baseOptions: { modelAssetPath: 'mp/pose_landmarker_lite.task', delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1 }));
    const r = (await poseP).detect(img); return r.landmarks && r.landmarks[0] ? r.landmarks[0].map(p => [p.x, p.y, p.visibility == null ? 1 : p.visibility]) : null;
  },
};
