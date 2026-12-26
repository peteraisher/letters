/// <reference types="vite/client" />
declare module '*.yaml' {
  const data: unknown;
  export default data;
}
/** The cut of each photograph that a letter shows, and where in the photograph it lies, in pixels: scripts/windows.ts. */
declare module 'virtual:windows' {
  const windows: Record<string, { src: string; box: { left: number; top: number; width: number; height: number } }>;
  export default windows;
}
declare module '@fontsource-variable/hanken-grotesk';
