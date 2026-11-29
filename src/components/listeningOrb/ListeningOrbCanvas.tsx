// Metro picks `.native.tsx` on Android/iOS and `.web.tsx` on web before this
// file; it exists so TypeScript and Node resolve the web implementation.
export { ListeningOrbCanvas } from './ListeningOrbCanvas.web';
export type { ListeningOrbCanvasProps } from './types';
