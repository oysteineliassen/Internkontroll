declare module 'seek-bzip' {
  export function decode(input: Uint8Array): Uint8Array;
  const Bunzip: { decode(input: Uint8Array): Uint8Array };
  export default Bunzip;
}
